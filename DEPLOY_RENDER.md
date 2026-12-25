# Deploy NSCT Free on Render & Install as a Phone App

Follow these steps to put **NSCT — Organic Compost Care** live on your free Render account and install it on Android & iPhone as a full-screen mobile app.

---

### Step 1 — Upload the `compost-coach` folder to GitHub
1. Sign in to GitHub (the account connected to your Render dashboard) and open https://github.com/new
2. Create an empty repository named **`nsct-compost`** (leave README and `.gitignore` unchecked).
3. Inside the `compost-coach` folder, run:
   ```bash
   git init
   git add .
   git commit -m "Initial NSCT Compost app"
   git branch -M main
   git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/nsct-compost.git
   git push -u origin main
   ```

### Step 2 — Deploy Free on Your Existing Render Account (~2–3 minutes)
1. Open https://dashboard.render.com
2. Click **New +** → **Blueprint** (this creates a separate app and will NOT affect any existing app on your account).
3. Select **`nsct-compost`** → click **Apply**.
4. Render reads `render.yaml` and `Dockerfile` (Free plan, Node 24) and gives you a live HTTPS URL like `https://nsct-compost.onrender.com`.

### Step 3 — Install NSCT on Any Phone (Android & iPhone)
- **Android (Chrome):** Open your Render link → tap **Install App** (top-right) or tap **⋮ → Install app**. The **NSCT** app icon appears on the Home Screen and opens full-screen!
- **iPhone (Safari):** Open your Render link → tap **Share** → **Add to Home Screen** → **Add**.
- **On-Phone Backup:** Saved reports are automatically backed up on the device and auto-restored if Render Free sleeps and restarts!

### Optional — Create a Shareable Android `.apk` File (Free)
1. After Step 2 is live, open https://www.pwabuilder.com
2. Paste your live Render URL (`https://nsct-compost.onrender.com`) → click **Start** → **Package For Stores** → **Android** → download the generated `.apk` package!
