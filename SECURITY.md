# Security Features

This document outlines the security features implemented in the SRT Stream Generator.

## Implemented Security Measures

### 1. Input Validation & Sanitization
- **Stream ID**: Alphanumeric characters, hyphens, and underscores only (1-64 chars)
- **SRT Host**: Validates IP addresses, localhost, and hostnames
- **SRT Port**: Must be between 1024-65535
- **Bitrates**: Validated format (e.g., "2000k", "128k")
- **Resolution**: Whitelist-based validation
- **Codecs**: Whitelist-based validation (H.264, H.265, AAC, MP3)
- **Test Patterns**: Whitelist-based validation

### 2. Command Injection Prevention
- All user inputs are validated against strict whitelists
- No user input is directly interpolated into shell commands
- FFmpeg arguments are built using validated/sanitized values only
- Special characters and shell metacharacters are rejected

### 3. Rate Limiting
- **API Endpoints**: 30 requests per minute
- **Stream Operations**: 10 requests per minute (start/stop)
- Prevents brute force and DoS attacks

### 4. Authentication (Optional)
Set `API_KEY` environment variable to enable authentication:
```bash
export API_KEY=your-secret-key-here
```

Clients must include the API key in requests:
- Header: `X-API-Key: your-secret-key-here`
- Query: `?apiKey=your-secret-key-here`

### 5. Resource Limits
- **Max Streams**: Configurable limit (default: 10)
  ```bash
  export MAX_STREAMS=20
  ```
- **Request Size**: Limited to 10KB
- **Error Output Buffer**: Limited to 10KB per stream
- Prevents memory exhaustion attacks

### 6. CORS Configuration
Configure allowed origins:
```bash
export CORS_ORIGIN=https://yourdomain.com
```

Default: `*` (allow all - not recommended for production)

### 7. Secure Error Handling
- Generic error messages to prevent information disclosure
- Detailed errors only logged server-side
- FFmpeg stderr only logged for actual errors
- No stack traces exposed to clients

### 8. Process Management
- Proper cleanup on shutdown (SIGTERM handler)
- Streams automatically removed from memory on exit
- Error handling for process failures

## Configuration

### Environment Variables

```bash
# Server
PORT=3000

# Security
API_KEY=your-secret-api-key-here
CORS_ORIGIN=https://yourdomain.com

# Resource Limits
MAX_STREAMS=10
```

## Production Deployment Checklist

- [ ] Set `API_KEY` environment variable
- [ ] Configure `CORS_ORIGIN` to your domain
- [ ] Set appropriate `MAX_STREAMS` limit
- [ ] Run behind reverse proxy (nginx/Apache)
- [ ] Enable HTTPS/TLS
- [ ] Configure firewall rules
- [ ] Set up monitoring and alerting
- [ ] Regular security updates
- [ ] Use non-root user in Docker
- [ ] Implement network segmentation

## Security Best Practices

### 1. Use HTTPS
Always use HTTPS in production. Configure your reverse proxy:
```nginx
server {
    listen 443 ssl http2;
    server_name yourdomain.com;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### 2. Network Isolation
- Run in isolated network/VLAN
- Restrict SRT port access with firewall rules
- Only expose necessary ports

### 3. Monitoring
Monitor for suspicious activity:
- High rate of failed authentication attempts
- Unusual stream creation patterns
- Resource exhaustion
- Failed FFmpeg processes

### 4. Regular Updates
- Keep Node.js updated
- Update npm dependencies regularly
- Update FFmpeg to latest stable version
- Apply OS security patches

## Reporting Security Issues

If you discover a security vulnerability, please email security@example.com instead of using the issue tracker.

## Disclaimer

This application is designed for controlled environments. Additional security measures may be required for public-facing deployments.
