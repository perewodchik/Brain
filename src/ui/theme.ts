import type { Palette } from '../core/types';

let K: Palette = { ink: '#111', mut: '#666', line: '#ddd', ex: '#0089ad', in: '#cf1f63', da: '#e2670b', bg: '#fff', panel: '#f2f4f7' };
const listeners: (() => void)[] = [];
export const palette = () => K;
export const onTheme = (f: () => void) => listeners.push(f);
export function readTheme() {
  const probe = document.createElement('i'); probe.style.display = 'none'; document.body.appendChild(probe);
  const g = (n: string) => { probe.style.color = `var(${n})`; return getComputedStyle(probe).color; };
  K = { ink: g('--ink'), mut: g('--mut'), line: g('--line'), ex: g('--ex'), in: g('--in'), da: g('--da'), bg: g('--bg'), panel: g('--panel') };
  probe.remove(); listeners.forEach(f => f());
}
export function watchTheme() {
  new MutationObserver(readTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readTheme); } catch { /* старые браузеры */ }
  readTheme();
}
