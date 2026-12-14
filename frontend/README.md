# FormFit for Android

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
| EXPO_PUBLIC_API_URL | Verified HTTPS origin of your FormFit backend without a path. Leave empty to disable uploads. Development also accepts HTTP for a local test server. |
| FORMFIT_LIVE_ADS | Keep false during testing. Set true only for the production Android build. |
| ADMOB_ANDROID_APP_ID | Your AdMob application ID for com.formfit.app, containing a tilde |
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

Suggested title: **FormFit: Photo Size & PDF**

Short description: **Resize photos to a KB limit, clean signatures and merge PDFs offline.**

Show the 50 KB shortcut, a readable before/after result with actual size, and the PDF page order screen. Use synthetic files. Invite a small group of applicants to submit a photo to a real form and record where they get stuck. Check portal requirements before recommending a preset.

Compare completed tasks, rejected uploads and repeat use before changing ad placement. Use Play Console for stability and acquisition, and AdMob reports for impressions and earnings. For each format, estimated revenue equals impressions divided by 1,000 times observed eCPM. Subtract hosting and conversion costs. Downloads alone cannot predict profit.

[Google test ads](https://developers.google.com/admob/android/test-ads) · [Consent](https://docs.page/invertase/react-native-google-mobile-ads/european-user-consent) · [App verification](https://support.google.com/admob/answer/14538460)
