import { test, expect } from 'vitest';
import { assemblies, NA } from '../src/modules/assemblies';
import { defaults } from '../src/core/types';

function runFor(over: Record<string, number>, seed: number, ms = 6000) {
  const p = { ...defaults(assemblies.params), ...over }; const s = assemblies.init(p, seed);
  for (let t = 0; t < ms; t++) assemblies.step(s, p);
  const distinct = Array.from(s.winT).filter(v => v > 0).length, share = Math.max(...Array.from(s.winT)) / ms;
  return { s, distinct, share, occupied: Array.from(s.winT).reduce((a, b) => a + b, 0) / ms };
}
for (const seed of [1, 2, 3]) test('поток мыслей возникает сам, seed ' + seed, () => {
  const r = runFor({}, seed);
  console.log(seed, r.distinct, r.share.toFixed(2), r.occupied.toFixed(2), r.s.switches);
  expect(r.distinct).toBeGreaterThanOrEqual(3);
  expect(r.share).toBeLessThan(0.6);
  expect(r.s.switches).toBeGreaterThanOrEqual(5);
});
test('без адаптации мысль застревает', () => {
  const r = runFor({ adapt: 0 }, 1);
  console.log('no adapt', r.distinct, r.share.toFixed(2), r.s.switches);
  expect(r.s.switches).toBeLessThanOrEqual(2);
});
test('без торможения нет одного победителя', () => {
  const r = runFor({ inh: 0 }, 1);
  console.log('no inh', r.occupied.toFixed(2));
  expect(r.occupied).toBeLessThan(0.3);
});
test(`${NA} ансамблей`, () => expect(NA).toBe(6));
