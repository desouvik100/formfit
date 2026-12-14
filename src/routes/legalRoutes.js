/**
 * Legal Routes (/privacy and /terms)
 * Serves clean, Google Play compliant Privacy Policy & Terms pages directly from the API host
 */

import express from 'express';

const router = express.Router();

const renderPage = (title, updated, sections) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — FormFit</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #F8FAFC; color: #0F172A; margin: 0; padding: 24px 16px; line-height: 1.6; }
    main { max-width: 720px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; padding: 28px; }
    h1 { margin: 0 0 6px; font-size: 26px; letter-spacing: -0.02em; }
    .meta { color: #64748B; font-size: 13px; margin-bottom: 24px; }
    h2 { font-size: 17px; margin: 22px 0 8px; color: #1E293B; }
    p, li { color: #334155; font-size: 14.5px; }
    ul { padding-left: 20px; }
    a { color: #4F46E5; }
  </style>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <div class="meta">FormFit Android Utility &bull; Last Updated: ${updated}</div>
    ${sections}
  </main>
</body>
</html>`;

router.get('/privacy', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(renderPage('Privacy Policy', 'November 2026', `
    <h2>1. On-Device Processing Guarantee</h2>
    <p>FormFit processes Passport Photos, Photo Resizing, Signature Cleaning, Image Compression, Images-to-PDF, PDF Merge, and PDF Split <strong>100% locally on your device</strong>. Those files never leave your phone.</p>
    <h2>2. Cloud Document Conversions (PDF &harr; DOCX)</h2>
    <p>When you explicitly use <strong>PDF to Word</strong> or <strong>Word to PDF</strong>, your document is transmitted over HTTPS solely to perform format conversion and stored temporarily for processing and download. Cleanup runs periodically.</p>
    <h2>3. Advertising (Google AdMob)</h2>
    <p>The free tier displays a Home banner and optional rewarded videos served by Google AdMob. In regions requiring consent (such as the EEA and UK), FormFit requests consent via Google's User Messaging Platform before serving personalized ads. Premium users see zero advertisements.</p>
    <h2>4. In-App Purchases (Google Play Billing)</h2>
    <p>All payments are processed securely by Google Play. We store only a SHA-256 cryptographic hash of your purchase token to verify your Pro entitlement across sessions.</p>
    <h2>Optional diagnostics</h2>
    <p>If enabled in Settings, FormFit sends export counts by tool, app version, operating system, ad events and error categories to its server. These events omit document contents, file names and account identifiers. You can turn them off in Settings.</p>
    <h2>5. User Feedback &amp; Contact</h2>
    <p>Email feedback includes your email address, selected topic, app version and message. You choose whether to send the draft in your email app. If you submit feedback directly through the app, we collect your message and basic device OS metadata solely to troubleshoot issues. Feedback entries automatically expire after 90 days.</p>
  `));
});

router.get('/terms', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(renderPage('Terms of Service', 'November 2026', `
    <h2>1. Acceptance of Terms</h2>
    <p>By using FormFit, you agree to these Terms of Service and our Privacy Policy.</p>
    <h2>2. Consular &amp; Portal Guidelines</h2>
    <p>Official passport, visa, and examination photo specifications are set by external government authorities and may change without notice. Always verify the generated output against the official portal guidelines prior to submission.</p>
    <h2>3. Free &amp; Premium Plans</h2>
    <p>Free tools may include ads. FormFit Pro removes ads, enables 600 DPI photo exports and raises Word conversion upload limits. Monthly and yearly plans renew automatically at the price shown in Google Play until canceled. Cancel through Google Play to retain access until the end of your paid period. Existing lifetime purchases can be restored. Pro needs an internet connection at least once every 24 hours for verification.</p>
    <h2>4. Acceptable Use</h2>
    <p>Do not upload unlawful content or attempt to bypass rate limits or purchase verification checks.</p>
  `));
});

export default router;
