# DocSahayak Android builds

The local and cloud options work independently. From frontend on Windows, keep using `node .\scripts\play-bundle.cjs --with-apk`. Move old outputs out of frontend/dist before running it. Keep the local QA key and password backed up.

## GitHub Actions

Review the workflow before merging. Changes to the listed paths on a PR targeting main run checks only. The initial review branch builds without secrets and discards its outputs. Relevant pushes to main build the standalone APK and unsigned AAB using the play-test profile. Live ads and checkout stay disabled. Nothing is submitted to Play.

Under Settings → Secrets and variables → Actions → New repository secret, configure these values privately. Only give trusted maintainers write access. Review changes to workflows, dependencies and build scripts before merging. Never use production keys for QA.

- DS_ARCHIVE_PASSWORD — required for downloads. Use a unique random password of 24 or more characters from a password manager. Keep it there. A public repository lets other readers download the encrypted archive. Without this secret the workflow verifies and discards the binaries.
- DS_GOOGLE_SERVICES_B64 — optional Base64 of frontend/google-services.json for Analytics. Use the Android client configuration only. Never supply a service account or database credentials.
- DS_QA_P12_B64 and DS_QA_PASSWORD — optional pair for installing updates over your local QA app. Use the existing test.p12 and contents of test.pass for alias qa. With neither set, a fresh key is generated each run. A different key prevents an in-place update. Preserve app data by using the matching key.

To copy each value individually in PowerShell, run one line, paste into the matching secret, then clear the clipboard. Use a trusted computer with clipboard history and sync disabled.

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\doclink\frontend\google-services.json')) | Set-Clipboard
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\.android\docsahayak-qa\test.p12")) | Set-Clipboard
(Get-Content "$HOME\.android\docsahayak-qa\test.pass" -Raw).Trim() | Set-Clipboard
Set-Clipboard -Value 'cleared'
```

After merging, choose Actions → DocSahayak Android → Run workflow → main. Leave signing off for normal builds. Download the artifact ZIP from the completed run within three days. Extract the ZIP, then open DocSahayak.7z with 7-Zip and your archive password. Check SHA256SUMS and install the extracted APK with `adb install -r .\DocSahayak.apk`. Test cold launch with Metro stopped.

## Optional Play test signing

Prefer keeping the upload key offline and signing the downloaded unsigned AAB locally. If you choose cloud signing, first restrict access to the workflow and verify the upload certificate in Play Console. For manual main runs only, the sign_bundle checkbox uses DS_UPLOAD_KEYSTORE_B64 (Base64 upload keystore), DS_UPLOAD_ALIAS, DS_UPLOAD_STORE_PASSWORD and DS_UPLOAD_KEY_PASSWORD. The signed AAB is still a test build. Set a new android.versionCode in frontend/app.json for each subsequent Play upload. Local Gradle builds do not use EAS remote version increments. Verify the certificate and test through Play before release.
