# 📱 Run DocSahayak on Android Device

## Method 1: Expo Go (Easiest - 2 minutes)

### Prerequisites:
- ✅ Phone and PC on same WiFi
- ✅ Expo Go app installed on phone

### Steps:

1. **Start Backend Server**
   ```bash
   cd d:\doclink
   node src\server.js
   ```
   Wait for: `🚀 DocSahayak API Server Started - Port: 3008`

2. **Start Expo Dev Server**
   ```bash
   cd d:\doclink\frontend
   npx expo start
   ```

3. **Scan QR Code**
   - Open **Expo Go** app on phone
   - Tap "Scan QR code"
   - Scan the QR code in terminal
   - App will load in 15-30 seconds

4. **Test Features**
   - Try document conversion
   - Should see "✅ Backend connected"

---

## Method 2: Development Build (Recommended for Testing Ads)

### Why: Expo Go doesn't support all native modules (like Google Ads)

### Steps:

1. **Build Development APK**
   ```bash
   cd d:\doclink\frontend
   npx eas-cli login
   npx eas-cli build --profile development --platform android
   ```
   
   This will:
   - Build APK in cloud (10-15 minutes)
   - Download link sent to email
   - Install APK on device

2. **Install APK on Device**
   - Download APK from EAS email
   - Transfer to phone via USB or download directly
   - Install APK
   - Enable "Install from unknown sources" if prompted

3. **Start Development Server**
   ```bash
   cd d:\doclink\frontend
   npx expo start --dev-client
   ```

4. **Open App on Phone**
   - App should connect automatically
   - Or shake phone → "Enter URL manually" → type IP address

---

## Method 3: USB Debugging (Fastest Loading)

### Prerequisites:
- USB cable
- Developer options enabled on phone
- USB debugging enabled

### Steps:

1. **Enable Developer Options**
   - Go to Settings → About Phone
   - Tap "Build Number" 7 times
   - Developer options unlocked!

2. **Enable USB Debugging**
   - Settings → Developer Options
   - Turn on "USB debugging"

3. **Connect Phone via USB**
   ```bash
   # Verify connection
   adb devices
   
   # Should show:
   # List of devices attached
   # XXXXXXXX  device
   ```

4. **Run on Device**
   ```bash
   cd d:\doclink\frontend
   npx expo run:android
   ```
   
   This will:
   - Build and install app automatically
   - Launch app on connected device
   - Hot reload when you save files

---

## Method 4: Production APK (For Beta Testing)

### For sharing with testers:

1. **Build Production APK**
   ```bash
   cd d:\doclink\frontend
   npx eas-cli build --profile preview --platform android
   ```

2. **Download and Install**
   - Get download link from EAS
   - Share APK file with testers
   - Install on any Android device

---

## 🔧 Troubleshooting

### Issue: "Cannot connect to Metro"

**Solution:**
```bash
# Check firewall (Windows)
netsh advfirewall firewall add rule name="Expo" dir=in action=allow protocol=TCP localport=8081

# Or temporarily disable firewall
```

### Issue: "Backend offline" in app

**Solution:**
1. Check backend is running: `curl http://localhost:3008/api/v1/health`
2. Find your computer's IP: `ipconfig` (look for IPv4)
3. Update `frontend/src/config/api.js`:
   ```javascript
   export const REAL_DEVICE_URL = 'http://YOUR_ACTUAL_IP:3008';
   ```
4. Restart Expo: `r` in terminal

### Issue: Ads not showing in Expo Go

**Solution:** Expo Go doesn't support react-native-google-mobile-ads. Build development client instead (Method 2).

### Issue: "INSTALL_FAILED_UPDATE_INCOMPATIBLE"

**Solution:**
```bash
# Uninstall old app first
adb uninstall com.souvikde.docsahayak

# Then install new one
npx expo run:android
```

---

## 📱 Quick Start (Copy-Paste)

### Terminal 1 - Backend:
```bash
cd d:\doclink && node src\server.js
```

### Terminal 2 - Frontend:
```bash
cd d:\doclink\frontend && npx expo start
```

### On Phone:
1. Open Expo Go app
2. Scan QR code from Terminal 2
3. Wait for app to load
4. Test document conversion! 🎉

---

## 🎯 Recommended Workflow

**For Development:**
- Use Expo Go (Method 1) for quick UI testing
- Use USB debugging (Method 3) for fastest reload

**For Testing Ads:**
- Use Development Build (Method 2)

**For Beta Testing:**
- Use Production APK (Method 4)

---

## 📊 Expected Results

**On First Load:**
- Onboarding screens (3 screens)
- Skip or complete onboarding
- Home screen appears

**When Backend Connected:**
- Status bar shows "Backend online" or green indicator
- Document conversion works
- File uploads succeed

**When Backend Offline:**
- Status bar shows "Backend offline"
- Core features still work (image editing)
- Conversion features show "Requires internet"

---

**Which method do you want to use?**
1. Expo Go (quickest, no ads)
2. Development Build (full features, with ads)
3. USB Debugging (fastest development)
4. Production APK (for sharing)

