# Chat3D Docker

AI-assisted parametric 3D modeling using build123d. Describe what you want to create, adjust parameters with sliders, and export your model.

## Quick Start

```bash
# Copy environment file and add your OpenAI API key
cp .env.example .env

# Build and run
docker-compose up --build
```

Access the app at http://localhost:3000

Default admin credentials (change in production):
- Email: `admin@localhost`
- Password: `changeme`

## Development

```bash
# Run with hot reload
docker-compose -f docker-compose.dev.yml up --build
```

## Architecture

| Service | Port | Description |
|---------|------|-------------|
| web | 3000 | React frontend |
| api | 3001 | Express REST API |
| postgres | 5432 | PostgreSQL database |
| build123d | 30222 | Python CAD rendering service |

## Environment Variables

See `.env.example` for all required variables:
- `OPENAI_API_KEY` - Required for model generation
- `JWT_SECRET` - Secret for signing tokens (min 32 chars)
- `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` - First admin account

## License

MIT
