// Robust itch.io free-asset downloader (retry on 522/timeout, in-page fetch for download_url)
// Usage: node tools/itch_dl.cjs <gameUrl> <outFile> [fileMatchSubstr]
const fs = require('fs');
const path = require('path');
const { launch } = require('./_env.cjs');

const gameUrl = process.argv[2].replace(/\/+$/, '');
const outFile = process.argv[3];
const matchName = process.argv[4] || '';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function gotoRetry(page, url, tries = 10) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      const st = r ? r.status() : 0;
      if (st && st < 400) return true;
      console.log('goto status', st, 'attempt', i);
    } catch (e) {
      console.log('goto err', e.message.split('\n')[0], 'attempt', i);
    }
    await sleep(1200 + i * 400);
  }
  return false;
}

(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: UA });
  const page = await ctx.newPage();

  const purchaseUrl = gameUrl + '/purchase';
  let dlUrl = null;
  for (let attempt = 0; attempt < 10 && !dlUrl; attempt++) {
    if (!(await gotoRetry(page, purchaseUrl))) continue;
    const out = await page.evaluate(async () => {
      const m = document.querySelector('meta[name=csrf_token]');
      if (!m) return { err: 'no csrf meta' };
      const u = location.pathname.replace(/\/purchase$/, '') + '/download_url';
      try {
        const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRFToken': m.content }, body: 'csrf_token=' + encodeURIComponent(m.content), credentials: 'include' });
        const t = await r.text();
        let j = null; try { j = JSON.parse(t); } catch (e) { }
        return { status: r.status, url: j && j.url, raw: t.slice(0, 200) };
      } catch (e) { return { err: e.message }; }
    });
    console.log('download_url ->', JSON.stringify(out).slice(0, 220));
    if (out && out.url) dlUrl = out.url;
    else await sleep(1500);
  }
  if (!dlUrl) throw new Error('could not get download url');

  if (!(await gotoRetry(page, dlUrl))) throw new Error('download page unavailable');
  await page.waitForTimeout(800);
  const files = await page.evaluate(() => Array.from(document.querySelectorAll('.upload')).map(u => { const a = u.querySelector('a.download_btn'); return { t: u.innerText || '', id: a ? a.getAttribute('data-upload_id') : null }; }));
  console.log('files:', JSON.stringify(files).slice(0, 800));
  const target = files.find(f => f.t && f.t.includes(matchName)) || files[0];
  if (!target || !target.id) throw new Error('no file button');
  console.log('picked upload', target.id, target.t.replace(/\n/g, ' '));

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  let signed = null;
  for (let i = 0; i < 5 && !signed; i++) {
    const respP = page.waitForResponse(r => /\/file\//.test(r.url()), { timeout: 30000 }).catch(() => null);
    await page.click(`a.download_btn[data-upload_id="${target.id}"]`).catch(e => console.log('click err', e.message.split('\n')[0]));
    const resp = await respP;
    if (resp && resp.ok()) {
      try { const j = JSON.parse(await resp.text()); if (j && j.url) signed = j.url; } catch (e) { }
    }
    if (!signed) await sleep(1500);
  }
  if (!signed) throw new Error('no signed url');
  console.log('signed ok', signed.slice(0, 90));

  for (let i = 0; i < 6; i++) {
    try {
      const r = await ctx.request.get(signed, { timeout: 600000 });
      if (r.ok()) {
        const buf = await r.body();
        if (buf.length > 100000) { fs.writeFileSync(outFile, buf); console.log('saved', outFile, buf.length); break; }
        console.log('too small', buf.length);
      } else console.log('status', r.status());
    } catch (e) { console.log('file err', e.message.split('\n')[0]); }
    await sleep(2000);
  }
  await browser.close();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });