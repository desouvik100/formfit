// Retry only a verification for an existing token. Never repeat purchase or upload.
export async function verifyWithRetry(request, pause = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response, body;
    try {
      response = await request();
      body = await response.json();
    } catch {
      // Offline, timed out, or a proxy returned a loading page.
    }
    if (response?.ok && body?.success === true) return body;
    if (response?.status === 400 && body?.code === 'INVALID_PURCHASE') {
      const error = new Error('Google Play no longer confirms this purchase.');
      error.revoked = true;
      throw error;
    }
    if (response && response.status >= 400 && response.status < 500 && response.status !== 408) break;
    if (attempt < 2) await pause(attempt === 0 ? 1500 : 4000);
  }
  throw new Error('Verification unavailable. Use Restore purchases when connected.');
}
