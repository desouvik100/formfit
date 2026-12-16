# DocSahayak Android testing

## Current deployment

The existing Render service is https://docsahayak-backend.onrender.com in Singapore. It was created manually from review/docsahayak-launch-prep with auto-deploy off. Do not create a duplicate. Check https://docsahayak-backend.onrender.com/api/v1/health before testing. Use synthetic documents only while testing. After merging, switch this service to main before deleting the review branch. Keep MONGODB_URI only in Render. Never commit its value or put it in an Expo environment variable.

To connect a development build, use the following commands in PowerShell from frontend and reload the app.

```powershell
$env:EXPO_PUBLIC_API_URL = 'https://docsahayak-backend.onrender.com'
npx.cmd expo start --dev-client --clear
```

## Free pilot setup for a fresh installation

Keep the Firebase site at https://docsahayak-78d8a.web.app. No new domain is needed. This setup is for small-scale testing. The free server sleeps after inactivity, so allow time for the first Word conversion. Local photo and PDF tools can run without the server.

1. Merge the review branch into main. Open https://cloud.mongodb.com/ and create a separate DocSahayak project. Choose Free (M0), AWS Singapore if available. Skip upgrades and sample data. Create a database user with readWrite on the docsahayak database only. Save its generated password privately.
2. Copy the Drivers connection string. Specify /docsahayak before the query string and URL-encode special characters in the username and password. Keep this string out of GitHub, chat, Expo variables and screenshots.
3. Open https://dashboard.render.com/ and create a Blueprint from desouvik100/formfit on main. Check that the plan says Free, the region says Singapore, and there is one web service. Set MONGODB_URI privately in Render. Stop if a paid service is offered.
4. On the service page use Connect → Outbound. Add the listed ranges under Atlas Network Access for this project. Avoid 0.0.0.0/0. Restart the service after access is active. These ranges may be shared with other customers, so keep authentication enabled and use a unique password.
5. Open the real Render service URL with /api/v1/health appended. Require data.database to say connected. HTTP 200 alone only shows that Node started. Try an invented two-page document in both directions, then reopen the downloaded files. Test again after the server sleeps.
6. The service uses temporary disk for uploads and results. A restart can interrupt a conversion. Atlas stores records, including job metadata. Review your privacy disclosure and the regions you use before accepting real user documents. Keep Google Play verification and checkout disabled until credentials and purchase tests are complete.

## Windows test build

Use a short project path, JDK, Android SDK/NDK, Node and npm. After merging, from a clean main branch in PowerShell run

```powershell
Set-Location C:\doclink
git pull --ff-only origin main
Set-Location frontend
node --experimental-vm-modules --test checks/release.cjs
```

The checks need installed packages. Use npm.cmd ci if dependencies are missing. Keep your Android Firebase file at frontend/google-services.json. The local builder uses a temporary copy with fresh dependencies and Android files. It leaves your working Android project untouched. The play-test profile uses the DocSahayak Render API. For a build without online tools, run node scripts/play-bundle.cjs --offline-tools instead. The builder deliberately ignores .env files.

```powershell
node scripts/play-bundle.cjs --with-apk
```

The standalone test installer is `frontend/dist/DocSahayak.apk`. This release APK includes the JS bundle and runs with Metro stopped. Its local test key lives in `$HOME/.android/docsahayak-qa`. Keep this folder private and separate from the Play upload key. If the existing debug or Play installation has a different signature, use a spare phone or back up app-only files before removing the old installation. Uninstalling erases app data. Install with `adb install -r .\dist\DocSahayak.apk` from frontend. Test after disconnecting the computer. Word tools still need internet. Both test builds have ads and checkout disabled. Use a debug build for test ads.

The Play test output is frontend/dist/DocSahayak-test-unsigned.aab. Local version code 1 is intended for the first upload. Increment android.versionCode before subsequent uploads. An unsigned bundle cannot go to Play.

## Signing

Check the existing Expo project with npx.cmd eas-cli credentials --platform android and look for any previously used upload certificate under Play Console → App integrity. Check local backups. Never use debug.keystore. If a key already exists, use that key. If it is missing for a published app, use the Play upload key reset process. Never send a key or password in chat.

Only if this is the first registration and there is no previous key, generate one locally and back it up privately. The command prompts for your password.

```powershell
keytool -genkeypair -keystore "$HOME\docsahayak-upload.p12" -storetype PKCS12 -alias upload -keyalg RSA -keysize 3072 -validity 10000
```

For the new key above, sign and verify locally. For an existing key, substitute its actual file path and alias. Compare the SHA-256 fingerprint with the upload certificate before uploading.

```powershell
jarsigner -keystore "$HOME\docsahayak-upload.p12" -signedjar dist/DocSahayak-test.aab dist/DocSahayak-test-unsigned.aab upload
jarsigner -verify dist/DocSahayak-test.aab
keytool -printcert -jarfile dist/DocSahayak-test.aab
```

Alternatively use the existing EAS play-test profile in LAUNCH.md after linking the right Expo project. Choose one signing workflow and keep the same key. Never promote the test build to production.

## Pixel 6a checks

Use non-personal sample files. Verify the final file by opening it in another viewer.

- Resize and compress portrait and landscape photos. Check actual dimensions, bytes, DPI and an impossible size request.
- Crop a signature. Print 6 standard 35 × 45 mm photos on 4×6 and 8 on A4. Check the final row and print at actual size.
- Make a two-image PDF, reorder, merge, split and inspect. Try compression on an already compressed PDF. Verify image exports as PNG, JPG and ZIP.
- Check scan, OCR, background removal, batch processing, masking, watermark, signing and password tools. Try cancellation, a malformed file and low storage.
- Verify Word conversion consent, download, a scan without selectable text, Hindi and Bengali, loss of network and recovery after a cold start.
- Verify Downloads/DocSahayak and private mode. Restart with Metro stopped. Check that purchases are unavailable and no ads appear in the play-test build.

With a phone connected over ADB, run node scripts/capture-play.cjs from frontend and follow the prompts. Check each image for personal information, notification banners, test ads and debug controls. The supplied web-rendered drafts illustrate framing only. Replace them with captures of the final Android build.


## First Play upload

Deploy the site from the repository root with `npx.cmd --yes firebase-tools@15.40.0 deploy --only hosting --project docsahayak-78d8a`. Open https://docsahayak-78d8a.web.app/privacy and /terms. Check /app-ads.txt before linking AdMob. Confirm your developer name, support address, processing locations and retention settings before publishing.

In Play Console create a free Android app called DocSahayak. Use Productivity, upload real screenshots and complete App content including Data safety, audience, ads, content rating and app access accurately for the distributed versions. Use Play App Signing. Upload the signed test AAB under Testing → Closed testing → Create new release and share the opt-in link with testers after rollout. Internal testing is optional and does not replace the closed test. Check the dashboard for eligibility and apply for production access after the required test.

For public release, increase versionCode and use the production profile with the same upload key. Confirm the production API, privacy controls and ad settings on a registered test device. Production uses live ad IDs. Do not interact with live ads. Leave checkout disabled until purchase verification and restoration have been tested.
