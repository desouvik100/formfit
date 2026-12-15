# DocSahayak Backend API Contract

**Version:** 1.0.0  
**Base URL:** `/api/v1`  
**Protocol:** HTTPS (Production), HTTP (Development)  
**Content-Type:** `application/json`

## Table of Contents

- [Response Format](#response-format)
- [Error Codes](#error-codes)
- [Rate Limiting](#rate-limiting)
- [Endpoints](#endpoints)
  - [Health Check](#1-health-check)
  - [Configuration](#2-configuration-coming-soon)
  - [Feedback](#3-feedback-coming-soon)
  - [Premium Verification](#4-premium-verification-coming-soon)

---

## Response Format

All API responses follow a consistent structure.

### Success Response

```json
{
  "success": true,
  "message": "Human-readable success message",
  "data": {
    // Response data object (may be null or omitted)
  }
}
```

### Error Response

```json
{
  "success": false,
  "message": "Human-readable error message",
  "code": "ERROR_CODE",
  "details": {
    // Additional error details (development only)
  }
}
```

---

## Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `VALIDATION_ERROR` | 400 | Request validation failed |
| `NOT_FOUND` | 404 | Resource or endpoint not found |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unexpected server error |
| `BAD_GATEWAY` | 502 | External service unavailable |
| `DATABASE_ERROR` | 503 | Database unavailable |
| `MAINTENANCE_MODE` | 503 | Server in maintenance |
| `EXTERNAL_API_ERROR` | 502 | External API failed |
| `INVALID_PURCHASE` | 400 | Purchase verification failed |
| `FEATURE_DISABLED` | 403 | Feature is disabled |
| `DUPLICATE_VERIFICATION` | 409 | Purchase already verified |

---

## Rate Limiting

Rate limits are applied per IP address.

| Endpoint | Limit | Window | Headers |
|----------|-------|--------|---------|
| General API | 100 requests | 1 minute | `RateLimit-*` |
| `/feedback` | 5 requests | 1 hour | `RateLimit-*` |
| `/premium/verify` | 10 requests | 1 minute | `RateLimit-*` |

### Rate Limit Headers

```
RateLimit-Limit: 100
RateLimit-Remaining: 99
RateLimit-Reset: 60
```

### Rate Limit Exceeded Response

**Status Code:** `429 Too Many Requests`

```json
{
  "success": false,
  "message": "Too many requests. Please try again later.",
  "code": "RATE_LIMIT_EXCEEDED",
  "retryAfter": 60
}
```

---

## Endpoints

### 1. Health Check

Check API availability and database status.

**Endpoint:** `GET /health`  
**Authentication:** None  
**Rate Limit:** 100 requests/minute

#### Request

No parameters required.

```bash
curl -X GET https://api.example.com/api/v1/health
```

#### Response

**Status Code:** `200 OK`

```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "operational",
    "application": "DocSahayak API",
    "version": "1.0.0",
    "timestamp": "2026-11-10T10:30:00.000Z",
    "database": "connected",
    "environment": "production"
  }
}
```

#### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `status` | string | Always `"operational"` if server responds |
| `application` | string | Application name |
| `version` | string | Current API version |
| `timestamp` | string | ISO 8601 timestamp |
| `database` | string | Database connection status |
| `environment` | string | Server environment (production/development) |

#### Database Status Values

| Value | Description |
|-------|-------------|
| `connected` | Database is connected and healthy |
| `not_configured` | No MongoDB URI provided (server works without DB) |
| `connecting` | Connection attempt in progress |
| `error` | Connection failed (check logs) |
| `disconnected` | Not currently connected |

#### Example Usage

```javascript
// JavaScript/React Native
const checkHealth = async () => {
  try {
    const response = await fetch('https://api.example.com/api/v1/health');
    const data = await response.json();
    
    if (data.success && data.data.database === 'connected') {
      console.log('Backend is healthy');
    }
  } catch (error) {
    console.error('Health check failed:', error);
  }
};
```

---

### 2. Configuration (Coming Soon)

Get application configuration, feature flags, and limits.

**Endpoint:** `GET /config`  
**Authentication:** None  
**Rate Limit:** 30 requests/minute  
**Status:** ⏳ Implementation in Phase 6

#### Request

No parameters required.

```bash
curl -X GET https://api.example.com/api/v1/config
```

#### Response

**Status Code:** `200 OK`

```json
{
  "success": true,
  "message": "Configuration retrieved",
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
      "savedPresets": true,
      "feedback": true,
      "premiumVerification": true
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
    "feedbackCategories": ["bug", "feature", "general", "support"],
    "legal": {
      "privacyPolicyUrl": "https://docsahayak-78d8a.web.app/privacy",
      "termsUrl": "https://docsahayak-78d8a.web.app/terms"
    }
  }
}
```

#### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `version.minimum` | string | Minimum supported app version |
| `version.latest` | string | Latest available app version |
| `version.updateRequired` | boolean | Whether app must update |
| `maintenance.enabled` | boolean | Is server in maintenance mode |
| `maintenance.message` | string\|null | Maintenance message to display |
| `features.*` | boolean | Feature availability flags |
| `limits.free.*` | number | Free tier limits |
| `limits.premium.*` | number | Premium tier limits (-1 = unlimited) |
| `imageFormats` | string[] | Supported image formats |
| `feedbackCategories` | string[] | Valid feedback categories |
| `legal.*` | string | Legal document URLs |

#### Caching

- **Client-side:** Cache for 1 hour
- **Server-side:** 5-minute memory cache

#### Example Usage

```javascript
// Check if app needs update
const config = await fetch('https://api.example.com/api/v1/config')
  .then(res => res.json());

if (config.data.version.updateRequired) {
  showUpdateDialog(config.data.version.latest);
}

// Check feature availability
if (!config.data.features.premiumVerification) {
  disablePremiumFeatures();
}
```

---

### 3. Feedback (Coming Soon)

Submit user feedback, bug reports, or feature requests.

**Endpoint:** `POST /feedback`  
**Authentication:** None  
**Rate Limit:** 5 requests/hour per IP  
**Max Request Size:** 10KB  
**Status:** ⏳ Implementation in Phase 5

#### Request

**Headers:**
```
Content-Type: application/json
```

**Body:**
```json
{
  "category": "bug",
  "message": "The image compression feature isn't working properly on my device.",
  "appVersion": "1.0.0",
  "deviceInfo": {
    "platform": "android",
    "osVersion": "13",
    "deviceModel": "Samsung Galaxy S21"
  }
}
```

#### Request Fields

| Field | Type | Required | Validation |
|-------|------|----------|------------|
| `category` | string | Yes | One of: `bug`, `feature`, `general`, `support` |
| `message` | string | Yes | 10-2000 characters, no HTML tags |
| `appVersion` | string | No | Semantic version format |
| `deviceInfo` | object | No | Optional device information |
| `deviceInfo.platform` | string | No | Platform name (e.g., "android") |
| `deviceInfo.osVersion` | string | No | OS version |
| `deviceInfo.deviceModel` | string | No | Device model name |

#### Response

**Status Code:** `201 Created`

```json
{
  "success": true,
  "message": "Feedback submitted successfully"
}
```

#### Error Responses

**Validation Error (400)**
```json
{
  "success": false,
  "message": "Validation failed",
  "code": "VALIDATION_ERROR",
  "errors": [
    {
      "field": "category",
      "message": "Invalid enum value. Expected 'bug' | 'feature' | 'general' | 'support'"
    }
  ]
}
```

**Rate Limit Exceeded (429)**
```json
{
  "success": false,
  "message": "Too many feedback submissions. Please try again later.",
  "code": "RATE_LIMIT_EXCEEDED",
  "retryAfter": 3600
}
```

**Feature Disabled (403)**
```json
{
  "success": false,
  "message": "Feedback submission is currently disabled",
  "code": "FEATURE_DISABLED"
}
```

#### Data Retention

- Feedback is stored for **90 days** (TTL index)
- No personally identifiable information is required
- IP addresses are not stored (only used for rate limiting)

#### Example Usage

```javascript
const submitFeedback = async (category, message) => {
  try {
    const response = await fetch('https://api.example.com/api/v1/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        category,
        message,
        appVersion: '1.0.0',
        deviceInfo: {
          platform: 'android',
          osVersion: Platform.Version,
          deviceModel: DeviceInfo.getModel()
        }
      })
    });

    const data = await response.json();
    
    if (data.success) {
      showToast('Thank you for your feedback!');
    } else {
      showError(data.message);
    }
  } catch (error) {
    showError('Failed to submit feedback');
  }
};
```

---

### 4. Premium Verification (Coming Soon)

Verify Google Play purchase tokens for premium features.

**Endpoint:** `POST /premium/verify`  
**Authentication:** None (purchase token acts as credential)  
**Rate Limit:** 10 requests/minute per IP  
**Max Request Size:** 5KB  
**Status:** ⏳ Implementation in Phase 7

#### Request

**Headers:**
```
Content-Type: application/json
```

**Body:**
```json
{
  "purchaseToken": "abcdefghijklmnopqrstuvwxyz123456",
  "productId": "docsahayak_premium_lifetime",
  "packageName": "com.souvikde.docsahayak"
}
```

#### Request Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `purchaseToken` | string | Yes | Purchase token from Google Play |
| `productId` | string | Yes | Product ID of the purchased item |
| `packageName` | string | Yes | App package name (must match server config) |

#### Response

**Status Code:** `200 OK`

```json
{
  "success": true,
  "message": "Purchase verified successfully",
  "data": {
    "verified": true,
    "productId": "docsahayak_premium_lifetime",
    "purchaseDate": "2026-11-10T10:30:00.000Z",
    "isActive": true,
    "expiresAt": null
  }
}
```

#### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `verified` | boolean | Whether purchase is valid |
| `productId` | string | Verified product ID |
| `purchaseDate` | string | ISO 8601 purchase timestamp |
| `isActive` | boolean | Whether purchase is currently active |
| `expiresAt` | string\|null | Expiration date (null for lifetime) |

#### Error Responses

**Invalid Purchase (400)**
```json
{
  "success": false,
  "message": "Invalid purchase token or purchase has been refunded",
  "code": "INVALID_PURCHASE"
}
```

**Duplicate Verification (200)** *(cached result)*
```json
{
  "success": true,
  "message": "Purchase already verified (cached)",
  "data": {
    "verified": true,
    "productId": "docsahayak_premium_lifetime",
    "purchaseDate": "2026-11-10T10:30:00.000Z",
    "isActive": true,
    "expiresAt": null
  }
}
```

**Google Play API Error (502)**
```json
{
  "success": false,
  "message": "Unable to verify purchase with Google Play",
  "code": "EXTERNAL_API_ERROR"
}
```

**Feature Disabled (403)**
```json
{
  "success": false,
  "message": "Premium verification is currently disabled",
  "code": "FEATURE_DISABLED"
}
```

#### Security Notes

1. **Never expose** the Google service account credentials to the mobile app
2. Purchase tokens are **hashed** before storage (not stored in plaintext)
3. **Duplicate verification** returns cached result (prevents replay attacks)
4. **Package name validation** ensures purchases are for the correct app
5. **Revoked/refunded** purchases are detected and marked as invalid

#### Purchase States

| State | Code | Description |
|-------|------|-------------|
| Purchased | 0 | Purchase completed and valid |
| Canceled | 1 | Purchase was canceled |
| Pending | 2 | Purchase is pending (not yet completed) |

#### Example Usage

```javascript
const verifyPurchase = async (purchaseToken, productId) => {
  try {
    const response = await fetch('https://api.example.com/api/v1/premium/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        purchaseToken,
        productId,
        packageName: 'com.souvikde.docsahayak'
      })
    });

    const data = await response.json();
    
    if (data.success && data.data.verified) {
      // Enable premium features
      enablePremiumFeatures();
      // Store verification locally
      await AsyncStorage.setItem('premium_verified', 'true');
    } else {
      // Show error
      showError(data.message);
    }
  } catch (error) {
    showError('Failed to verify purchase');
  }
};

// Call after successful Google Play purchase
const handlePurchase = async (purchase) => {
  await verifyPurchase(purchase.purchaseToken, purchase.productId);
};
```

---

## Common HTTP Status Codes

| Status Code | Meaning |
|-------------|---------|
| `200` | OK - Request successful |
| `201` | Created - Resource created successfully |
| `400` | Bad Request - Invalid request data |
| `403` | Forbidden - Feature disabled or insufficient permissions |
| `404` | Not Found - Endpoint or resource not found |
| `409` | Conflict - Duplicate resource |
| `429` | Too Many Requests - Rate limit exceeded |
| `500` | Internal Server Error - Unexpected server error |
| `502` | Bad Gateway - External service unavailable |
| `503` | Service Unavailable - Database or maintenance mode |

---

## Versioning

The API uses URL versioning: `/api/v1/`

### Version History

- **v1** - Initial release (Current)
  - Health check
  - Configuration
  - Feedback
  - Premium verification

### Backward Compatibility

- Minor changes (new fields, new optional parameters) may be added without version bump
- Breaking changes will result in a new version (e.g., `/api/v2/`)
- Old versions will be supported for at least 6 months after deprecation notice

---

## Testing

### Development Server

```bash
# Base URL
http://localhost:3000/api/v1

# Example health check
curl http://localhost:3000/api/v1/health
```

### Production Server

```bash
# Base URL (replace with your domain)
https://api.example.com/api/v1

# Example health check
curl https://api.example.com/api/v1/health
```

### Testing Tools

- **cURL** - Command-line testing
- **Postman** - API testing and documentation
- **Insomnia** - API testing
- **HTTPie** - User-friendly HTTP client

---

## Integration Checklist

- [ ] Test health endpoint connectivity
- [ ] Implement configuration caching (1 hour)
- [ ] Handle rate limit errors with exponential backoff
- [ ] Implement offline fallback for all endpoints
- [ ] Store premium verification result locally
- [ ] Handle maintenance mode gracefully
- [ ] Display user-friendly error messages
- [ ] Log API errors for debugging
- [ ] Test with poor network conditions
- [ ] Implement retry logic for transient failures

---

## Change Log

### Version 1.0.0 (2026-11-10)
- ✅ Initial API structure
- ✅ Health check endpoint
- ⏳ Configuration endpoint (Phase 6)
- ⏳ Feedback endpoint (Phase 5)
- ⏳ Premium verification endpoint (Phase 7)

---

**Document Version:** 1.0.0  
**Last Updated:** 2026-11-10  
**Status:** Phase 3 Complete - Health endpoint operational  
**Maintained By:** DocSahayak Backend Team
