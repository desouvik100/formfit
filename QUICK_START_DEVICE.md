# 📱 Quick Start - Run on Your Android Device

## 🚀 Super Easy Method (5 Minutes)

### What You Need:
- ✅ Android phone with Expo Go app installed
- ✅ Phone and PC on **same WiFi network**
- ✅ That's it!

---

## Step-by-Step:

### 1. Install Expo Go on Phone (2 minutes)

Open Play Store and install:
**"Expo Go"** by Expo

Or use this link on your phone:
https://play.google.com/store/apps/details?id=host.exp.exponent

---

### 2. Run the Launcher (1 minute)

**Double-click this file:**
```
START_ON_DEVICE.bat
```

This will:
- ✅ Start backend server (Port 3008)
- ✅ Start Expo dev server
- ✅ Show QR code

**Two new windows will open:**
- Window 1: Backend server logs
- Window 2: Expo with QR code

---

### 3. Scan QR Code on Phone (1 minute)

1. Open **Expo Go** app on your Android phone
2. Tap **"Scan QR code"** button
3. Point camera at the QR code in Window 2
4. App will start loading!

**Wait 15-30 seconds** (first load is slower)

---

### 4. Test the App! (1 minute)

You should see:
- ✅ Onboarding screens (first time only)
- ✅ DocSahayak home screen
- ✅ "Backend connected" status

**Try this:**
1. Navigate to **Studio → PDF to DOCX**
2. Select a PDF file
3. Watch it convert!

---

## 🔧 Troubleshooting

### Problem: "Backend offline" in app

**Solution 1 - Check IP Address:**

1. Look at the Expo window (Window 2)
2. Find the line that says: `Metro waiting on exp://XXX.XXX.XXX.XXX:8081`
3. That `XXX.XXX.XXX.XXX` is your computer's IP address

4. Open: `frontend/src/config/api.js`
5. Update line 8:
   ```javascript
   export const REAL_DEVICE_URL = 'http://XXX.XXX.XXX.XXX:3008';
   ```
6. Save file
7. In Expo Go app: Shake phone → Reload

**Solution 2 - Check Backend:**

1. Look at Backend window (Window 1)
2. Should show: `🚀 DocSahayak API Server Started - Port: 3008`
3. If not running, restart: `START_ON_DEVICE.bat`

**Solution 3 - Check WiFi:**

Both phone and PC must be on **same WiFi network**:
- PC: Check WiFi name in taskbar
- Phone: Settings → WiFi → Check connected network
- Must match!

---

### Problem: QR code not scanning

**Solution:**

In Expo Go app:
1. Tap **"Enter URL manually"**
2. Type: `exp://XXX.XXX.XXX.XXX:8081`
   (Replace XXX.XXX.XXX.XXX with your PC's IP from ipconfig)

---

### Problem: App loads but crashes

**Solution:**

```bash
# In a terminal:
cd d:\doclink\frontend
npx expo start --clear
```

Then scan QR code again.

---

### Problem: "Cannot connect to Metro"

**Solution:**

Windows Firewall might be blocking:

1. Press Windows key
2. Type "Firewall"
3. Click "Windows Defender Firewall"
4. Click "Allow an app through firewall"
5. Click "Change settings"
6. Find "Node.js" and check both Private and Public
7. Click OK
8. Restart both servers

**Or temporarily:** Disable firewall for testing

---

## 📱 What You'll See

### On First Launch:
```
Screen 1: "Create Perfect Documents" (Onboarding)
Screen 2: "Convert Anything"
Screen 3: "Privacy First"
→ Tap "Get Started"
→ Home screen appears
```

### On Home Screen:
```
- Recent documents (empty first time)
- Quick action buttons
- Studio menu
- Backend status indicator (green = connected)
```

### When Converting:
```
1. Select file
2. Upload progress
3. "Processing..." (10-30 seconds)
4. Download button appears
5. File saved to phone
```

---

## 🎯 Tips for Best Experience

### Hot Reload Works!
- Edit code in VSCode
- Save file (Ctrl+S)
- App updates automatically on phone
- No need to scan QR again!

### Shake Phone Menu:
- Shake phone while app is open
- Menu appears with options:
  - Reload (refresh app)
  - Performance monitor
  - Element inspector
  - Toggle Fast Refresh

### Keep Servers Running:
- Don't close the two command windows
- Backend and Expo must stay running
- If you close them, run `START_ON_DEVICE.bat` again

---

## 📊 Backend Status Check

**Test if backend is working:**

Open phone browser and visit:
```
http://YOUR_PC_IP:3008/api/v1/health
```

Should see:
```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "operational",
    "database": "configured"
  }
}
```

If this works in browser but not in app, the IP in `api.js` is wrong.

---

## 🔍 Find Your IP Address

### Method 1 - From START_ON_DEVICE.bat:
The script shows your IP at the end.

### Method 2 - Command Line:
```bash
ipconfig
```
Look for: **"Wireless LAN adapter Wi-Fi"** → **"IPv4 Address"**

### Method 3 - From Expo:
Look at the Expo window for: `exp://192.168.X.X:8081`

---

## ⚡ Advanced: USB Debugging (Faster)

If WiFi is slow or unreliable:

1. **Enable Developer Options on Phone:**
   - Settings → About Phone
   - Tap "Build Number" 7 times
   - Developer options unlocked!

2. **Enable USB Debugging:**
   - Settings → Developer Options
   - Turn on "USB debugging"

3. **Connect USB Cable:**
   ```bash
   # Verify connection:
   adb devices
   ```

4. **Run on Device:**
   ```bash
   cd d:\doclink\frontend
   npx expo run:android
   ```

App installs and runs directly via USB!

---

## 🚫 Stop Servers

**To stop everything:**

1. Close the two command windows (Backend and Expo)
2. Or press `Ctrl+C` in each window

**Or run:**
```
STOP_DOCSAHAYAK.bat
```

---

## ✅ Success Checklist

- [ ] Expo Go installed on phone
- [ ] Phone and PC on same WiFi
- [ ] Double-clicked `START_ON_DEVICE.bat`
- [ ] Two windows opened (Backend + Expo)
- [ ] Backend shows: "🚀 DocSahayak API Server Started"
- [ ] Expo shows QR code
- [ ] Scanned QR code in Expo Go app
- [ ] App loaded on phone
- [ ] Completed onboarding (or skipped)
- [ ] See "Backend connected" status
- [ ] Tested document conversion
- [ ] It works! 🎉

---

## 📞 Still Having Issues?

**Common IP addresses to try:**

If `192.168.2.78:3008` doesn't work, try:
- `192.168.1.X:3008` (common home WiFi)
- `192.168.0.X:3008` (alternative home WiFi)
- `10.0.0.X:3008` (some routers)

**Check which one is yours with `ipconfig`**

**Update in:**
`frontend/src/config/api.js` line 8

---

**Ready? Double-click `START_ON_DEVICE.bat` and let's go! 🚀**
