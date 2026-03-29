# SiteScan AI — Website Critic

AI-powered website auditing tool. Paste any URL, get a full report on UX, SEO, Performance, Accessibility, Content & Security in seconds.

**100% free to run** — uses Google Gemini Flash API (no credit card needed).

---

## Get Your FREE Gemini API Key (2 min)

1. Go to **[aistudio.google.com](https://aistudio.google.com)**
2. Sign in with your Google account
3. Click **"Get API Key"** → **"Create API key"**
4. Copy the key — done!

---

## Deploy to Vercel (Free)

### Step 1 — Push to GitHub
```bash
cd sitescan
git init
git add .
git commit -m "SiteScan AI"
# Create repo on github.com then:
git remote add origin https://github.com/YOUR_USERNAME/sitescan-ai.git
git push -u origin main
```

### Step 2 — Deploy on Vercel
1. Go to [vercel.com](https://vercel.com) → sign in with GitHub
2. Click **Add New Project** → import your repo
3. Hit **Deploy**

### Step 3 — Add your API key
1. Vercel dashboard → your project → **Settings → Environment Variables**
2. Add: Name = `GEMINI_API_KEY` · Value = your key from AI Studio
3. **Redeploy** → your app is live!

---

## Run Locally
```bash
npm install
cp .env.example .env
# Edit .env — add your GEMINI_API_KEY
npm run dev
# Open http://localhost:3000
```

---

## Project Structure
```
sitescan/
├── api/server.js       Express backend (Gemini API, rate limiting, security)
├── public/index.html   Full frontend (dark UI, animated results)
├── .env.example        Copy to .env and add your key
├── package.json
├── vercel.json         Vercel deployment config
└── README.md
```

Built with Express.js + Google Gemini Flash + vanilla HTML/CSS/JS
