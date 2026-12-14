# FormFit Android Frontend

FormFit is a commercial-grade, privacy-respecting Android application for document preparation, passport photos, signature optimization, iterative image compression, and local PDF manipulation.

---

## 🚀 Key Features

### 1. Photo Studio & Passport Photo Maker
- Standard national dimensions: US Passport (2×2 in), India Passport (3.5×4.5 cm), Schengen Visa, UK HM Passport, Canada.
- Measurement units: `cm`, `mm`, `in`, and `px`.
- High precision DPI scaling (72, 150, 200, 300, 600 DPI).
- Background backdrop adjustments (White, Light Blue, Light Cream, Gray).
- Multi-photo sheet generator (1, 4, 6, 8 copies ready for 4×6 photo paper).
- Formats: JPG (with quality control) and PNG (lossless).

### 2. Signature Studio
- Automatic ink separation from paper shadows.
- User-adjustable threshold slider (20% to 90%).
- Dimension presets (140×60 px exam standard, 200×100 px bank/ID standard).
- Strict KB enforcement (e.g., guaranteed output ≤ 20 KB).
- Live before/after inspection preview.

### 3. Smart Image Compressor
- Preset file sizes: 10 KB, 20 KB, 50 KB, 100 KB, 200 KB, and custom KB targets.
- Binary search iterative quality optimization.
- Actual filesystem validation via `FileSystem.getInfoAsync`.
- Original vs compressed visual comparison with space savings percentage.

### 4. PDF Studio
- Convert single or multiple images into a clean PDF.
- Page reordering, page margins (0, 10mm, 20mm), page size (A4, Letter), and orientation (Portrait/Landscape).
- Merge multiple PDF documents locally using `pdf-lib`.
- Split PDF documents by page selection or range (e.g. "1-3, 5").
- 100% offline device processing — zero document transmission.

### 5. Requirements Presets
- Built-in presets for common examinations (UPSC, SSC, PAN card, Visas).
- Full custom preset creation, editing, and deletion.
- One-tap "Apply to Photo Studio" workflow.

### 6. Backend Integration & Cloud Resilience
- Health check (`GET /api/v1/health`)
- Remote configuration with 1-hour caching (`GET /api/v1/config`)
- User feedback submission with rate limiting (`POST /api/v1/feedback`)
- Google Play purchase token verification (`POST /api/v1/premium/verify`)
- **Dual Connection Strategy** for real devices and emulators:
  - Physical Phone (Expo Go on same Wi-Fi): `http://192.168.2.78:3005`
  - Android Emulator: `http://10.0.2.2:3005`
  - Automatic fallback & offline detection: the app tests both targets and falls back smoothly to offline mode if unreachable.
- Autonomous offline operation when backend is unavailable.

### 7. Google AdMob Monetization (Ad-Gated Strategy)
- Integrated official Google Mobile Ads test units:
  - Banner: `ca-app-pub-3940256099942544/6300978111`
  - Interstitial: `ca-app-pub-3940256099942544/1033173712`
  - Rewarded: `ca-app-pub-3940256099942544/5224354917`
- **Ad-Gated Operation Strategy** (per `FRONTEND_INTEGRATION.md`):
  - Every document export/save operation increments `operation_count` via `trackOperation()`.
  - An interstitial ad is prompted every `operationAdFrequency` operations (default: 3).
  - Strict 60-second cooldown (`interstitialCooldownSeconds`) ensures ads are never spammed.
  - Ads are never shown during active editing or cropping — only after save completion.
- 100% ad suppression for FormFit Pro users.

---

## 📱 Running the Application

### Start Development Server
```bash
cd frontend
npm start
```

### Run on Android Device / Emulator
```bash
cd frontend
npm run android
```

Press `a` in the terminal to launch the app on a connected Android device or emulator.
Scan the QR code with the Expo Go app for instant on-device testing.

---

## 🛠️ Build for Production (APK / AAB)

```bash
# Using EAS Build:
npx eas-cli build --platform android --profile production
```

