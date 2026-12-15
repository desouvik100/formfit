# DocSahayak for Android

Start with one promise for students and job applicants. Pick a photo limit, check the result, then save it without signing in or watching a video. Photo tools, PDF merge, split, compression and PDF creation work locally. Word conversion uploads a document after the user confirms the destination.

## Run and verify

From the repository root, use Node 24 and run the following commands.

```sh
cd frontend
npm ci
node --experimental-vm-modules --test checks/release.cjs
npx expo export --platform android
npx expo run:android
```

The export checks the JS bundle. The last command needs the Android SDK, a JDK and a device or emulator. Use a native build to test ads and billing. Expo Go does not include these native modules.

## Connect services

Copy .env.example to .env.local for local testing. Set the corresponding variables in the selected build environment for EAS. Never bundle Play service account keys, signing credentials or server secrets.

| Variable | Value |
| --- | --- |
| EXPO_PUBLIC_API_URL | Verified HTTPS origin of your DocSahayak backend without a path. Leave empty to disable uploads. Development also accepts HTTP for a local test server. |
| DOCSAHAYAK_LIVE_ADS | Keep false during testing. Set true only for the production Android build. |
| ADMOB_ANDROID_APP_ID | Your AdMob application ID for com.souvikde.docsahayak, containing a tilde |
| EXPO_PUBLIC_ADMOB_BANNER_ID | Your anchored adaptive banner unit ID, containing a slash |
| EXPO_PUBLIC_ADMOB_REWARDED_ID | Your distinct rewarded video unit ID, containing a slash |

Debug builds use Google sample units. Releases without live configuration request no ads. Rebuild the native app when switching app IDs. The banner appears on Home only. A completed optional video grants one hour without banners and 600 DPI for the current session. The remaining hour also survives restarts. No interstitials or export quotas are used.

## Before inviting users

1. Run on a lower-memory Android phone in airplane mode. Check a large camera image against all four size buttons. Verify byte counts in Files, inspect legibility and reopen a merged PDF. Try a full disk and a damaged PDF. Make sure a rejected export is never listed as successful.
2. Test with synthetic documents on a server you control. Check cancellation produces no upload, then verify both Word conversion directions, download, timeouts, file cleanup, and retention. Publish accurate privacy and terms pages at /privacy and /terms. Check the server logs, crash reporting and Play Data safety disclosures. Avoid promising instant deletion.
3. In AdMob, register the Android app and configure Privacy & messaging. Test consent, privacy choices in Settings, no fill, early close, earned rewards, expiry, restart and Pro suppression with sample ads. Check banners do not overlap system navigation. Never click live ads to test them.
4. Link the developer website in the Play listing, publish the account-specific app-ads.txt at its root and check app readiness in AdMob. Use internal testing before public rollout.
5. New Pro sales are disabled. Before enabling checkout, use Play prices and verified product IDs, verify purchases on the server before acknowledgement, handle pending transactions and test restore, expiration, cancellation and refunds with Play license testers. Do not rely on cached subscription status alone.

## First listing and revenue check

Suggested title: **DocSahayak – PDF & Photo Tools**

Short description: **Resize photos to a KB limit, clean signatures and merge PDFs offline.**

Show the 50 KB shortcut, a readable before/after result with actual size, and the PDF page order screen. Use synthetic files. Invite a small group of applicants to submit a photo to a real form and record where they get stuck. Check portal requirements before recommending a preset.

Compare completed tasks, rejected uploads and repeat use before changing ad placement. Use Play Console for stability and acquisition, and AdMob reports for impressions and earnings. For each format, estimated revenue equals impressions divided by 1,000 times observed eCPM. Subtract hosting and conversion costs. Downloads alone cannot predict profit.

[Google test ads](https://developers.google.com/admob/android/test-ads) · [Consent](https://docs.page/invertase/react-native-google-mobile-ads/european-user-consent) · [App verification](https://support.google.com/admob/answer/14538460)

## Application tools review

Use the review branch on a physical Android phone before release. This update adds a local Expo module under modules/docsahayak. A previous APK or Metro reload alone cannot exercise those additions. Use npm ci, then npx expo run:android from frontend with an Android SDK installed. If you already maintain native edits, preserve them before regenerating Android files.

### What to check first

- Home → Exam presets. Search for SSC, RRB, IBPS, UPSC, JEE, NEET or WBPSC. Each linked notice applies only to the named exam and year. WBPSC 13/2024 covers the category certificate PDF. Older templates marked Example are starting points. Confirm the current portal accepts uploads before preparing a file. Live capture is a separate step.
- Start with synthetic files. Check minimum and maximum sizes, actual pixel dimensions, encoded format and density. The app measures KB as 1024 bytes. DPI metadata cannot create optical detail. Check legibility, framing, background and name/date requirements manually. Files outside the selected range are blocked in the preset workflow. A cleaner or smaller signature can fall below a minimum. Use a better scan or change permitted dimensions instead of padding data.
- My files → menu → Rename. Check collisions, reopen renamed files, share them and confirm the originals outside DocSahayak are unchanged. Switch languages in Settings and restart. Navigation and core form checks are translated. Advanced controls remain in English.
- In More tools, batch-compress eight images and cancel during an encode. Review how many files were saved. The batch uses a 2400 px input cap. Enter 3,2-1 on the split screen to reverse three pages.
- Test short Latin OCR text, portrait edges, and a multi-page scan. Google Play services may download scanner components. Manual masking flattens black rectangles into a PNG. Inspect the exported copy for uncovered digits, codes and reflections. The original remains unchanged.
- On a disposable PDF, test a password in a separate reader with correct and incorrect passwords. Check a watermark on each page. Signature placement adds an image on the last upright page. It does not certify the file. Avoid editing signed originals.
- Try a sleeping backend, denied consent, interrupted connectivity, and four simultaneous Word requests. The process-local queue runs one job with at most two waiting. An overloaded server returns 503. Jobs are not durable across server restarts. Benchmark on your actual server before accepting public uploads.

### Operator metrics

Set DOCSAHAYAK_METRICS_TOKEN to a random secret of at least 32 characters in the server and operator environment only. Set DOCSAHAYAK_ORIGIN to your HTTPS server origin in the operator environment. Run the following from the repository root.

```sh
node scripts/docsahayak-metrics.mjs
```

The console report shows opt-in event counts and exports by tool. MongoDB covers the last 24 hours. The in-memory fallback keeps a bounded session sample. The analytics summary and document statistics endpoints are disabled without the token. Do not put it in Expo variables. Events are client-reported and unsuitable for billing. Use Play Console and AdMob for verified sales, retention and revenue.

### Checkout remains off by default

EXPO_PUBLIC_PLAY_CHECKOUT must stay false for public releases until a licensed test passes on Google Play. Use a separate internal build with an HTTPS backend and a configured Play developer account for checkout tests. Only offers with store prices are displayed. Use simple base plans without introductory promotions for this version. The server verifies and acknowledges purchases. Check acknowledgement in Play Console, restore, expiry, refunds and pending orders. A local entitlement lasts at most 24 hours without revalidation. Testers should reconnect to refresh it.

### Store listing draft

Title — DocSahayak – PDF & Photo Tools

Short description — Resize photos for forms, check file sizes and organise PDF pages on your phone.

Suggested screenshot order

1. Choose a 50 KB limit for a sample portrait.
2. Show the actual JPG, pixel and size checks for a named application.
3. Reverse pages and share a PDF.
4. Show the Bengali or Hindi form checks and language selector.

Use synthetic files in every screenshot. Avoid official logos and claims of government affiliation, guaranteed acceptance or universal offline support.

### Settings, support and Play launch

- The support screen works without a server. It opens an email draft to desouvik0000@gmail.com. A configured server also offers direct feedback with MongoDB and FEEDBACK_ENABLED=true.
- Keep EXPO_PUBLIC_PLAY_LISTED=false for private testing. After the public com.souvikde.docsahayak listing is reachable, enable this flag and rebuild. Share adds the listing URL and Settings shows Rate on Google Play.
- In Play Console, link a verified payments profile and payout bank account. Set up docsahayak_premium_monthly with one auto-renewing P1M base plan and docsahayak_premium_yearly with one auto-renewing P1Y base plan. Use one standard pricing phase per product, without trials or installments. Existing docsahayak_premium_lifetime purchases remain restorable. Set prices in Play Console.
- Deploy the backend from this branch over HTTPS. Configure MONGODB_URI, PREMIUM_VERIFICATION_ENABLED=true, GOOGLE_PLAY_PACKAGE_NAME=com.souvikde.docsahayak, GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL and GOOGLE_PLAY_PRIVATE_KEY on the server only. Enable the Google Play Android Developer API and grant the service account app-specific order and subscription permissions. Never commit keys or put them in Expo variables.
- Use EXPO_PUBLIC_API_URL for the HTTPS origin. Enable EXPO_PUBLIC_PLAY_CHECKOUT=true only on an internal test build first. Install through Play internal testing with a license tester. Verify the Play test payment method before confirming.
- Check both prices, cancellation at checkout, pending approval and decline, interruption after payment, acknowledgement failure and restore on restart. Confirm one active plan, no banners, 600 DPI and the larger online upload limit. Check cancellation through the paid period, expiry, revocation and restore after reinstall. Use real sales only after these tests pass.
- Local Pro access is cached for up to 24 hours or until the paid period ends, whichever is sooner. The upload service caches verified access for up to 15 minutes. This version rechecks with Play on restore and does not consume real-time developer notifications. Test refund and expiry delays before rollout.
