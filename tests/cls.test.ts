import { test, expect } from 'vitest';
import { cls, accuracy } from '../src/modules/cls';
import { defaults, run } from '../src/core/types';

for (const seed of [1, 2, 3, 4, 5]) test('без сна старое стирается, со сном нет, seed ' + seed, () => {
  const base = defaults(cls.params);
  const a = cls.init(base, seed); run(cls, a, base, base.day);
  const accA0 = accuracy(a, 0);
  run(cls, a, base, 1200);
  const pS = { ...base, sleep: true }; const b = cls.init(pS, seed); run(cls, b, pS, base.day + 1200);
  console.log(seed, 'A после дня A', accA0, 'без сна A/B', accuracy(a, 0), accuracy(a, 1), 'со сном A/B', accuracy(b, 0), accuracy(b, 1));
  expect(accA0).toBeGreaterThan(0.95);
  expect(accuracy(a, 0)).toBeLessThan(0.6);
  expect(accuracy(a, 1)).toBeGreaterThan(0.85);
  expect(accuracy(b, 0)).toBeGreaterThan(0.85);
  expect(accuracy(b, 1)).toBeGreaterThan(0.85);
});
