# SRT Stream Generator

FFmpeg-powered MPEG-TS test stream generator with SRT output. Generates synthetic video test patterns and audio tones - no input source needed! Features a web-based UI for managing multiple streams.

## Features

- 🎥 FFmpeg test pattern generation (color bars, SMPTE bars, etc.)
- 📡 SRT output for low-latency streaming
- 🎨 Modern web UI for stream management
- 🐳 Docker support for easy deployment
- ⚙️ Configurable codecs, bitrates, and resolutions
- 🎵 Synthetic audio tone generation (1kHz sine wave)
- 📊 Real-time stream monitoring
- ✅ No input source required
- ℹ️ Video codec information powered by Anthropic Claude API
- 💾 Save and load stream configurations (PostgreSQL database)

## Requirements

- Node.js 18+ (or Docker)
- FFmpeg with SRT support

## Installation

### Local Development

1. Install dependencies:
```bash
npm install
```

2. Make sure FFmpeg is installed:
```bash
ffmpeg -version
```

3. Start the server:
```bash
npm start
```

The application will be available at `http://localhost:3000`

### Docker

1. Build the Docker image:
```bash
docker build -t srt-stream-generator .
```

2. Run the container:
```bash
docker run -p 3000:3000 srt-stream-generator
```

Or with custom port:
```bash
docker run -p 8080:3000 -e PORT=3000 srt-stream-generator
```

## Usage

1. Open the web interface at `http://localhost:3000`
2. Fill in the stream configuration:
   - **Stream ID**: Unique identifier for your stream
   - **Test Pattern**: Choose from color bars, SMPTE bars, RGB test source, etc.
   - **Resolution**: Select output resolution (1920x1080, 1280x720, etc.)
   - **SRT Host**: Destination IP address (default: 127.0.0.1)
   - **SRT Port**: Destination port (default: 9000)
   - **SRT Mode**: `caller` (default) or `listener`
   - **Video/Audio Settings**: Configure codecs and bitrates

3. Click "Start Stream" to begin streaming
4. Monitor active streams in the "Active Streams" section
5. Click "Stop" to terminate a stream

**Note:** The application automatically generates test video (configurable patterns) and audio (1kHz sine wave) - no external input source is needed!

## API Endpoints

### Start Stream
```bash
POST /api/stream/start
Content-Type: application/json

{
  "streamId": "my-stream",
  "testPattern": "testsrc",
  "resolution": "1280x720",
  "srtHost": "127.0.0.1",
  "srtPort": "9000",
  "srtMode": "caller",
  "videoCodec": "libx264",
  "videoBitrate": "2000k",
  "audioCodec": "aac",
  "audioBitrate": "128k"
}
```

**Available Test Patterns:**
- `testsrc` - Color bars with moving gradient
- `testsrc2` - Alternative test source
- `smptebars` - SMPTE color bars
- `rgbtestsrc` - RGB test pattern

### Stop Stream
```bash
POST /api/stream/stop
Content-Type: application/json

{
  "streamId": "my-stream"
}
```

### List Active Streams
```bash
GET /api/streams
```

### Get Stream Status
```bash
GET /api/stream/:streamId
```

### Health Check
```bash
GET /health
```

## Configuration

Environment variables:
- `PORT`: Server port (default: 3000)
- `API_KEY`: Optional API key for authentication
- `ANTHROPIC_API_KEY`: Anthropic API key for codec info feature
- `COUCHDB_URL`: CouchDB connection URL for saving configurations
- `CORS_ORIGIN`: Allowed CORS origin (default: `*`)
- `MAX_STREAMS`: Maximum concurrent streams (default: 10)

### Security

For production deployment, enable authentication:
```bash
export API_KEY=your-secret-key-here
```

Then include the API key in requests:
```bash
curl -H "X-API-Key: your-secret-key-here" http://localhost:3000/api/streams
```

See [SECURITY.md](SECURITY.md) for complete security documentation.

### Codec Information Feature

The application includes a codec information feature powered by Anthropic's Claude API. To enable it:

```bash
export ANTHROPIC_API_KEY=your-anthropic-api-key
```

Click the "ℹ️ Info" button next to the Video Codec dropdown to get detailed information about the selected codec. You can also query codec info via API:

```bash
curl "http://localhost:3000/api/codec-info?codec=libx264"
```

Response:
```json
{
  "success": true,
  "codec": "libx264",
  "info": "Technical information about the codec...",
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

### Configuration Database

The application supports saving and loading stream configurations to a CouchDB database. Set up the database:

```bash
export COUCHDB_URL="http://admin:password@localhost:5984"
```

**Features:**
- **Save configurations**: Click "💾 Save Config" to save current settings
- **Load configurations**: Click "📂 Load Config" to view and load saved settings
- **Delete configurations**: Remove unwanted configurations
- Configurations are stored with timestamps and can be updated
- The database `stream_configurations` is automatically created on first use

**API Endpoints:**
```bash
# Save configuration
POST /api/config/save
{
  "name": "my-config",
  "testPattern": "smptebars",
  "resolution": "1920x1080",
  ...
}

# List all configurations
GET /api/config/list

# Get specific configuration
GET /api/config/:name

# Delete configuration
DELETE /api/config/:name
```

## Example: Streaming SMPTE Color Bars

```bash
curl -X POST http://localhost:3000/api/stream/start \
  -H "Content-Type: application/json" \
  -d '{
    "streamId": "test-pattern",
    "testPattern": "smptebars",
    "resolution": "1920x1080",
    "srtHost": "127.0.0.1",
    "srtPort": "9000",
    "srtMode": "caller",
    "videoCodec": "libx264",
    "videoBitrate": "3000k",
    "audioCodec": "aac",
    "audioBitrate": "128k"
  }'
```

## Receiving Streams

To receive and play the SRT stream, you can use:

### FFplay
```bash
ffplay srt://127.0.0.1:9000?mode=listener
```

### VLC
1. Open Network Stream
2. Enter: `srt://127.0.0.1:9000?mode=listener`

### OBS Studio
1. Add Media Source
2. Uncheck "Local File"
3. Input: `srt://127.0.0.1:9000?mode=listener`

## Troubleshooting

**FFmpeg not found:**
- Ensure FFmpeg is installed and available in PATH
- For Docker, FFmpeg is included in the image

**SRT connection fails:**
- Check firewall settings
- Verify SRT mode (caller/listener) matches on both ends
- Ensure the SRT port is not in use

**Stream quality issues:**
- Adjust video/audio bitrates
- Try different codecs
- Check network bandwidth

## License

MIT

## Author

Created with Claude Code
