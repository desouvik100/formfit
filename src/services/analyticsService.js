/**
 * Analytics & Error Telemetry Service
 * Persists metrics & error reports in MongoDB when connected, with safe in-memory ring-buffer fallback.
 */

import AnalyticsEvent from '../models/AnalyticsEvent.js';
import { isDatabaseHealthy } from '../config/database.js';
import { logger } from '../config/logger.js';

const memoryEvents = [];
const MAX_MEMORY_EVENTS = 250;

export async function recordAnalyticsEvent(payload) {
  const doc = {
    category: payload.category,
    action: payload.action,
    tool: payload.tool || undefined,
    label: payload.label ? String(payload.label).slice(0, 160) : undefined,
    platform: payload.platform || 'unknown',
    appVersion: payload.appVersion || undefined,
    isPremium: Boolean(payload.isPremium),
    metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
    createdAt: new Date()
  };

  if (doc.category === 'error') {
    logger.warn({ telemetryError: doc }, 'Captured error telemetry event');
  } else {
    logger.debug({ telemetry: doc }, 'Recorded analytics event');
  }

  if (isDatabaseHealthy()) {
    try {
      const saved = await AnalyticsEvent.create(doc);
      return {
        persisted: true,
        id: saved._id,
        category: saved.category,
        action: saved.action
      };
    } catch (err) {
      logger.warn({ err }, 'Analytics MongoDB insert failed; falling back to memory');
    }
  }

  memoryEvents.unshift(doc);
  if (memoryEvents.length > MAX_MEMORY_EVENTS) {
    memoryEvents.length = MAX_MEMORY_EVENTS;
  }

  return {
    persisted: false,
    category: doc.category,
    action: doc.action
  };
}

export async function getAnalyticsSummary() {
  if (isDatabaseHealthy()) {
    try {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [totalsByCategory, conversionByTool, recentErrors] = await Promise.all([
        AnalyticsEvent.aggregate([
          { $match: { createdAt: { $gte: since } } },
          { $group: { _id: '$category', count: { $sum: 1 } } }
        ]),
        AnalyticsEvent.aggregate([
          { $match: { category: 'conversion', createdAt: { $gte: since } } },
          { $group: { _id: '$tool', count: { $sum: 1 } } }
        ]),
        AnalyticsEvent.find({ category: 'error' })
          .sort({ createdAt: -1 })
          .limit(10)
          .select('action label platform appVersion createdAt')
          .lean()
      ]);

      return {
        source: 'mongodb',
        window: '24h',
        byCategory: totalsByCategory.reduce((acc, row) => ({ ...acc, [row._id]: row.count }), {}),
        conversionsByTool: conversionByTool.reduce(
          (acc, row) => ({ ...acc, [row._id || 'unknown']: row.count }),
          {}
        ),
        recentErrors
      };
    } catch (err) {
      logger.warn({ err }, 'Failed loading analytics summary from MongoDB');
    }
  }

  const byCategory = {};
  const conversionsByTool = {};
  for (const ev of memoryEvents) {
    byCategory[ev.category] = (byCategory[ev.category] || 0) + 1;
    if (ev.category === 'conversion') {
      const k = ev.tool || 'unknown';
      conversionsByTool[k] = (conversionsByTool[k] || 0) + 1;
    }
  }

  return {
    source: 'memory',
    window: 'session',
    byCategory,
    conversionsByTool,
    recentErrors: memoryEvents.filter((e) => e.category === 'error').slice(0, 10)
  };
}

export default {
  recordAnalyticsEvent,
  getAnalyticsSummary
};
