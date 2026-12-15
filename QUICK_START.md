# ⚡ QUICK START - 3 Commands to Test Everything

**Goal:** Get backend running and test conversions in under 5 minutes

---

## 🚀 Step 1: Pre-Flight Check (30 seconds)

**Double-click:** `test-backend.bat`

This checks:
- ✅ Node.js installed
- ✅ npm installed
- ⚠️ LibreOffice installed (if missing, see below)
- ✅ Dependencies installed
- ✅ Temp directories created

**If LibreOffice is missing:**
1. Download: https://www.libreoffice.org/download/download/
2. Install (5 minutes)
3. Re-run `test-backend.bat`

---

## 🏃 Step 2: Start Backend (1 second)

**Double-click:** `start-backend.bat`

**Expected output:**
```
╔════════════════════════════════════════════════════════════╗
║  🚀 DocSahayak API Server Started                             ║
║  Port:        3005                                         ║
╚════════════════════════════════════════════════════════════╝

[INFO] Temporary directories initialized
[INFO] Cleanup schedule started
```

**Keep this window open!** (Server must run while testing)

---

## ✅ Step 3: Test Health (10 seconds)

**Double-click:** `test-health.bat` (in NEW window)

**Expected:**
```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "operational"
  }
}
```

**If you see this → Backend is working! ✅**

---

## 🎯 Step 4: Test Conversion (2 minutes)

### Quick Test with PowerShell:

1. **Create a test PDF** (or use any small PDF file)
2. **Open PowerShell** in `d:\doclink`
3. **Run:**
   ```powershell
   .\test-conversion.ps1 -FilePath "test.pdf" -ConversionType "pdf-to-docx"
   ```

**Expected output:**
```
========================================
DocSahayak Document Conversion Test
========================================

[1/4] File Information:
  Name: test.pdf
  Size: 2.3 MB

[2/4] Uploading file...
  [OK] File uploaded successfully!
  Job ID: a7f3c8e1-4b9d-4f2a-8c3e-9d7a6b5c4e3f

[3/4] Waiting for conversion...
  Attempt 1/30 - Status: pending
  Attempt 2/30 - Status: processing
  Attempt 3/30 - Status: processing
  Attempt 4/30 - Status: completed
  [OK] Conversion completed!
  Conversion time: 12.5 seconds

[4/4] Downloading converted file...
  [OK] Downloaded: converted_test.docx
  Size: 1.8 MB

========================================
CONVERSION SUCCESSFUL!
========================================
```

**Check:** File `converted_test.docx` appears → Open in Word to verify!

---

## 🎊 If All Tests Pass

**Congratulations!** Your backend is working perfectly!

**Next Steps:**
1. ✅ Test with React Native frontend
2. ✅ Deploy to production
3. ✅ Celebrate! 🎉

---

## 🐛 If Something Fails

### Error: "Port 3005 is already in use"

**Fix:**
```cmd
netstat -ano | findstr :3005
taskkill /PID <PID> /F
```

Or change port in `.env`:
```
PORT=3006
```

---

### Error: "LibreOffice not found"

**Fix:**
1. Install LibreOffice: https://www.libreoffice.org/download/download/
2. Restart terminal
3. Run `test-backend.bat` again

---

### Error: "Cannot connect" in frontend

**On Real Device:**
1. Get your computer's IP address:
   ```cmd
   ipconfig
   ```
2. Update `frontend/src/config/api.js`:
   ```javascript
   export const BACKEND_URL = 'http://192.168.x.x:3005';
   ```

**On Android Emulator:**
```javascript
export const BACKEND_URL = 'http://10.0.2.2:3005';
```

---

## 📚 More Detailed Testing

**For comprehensive testing:**
- Read: `START_AND_TEST.md`
- Covers: Error scenarios, rate limiting, frontend integration

**For deployment:**
- Read: `DEPLOYMENT_CHECKLIST.md`
- Choose: Render.com / Railway.app / Fly.io

---

## 🎯 Success Checklist

After running all tests:

- [ ] `test-backend.bat` - All checks pass
- [ ] `start-backend.bat` - Server starts
- [ ] `test-health.bat` - Returns success
- [ ] `test-conversion.ps1` - Converts file successfully
- [ ] Converted file opens in Word/PDF reader
- [ ] Text is preserved correctly

**All checked?** → **READY TO DEPLOY!** 🚀

---

## 🚀 Deploy Now

**Render.com (Recommended):**
```bash
# 1. Push to GitHub
git add .
git commit -m "feat: Document conversion ready"
git push origin main

# 2. Go to: https://render.com
# 3. Create new Web Service
# 4. Connect GitHub repo
# 5. Deploy!
```

**Railway.app:**
```bash
npm install -g @railway/cli
railway login
railway init
railway up
```

**Fly.io:**
```bash
fly auth login
fly launch
fly deploy
```

---

## 💡 Pro Tips

**Speed up testing:**
- Keep backend running (`start-backend.bat`)
- Use small test files (< 1MB)
- Test PDF→DOCX first (no LibreOffice needed)

**Before production:**
- Set strong MongoDB password
- Configure CORS to your domain only
- Set up monitoring
- Test rate limiting works

---

## 📞 Need Help?

**Check these files:**
- `START_AND_TEST.md` - Detailed testing guide
- `FIXES_APPLIED.md` - What was changed
- `CTO_FINAL_STATUS.md` - Project status
- `DEPLOYMENT_CHECKLIST.md` - Deployment guide

**Common Issues:**
- Backend won't start → Check logs, verify port available
- Conversion fails → Check LibreOffice installed
- Frontend can't connect → Update BACKEND_URL with IP address
- Rate limit exceeded → Wait 1 hour or test with different IP

---

**Quick Start Version:** 1.0  
**Last Updated:** 2026-11-10  
**Estimated Time:** 5 minutes

**TL;DR:**
1. Run `test-backend.bat`
2. Run `start-backend.bat`
3. Run `test-health.bat`
4. Run `.\test-conversion.ps1 -FilePath "test.pdf"`
5. Deploy! 🚀
