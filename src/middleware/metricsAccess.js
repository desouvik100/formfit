import { timingSafeEqual, createHash } from 'node:crypto';

const digest = (value) => createHash('sha256').update(value).digest();
export function metricsAccess(req, res, next) {
  res.set('Cache-Control', 'no-store');
  const key = process.env.DOCSAHAYAK_METRICS_TOKEN;
  if (!key || key.length < 32) return res.sendStatus(404);
  if (!timingSafeEqual(digest(req.get('authorization') || ''), digest('Bearer ' + key)))
    return res.sendStatus(401);
  return next();
}
