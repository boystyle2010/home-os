const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [,, outDir, fps, dur, ...only] = process.argv;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('PAGEERR', e.message));
  await page.goto('file://' + path.resolve(__dirname, 'scene.html'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const times = only.length ? only.map(Number) : Array.from({ length: Math.round(dur * fps) }, (_, i) => i / fps);
  let i = 0;
  for (const t of times) {
    await page.evaluate(t => window.render(t), t);
    const name = only.length ? `t_${t.toFixed(2)}.png` : `f_${String(i).padStart(4, '0')}.jpg`;
    await page.screenshot({ path: path.join(outDir, name), ...(only.length ? {} : { type: 'jpeg', quality: 94 }) });
    i++;
  }
  await browser.close();
})();
