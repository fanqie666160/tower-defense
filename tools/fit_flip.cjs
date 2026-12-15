// fit_flip.cjs —— 批量在游戏内渲染 RIFLE_FIT 候选（翻转朝向后重新对位）
// 用法: node tools/fit_flip.cjs <批次名> "<q1>" "<q2>" ...
const { launch, outDir } = require('./_env.cjs');
const path = require('path');
const { execFileSync } = require('child_process');

(async () => {
  const tag = process.argv[2] || 'flip';
  const queries = process.argv.slice(3);
  const W = 1280, H = 800;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const dir = outDir('手部建模');
  const files = [];
  for (let i = 0; i < queries.length; i++) {
    const qs = queries[i];
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.goto('http://127.0.0.1:8099/index.html?' + qs, { waitUntil: 'load', timeout: 60000 });
    try { await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 }); } catch (e) { console.log('[warn] glb not ready', qs); }
    try { await page.waitForSelector('#startBtn', { timeout: 20000 }); await page.click('#startBtn'); } catch (e) { }
    await page.waitForTimeout(900);
    await page.keyboard.press('1'); await page.waitForTimeout(1500);
    try { await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); } catch (e) { }
    await page.waitForTimeout(1000);
    await page.keyboard.press('1'); await page.waitForTimeout(400);
    await page.keyboard.press('1'); await page.waitForTimeout(900);
    const f = path.join(dir, tag + '_' + i + '.png');
    await page.screenshot({ path: f });
    files.push(f);
    console.log('SHOT', i, f);
    await page.close();
  }
  await browser.close();
  // 拼图
  const py = `from PIL import Image, ImageDraw\nfiles=${JSON.stringify(files)}\nW,H=640,400\ncols=3\nrows=(len(files)+cols-1)//cols\nsheet=Image.new('RGB',(W*cols,H*rows))\nfor k,f in enumerate(files):\n    im=Image.open(f).resize((W,H),Image.LANCZOS)\n    d=ImageDraw.Draw(im); d.rectangle([0,H-22,80,H],fill=(0,0,0)); d.text((6,H-20),'${tag}_'+str(k),fill=(255,255,0))\n    sheet.paste(im,((k%cols)*W,(k//cols)*H))\nsheet.save(r'${path.join(dir, tag + '_sheet.png')}')\nprint('SHEET ok')\n`;
  try { console.log(execFileSync('python', ['-c', py]).toString().trim()); } catch (e) { console.log('montage fail', String(e)); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });