// Дымовой тест интерфейса: все вкладки, две темы, две ширины; падает при ошибках в консоли.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] || 'shots';
mkdirSync(out, { recursive: true });
const url = pathToFileURL(resolve('dist/index.html')).href;
const tabs = ['plan', 'memory', 'neurons', 'thought', 'choice', 'sleep', 'assemblies', 'perception', 'agent', 'evolution'];
const browser = await chromium.launch();
const errors = [];
for (const [w, h] of [[1280, 900], [390, 844]]) for (const theme of ['light', 'dark']) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: theme });
  page.on('console', m => { if (m.type() === 'error') errors.push(`${w} ${theme}: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`${w} ${theme}: ${e.message}`));
  await page.goto(url);
  for (const t of tabs) {
    await page.evaluate(x => { location.hash = x; }, t);
    await page.waitForTimeout(t === 'evolution' ? 2500 : 1500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    if (overflow) errors.push(`${w} ${theme} ${t}: горизонтальная прокрутка`);
    await page.screenshot({ path: `${out}/${t}-${w}-${theme}.png`, fullPage: false });
  }
  await page.close();
}
await browser.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('ok: без ошибок');
