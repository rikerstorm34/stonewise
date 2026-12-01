// Browser sweep: opens every screen of the app (every lesson step, every 1983 review, every Go
// classic game stepped to the end, all sections) and reports script errors, failed requests,
// "NaN"/"undefined" text, sideways overflow, oversized icons and step buttons off screen.
// Needs Playwright + Chrome (not a dependency of the app). Serve the app on port 8123 first:
//   python3 -m http.server 8123 &   then   node tools/browser-sweep.mjs desk-dark [from] [to]
// Modes: desk-dark, desk-light, phone-dark, phone-light (env H = desktop height, default 820).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { URLS } from './browser-sweep-urls.mjs';
const [,, mode, startArg, endArg] = process.argv; // mode: desk-dark | phone-light
const urls = (process.env.URLS ? JSON.parse(fs.readFileSync(process.env.URLS, 'utf8')) : URLS).slice(Number(startArg || 0), Number(endArg || 1e9));
const phone = mode.startsWith('phone');
const theme = mode.endsWith('dark') ? 'dark' : 'light';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const ctx = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: Number(process.env.H || 820) } });
const p = await ctx.newPage();
let cur = '';
const problems = [];
const add = (kind, msg) => problems.push({ url: cur, kind, msg: String(msg).slice(0, 300) });
p.on('pageerror', (e) => add('pageerror', e.message));
p.on('console', (m) => { if (m.type() === 'error') add('console', m.text()); });
p.on('requestfailed', (r) => add('requestfailed', r.url() + ' ' + (r.failure() || {}).errorText));
p.on('dialog', (d) => { add('dialog', d.message()); d.dismiss(); });
await p.addInitScript((t) => { try { if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', '1'); localStorage.setItem('gts.settings', JSON.stringify({ theme: t })); localStorage.setItem('gts.theme', JSON.stringify(t)); localStorage.setItem('gts.cloud', JSON.stringify({ off: true, noted: true })); } } catch {} }, theme);
await p.goto('http://localhost:8123/#/');
await p.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
await p.waitForTimeout(800);
let n = 0;
for (const u of urls) {
  cur = u; n++;
  await p.evaluate((h) => { location.hash = h === '#/' ? '#/data' : '#/'; }, u); // force a hashchange
  await p.waitForTimeout(30);
  await p.evaluate((h) => { location.hash = h; }, u);
  try { await p.waitForFunction(() => !/Loading…/.test(document.getElementById('app')?.textContent || ''), null, { timeout: 8000 }); } catch { add('timeout', 'still loading'); }
  await p.waitForTimeout(u.includes('insights') || u.includes('patterns') ? 1200 : 150);
  if (u.includes('/go/classics/')) {
    const last = await p.$('[data-go=last]');
    if (!last) add('classics', 'no step buttons');
    else {
      const vis = await last.isVisible();
      const box = await last.boundingBox();
      if (!vis || !box || box.y + box.height > (phone ? 844 - 70 : Number(process.env.H || 820))) add('classics', `step buttons off screen (y=${box && Math.round(box.y)})`);
      await last.click();
      const txt = await p.textContent('#cl-count');
      const [a, t] = txt.split('/').map((s) => Number(s.trim()));
      if (!(a === t && t > 0)) add('classics', 'count ' + txt);
      const stones = await p.$$eval('#board circle, #board use', (els) => els.length);
      if (stones < 5) add('classics', 'few stones drawn at the end: ' + stones);
      await p.click('[data-go=prev]'); await p.click('[data-go=first]');
    }
  }
  if (/^#\/review\/wc83|\/review\//.test(u)) {
    const bb = await p.$eval('[data-nav-move=last]', (e) => { const r = e.getBoundingClientRect(); return r.bottom; }).catch(() => null);
    if (bb === null || bb > (phone ? 844 - 70 : Number(process.env.H || 820))) add('review', 'step buttons off screen ' + bb);
  }
  const r = await p.evaluate((isPhone) => {
    const out = [];
    const app = document.getElementById('app');
    const text = app ? app.innerText : '';
    for (const bad of ['NaN', 'undefined', '[object Object]', 'Infinity']) {
      const re = new RegExp(`(^|[^A-Za-z])${bad.replace(/[[\]]/g, '\\$&')}([^A-Za-z]|$)`);
      const m = re.exec(text);
      if (m) out.push(['text', `"${bad}" in: …${text.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, ' ')}…`]);
    }
    const sw = document.documentElement.scrollWidth;
    if (sw > innerWidth + 1) {
      const wide = [...document.querySelectorAll('#app *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(-1)[0];
      out.push(['overflow', `page ${sw}px wide > ${innerWidth}: ${wide ? wide.tagName + '.' + wide.className : ''}`]);
    }
    for (const s of document.querySelectorAll('svg')) {
      const vb = s.getAttribute('viewBox') || '';
      const r = s.getBoundingClientRect();
      if (vb === '0 0 24 24' && (r.width > 64 || r.height > 64)) out.push(['icon', `icon ${Math.round(r.width)}×${Math.round(r.height)} in ${s.parentElement.className}`]);
    }
    if (!text.trim()) out.push(['empty', 'blank page']);
    return out;
  }, phone);
  for (const [k, m] of r) add(k, m);
  if (n % 100 === 0) console.error(mode, n, '/', urls.length, 'problems', problems.length);
}
fs.writeFileSync(`/tmp/sweep-${mode}-${startArg || 0}.json`, JSON.stringify(problems, null, 1));
for (const x of problems) console.log(x.kind, x.url, x.msg);
console.log(mode, 'done', urls.length, 'urls,', problems.length, 'problems');
await b.close();
