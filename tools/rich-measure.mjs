// What the ?look=rich test costs, classic against rich: extra download, time until the models are in,
// draw calls, triangles and frame time over 12 s of a solo race on Savanna Loop, in a portrait phone window.
// Run: node tools/rich-measure.mjs [out.json]   (starts a web server on port 8000 if none answers)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASE = 'http://localhost:8000';
const RACE_MS = 12000, COUNTDOWN_MS = 3500;
const CAVEAT = 'Headless Chromium draws in software here, so frame times only compare the two looks with each other; they say nothing about a real phone.';

const answers = () => fetch(BASE + '/index.html').then((r) => r.ok, () => false);
let server = null;
if (!(await answers())) {
  server = spawn('python3', ['-m', 'http.server', '8000'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await answers()); i++) await new Promise((r) => setTimeout(r, 100));
}

const median = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };

async function run(browser, look) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [], extra = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('response', (r) => { const path = new URL(r.url()).pathname; if (path.includes('/rich/')) extra.push(path); });
  await page.addInitScript(() => {
    let ready = false;
    Object.defineProperty(window, '__richReady', { get: () => ready, set: (v) => { ready = v; window.__richAt = performance.now(); } });
  });
  // The quality level is pinned so that both looks draw the same amount of scenery.
  await page.goto(`${BASE}/?net=local&stats&quality=high${look === 'rich' ? '&look=rich' : ''}`);
  if (look === 'rich') await page.waitForFunction(() => window.__richReady, null, { timeout: 60000 });
  await page.getByText('Race now').click();
  await page.getByText('Start race').click();
  await page.locator('.hud:not([hidden])').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(COUNTDOWN_MS);
  const samples = await page.evaluate((ms) => new Promise((done) => {
    const frames = [], calls = [], triangles = [];
    let last = 0, start = 0;
    requestAnimationFrame(function step(now) {
      if (last) {
        const s = window.__kartStats();
        frames.push(now - last);
        calls.push(s.calls);
        triangles.push(s.triangles);
      } else start = now;
      last = now;
      if (now - start < ms) requestAnimationFrame(step);
      else done({ frames, calls, triangles });
    });
  }), RACE_MS);
  const info = await page.evaluate(() => ({ readyMs: window.__richAt ?? null, lib: window.__richStats ?? null }));
  await ctx.close();
  let raw = 0, gzip = 0;
  for (const path of new Set(extra)) {
    const file = readFileSync(ROOT + path.slice(1));
    raw += file.length;
    gzip += gzipSync(file).length;
  }
  return {
    extraRequests: extra.length, extraBytes: raw, extraGzipBytes: gzip, files: [...new Set(extra)],
    richReadyMs: info.readyMs == null ? null : Math.round(info.readyMs), loadRichMs: info.lib?.ms ?? null, modelBytes: info.lib?.bytes ?? null,
    drawCalls: median(samples.calls), triangles: median(samples.triangles),
    frameMs: +median(samples.frames).toFixed(1), frameP95Ms: +median(samples.frames, 0.95).toFixed(1), frames: samples.frames.length, errors,
  };
}

const out = { caveat: CAVEAT, window: '390x844 at 1x', quality: 'high (pinned)', raceSeconds: RACE_MS / 1000 };
try {
  const browser = await chromium.launch();
  try {
    for (const look of ['classic', 'rich']) out[look] = await run(browser, look);
  } finally {
    await browser.close();
  }
} finally {
  server?.kill();
}

const rows = [['', 'classic', 'rich'], ...[
  ['extra requests', 'extraRequests'], ['extra bytes', 'extraBytes'], ['extra bytes, gzip', 'extraGzipBytes'],
  ['ms from page start to models ready', 'richReadyMs'], ['ms inside loadRich', 'loadRichMs'],
  ['draw calls per frame (median)', 'drawCalls'], ['triangles per frame (median)', 'triangles'],
  ['frame ms (median)', 'frameMs'], ['frame ms (95th percentile)', 'frameP95Ms'], ['frames sampled', 'frames'],
].map(([label, k]) => [label, String(out.classic[k] ?? '-'), String(out.rich[k] ?? '-')])];
for (const [a, b, c] of rows) console.log(a.padEnd(36) + b.padStart(10) + c.padStart(10));
console.log('\n' + CAVEAT);
console.log('Times are against a server on this machine: a real network adds the download time.');
for (const look of ['classic', 'rich']) if (out[look].errors.length) console.log(`${look} errors: ${out[look].errors.join(' | ')}`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out, null, 2) + '\n');
