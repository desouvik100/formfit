# DocSahayak release checklist

## Review and merge

Use the GitHub comparison from review/docsahayak-brand into main. Check that the working tree is clean before pulling. Avoid discarding local edits. Check the changed app on Android, then merge the pull request. A connected Render service may deploy automatically when main changes.

## First DocSahayak build

Use `com.souvikde.docsahayak` for the new Android registration in Firebase project `docsahayak-78d8a`, Play Console, backend package validation and AdMob. Confirm the identifier before uploading a bundle. Changing it creates a separate installation. Private files and purchases from a different package do not move automatically. Keep your previous build until you have exported the files you need.

If you have an older generated Android project, stop Metro and close Android Studio. From the repository root, back up the generated folder and rebuild. Review any manual native edits in the backup before release.

```powershell
Set-Location frontend
if (Test-Path .\android) {
  Move-Item .\android ("..\..\doclink-android-backup-" + (Get-Date -Format yyyyMMddHHmmss)) -ErrorAction Stop
}
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }
npx.cmd expo run:android
```

## Public website

The website folder contains only public files. The mobile app reads the same policy content offline from frontend/src/config/policies.json. Review disclosures, contact details and retention before publishing. Regenerate the pages after policy edits.

The website build derives app-ads.txt from the production Android AdMob ID in frontend/eas.json. Run these commands from the repository root once the public pages are ready.

```powershell
node scripts/build-site.mjs
if ($LASTEXITCODE -ne 0) { throw 'Website build failed' }
npx.cmd firebase-tools login
npx.cmd firebase-tools deploy --only hosting --project docsahayak-78d8a
```

Set DOCSAHAYAK_PLAY_LISTED=true before rebuilding the website only once the public listing works. Use the actual HTTPS website address in the Play listing and verify the /privacy, /terms, /refund, /support and /app-ads.txt URLs in a signed-out browser. Verify app-ads.txt in AdMob.

## AdMob profiles

The EAS production profile builds the Android app bundle with DocSahayak’s live banner and rewarded units. Development uses sample ads. Preview release builds have ads disabled. Keep live IDs out of local .env files. Use development builds for ad testing. After publishing the site, verify the app-ads.txt line against AdMob, add the website to the Google Play listing, link the published app in AdMob and complete app review. Check account and consent requirements before rollout.

## Backend and Android

- Deploy the root Dockerfile. For staging, point a separate service at the review branch. Production render.yaml follows main. Use a separate database and no production keys in staging.
- Supply MONGODB_URI from Atlas through Render. Set CORS_ORIGINS to the website origin, PRIVACY_POLICY_URL and TERMS_URL to the public pages. Configure the Google Play secrets in Render only. See frontend/README.md for product IDs and testing steps.
- Verify /api/v1/health and check the database status. A healthy HTTP response by itself does not prove MongoDB or Google Play is connected. Test both Word conversions using disposable files.
- Set EXPO_PUBLIC_API_URL to the backend origin. Keep live ads, Play listing links and checkout off until the corresponding accounts and tests are ready. Use license testers for payment testing. The Android client checks purchases at startup, on resume after a minute and every 15 minutes while active with a cached plan or pending verification. Offline benefits expire within 24 hours. Refund updates are not instantaneous.
- Test a cold service, interrupted payments, confirmed revocation, denied storage, clearing more than 50 app copies and retrieving independent Downloads copies. Verify the offline policy pages and English, Bengali and Hindi home navigation. Other tool screens still use English.
- Run the release tests from frontend with node --experimental-vm-modules --test checks/release.cjs. Run npx.cmd expo run:android for local device testing.

## Optional Firebase Analytics on Android

Download the Android configuration for `com.souvikde.docsahayak` in Firebase project `docsahayak-78d8a`. Save it as `frontend/google-services.json` beside app.json. Git ignores this file. For EAS builds, use a file environment variable named `GOOGLE_SERVICES_JSON` containing the downloaded Firebase client configuration in the selected build environment. Do not use a service account key.

From frontend, run `npx.cmd expo prebuild --platform android --no-install` and then `npx.cmd expo run:android`. Expo manages the Google Services plugin. Do not add it a second time. For a previously generated Android folder from a different package or when removing Firebase, move the old folder aside first as described above. A fresh build without the configuration omits Analytics.

On a test device, enable DebugView with `adb shell setprop debug.firebase.analytics.app com.souvikde.docsahayak`. Open Settings → Files and privacy → Share app analytics. It starts off. Turn it on, reopen the app and check Firebase Analytics DebugView for session activity. Turn it off and check that new activity stops. End debug mode with `adb shell setprop debug.firebase.analytics.app .none.`. Analytics is separate from ad consent and backend diagnostics. Review Play Data safety disclosures and publish the updated privacy page before release.
