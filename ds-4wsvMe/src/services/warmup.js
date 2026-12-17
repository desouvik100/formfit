import { API_ENDPOINTS, BACKEND_URL } from '../config/api';

let probe;
let lastSuccess = 0;

// A GET carries no file data. Share one cold start and never retry an upload here.
export function warmup() {
  if (!BACKEND_URL) return Promise.resolve(false);
  if (Date.now() - lastSuccess < 30000) return Promise.resolve(true);
  if (!probe) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 75000);
    probe = fetch(API_ENDPOINTS.HEALTH, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        if (!res.ok || !(await res.json()).success) return false;
        lastSuccess = Date.now();
        return true;
      })
      .catch(() => false)
      .finally(() => {
        clearTimeout(timeout);
        probe = null;
      });
  }
  return probe;
}
