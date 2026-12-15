# DocSahayak Backend API

A lightweight, security-focused Node.js backend API for the DocSahayak Android application - a document preparation utility for students, job applicants, and form completion.

## 🎯 Overview

DocSahayak is an **offline-first** document preparation application. The API supports optional Word conversions after user confirmation and provides these services.

- Application health monitoring
- Remote configuration management
- User feedback collection
- Premium purchase verification via Google Play Billing

Photo and local PDF tools run on the device. See [the launch guide](LAUNCH.md) for deployment and billing setup.

## 📋 Table of Contents

- [Features](#features)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Configuration](#configuration)
- [Running the Application](#running-the-application)
- [API Documentation](#api-documentation)
- [Testing](#testing)
- [Deployment](#deployment)
- [Google Play Billing Setup](#google-play-billing-setup)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [License](#license)

## ✨ Features

### Implemented (Phase 3)
- ✅ Health check endpoint with database status
- ✅ Security middleware (Helmet, CORS, Rate Limiting)
- ✅ Structured logging with Pino
- ✅ Environment variable validation with Zod
- ✅ Centralized error handling
- ✅ Standardized API responses
- ✅ Graceful shutdown handling

### Upcoming (Phases 4-8)
- ⏳ Remote application configuration
- ⏳ Feedback submission system
- ⏳ Google Play purchase verification
- ⏳ Comprehensive test suite
- ⏳ Complete API documentation

## 🔧 Prerequisites

- **Node.js** v20.0.0 or higher (LTS recommended)
- **npm** v10.0.0 or higher
- **MongoDB Atlas** account (free tier sufficient)
- **Google Play Console** access (for premium verification)

## 📦 Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd docsahayak-backend
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Set up MongoDB Atlas**
   - Create a free cluster at [MongoDB Atlas](https://cloud.mongodb.com)
   - Get your connection string
   - Add it to `.env` as `MONGODB_URI`

## ⚙️ Configuration

### Environment Variables

Create a `.env` file in the project root. See `.env.example` for all available options.

#### Required Variables

```bash
NODE_ENV=development           # development, production, or test
PORT=3000                      # Server port
```

#### Database Configuration

```bash
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/docsahayak
```

Leave empty to run without database (health endpoint will still work).

#### Security Configuration

```bash
CORS_ORIGINS=http://localhost:3000,http://localhost:8081
API_RATE_LIMIT_MAX=100
API_RATE_LIMIT_WINDOW_MS=60000
```

#### Google Play Billing (Optional for MVP)

```bash
GOOGLE_PLAY_PACKAGE_NAME=com.souvikde.docsahayak
GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL=your-service@project.iam.gserviceaccount.com
GOOGLE_PLAY_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
```

See [Google Play Billing Setup](#google-play-billing-setup) for details.

#### Feature Flags

```bash
FEEDBACK_ENABLED=true
PREMIUM_VERIFICATION_ENABLED=true
MAINTENANCE_MODE=false
```

## 🚀 Running the Application

### Development Mode

```bash
npm run dev
```

Uses Node.js `--watch` flag for auto-reload on file changes.

### Production Mode

```bash
npm start
```

### Testing Mode

```bash
npm test
```

## 📖 API Documentation

### Base URL

```
http://localhost:3000/api/v1
```

### Current Endpoints

#### 1. Health Check

**GET** `/health`

Check API health and database status.

**Response:**
```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "operational",
    "application": "DocSahayak API",
    "version": "1.0.0",
    "timestamp": "2026-11-10T10:30:00.000Z",
    "database": "not_configured",
    "environment": "development"
  }
}
```

**Database Status Values:**
- `connected` - Database is connected and healthy
- `not_configured` - No MongoDB URI provided
- `connecting` - Connection in progress
- `error` - Connection failed
- `disconnected` - Not connected

### Upcoming Endpoints

- `GET /config` - Application configuration
- `POST /feedback` - Submit user feedback
- `POST /premium/verify` - Verify Google Play purchase

See [API_CONTRACT.md](./API_CONTRACT.md) for complete API documentation.

## 🧪 Testing

### Run All Tests

```bash
npm test
```

### Run Tests with Coverage

```bash
npm run test:coverage
```

### Run Tests in Watch Mode

```bash
npm run test:watch
```

### Coverage Goals

- Statements: > 80%
- Branches: > 75%
- Functions: > 80%
- Lines: > 80%

## 🌐 Deployment

### Recommended Platforms

1. **Render.com** (Easiest)
   - Free tier available
   - Auto-deploys from Git
   - Built-in environment variables
   - [Deploy to Render](https://render.com)

2. **Railway.app**
   - Simple setup
   - Good free tier
   - [Deploy to Railway](https://railway.app)

3. **Fly.io**
   - Global edge deployment
   - Free tier available
   - [Deploy to Fly.io](https://fly.io)

### Deployment Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Configure MongoDB Atlas connection string
- [ ] Set up CORS origins for production domain
- [ ] Configure Google Play credentials (if using premium features)
- [ ] Set appropriate rate limits
- [ ] Enable HTTPS (platforms handle this automatically)
- [ ] Configure logging level (`LOG_LEVEL=info` or `warn`)
- [ ] Set up monitoring/alerts

### Environment Variables for Production

```bash
NODE_ENV=production
PORT=3000
MONGODB_URI=<your-mongodb-atlas-uri>
CORS_ORIGINS=https://docsahayak-78d8a.web.app
LOG_LEVEL=info
```

## 🔐 Google Play Billing Setup

To enable premium purchase verification, you need to set up a service account in Google Play Console.

### Step 1: Create Service Account

1. Go to [Google Play Console](https://play.google.com/console)
2. Navigate to **API access**
3. Click **Create new service account**
4. Follow the link to Google Cloud Console
5. Create a new service account with these details:
   - Name: `docsahayak-billing-verifier`
   - Role: **Service Account User**
6. Create and download the JSON key file

### Step 2: Grant Permissions

1. Return to Google Play Console > API access
2. Find your new service account
3. Grant permissions:
   - ✅ View financial data
   - ✅ View app information and download bulk reports

### Step 3: Configure Environment Variables

Extract from the downloaded JSON file:

```json
{
  "client_email": "your-service@project.iam.gserviceaccount.com",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
}
```

Add to `.env`:

```bash
GOOGLE_PLAY_PACKAGE_NAME=com.souvikde.docsahayak
GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL=your-service@project.iam.gserviceaccount.com
GOOGLE_PLAY_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

**Important:** Never commit the `.env` file or service account JSON to version control!

### Testing Without Credentials

The premium verification module is designed to work with mocked responses during development and testing. Real Google Play API calls require production credentials.

## 🔒 Security

### Built-in Security Features

1. **Helmet.js** - Security headers
   - Content Security Policy
   - HSTS (HTTP Strict Transport Security)
   - X-Content-Type-Options
   - X-Frame-Options
   - And more...

2. **CORS** - Cross-Origin Resource Sharing
   - Explicit origin allowlist
   - Credentials support
   - Configurable methods and headers

3. **Rate Limiting** - Prevent abuse
   - General API: 100 req/min per IP
   - Feedback: 5 req/hour per IP
   - Premium verification: 10 req/min per IP

4. **Input Validation** - Zod schema validation
   - All POST/PUT requests validated
   - Request size limits (10KB default)
   - Content-Type validation

5. **Secure Logging** - Pino with redaction
   - No passwords or tokens logged
   - Structured JSON logs
   - Request ID tracking

### Security Best Practices

- ✅ Never expose database connection strings
- ✅ Never expose Google service account credentials
- ✅ Use HTTPS in production (handled by hosting platform)
- ✅ Rotate credentials regularly
- ✅ Monitor error rates and suspicious activity
- ✅ Keep dependencies updated (`npm audit`)
- ✅ Review logs regularly
- ✅ Implement proper CORS configuration

### What We Don't Store

This backend deliberately does NOT collect or store:

- ❌ User photos
- ❌ Signatures
- ❌ PDFs or documents
- ❌ Original purchase tokens (only hashed references)
- ❌ Email addresses (unless provided in feedback)
- ❌ Unnecessary device identifiers
- ❌ IP addresses (beyond rate limiting cache)

## 🐛 Troubleshooting

### Server won't start

**Error:** `Port 3000 is already in use`

**Solution:** Change the port in `.env`:
```bash
PORT=3001
```

### Database connection fails

**Error:** `MongoDB connection failed`

**Solution:**
1. Check your `MONGODB_URI` is correct
2. Ensure your IP is whitelisted in MongoDB Atlas
3. Verify database credentials
4. Check network connectivity

The server will still start without database connection. Health endpoint will show `database: "not_configured"` or `database: "error"`.

### Environment variable validation fails

**Error:** `Environment variable validation failed`

**Solution:**
1. Copy `.env.example` to `.env`
2. Fill in required variables
3. Check for typos in variable names
4. Ensure URLs are properly formatted

### Rate limiting is too strict

**Solution:** Adjust rate limits in `.env`:
```bash
API_RATE_LIMIT_MAX=200
FEEDBACK_RATE_LIMIT_MAX=10
```

### CORS errors

**Error:** `Not allowed by CORS`

**Solution:** Add your origin to `CORS_ORIGINS`:
```bash
CORS_ORIGINS=http://localhost:3000,http://localhost:8081,https://yourapp.com
```

## 📁 Project Structure

```
backend/
├── src/
│   ├── config/          # Configuration modules
│   │   ├── environment.js   # Environment validation
│   │   ├── logger.js        # Pino logger setup
│   │   ├── database.js      # MongoDB connection
│   │   └── appConfig.js     # App configuration
│   │
│   ├── controllers/     # Request handlers
│   │   └── healthController.js
│   │
│   ├── middleware/      # Express middleware
│   │   ├── security.js      # Helmet, CORS, rate limiting
│   │   ├── errorHandler.js  # Centralized errors
│   │   ├── requestValidator.js # Zod validation
│   │   └── notFound.js      # 404 handler
│   │
│   ├── routes/          # Route definitions
│   │   ├── index.js         # Route aggregator
│   │   └── healthRoutes.js
│   │
│   ├── utils/           # Utility functions
│   │   ├── constants.js     # App constants
│   │   ├── responseFormatter.js
│   │   └── errorTypes.js    # Custom errors
│   │
│   ├── app.js           # Express app setup
│   └── server.js        # Server entry point
│
├── tests/               # Test suite
│   ├── integration/     # Integration tests
│   ├── unit/            # Unit tests
│   └── setup.js         # Test configuration
│
├── .env.example         # Example environment variables
├── .gitignore           # Git ignore rules
├── package.json         # Dependencies and scripts
├── jest.config.js       # Jest configuration
├── README.md            # This file
├── API_CONTRACT.md      # API documentation
└── ARCHITECTURE.md      # System architecture
```

## 🤝 Frontend Integration

This backend is designed to work with a React Native/Expo Android frontend.

### Key Integration Points

1. **Offline-First Philosophy**
   - Frontend handles all document processing
   - Backend provides configuration and verification only
   - App works fully offline except for premium features

2. **API Versioning**
   - All endpoints under `/api/v1`
   - Version changes will be backward compatible

3. **Error Handling**
   - Standardized error responses
   - HTTP status codes follow REST conventions
   - Error codes for programmatic handling

4. **Rate Limiting**
   - Frontend should implement retry logic with exponential backoff
   - Rate limit headers included in responses

### Example Frontend Integration

```javascript
// Fetch app configuration
const response = await fetch('https://api.example.com/api/v1/config');
const config = await response.json();

if (config.success) {
  // Update app configuration
  updateAppConfig(config.data);
}

// Check if update required
if (config.data.version.updateRequired) {
  // Show update prompt
  showUpdateDialog(config.data.version.latest);
}
```

## 📊 Monitoring

### Health Check Endpoint

Use `/api/v1/health` for:
- Uptime monitoring (e.g., UptimeRobot, Pingdom)
- Load balancer health checks
- CI/CD deployment verification

### Logging

Structured JSON logs include:
- Request ID for tracing
- HTTP method and URL
- Response status code
- Response time
- Error details (when applicable)

### Metrics to Monitor

- Request rate per endpoint
- Response time (p50, p95, p99)
- Error rate by status code
- Database connection status
- Memory usage
- CPU usage

## 🎓 Development Workflow

1. **Create feature branch**
   ```bash
   git checkout -b feature/new-endpoint
   ```

2. **Implement feature**
   - Write code
   - Add validation
   - Handle errors

3. **Write tests**
   ```bash
   npm test
   ```

4. **Check coverage**
   ```bash
   npm run test:coverage
   ```

5. **Commit and push**
   ```bash
   git add .
   git commit -m "Add new endpoint"
   git push origin feature/new-endpoint
   ```

6. **Create pull request**
   - Review changes
   - Ensure CI passes
   - Merge to main

## 📝 License

This project is private and proprietary. All rights reserved.

## 👥 Support

For issues, questions, or contributions, please contact the development team.

---

**Built with ❤️ for DocSahayak**

*Current Version: 1.0.0*  
*Last Updated: 2026-11-10*  
*Status: Phase 3 Complete ✅*
