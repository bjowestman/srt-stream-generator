# SRT Stream Generator

FFmpeg-powered MPEG-TS test stream generator with SRT output. Generates synthetic video test patterns and audio tones - no input source needed! Features a web-based UI for managing multiple streams.

## Features

- 🎥 FFmpeg test pattern generation (color bars, SMPTE bars, etc.)
- 📡 SRT output for low-latency streaming (caller/listener modes)
- 🎨 Modern web UI for stream management
- 🐳 Docker support for easy deployment
- ⚙️ Configurable codecs, bitrates, and resolutions
- 🎵 Multiple audio track support (up to 3 tracks)
- 🔊 Various audio generators (sine waves at different frequencies, white/pink/brown noise)
- 🎶 Audio-only streaming mode
- 📊 Real-time stream monitoring
- 📚 Interactive API documentation (Swagger UI)
- ✅ No input source required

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

### Web Interface

1. Open the web interface at `http://localhost:3000`
2. Fill in the stream configuration:
   - **Stream ID**: Unique identifier for your stream
   - **Audio Only**: Check to create an audio-only stream (no video)

   **Video Settings** (if not audio-only):
   - **Test Pattern**: Choose from color bars, SMPTE bars, RGB test source, etc.
   - **Resolution**: Select output resolution (1920x1080, 1280x720, etc.)
   - **Video Codec**: H.264 or H.265
   - **Video Bitrate**: e.g., 2000k, 3000k

   **SRT Settings**:
   - **SRT Host**: Destination IP address (default: 127.0.0.1)
   - **SRT Port**: Destination port (default: 9000)
   - **SRT Mode**: `listener` (default) or `caller`

   **Audio Tracks** (1-3 tracks):
   - **Audio Type**: Sine wave (various frequencies) or noise (white/pink/brown)
   - **Audio Codec**: AAC or MP3
   - **Audio Bitrate**: e.g., 128k, 192k
   - Enable additional audio tracks (Track 2 & 3) as needed

3. Click "Start Stream" to begin streaming
4. Monitor active streams in the "Active Streams" section
5. Click "Stop" to terminate a stream

**Note:** The application automatically generates test video (configurable patterns) and audio (various sine waves and noise types) - no external input source is needed!

### API Documentation

Interactive API documentation is available via Swagger UI at `http://localhost:3000/api-docs`

## API Endpoints

### Start Stream

#### With Video
```bash
POST /api/stream/start
Content-Type: application/json

{
  "streamId": "my-stream",
  "audioOnly": false,
  "testPattern": "testsrc",
  "resolution": "1280x720",
  "srtHost": "127.0.0.1",
  "srtPort": "9000",
  "srtMode": "listener",
  "videoCodec": "libx264",
  "videoBitrate": "2000k",
  "audioTracks": [
    {
      "type": "sine:frequency=1000",
      "codec": "aac",
      "bitrate": "128k"
    }
  ]
}
```

#### Audio Only (Multiple Tracks)
```bash
POST /api/stream/start
Content-Type: application/json

{
  "streamId": "audio-only-stream",
  "audioOnly": true,
  "srtHost": "127.0.0.1",
  "srtPort": "9001",
  "srtMode": "listener",
  "audioTracks": [
    {
      "type": "sine:frequency=440",
      "codec": "aac",
      "bitrate": "128k"
    },
    {
      "type": "sine:frequency=261.63",
      "codec": "aac",
      "bitrate": "128k"
    }
  ]
}
```

**Available Test Patterns:**
- `testsrc` - Color bars with moving gradient
- `testsrc2` - Alternative test source
- `smptebars` - SMPTE color bars
- `rgbtestsrc` - RGB test pattern

**Available Audio Types:**
- `sine:frequency=1000` - 1000 Hz sine wave
- `sine:frequency=440` - 440 Hz sine wave (A4)
- `sine:frequency=261.63` - 261.63 Hz sine wave (C4)
- `sine:frequency=329.63` - 329.63 Hz sine wave (E4)
- `anoisesrc=amplitude=0.1:color=white` - White noise
- `anoisesrc=amplitude=0.1:color=pink` - Pink noise
- `anoisesrc=amplitude=0.1:color=brown` - Brown noise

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

## Examples

### Example 1: Streaming SMPTE Color Bars with Single Audio Track

```bash
curl -X POST http://localhost:3000/api/stream/start \
  -H "Content-Type: application/json" \
  -d '{
    "streamId": "test-pattern",
    "audioOnly": false,
    "testPattern": "smptebars",
    "resolution": "1920x1080",
    "srtHost": "127.0.0.1",
    "srtPort": "9000",
    "srtMode": "listener",
    "videoCodec": "libx264",
    "videoBitrate": "3000k",
    "audioTracks": [
      {
        "type": "sine:frequency=1000",
        "codec": "aac",
        "bitrate": "128k"
      }
    ]
  }'
```

### Example 2: Audio-Only Stream with Multiple Tracks

```bash
curl -X POST http://localhost:3000/api/stream/start \
  -H "Content-Type: application/json" \
  -d '{
    "streamId": "multi-audio",
    "audioOnly": true,
    "srtHost": "127.0.0.1",
    "srtPort": "9001",
    "srtMode": "listener",
    "audioTracks": [
      {
        "type": "sine:frequency=440",
        "codec": "aac",
        "bitrate": "192k"
      },
      {
        "type": "sine:frequency=261.63",
        "codec": "aac",
        "bitrate": "192k"
      },
      {
        "type": "anoisesrc=amplitude=0.1:color=white",
        "codec": "aac",
        "bitrate": "128k"
      }
    ]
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

