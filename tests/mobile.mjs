import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { webkit, devices } from 'playwright';

// Keep these browser regressions independent of production data and credentials.
process.env.VITE_SUPABASE_URL = 'https://fixture.invalid';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_local_test';
process.env.VITE_TURNSTILE_SITE_KEY = 'fixture-test-sitekey';
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await webkit.launch();
const failures = [];
const check = (name, condition) => {
  if (!condition) failures.push(name);
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}`);
};
async function pageFor(viewport, damagedStorage = false) {
  const context = await browser.newContext({ ...devices['iPhone 13'], viewport, screen: viewport, reducedMotion: 'reduce' });
  const page = await context.newPage();
  if (damagedStorage) await page.addInitScript(() => localStorage.setItem('tree-wishes-v1', '{invalid'));
  await page.route('https://fixture.invalid/**', route => route.fulfill({
    json: route.request().url().includes('/functions/v1/trees')
      ? { title: '测试树', greeting: '手机验收', isOwner: false, rows: [] }
      : [],
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
  }));
  await page.route('https://challenges.cloudflare.com/**', route => route.abort());
  return { context, page };
}
try {
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
    const { context, page } = await pageFor(viewport);
    const label = `${viewport.width}×${viewport.height}`;
    try {
      await page.goto(url + '#/tree/' + '0'.repeat(64));
      await page.waitForSelector('header strong a', { state: 'attached' });
      const home = page.locator('header strong a');
      const box = await home.boundingBox();
      check(`${label}: home link has a touch target`, box !== null && box.width >= 40 && box.height >= 34);
      if (box && box.width > 0 && box.height > 0) {
        await home.tap();
        await page.waitForURL(/#\/$/);
        check(`${label}: home tap returns to public tree`, page.url().endsWith('#/'));
      } else await page.goto(url + '#/');
      await page.waitForFunction(() => document.querySelector('footer')?.style.opacity === '1');
      await page.getByRole('button', { name: '写下心愿' }).tap();
      await page.waitForSelector('dialog[open] textarea');
      check(`${label}: wish field avoids sub-16px focus zoom`, await page.locator('dialog[open] textarea').evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 16));
      await page.goto(url + '#/create');
      await page.waitForSelector('.personal textarea');
      check(`${label}: personal form avoids sub-16px focus zoom`, await page.locator('.personal input,.personal textarea').evaluateAll(els => els.every(e => parseFloat(getComputedStyle(e).fontSize) >= 16)));
      const fit = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      check(`${label}: no horizontal overflow`, fit);
    } finally { await context.close(); }
  }
  const { context, page } = await pageFor({ width: 390, height: 844 }, true);
  try {
    await page.goto(url + '#/');
    let rendered = false;
    try { await page.waitForSelector('header', { timeout: 4000 }); rendered = true; } catch {}
    check('malformed legacy storage does not crash the cloud tree', rendered);
  } finally { await context.close(); }
} finally {
  await browser.close();
  await server.close();
}
assert.equal(failures.length, 0, failures.join('\n'));
