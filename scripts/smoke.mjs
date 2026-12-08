// Дымовой тест интерфейса (V-3): все страницы × 2 темы × 2 ширины, один опыт на странице,
// без ошибок консоли и горизонтальной прокрутки. Снимки — в папку из аргумента (по умолчанию shots/).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2), full = args.includes('--full'), out = args.find(a => !a.startsWith('--')) || 'shots';
await mkdir(out, { recursive: true });
const root = resolve('dist'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  let p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (p.endsWith('/')) p = join(p, 'index.html');
  try { const f = await readFile(p); res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); res.end(f); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;

// страница → опыт, который запускаем (быстрый расчётный или короткий живой)
const pages = { '': null, neuron: 'fi', network: 'stdp', memory: 'recall', assemblies: 'noinh', workspace: 'control', choice: 'tone', sleep: 'replays', perception: 'occlusion', agent: 'lesion', evolution: 'genes' };
const browser = await chromium.launch();
const errors = [], frames = [];
const combos = [[1280, 900, 'light'], [390, 844, 'dark'], ...(full ? [[1280, 900, 'dark'], [390, 844, 'light']] : [])];
for (const [w, h, theme] of combos) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: 'no-preference' });
  page.on('console', m => { if (m.type() === 'error') errors.push(`${w} ${theme}: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`${w} ${theme}: ${e.message}`));
  await page.goto(url, { waitUntil: 'networkidle' }).catch(() => page.goto(url));
  for (const [hash, exp] of Object.entries(pages)) {
    await page.evaluate(x => { location.hash = x; }, hash);
    await page.waitForTimeout(1200);
    const name = hash || 'home';
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    if (overflow) errors.push(`${w} ${theme} ${name}: горизонтальная прокрутка`);
    if (hash) {
      // время кадра (R-1): средний интервал requestAnimationFrame за 1 с
      const ft = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r((performance.now() - t0) / n); }; requestAnimationFrame(f); }));
      frames.push(`${name}: ${ft.toFixed(1)} мс`);
      const status = await page.locator('.status').textContent();
      if (!status || status.length < 10) errors.push(`${w} ${theme} ${name}: пустая строка состояния`);
      await page.screenshot({ path: `${out}/${name}-${w}-${theme}.png`, fullPage: false });
      if (exp && w === 1280) {
        const card = page.locator(`#exp-${exp}`);
        await card.locator('button.primary').click();
        await card.locator('.caption, .result').first().waitFor({ timeout: 60000 }).catch(() => errors.push(`${name}/${exp}: опыт не завершился`));
        if (theme === 'light') await card.screenshot({ path: `${out}/${name}-exp-${exp}.png` });
      }
      if (w === 1280 && theme === 'light') await page.screenshot({ path: `${out}/${name}-full.png`, fullPage: true });
    } else await page.screenshot({ path: `${out}/${name}-${w}-${theme}.png`, fullPage: true });
  }
  await page.close();
}
// P-14: при reduced motion модель стартует на паузе
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await page.goto(url + '#network'); await page.waitForTimeout(800);
  const label = await page.locator('.console button.primary').first().textContent();
  if (label !== 'Пуск') errors.push('reduced motion: модель не на паузе');
  await page.close();
}
await browser.close(); server.close();
console.log('время кадра (1280, светлая):\n  ' + frames.slice(0, 10).join('\n  '));
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('ok: без ошибок');
