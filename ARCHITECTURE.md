# DocSahayak Backend Architecture

## Executive Summary

DocSahayak backend is a lightweight, security-focused Node.js API designed to support an offline-first Android document preparation application. The backend deliberately avoids handling user documents (photos, signatures, PDFs) and focuses on configuration, feedback collection, and premium purchase verification.

## Architecture Principles

### 1. Offline-First Philosophy
- All document processing happens on the Android device
- Backend provides configuration, verification, and feedback only
- No image/PDF upload endpoints
- No cloud storage integration
- Minimal data collection

### 2. Security-First Design
- Input validation on all endpoints
- Rate limiting to prevent abuse
- Helmet for security headers
- CORS with explicit allowlist
- No sensitive data logging
- Secure credential management
- Protection against common attacks (NoSQL injection, XSS, etc.)

### 3. Cost Efficiency
- Minimal database usage
- No file storage costs
- Low compute requirements
- Efficient API design
- Caching where appropriate

### 4. Scalability Considerations
- Stateless API design
- Horizontal scaling capability
- MongoDB Atlas clustering support
- Rate limiting per IP/device
- Efficient database indexing

## Technology Stack

### Core Technologies
- **Runtime:** Node.js LTS (v20.x)
- **Framework:** Express.js 4.x
- **Database:** MongoDB Atlas with Mongoose ODM
- **Validation:** Zod for schema validation
- **Security:** Helmet, CORS, express-rate-limit
- **Logging:** Pino (structured JSON logging)
- **Testing:** Jest with Supertest

### Module Selection Rationale

| Technology | Reason |
|------------|--------|
| Express.js | Industry standard, mature ecosystem, excellent middleware support |
| MongoDB Atlas | Managed NoSQL, free tier available, flexible schema for evolving features |
| Mongoose | Type safety, schema validation, query building, middleware hooks |
| Zod | Runtime validation, TypeScript-like schemas in JavaScript, excellent error messages |
| Helmet | Battle-tested security middleware, easy CSP and header configuration |
| Pino | Fastest Node.js logger, structured logging, production-ready |
| Jest | Comprehensive testing framework, good mocking support, widely adopted |

## System Architecture

### High-Level Component Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                     Android App (React Native)               │
│                         Offline-First                        │
└────────────────────────┬────────────────────────────────────┘
                         │ HTTPS
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                    API Gateway / Load Balancer               │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                    Express.js Application                    │
│  ┌──────────────────────────────────────────────────────┐  │
│  │             Security Middleware Layer                 │  │
│  │  • Helmet • CORS • Rate Limiting • Body Parser       │  │
│  └──────────────────────┬───────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────┴───────────────────────────────┐  │
│  │              Request Validation Layer                 │  │
│  │              (Zod Validators)                         │  │
│  └──────────────────────┬───────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────┴───────────────────────────────┐  │
│  │                  API Routes                           │  │
│  │  • /health • /config • /feedback • /premium          │  │
│  └──────────────────────┬───────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────┴───────────────────────────────┐  │
│  │               Controllers Layer                       │  │
│  │        (Business Logic Orchestration)                 │  │
│  └──────────────────────┬───────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────┴───────────────────────────────┐  │
│  │               Services Layer                          │  │
│  │  • Config Service • Feedback Service                 │  │
│  │  • Premium Verification Service                      │  │
│  └──────────────────────┬───────────────────────────────┘  │
│                         │                                   │
│  ┌──────────────────────┴───────────────────────────────┐  │
│  │            Error Handling Middleware                  │  │
│  │          (Centralized Error Response)                 │  │
│  └───────────────────────────────────────────────────────┘  │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                    MongoDB Atlas Cluster                     │
│  Collections: • feedback • purchaseVerifications            │
│              • appConfig (optional)                          │
└─────────────────────────────────────────────────────────────┘
```

## Project Structure

```
backend/
├── src/
│   ├── config/
│   │   ├── database.js          # MongoDB connection configuration
│   │   ├── environment.js       # Environment variable validation
│   │   ├── logger.js            # Pino logger configuration
│   │   └── appConfig.js         # Application configuration constants
│   │
│   ├── controllers/
│   │   ├── healthController.js  # Health check endpoint logic
│   │   ├── configController.js  # App configuration endpoint
│   │   ├── feedbackController.js # Feedback submission handling
│   │   └── premiumController.js # Premium verification logic
│   │
│   ├── middleware/
│   │   ├── security.js          # Helmet, CORS, rate limiting setup
│   │   ├── errorHandler.js      # Centralized error handling
│   │   ├── requestValidator.js  # Zod validation middleware factory
│   │   └── notFound.js          # 404 handler
│   │
│   ├── models/
│   │   ├── Feedback.js          # Feedback document schema
│   │   └── PurchaseVerification.js # Purchase verification schema
│   │
│   ├── routes/
│   │   ├── index.js             # Route aggregator
│   │   ├── healthRoutes.js      # Health endpoint routes
│   │   ├── configRoutes.js      # Configuration routes
│   │   ├── feedbackRoutes.js    # Feedback routes
│   │   └── premiumRoutes.js     # Premium verification routes
│   │
│   ├── services/
│   │   ├── configService.js     # Configuration business logic
│   │   ├── feedbackService.js   # Feedback processing logic
│   │   └── premiumService.js    # Google Play verification logic
│   │
│   ├── validators/
│   │   ├── feedbackValidators.js # Feedback request schemas
│   │   └── premiumValidators.js  # Premium verification schemas
│   │
│   ├── utils/
│   │   ├── responseFormatter.js # Standardized API responses
│   │   ├── errorTypes.js        # Custom error classes
│   │   └── constants.js         # Application constants
│   │
│   ├── app.js                   # Express app setup (without server start)
│   └── server.js                # Server entry point
│
├── tests/
│   ├── integration/
│   │   ├── health.test.js
│   │   ├── config.test.js
│   │   ├── feedback.test.js
│   │   └── premium.test.js
│   │
│   ├── unit/
│   │   ├── services/
│   │   └── utils/
│   │
│   └── setup.js                 # Test environment setup
│
├── .env.example                 # Example environment variables
├── .gitignore                   # Git ignore rules
├── package.json                 # Dependencies and scripts
├── jest.config.js               # Jest configuration
├── README.md                    # Setup and usage documentation
├── API_CONTRACT.md              # Complete API specification
└── ARCHITECTURE.md              # This file
```

## API Modules

### Module A: Health Check

**Endpoint:** `GET /api/v1/health`

**Purpose:**
- Server availability verification
- Database connectivity check
- Basic monitoring support

**Response:**
```json
{
  "success": true,
  "data": {
    "status": "operational",
    "application": "DocSahayak API",
    "version": "1.0.0",
    "timestamp": "2026-11-10T10:30:00.000Z",
    "database": "connected"
  }
}
```

**Security Considerations:**
- No sensitive information exposed
- No stack traces in production
- Rate limited to prevent abuse

---

### Module B: Remote Configuration

**Endpoint:** `GET /api/v1/config`

**Purpose:**
- Feature flag management
- Version enforcement
- Dynamic limits configuration
- Legal document URLs

**Response Structure:**
```json
{
  "success": true,
  "data": {
    "version": {
      "minimum": "1.0.0",
      "latest": "1.2.0",
      "updateRequired": false
    },
    "maintenance": {
      "enabled": false,
      "message": null
    },
    "features": {
      "passportPhoto": true,
      "photoResize": true,
      "signatureResize": true,
      "imageCompression": true,
      "pdfOperations": true,
      "savedPresets": true
    },
    "limits": {
      "free": {
        "maxImageSizeMB": 10,
        "maxPdfSizeMB": 25,
        "dailyOperations": 50
      },
      "premium": {
        "maxImageSizeMB": 50,
        "maxPdfSizeMB": 100,
        "dailyOperations": -1
      }
    },
    "imageFormats": ["jpg", "jpeg", "png", "webp"],
    "legal": {
      "privacyPolicyUrl": "https://docsahayak-78d8a.web.app/privacy",
      "termsUrl": "https://docsahayak-78d8a.web.app/terms"
    }
  }
}
```

**Configuration Source:**
- Environment variables for critical settings
- Database collection for dynamic updates (optional)
- Fallback to hardcoded defaults

**Caching Strategy:**
- Client-side: Cache for 1 hour
- Server-side: Cache in memory, refresh every 5 minutes from DB

---

### Module C: Feedback System

**Endpoint:** `POST /api/v1/feedback`

**Purpose:**
- User feedback collection
- Bug report submission
- Feature request tracking

**Request Schema:**
```json
{
  "category": "bug" | "feature" | "general" | "support",
  "message": "string (10-2000 characters)",
  "appVersion": "1.0.0 (optional)",
  "deviceInfo": {
    "platform": "android",
    "osVersion": "string (optional)",
    "deviceModel": "string (optional)"
  }
}
```

**Validation Rules:**
- Category must be from allowed list
- Message: 10-2000 characters
- No HTML/script tags allowed
- Device info sanitized
- Total request size < 10KB

**Rate Limiting:**
- 5 submissions per IP per hour
- 20 submissions per IP per day
- Configurable via environment

**Storage:**
- MongoDB collection with TTL index (90 days)
- Indexed on category and createdAt
- No PII collected

**Anti-Spam Measures:**
- Rate limiting
- Message content validation
- Size limits
- No file attachments
- Optional future: honeypot fields

---

### Module D: Premium Purchase Verification

**Endpoint:** `POST /api/v1/premium/verify`

**Purpose:**
- Validate Google Play purchase tokens
- Prevent piracy and fraud
- Manage entitlements

**Request Schema:**
```json
{
  "purchaseToken": "string (required)",
  "productId": "string (required)",
  "packageName": "com.souvikde.docsahayak"
}
```

**Verification Flow:**

```
┌─────────────┐
│ Android App │
└──────┬──────┘
       │ 1. User purchases premium
       │ 2. Google Play returns purchaseToken
       │
       ▼
┌─────────────────────────────────────────┐
│ POST /api/v1/premium/verify             │
│ { purchaseToken, productId, packageName }│
└──────┬──────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────┐
│ Validation Layer                    │
│ • Check required fields             │
│ • Validate packageName              │
│ • Validate productId format         │
└──────┬──────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────┐
│ Duplicate Check                     │
│ • Query DB for purchaseToken hash   │
│ • If exists and valid, return cached│
└──────┬──────────────────────────────┘
       │ New purchase
       ▼
┌─────────────────────────────────────┐
│ Google Play Developer API           │
│ • Call purchases.products.get       │
│ • Verify with service account       │
└──────┬──────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────┐
│ Purchase Status Validation          │
│ • purchaseState === 0 (purchased)   │
│ • Not refunded/cancelled            │
│ • Package name matches              │
│ • Product ID matches                │
└──────┬──────────────────────────────┘
       │ Valid
       ▼
┌─────────────────────────────────────┐
│ Store Verification                  │
│ • Hash purchaseToken                │
│ • Store in MongoDB                  │
│ • Set TTL for re-verification       │
└──────┬──────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────┐
│ Return Success                      │
│ { verified: true, expiresAt: ... } │
└─────────────────────────────────────┘
```

**Security Measures:**
- Never expose service account credentials to client
- Store only hashed purchase tokens
- Validate all fields before API call
- Rate limit per IP and per device ID
- Prevent token reuse across different package names
- Handle revoked/refunded purchases

**Database Schema:**
```javascript
{
  purchaseTokenHash: String (indexed, unique),
  productId: String,
  packageName: String,
  purchaseState: Number,
  verifiedAt: Date,
  expiresAt: Date (TTL index for re-verification),
  isActive: Boolean
}
```

**MVP Limitation:**
- Implementation interface ready
- Google Play API integration documented
- Tests use mocked responses
- Real verification requires service account credentials from Play Console

---

## Security Architecture

### Layer 1: Network Security
- HTTPS only in production
- Helmet security headers
- CORS with explicit origin allowlist
- Rate limiting per IP

### Layer 2: Input Validation
- Zod schema validation on all POST/PUT requests
- Request size limits (10KB for feedback, 5KB for premium)
- Content-Type validation
- Parameter sanitization

### Layer 3: Database Security
- Mongoose schema validation
- NoSQL injection prevention (parameterized queries)
- Indexed queries only
- Connection pooling
- Credential rotation support

### Layer 4: Application Security
- No sensitive data in logs
- Centralized error handling (no stack traces to client)
- Secure session management (if needed later)
- Environment-based configuration
- Secrets in environment variables only

### Layer 5: Operational Security
- Structured logging (Pino)
- Request ID tracking
- Error monitoring hooks
- Health check endpoints
- Graceful shutdown handling

### Rate Limiting Strategy

| Endpoint | Limit | Window |
|----------|-------|--------|
| /health | 60 req | 1 minute |
| /config | 30 req | 1 minute |
| /feedback | 5 req | 1 hour |
| /premium/verify | 10 req | 1 minute |

### Data Protection

**What We Store:**
- Feedback messages (with 90-day TTL)
- Purchase verification hashes (not original tokens)
- Metadata only (no PII)

**What We Never Store:**
- User photos/signatures/PDFs
- Original purchase tokens
- Email addresses (unless explicitly provided in feedback)
- Device identifiers beyond basic model info
- IP addresses beyond rate limiting cache

---

## Error Handling Strategy

### Error Response Format

```json
{
  "success": false,
  "message": "Human-readable error message",
  "code": "ERROR_CODE",
  "details": {} // Only in development
}
```

### Error Codes

| Code | HTTP Status | Meaning |
|------|-------------|---------|
| VALIDATION_ERROR | 400 | Invalid request data |
| RATE_LIMIT_EXCEEDED | 429 | Too many requests |
| DATABASE_ERROR | 503 | Database unavailable |
| EXTERNAL_API_ERROR | 502 | Google Play API failed |
| INVALID_PURCHASE | 400 | Purchase verification failed |
| MAINTENANCE_MODE | 503 | Server in maintenance |
| NOT_FOUND | 404 | Endpoint doesn't exist |
| INTERNAL_ERROR | 500 | Unexpected server error |

### Error Handling Flow

```javascript
try {
  // Business logic
} catch (error) {
  logger.error({ err: error, requestId }, 'Error occurred');
  
  if (error instanceof ValidationError) {
    return res.status(400).json(formatError(error));
  }
  
  if (error instanceof DatabaseError) {
    return res.status(503).json(formatError(error));
  }
  
  // Generic fallback
  return res.status(500).json({
    success: false,
    message: 'Internal server error',
    code: 'INTERNAL_ERROR'
  });
}
```

---

## Database Design

### Collections

#### 1. feedback
```javascript
{
  _id: ObjectId,
  category: String (enum),
  message: String,
  appVersion: String,
  deviceInfo: {
    platform: String,
    osVersion: String,
    deviceModel: String
  },
  createdAt: Date, // TTL index: 90 days
  processed: Boolean,
  processorNotes: String
}
```

**Indexes:**
- `{ createdAt: 1 }` with TTL
- `{ category: 1, createdAt: -1 }`
- `{ processed: 1, createdAt: -1 }`

#### 2. purchaseVerifications
```javascript
{
  _id: ObjectId,
  purchaseTokenHash: String (unique),
  productId: String,
  packageName: String,
  purchaseState: Number,
  verifiedAt: Date,
  lastChecked: Date,
  expiresAt: Date, // TTL index for re-verification
  isActive: Boolean,
  googleResponse: Object // Sanitized response
}
```

**Indexes:**
- `{ purchaseTokenHash: 1 }` (unique)
- `{ expiresAt: 1 }` with TTL
- `{ productId: 1, isActive: 1 }`

#### 3. appConfig (optional)
```javascript
{
  _id: ObjectId,
  key: String (unique),
  value: Mixed,
  environment: String,
  updatedAt: Date,
  updatedBy: String
}
```

**Indexes:**
- `{ key: 1, environment: 1 }` (unique compound)

---

## Testing Strategy

### Unit Tests
- Service layer logic
- Utility functions
- Validators
- Response formatters

### Integration Tests
- Full endpoint workflows
- Database interactions
- Error handling paths
- Rate limiting behavior

### Test Coverage Goals
- Statements: > 80%
- Branches: > 75%
- Functions: > 80%
- Lines: > 80%

### Mocking Strategy
- MongoDB: Use mongodb-memory-server or mocked Mongoose
- Google Play API: Mock HTTP responses
- Time-dependent tests: Mock Date
- Logger: Silent mode in tests

---

## Deployment Considerations

### Environment Variables

```bash
# Server
NODE_ENV=production
PORT=3000
API_VERSION=v1

# Database
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/docsahayak?retryWrites=true&w=majority

# Security
CORS_ORIGINS=https://docsahayak-78d8a.web.app
API_RATE_LIMIT_WINDOW_MS=60000
API_RATE_LIMIT_MAX=100

# Google Play (for premium verification)
GOOGLE_PLAY_PACKAGE_NAME=com.souvikde.docsahayak
GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL=docsahayak@api-project.iam.gserviceaccount.com
GOOGLE_PLAY_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n..."

# Feature Flags
FEEDBACK_ENABLED=true
PREMIUM_VERIFICATION_ENABLED=true
MAINTENANCE_MODE=false

# Logging
LOG_LEVEL=info
```

### Deployment Platforms

**Recommended:**
- **Render.com:** Free tier, auto-deploys from Git, environment variables management
- **Railway.app:** Simple setup, good free tier, MongoDB Atlas integration
- **Fly.io:** Global edge deployment, free tier available
- **DigitalOcean App Platform:** Managed Node.js hosting

**Not Recommended (overcomplicated for MVP):**
- AWS Elastic Beanstalk
- Google Cloud Run
- Azure App Service

### Scaling Considerations

**Vertical Scaling:**
- Start with 512MB RAM, 1 CPU
- Scale to 1GB RAM if needed
- Monitor with health endpoint

**Horizontal Scaling:**
- Stateless design allows multiple instances
- MongoDB Atlas handles connection pooling
- Use Redis for distributed rate limiting (future)

---

## Monitoring and Observability

### Logging Strategy
- Structured JSON logs (Pino)
- Log levels: error, warn, info, debug
- No sensitive data in logs
- Request ID tracking
- Performance metrics

### Key Metrics to Monitor
- Request rate per endpoint
- Response time (p50, p95, p99)
- Error rate by type
- Database connection pool size
- Memory usage
- CPU usage

### Alerting Triggers
- Error rate > 5% for 5 minutes
- Response time p95 > 2 seconds
- Database connection failures
- Health check failures

---

## Future Enhancements (Post-MVP)

### Phase 2 (After MVP Launch)
1. User accounts (optional, for saved presets sync)
2. Analytics integration (privacy-respecting)
3. A/B testing framework
4. Enhanced admin dashboard for feedback review
5. Webhook support for purchase events

### Phase 3 (Scale)
1. Redis caching layer
2. CDN for static configuration
3. GraphQL API option
4. WebSocket support for real-time features
5. Multi-region deployment

### Never Implement
- Document storage
- Image processing server-side
- User content hosting
- Social features
- Third-party integrations beyond Google Play

---

## Success Metrics

### Technical Metrics
- 99.9% uptime
- < 200ms average response time
- < 0.1% error rate
- 100% test coverage for critical paths

### Business Metrics
- Premium verification accuracy: 100%
- Feedback spam rate: < 1%
- API cost per user: < $0.001
- Zero data breach incidents

---

## Appendix: Google Play Billing Integration

### Service Account Setup
1. Go to Google Play Console
2. Navigate to API access
3. Create new service account
4. Grant "View financial data" permission
5. Download JSON key file
6. Extract email and private key for environment variables

### API Endpoint
```
https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{packageName}/purchases/products/{productId}/tokens/{token}
```

### Authentication
- Service account JWT
- Scope: `https://www.googleapis.com/auth/androidpublisher`

### Response Structure
```json
{
  "kind": "androidpublisher#productPurchase",
  "purchaseTimeMillis": "1699632000000",
  "purchaseState": 0,
  "consumptionState": 0,
  "developerPayload": "",
  "orderId": "GPA.1234-5678-9012-34567",
  "purchaseType": 0
}
```

### Purchase States
- 0: Purchased
- 1: Canceled
- 2: Pending

---

**Document Version:** 1.0  
**Last Updated:** 2026-11-10  
**Author:** Senior Backend Engineer (AI)  
**Review Status:** Ready for Implementation
