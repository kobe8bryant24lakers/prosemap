// Photograph the product page's first screen as the card that chat apps and social sites show for a shared link.
// Run after the pictures in website/assets are final. Usage: node scripts/capture-social.mjs
import { chromium } from '@playwright/test';

const site = new URL(process.env.PROSEMAP_SITE ?? '../website/', import.meta.url), browser = await chromium.launch();
for (const [path, name] of [['index.html', 'en'], ['zh/index.html', 'zh-CN']]) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
  await page.goto(new URL(path, site).href);
  // A card is small: only the headline, the one-line explanation and the app.
  await page.addStyleTag({ content: '.skip-link,header,.actions,.fine,.sea::before{display:none!important}.hero>.wrap{padding-top:58px!important}.hero figure{margin-top:44px!important}.hero .sea img{margin-top:-6px}.hero-copy .lead{font-size:21px;max-width:30em!important}' });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.querySelectorAll('.hero img')].map(image => image.decode())); });
  await page.screenshot({ path: new URL(`assets/social-${name}.jpg`, site).pathname, type: 'jpeg', quality: 88 });
  await page.close();
}
await browser.close();
