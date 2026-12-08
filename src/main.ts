import './ui/style.css';
import { MODULES } from './modules/registry';
import { Bench } from './ui/bench';
import { PLAN_HTML } from './ui/plan';
import { el } from './ui/dom';
import { watchTheme, onTheme } from './ui/theme';

{
  const nav = document.getElementById('tabs')!, main = document.getElementById('main')!;
  const plan = el('section', { id: 'plan', class: 'band', role: 'tabpanel' }); plan.innerHTML = PLAN_HTML; main.append(plan);
  const benches = new Map<string, Bench>();
  const tabs: [string, string][] = [['plan', 'Разбор и план'], ...MODULES.map(m => [m.hash, m.tab] as [string, string])];
  for (const [h, t] of tabs) nav.append(el('button', { role: 'tab', 'data-t': h, text: t, onclick: () => { location.hash = h; show(h); scrollTo(0, 0); } }));
  let cur = 'plan';

  function show(h: string) {
    if (!tabs.some(([x]) => x === h)) h = 'plan';
    cur = h;
    const m = MODULES.find(q => q.hash === h);
    if (m && !benches.has(h)) { const b = new Bench(m); benches.set(h, b); main.append(b.root); }
    for (const s of main.children) (s as HTMLElement).hidden = s.id !== h;
    nav.querySelectorAll('button').forEach(b => { const on = b.dataset.t === h; b.setAttribute('aria-selected', String(on)); if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
    const b = benches.get(h); if (b) b.dirty = true;
  }
  plan.querySelectorAll<SVGGElement>('.map g.go').forEach(g => g.addEventListener('click', () => { location.hash = g.dataset.go!; }));
  const cp = plan.querySelector<HTMLButtonElement>('#cp')!;
  cp.onclick = async () => { try { await navigator.clipboard.writeText(plan.querySelector('#code')!.textContent || ''); cp.textContent = 'Скопировано'; } catch { cp.textContent = 'Не удалось'; } setTimeout(() => (cp.textContent = 'Копировать'), 1500); };
  addEventListener('hashchange', () => { show(location.hash.slice(1)); scrollTo(0, 0); });

  watchTheme(); onTheme(() => benches.forEach(b => (b.dirty = true)));
  new ResizeObserver(() => benches.forEach(b => (b.dirty = true))).observe(document.body);
  show(location.hash.slice(1) || 'plan');

  let last = performance.now();
  const loop = (now: number) => { const b = benches.get(cur); if (b) b.frame(now - last); last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
