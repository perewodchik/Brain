import { test, expect } from 'vitest';
import { hopfield, PRESETS, overlap, energy, addNoise, learn } from '../src/modules/hopfield';
import { defaults, run } from '../src/core/types';
import { rand } from '../src/core/rng';

test('20% шума: паттерн восстанавливается', () => {
  const p = defaults(hopfield.params);
  PRESETS.forEach(([, pat], k) => {
    const s = hopfield.init(p, 10 + k); s.s = pat.slice(); addNoise(s, 0.2); s.recall = true; s.stable = 0;
    let e = energy(s), ok = true;
    for (let i = 0; i < 200 && s.recall; i++) { hopfield.step(s, p); const e2 = energy(s); if (e2 > e + 1e-6) ok = false; e = e2; }
    expect(ok).toBe(true);
    expect(overlap(s.s, pat)).toBeGreaterThanOrEqual(0.95);
  });
});
test('перегрузка: 40 случайных паттернов — вспоминание разваливается', () => {
  const p = defaults(hopfield.params); const s = hopfield.init(p, 3);
  s.pats = []; for (let k = 0; k < 40; k++) { const q = new Int8Array(144); for (let i = 0; i < 144; i++) q[i] = rand(s.rng) < 0.5 ? 1 : -1; s.pats.push(q); } learn(s);
  let good = 0; for (let k = 0; k < 10; k++) { s.s = s.pats[k].slice(); addNoise(s, 0.1); s.recall = true; s.stable = 0; run(hopfield, s, p, 200); if (overlap(s.s, s.pats[k]) > 0.95) good++; }
  expect(good).toBeLessThan(5);
});
