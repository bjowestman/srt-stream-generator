const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'SRT Stream Generator API',
      version: '1.0.0',
      description: 'FFmpeg-powered MPEG-TS streaming over SRT with multiple audio track support',
      contact: {
        name: 'API Support',
      },
    },
    servers: [
      {
        url: 'http://localhost:3000',
        description: 'Development server',
      },
    ],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'x-api-key',
          description: 'API key for authentication (optional, only required if API_KEY env var is set)',
        },
      },
      schemas: {
        AudioTrack: {
          type: 'object',
          required: ['type', 'codec', 'bitrate'],
          properties: {
            type: {
              type: 'string',
              enum: [
                'sine:frequency=1000',
                'sine:frequency=440',
                'sine:frequency=261.63',
                'sine:frequency=329.63',
                'anoisesrc=amplitude=0.1:color=white',
                'anoisesrc=amplitude=0.1:color=pink',
                'anoisesrc=amplitude=0.1:color=brown',
              ],
              description: 'Audio source type',
            },
            codec: {
              type: 'string',
              enum: ['aac', 'mp3'],
              description: 'Audio codec',
            },
            bitrate: {
              type: 'string',
              pattern: '^\\d+[kKmM]$',
              example: '128k',
              description: 'Audio bitrate (e.g., 128k, 256k)',
            },
          },
        },
        StreamConfig: {
          type: 'object',
          required: ['streamId', 'srtHost', 'srtPort', 'audioTracks'],
          properties: {
            streamId: {
              type: 'string',
              pattern: '^[a-zA-Z0-9_-]{1,64}$',
              description: 'Unique stream identifier (alphanumeric, hyphens, underscores only)',
              example: 'my-stream-1',
            },
            testPattern: {
              type: 'string',
              enum: ['testsrc', 'testsrc2', 'smptebars', 'rgbtestsrc'],
              default: 'testsrc',
              description: 'Video test pattern',
            },
            resolution: {
              type: 'string',
              enum: ['3840x2160', '1920x1080', '1280x720', '854x480', '640x360'],
              default: '1280x720',
              description: 'Video resolution',
            },
            srtHost: {
              type: 'string',
              example: '127.0.0.1',
              description: 'SRT destination host',
            },
            srtPort: {
              type: 'integer',
              minimum: 1024,
              maximum: 65535,
              example: 9000,
              description: 'SRT destination port',
            },
            srtMode: {
              type: 'string',
              enum: ['caller', 'listener'],
              default: 'listener',
              description: 'SRT connection mode',
            },
            videoCodec: {
              type: 'string',
              enum: ['libx264', 'libx265'],
              default: 'libx264',
              description: 'Video codec',
            },
            videoBitrate: {
              type: 'string',
              pattern: '^\\d+[kKmM]$',
              example: '2000k',
              default: '2000k',
              description: 'Video bitrate',
            },
            audioTracks: {
              type: 'array',
              minItems: 1,
              maxItems: 3,
              items: {
                $ref: '#/components/schemas/AudioTrack',
              },
              description: 'Audio tracks configuration (1-3 tracks)',
            },
          },
        },
        StreamInfo: {
          type: 'object',
          properties: {
            streamId: {
              type: 'string',
              description: 'Stream identifier',
            },
            config: {
              type: 'object',
              properties: {
                srtHost: { type: 'string' },
                srtPort: { type: 'integer' },
                srtMode: { type: 'string' },
                testPattern: { type: 'string' },
                resolution: { type: 'string' },
                videoCodec: { type: 'string' },
                videoBitrate: { type: 'string' },
                audioTracks: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/AudioTrack' },
                },
              },
            },
            startTime: {
              type: 'string',
              format: 'date-time',
              description: 'Stream start time',
            },
            uptime: {
              type: 'integer',
              description: 'Stream uptime in seconds',
            },
          },
        },
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'string',
              description: 'Error message',
            },
          },
        },
        Success: {
          type: 'object',
          properties: {
            success: {
              type: 'boolean',
              description: 'Operation success status',
            },
            message: {
              type: 'string',
              description: 'Success message',
            },
          },
        },
      },
    },
    security: [
      {
        ApiKeyAuth: [],
      },
    ],
  },
  apis: ['./src/server.js'], // Path to the API routes
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
