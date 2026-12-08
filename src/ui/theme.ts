import type { Palette } from '../core/types';

/** Палитра рисунков из CSS-переменных: тема меняется вместе со страницей. */
export function palette(): Palette {
  const cs = getComputedStyle(document.documentElement), v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    paper: v('--paper'), ink: v('--ink'), ink2: v('--ink-2'), rule: v('--rule'), wash: v('--wash'),
    exc: v('--exc'), inh: v('--inh'), rew: v('--rew'),
    cat: [v('--c0'), v('--c1'), v('--c2'), v('--c3'), v('--c4'), v('--c5')],
  };
}
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function onThemeChange(f: () => void) { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', f); }
