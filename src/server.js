const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { spawn } = require('child_process');
const path = require('path');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./swagger');

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_STREAMS = parseInt(process.env.MAX_STREAMS || '10');
const API_KEY = process.env.API_KEY || null;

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
const VALID_AUDIO_TYPES = [
  'sine:frequency=1000',
  'sine:frequency=440',
  'sine:frequency=261.63',
  'sine:frequency=329.63',
  'anoisesrc=amplitude=0.1:color=white',
  'anoisesrc=amplitude=0.1:color=pink',
  'anoisesrc=amplitude=0.1:color=brown'
];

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

// Swagger documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: 'SRT Stream Generator API Docs'
}));

/**
 * @openapi
 * /api/stream/start:
 *   post:
 *     summary: Start a new SRT stream
 *     description: Creates and starts a new FFmpeg SRT stream with the specified configuration
 *     tags:
 *       - Streams
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/StreamConfig'
 *     responses:
 *       200:
 *         description: Stream started successfully
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/Success'
 *                 - type: object
 *                   properties:
 *                     streamId:
 *                       type: string
 *                       description: The created stream ID
 *       400:
 *         description: Invalid request parameters
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       409:
 *         description: Stream ID already exists
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       429:
 *         description: Maximum number of streams reached or rate limit exceeded
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
// Start a new SRT stream
app.post('/api/stream/start', authenticate, streamLimiter, (req, res) => {
  const {
    streamId,
    srtHost,
    srtPort,
    srtMode,
    videoBitrate,
    videoCodec,
    resolution,
    testPattern,
    audioTracks,
    audioOnly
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

  // Validate video parameters only if not audio-only
  let validatedPattern, validatedResolution, width, height, validatedVideoCodec, validatedVideoBitrate;

  if (!audioOnly) {
    validatedPattern = VALID_TEST_PATTERNS.includes(testPattern) ? testPattern : 'testsrc';
    validatedResolution = VALID_RESOLUTIONS[resolution] ? resolution : '1280x720';
    [width, height] = validatedResolution.split('x').map(Number);
    validatedVideoCodec = VALID_VIDEO_CODECS.includes(videoCodec) ? videoCodec : 'libx264';
    validatedVideoBitrate = validateBitrate(videoBitrate) ? videoBitrate : '2000k';
  }

  // Validate audio tracks (must have at least 1, max 3)
  if (!Array.isArray(audioTracks) || audioTracks.length < 1 || audioTracks.length > 3) {
    return res.status(400).json({ error: 'Must provide between 1 and 3 audio tracks' });
  }

  const validatedAudioTracks = audioTracks.map((track, index) => {
    const validatedType = VALID_AUDIO_TYPES.includes(track.type) ? track.type : 'sine:frequency=1000';
    const validatedCodec = VALID_AUDIO_CODECS.includes(track.codec) ? track.codec : 'aac';
    const validatedBitrate = validateBitrate(track.bitrate) ? track.bitrate : '128k';

    return {
      type: validatedType,
      codec: validatedCodec,
      bitrate: validatedBitrate
    };
  });

  // Build FFmpeg command with validated/sanitized inputs
  const ffmpegArgs = ['-re'];

  // Add video input only if not audio-only
  if (!audioOnly) {
    ffmpegArgs.push(
      '-f', 'lavfi',
      '-i', `${validatedPattern}=size=${width}x${height}:rate=30`
    );
  }

  // Add audio inputs
  validatedAudioTracks.forEach(track => {
    ffmpegArgs.push('-f', 'lavfi');

    // Determine the audio source based on type
    // For sine waves, extract frequency and build proper filter
    if (track.type.startsWith('sine:')) {
      const freqMatch = track.type.match(/frequency=([0-9.]+)/);
      const frequency = freqMatch ? freqMatch[1] : '1000';
      ffmpegArgs.push('-i', `sine=frequency=${frequency}:sample_rate=48000`);
    } else if (track.type.startsWith('anoisesrc')) {
      // For noise, extract color type
      const colorMatch = track.type.match(/color=(\w+)/);
      const color = colorMatch ? colorMatch[1] : 'white';
      ffmpegArgs.push('-i', `anoisesrc=color=${color}:sample_rate=48000:amplitude=0.1`);
    }
  });

  // Add video encoding options only if not audio-only
  if (!audioOnly) {
    ffmpegArgs.push(
      '-c:v', validatedVideoCodec,
      '-b:v', validatedVideoBitrate,
      '-preset', 'ultrafast',
      '-tune', 'zerolatency'
    );
  }

  // Add audio encoding options for each track
  validatedAudioTracks.forEach((track, index) => {
    ffmpegArgs.push(
      `-c:a:${index}`, track.codec,
      `-b:a:${index}`, track.bitrate
    );
  });

  ffmpegArgs.push('-f', 'mpegts');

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
    audioOnly: !!audioOnly,
    audioTracks: validatedAudioTracks
  };

  // Only add video config if not audio-only
  if (!audioOnly) {
    validatedConfig.testPattern = validatedPattern;
    validatedConfig.resolution = validatedResolution;
    validatedConfig.videoCodec = validatedVideoCodec;
    validatedConfig.videoBitrate = validatedVideoBitrate;
  }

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

/**
 * @openapi
 * /api/stream/stop:
 *   post:
 *     summary: Stop an active stream
 *     description: Stops and removes an active SRT stream
 *     tags:
 *       - Streams
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - streamId
 *             properties:
 *               streamId:
 *                 type: string
 *                 description: The stream ID to stop
 *     responses:
 *       200:
 *         description: Stream stopped successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Success'
 *       400:
 *         description: Invalid stream ID
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Stream not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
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

/**
 * @openapi
 * /api/streams:
 *   get:
 *     summary: Get all active streams
 *     description: Returns a list of all currently active SRT streams
 *     tags:
 *       - Streams
 *     responses:
 *       200:
 *         description: List of active streams
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 streams:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/StreamInfo'
 *                 total:
 *                   type: integer
 *                   description: Total number of active streams
 *                 maxStreams:
 *                   type: integer
 *                   description: Maximum allowed streams
 */
// Get list of active streams
app.get('/api/streams', authenticate, (req, res) => {
  const streams = Array.from(activeStreams.entries()).map(([id, data]) => {
    const config = {
      srtHost: data.config.srtHost,
      srtPort: data.config.srtPort,
      srtMode: data.config.srtMode,
      audioOnly: data.config.audioOnly,
      audioTracks: data.config.audioTracks
    };

    // Only include video config if not audio-only
    if (!data.config.audioOnly) {
      config.testPattern = data.config.testPattern;
      config.resolution = data.config.resolution;
      config.videoCodec = data.config.videoCodec;
      config.videoBitrate = data.config.videoBitrate;
    }

    return {
      streamId: id,
      config,
      startTime: data.startTime,
      uptime: Math.floor((Date.now() - data.startTime) / 1000)
    };
  });

  res.json({
    streams,
    total: streams.length,
    maxStreams: MAX_STREAMS
  });
});

/**
 * @openapi
 * /api/stream/{streamId}:
 *   get:
 *     summary: Get specific stream status
 *     description: Returns detailed information about a specific active stream
 *     tags:
 *       - Streams
 *     parameters:
 *       - in: path
 *         name: streamId
 *         required: true
 *         schema:
 *           type: string
 *         description: The stream ID
 *     responses:
 *       200:
 *         description: Stream information
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/StreamInfo'
 *                 - type: object
 *                   properties:
 *                     active:
 *                       type: boolean
 *                       description: Whether the stream is active
 *       400:
 *         description: Invalid stream ID
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Stream not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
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

/**
 * @openapi
 * /health:
 *   get:
 *     summary: Health check endpoint
 *     description: Returns the health status of the service
 *     tags:
 *       - Health
 *     responses:
 *       200:
 *         description: Service is healthy
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: ok
 *                 activeStreams:
 *                   type: integer
 *                   description: Number of currently active streams
 */
// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    activeStreams: activeStreams.size
  });
});

app.listen(PORT, () => {
  console.log(`SRT Stream Generator running on port ${PORT}`);
});

// Cleanup on exit
process.on('SIGTERM', () => {
  console.log('Stopping all streams...');
  for (const [streamId, stream] of activeStreams.entries()) {
    stream.process.kill('SIGTERM');
  }
  process.exit(0);
});
