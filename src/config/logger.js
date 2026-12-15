/**
 * Pino logger configuration
 */

import pino from 'pino';
import pinoHttp from 'pino-http';
import { config } from './environment.js';

// Create base logger
export const logger = pino({
  level: config.logging.level,
  // Use pretty printing in development (requires pino-pretty to be installed)
  // For now, use standard JSON logging
  formatters: config.isDevelopment ? {
    level: (label) => {
      return { level: label };
    }
  } : undefined,
  base: {
    env: config.env,
    app: config.app.name
  },
  serializers: {
    req: req => ({ id: req.id, method: req.method }),
    res: res => ({ statusCode: res.statusCode }),
    err: err => ({ name: err.name, code: err.code })
  },
  redact: {
    paths: [
      'request.headers', 'request.body', 'response.headers', 'body', 'purchaseToken',
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.password',
      'req.body.purchaseToken',
      'googlePlay.privateKey'
    ],
    censor: '[REDACTED]'
  }
});

// Create HTTP logger middleware
export const httpLogger = pinoHttp({
  logger,
  autoLogging: true,
  wrapSerializers: false,
  serializers: {
    req: req => ({ id: req.id, method: req.method }),
    res: res => ({ statusCode: res.statusCode }),
    err: err => ({ name: err.name, code: err.code }),
  },
  customLogLevel: (req, res, err) => {
    if (res.statusCode >= 400 && res.statusCode < 500) {
      return 'warn';
    } else if (res.statusCode >= 500 || err) {
      return 'error';
    }
    return 'info';
  },
  customSuccessMessage: (req, res) => {
    return `${req.method} ${res.statusCode}`;
  },
  customErrorMessage: (req, res, err) => {
    return `${req.method} ${res.statusCode}`;
  },
});

export default logger;
