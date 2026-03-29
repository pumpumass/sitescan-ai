import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(join(__dirname, '../public')));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 10,
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many scans. Please wait 15 minutes.' }
});
app.use('/api/', limiter);

async function callGemini(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY not configured. Add it to your Vercel environment variables.');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: controller.signal,
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 2048, responseMimeType: 'application/json' }
    })
  });
  clearTimeout(timeout);

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Gemini API error ${res.status}`);
  }

  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return JSON.parse(raw.replace(/```json|```/g, '').trim());
}

async function fetchSiteHTML(url) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return { html: '', meta: {} };
    const data = await res.json();
    const html = data.contents || '';
    return {
      html: html.slice(0, 8000).replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,''),
      meta: {
        title:       (html.match(/<title[^>]*>([^<]+)<\/title>/i))?.[1]?.trim() || null,
        description: (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i))?.[1]?.trim() || null,
        hasViewport: !!html.match(/<meta[^>]+name=["']viewport["']/i),
        h1Count:     (html.match(/<h1[^>]*>/gi)||[]).length,
        imgCount:    (html.match(/<img[^>]+>/gi)||[]).length,
        imgAlt:      (html.match(/<img[^>]+alt=["'][^"']+/gi)||[]).length,
        isHttps:     url.startsWith('https://'),
        htmlLength:  html.length
      }
    };
  } catch { return { html: '', meta: {} }; }
}

function buildPrompt(url, html, meta, categories) {
  const cats = categories.join(', ');
  return `You are an expert website auditor with 15+ years experience. Analyze brutally and honestly.

URL: ${url}
Page title: ${meta.title||'Not found'} | Meta desc: ${meta.description?'Present':'Missing'} | Viewport: ${meta.hasViewport} | H1s: ${meta.h1Count} | HTTPS: ${meta.isHttps} | Images: ${meta.imgCount} (${meta.imgAlt} with alt) | HTML: ~${Math.round((meta.htmlLength||0)/1024)}KB
${html?`HTML:\n\`\`\`html\n${html}\n\`\`\``:'No HTML fetched — analyze from URL/domain patterns.'}

Analyze these categories: ${cats}

Return ONLY this JSON (no markdown, no text before/after):
{"overallScore":<0-100>,"verdict":"<3-5 words>","summary":"<2 sentences>","categories":{"ux":{"score":<0-100>,"label":"UX & Design"},"seo":{"score":<0-100>,"label":"SEO"},"perf":{"score":<0-100>,"label":"Performance"},"a11y":{"score":<0-100>,"label":"Accessibility"},"content":{"score":<0-100>,"label":"Content"},"security":{"score":<0-100>,"label":"Security"}},"metrics":[{"label":"Page Title","value":"${meta.title?meta.title.slice(0,28):'Missing'}"},{"label":"Meta Desc","value":"${meta.description?'Present':'Missing'}"},{"label":"HTTPS","value":"${meta.isHttps?'Yes':'No'}"},{"label":"Viewport","value":"${meta.hasViewport?'Yes':'No'}"},{"label":"H1 Tags","value":"${meta.h1Count}"},{"label":"Alt Texts","value":"${meta.imgCount?meta.imgAlt+'/'+meta.imgCount:'Unknown'}"}],"findings":[{"severity":"critical|warning|good","category":"<cat>","title":"<8 words max>","description":"<1-2 specific actionable sentences>","icon":"<emoji>"}],"recommendations":[{"title":"<action title>","description":"<what to do and why>","impact":"High Impact|Medium Impact|Quick Win","effort":"Easy|Medium|Hard"}]}

Rules: findings=8-12 items mixed severities for categories ${cats}; recommendations=exactly 5 by priority; be brutally specific.`;
}

app.post('/api/scan', async (req, res) => {
  try {
    const { url, categories } = req.body;
    if (!url || typeof url !== 'string') return res.status(400).json({ error: 'URL is required.' });
    let cleanUrl = url.trim();
    if (!cleanUrl.startsWith('http')) cleanUrl = 'https://' + cleanUrl;
    try { new URL(cleanUrl); } catch { return res.status(400).json({ error: 'Invalid URL format.' }); }
    if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: 'GEMINI_API_KEY not configured.' });

    const cats = Array.isArray(categories) && categories.length ? categories : ['ux','seo','perf','a11y','content','security'];
    const { html, meta } = await fetchSiteHTML(cleanUrl);
    const report = await callGemini(buildPrompt(cleanUrl, html, meta, cats));
    res.json({ success: true, url: cleanUrl, generatedAt: new Date().toISOString(), ...report });
  } catch (err) {
    console.error('Scan error:', err.message);
    res.status(500).json({ error: err instanceof SyntaxError ? 'AI returned unexpected format. Try again.' : (err.message || 'Scan failed.') });
  }
});

app.get('/api/health', (_, res) => res.json({ status: 'ok', version: '1.0.0' }));
app.get('*', (_, res) => res.sendFile(join(__dirname, '../public/index.html')));

app.listen(PORT, () => console.log(`SiteScan AI running on http://localhost:${PORT}`));
