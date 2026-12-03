// Renders frontend/public/icons/apps/*.svg to 512 px WebP images next to them
// (run after gen-app-icons.py: node assets/render-app-icons.js; needs Playwright).
// The home screen shows the PNG: iOS Safari sometimes rasterises an SVG <img>
// at its CSS size inside composited layers, which looks jagged on Retina
// screens; a bitmap is always resampled from its full 512 px.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const dir = path.join(__dirname, '..', 'frontend', 'public', 'icons', 'apps');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.svg'))) {
    const svg = fs.readFileSync(path.join(dir, f), 'utf8');
    const png = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = 'data:image/svg+xml;base64,' + btoa(src);
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      c.getContext('2d').drawImage(img, 0, 0, 512, 512);
      return c.toDataURL('image/webp', 0.92);
    }, svg);
    fs.writeFileSync(path.join(dir, f.replace(/\.svg$/, '.webp')), Buffer.from(png.split(',')[1], 'base64'));
    console.log('rendered', f);
  }
  await browser.close();
})();
