const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { spawn } = require('child_process');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk');
const nano = require('nano');

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_STREAMS = parseInt(process.env.MAX_STREAMS || '10');
const API_KEY = process.env.API_KEY || null;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || null;
const COUCHDB_URL = process.env.COUCHDB_URL || null;

// Initialize Anthropic client
const anthropic = ANTHROPIC_API_KEY ? new Anthropic({
  apiKey: ANTHROPIC_API_KEY
}) : null;

// Initialize CouchDB connection
let db = null;
if (COUCHDB_URL) {
  try {
    const couchdb = nano(COUCHDB_URL);
    const dbName = 'stream_configurations';

    // Initialize database
    couchdb.db.get(dbName).then(() => {
      console.log(`CouchDB database '${dbName}' already exists`);
      db = couchdb.db.use(dbName);
    }).catch(async () => {
      console.log(`Creating CouchDB database '${dbName}'...`);
      await couchdb.db.create(dbName);
      db = couchdb.db.use(dbName);
      console.log('CouchDB database created successfully');
    });
  } catch (error) {
    console.error('Failed to connect to CouchDB:', error.message);
  }
} else {
  console.log('Database not configured (set COUCHDB_URL to enable)');
}

// Store active streams
const activeStreams = new Map();

// Whitelists for validation
const VALID_TEST_PATTERNS = ['testsrc', 'testsrc2', 'smptebars', 'rgbtestsrc'];
const VALID_VIDEO_CODECS = ['libx264', 'libx265'];
const VALID_AUDIO_CODECS = ['aac', 'mp3'];
const VALID_SRT_MODES = ['caller', 'listener'];
const VALID_RESOLUTIONS = {
  '3840x2160': true,
  '1920x1080': true,
  '1280x720': true,
  '854x480': true,
  '640x360': true
};

// Input validation functions
function validateStreamId(streamId) {
  if (typeof streamId !== 'string') return false;
  if (streamId.length < 1 || streamId.length > 64) return false;
  // Only allow alphanumeric, hyphens, and underscores
  return /^[a-zA-Z0-9_-]+$/.test(streamId);
}

function validateHost(host) {
  if (typeof host !== 'string') return false;
  // Allow localhost, IP addresses, and hostnames
  return /^(localhost|(\d{1,3}\.){3}\d{1,3}|[a-zA-Z0-9][a-zA-Z0-9-_.]*[a-zA-Z0-9])$/.test(host);
}

function validatePort(port) {
  const portNum = parseInt(port);
  return !isNaN(portNum) && portNum >= 1024 && portNum <= 65535;
}

function validateBitrate(bitrate) {
  if (typeof bitrate !== 'string') return false;
  // Allow formats like "2000k", "2M", "128k"
  return /^\d+[kKmM]$/.test(bitrate);
}

function sanitizeNumericValue(value, min, max, defaultValue) {
  const num = parseInt(value);
  if (isNaN(num) || num < min || num > max) return defaultValue;
  return num;
}

// CORS configuration - restrict to same origin in production
const corsOptions = {
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST'],
  maxAge: 86400
};

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 requests per minute
  message: { error: 'Too many requests, please try again later' }
});

const streamLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10, // 10 stream operations per minute
  message: { error: 'Too many stream operations, please try again later' }
});

// Authentication middleware
function authenticate(req, res, next) {
  if (!API_KEY) {
    return next(); // Skip auth if no API key is set
  }

  const providedKey = req.headers['x-api-key'] || req.query.apiKey;
  if (providedKey !== API_KEY) {
    return res.status(401).json({ error: 'Unauthorized: Invalid API key' });
  }
  next();
}

app.use(cors(corsOptions));
app.use(bodyParser.json({ limit: '10kb' })); // Limit request size
app.use(express.static('public'));
app.use('/api', apiLimiter);

// Start a new SRT stream
app.post('/api/stream/start', authenticate, streamLimiter, (req, res) => {
  const {
    streamId,
    srtHost,
    srtPort,
    srtMode,
    videoBitrate,
    audioBitrate,
    videoCodec,
    audioCodec,
    resolution,
    testPattern
  } = req.body;

  // Validate required parameters
  if (!streamId || !srtHost || !srtPort) {
    return res.status(400).json({ error: 'Missing required parameters' });
  }

  // Validate streamId
  if (!validateStreamId(streamId)) {
    return res.status(400).json({ error: 'Invalid stream ID. Use only alphanumeric characters, hyphens, and underscores (1-64 chars)' });
  }

  // Check if stream ID already exists
  if (activeStreams.has(streamId)) {
    return res.status(409).json({ error: 'Stream ID already exists' });
  }

  // Check max streams limit
  if (activeStreams.size >= MAX_STREAMS) {
    return res.status(429).json({ error: `Maximum number of streams (${MAX_STREAMS}) reached` });
  }

  // Validate and sanitize SRT parameters
  if (!validateHost(srtHost)) {
    return res.status(400).json({ error: 'Invalid SRT host' });
  }

  if (!validatePort(srtPort)) {
    return res.status(400).json({ error: 'Invalid SRT port (must be between 1024-65535)' });
  }

  const validatedSrtMode = VALID_SRT_MODES.includes(srtMode) ? srtMode : 'caller';

  // Validate test pattern
  const validatedPattern = VALID_TEST_PATTERNS.includes(testPattern) ? testPattern : 'testsrc';

  // Validate resolution
  const validatedResolution = VALID_RESOLUTIONS[resolution] ? resolution : '1280x720';
  const [width, height] = validatedResolution.split('x').map(Number);

  // Validate video codec
  const validatedVideoCodec = VALID_VIDEO_CODECS.includes(videoCodec) ? videoCodec : 'libx264';

  // Validate audio codec
  const validatedAudioCodec = VALID_AUDIO_CODECS.includes(audioCodec) ? audioCodec : 'aac';

  // Validate bitrates
  const validatedVideoBitrate = validateBitrate(videoBitrate) ? videoBitrate : '2000k';
  const validatedAudioBitrate = validateBitrate(audioBitrate) ? audioBitrate : '128k';

  // Build FFmpeg command with validated/sanitized inputs
  const ffmpegArgs = [
    '-re',
    '-f', 'lavfi',
    '-i', `${validatedPattern}=size=${width}x${height}:rate=30`,
    '-f', 'lavfi',
    '-i', 'sine=frequency=1000:sample_rate=48000',
    '-c:v', validatedVideoCodec,
    '-b:v', validatedVideoBitrate,
    '-preset', 'ultrafast',
    '-tune', 'zerolatency',
    '-c:a', validatedAudioCodec,
    '-b:a', validatedAudioBitrate,
    '-f', 'mpegts'
  ];

  // Build SRT URL with validated parameters
  const srtUrl = `srt://${srtHost}:${srtPort}?mode=${validatedSrtMode}`;
  ffmpegArgs.push(srtUrl);

  console.log('Starting FFmpeg:', `ffmpeg ${ffmpegArgs.join(' ')}`);

  const ffmpegProcess = spawn('ffmpeg', ffmpegArgs);

  // Limit error output buffer to prevent memory issues
  let errorOutput = '';
  const MAX_ERROR_OUTPUT = 10000; // 10KB

  ffmpegProcess.stderr.on('data', (data) => {
    const dataStr = data.toString();
    if (errorOutput.length < MAX_ERROR_OUTPUT) {
      errorOutput += dataStr;
    }
    // Only log important messages, not every line
    if (dataStr.includes('error') || dataStr.includes('Error')) {
      console.error(`FFmpeg [${streamId}]:`, dataStr);
    }
  });

  ffmpegProcess.on('close', (code) => {
    console.log(`FFmpeg process [${streamId}] exited with code ${code}`);
    activeStreams.delete(streamId);
  });

  ffmpegProcess.on('error', (err) => {
    console.error(`Failed to start FFmpeg [${streamId}]:`, err.message);
    activeStreams.delete(streamId);
  });

  // Store validated config (not raw user input)
  const validatedConfig = {
    streamId,
    srtHost,
    srtPort,
    srtMode: validatedSrtMode,
    testPattern: validatedPattern,
    resolution: validatedResolution,
    videoCodec: validatedVideoCodec,
    videoBitrate: validatedVideoBitrate,
    audioCodec: validatedAudioCodec,
    audioBitrate: validatedAudioBitrate
  };

  activeStreams.set(streamId, {
    process: ffmpegProcess,
    config: validatedConfig,
    startTime: new Date()
  });

  res.json({
    success: true,
    streamId,
    message: 'Stream started successfully'
  });
});

// Stop a stream
app.post('/api/stream/stop', authenticate, streamLimiter, (req, res) => {
  const { streamId } = req.body;

  if (!streamId) {
    return res.status(400).json({ error: 'Stream ID is required' });
  }

  // Validate streamId
  if (!validateStreamId(streamId)) {
    return res.status(400).json({ error: 'Invalid stream ID' });
  }

  const stream = activeStreams.get(streamId);
  if (!stream) {
    return res.status(404).json({ error: 'Stream not found' });
  }

  try {
    stream.process.kill('SIGTERM');
    activeStreams.delete(streamId);

    res.json({
      success: true,
      message: 'Stream stopped successfully'
    });
  } catch (err) {
    console.error(`Error stopping stream [${streamId}]:`, err.message);
    res.status(500).json({ error: 'Failed to stop stream' });
  }
});

// Get list of active streams
app.get('/api/streams', authenticate, (req, res) => {
  const streams = Array.from(activeStreams.entries()).map(([id, data]) => ({
    streamId: id,
    // Only expose safe config data (no sensitive info)
    config: {
      srtHost: data.config.srtHost,
      srtPort: data.config.srtPort,
      srtMode: data.config.srtMode,
      testPattern: data.config.testPattern,
      resolution: data.config.resolution,
      videoCodec: data.config.videoCodec,
      videoBitrate: data.config.videoBitrate,
      audioCodec: data.config.audioCodec,
      audioBitrate: data.config.audioBitrate
    },
    startTime: data.startTime,
    uptime: Math.floor((Date.now() - data.startTime) / 1000)
  }));

  res.json({
    streams,
    total: streams.length,
    maxStreams: MAX_STREAMS
  });
});

// Get status of a specific stream
app.get('/api/stream/:streamId', authenticate, (req, res) => {
  const { streamId } = req.params;

  // Validate streamId
  if (!validateStreamId(streamId)) {
    return res.status(400).json({ error: 'Invalid stream ID' });
  }

  const stream = activeStreams.get(streamId);

  if (!stream) {
    return res.status(404).json({ error: 'Stream not found' });
  }

  res.json({
    streamId,
    config: stream.config,
    startTime: stream.startTime,
    uptime: Math.floor((Date.now() - stream.startTime) / 1000),
    active: true
  });
});

// Save stream configuration
app.post('/api/config/save', authenticate, async (req, res) => {
  if (!db) {
    return res.status(503).json({
      error: 'Database not configured. Set COUCHDB_URL to enable configuration saving.'
    });
  }

  const {
    name,
    testPattern,
    resolution,
    srtHost,
    srtPort,
    srtMode,
    videoCodec,
    videoBitrate,
    audioCodec,
    audioBitrate
  } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Configuration name is required' });
  }

  // Validate name
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) {
    return res.status(400).json({
      error: 'Invalid configuration name. Use only alphanumeric characters, hyphens, and underscores (1-64 chars)'
    });
  }

  try {
    const configDoc = {
      _id: name,
      type: 'stream_configuration',
      test_pattern: testPattern,
      resolution,
      srt_host: srtHost,
      srt_port: srtPort,
      srt_mode: srtMode,
      video_codec: videoCodec,
      video_bitrate: videoBitrate,
      audio_codec: audioCodec,
      audio_bitrate: audioBitrate,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    // Try to get existing document to update
    try {
      const existing = await db.get(name);
      configDoc._rev = existing._rev;
      configDoc.created_at = existing.created_at;
    } catch (err) {
      // Document doesn't exist, will create new
    }

    const result = await db.insert(configDoc);

    res.json({
      success: true,
      message: 'Configuration saved successfully',
      config: { ...configDoc, _rev: result.rev }
    });
  } catch (error) {
    console.error('Database error:', error.message);
    res.status(500).json({
      error: 'Failed to save configuration',
      message: error.message
    });
  }
});

// Get all saved configurations
app.get('/api/config/list', authenticate, async (req, res) => {
  if (!db) {
    return res.status(503).json({
      error: 'Database not configured'
    });
  }

  try {
    const result = await db.list({ include_docs: true });
    const configurations = result.rows
      .filter(row => row.doc && row.doc.type === 'stream_configuration')
      .map(row => row.doc)
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

    res.json({
      success: true,
      configurations
    });
  } catch (error) {
    console.error('Database error:', error.message);
    res.status(500).json({
      error: 'Failed to fetch configurations',
      message: error.message
    });
  }
});

// Get a specific configuration by name
app.get('/api/config/:name', authenticate, async (req, res) => {
  if (!db) {
    return res.status(503).json({
      error: 'Database not configured'
    });
  }

  const { name } = req.params;

  try {
    const config = await db.get(name);

    if (!config || config.type !== 'stream_configuration') {
      return res.status(404).json({
        error: 'Configuration not found'
      });
    }

    res.json({
      success: true,
      config
    });
  } catch (error) {
    if (error.statusCode === 404) {
      return res.status(404).json({
        error: 'Configuration not found'
      });
    }
    console.error('Database error:', error.message);
    res.status(500).json({
      error: 'Failed to fetch configuration',
      message: error.message
    });
  }
});

// Delete a configuration
app.delete('/api/config/:name', authenticate, async (req, res) => {
  if (!db) {
    return res.status(503).json({
      error: 'Database not configured'
    });
  }

  const { name } = req.params;

  try {
    const config = await db.get(name);
    await db.destroy(name, config._rev);

    res.json({
      success: true,
      message: 'Configuration deleted successfully'
    });
  } catch (error) {
    if (error.statusCode === 404) {
      return res.status(404).json({
        error: 'Configuration not found'
      });
    }
    console.error('Database error:', error.message);
    res.status(500).json({
      error: 'Failed to delete configuration',
      message: error.message
    });
  }
});

// Get codec information using Anthropic API
app.get('/api/codec-info', async (req, res) => {
  if (!anthropic) {
    return res.status(503).json({
      error: 'Codec info service unavailable. ANTHROPIC_API_KEY not configured.'
    });
  }

  const codec = req.query.codec;

  if (!codec) {
    return res.status(400).json({
      error: 'Codec parameter is required'
    });
  }

  try {
    const message = await anthropic.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 1024,
      messages: [{
        role: 'user',
        content: `Provide technical information about the video codec "${codec}". Include: 1) What it is and its purpose, 2) Key features and advantages, 3) Common use cases, 4) Performance characteristics. Keep it concise but informative (4-6 sentences).`
      }]
    });

    const codecInfo = message.content[0].text;

    res.json({
      success: true,
      codec,
      info: codecInfo,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Anthropic API error:', error.message);
    res.status(500).json({
      error: 'Failed to fetch codec information',
      message: error.message
    });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    activeStreams: activeStreams.size,
    weatherServiceEnabled: !!anthropic
  });
});

app.listen(PORT, () => {
  console.log(`SRT Stream Generator running on port ${PORT}`);
  if (anthropic) {
    console.log('Weather service enabled (Anthropic API configured)');
  } else {
    console.log('Weather service disabled (set ANTHROPIC_API_KEY to enable)');
  }
});

// Cleanup on exit
process.on('SIGTERM', () => {
  console.log('Stopping all streams...');
  for (const [streamId, stream] of activeStreams.entries()) {
    stream.process.kill('SIGTERM');
  }
  process.exit(0);
});
