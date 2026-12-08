import { test, expect } from 'vitest';
import { evolution, evoStep, decode } from '../src/modules/evolution';
import { defaults } from '../src/core/types';

test('популяция находит рабочий баланс параметров', () => {
  const p = { ...defaults(evolution.params), size: 20, life: 600 };
  const s = evolution.init(p, 7);
  while (s.gen < 12) evoStep(s, p, 5000);
  const m = s.meanHist, first = (m[0] + m[1] + m[2]) / 3, last = (m[9] + m[10] + m[11]) / 3;
  console.log('mean', m.map(v => v.toFixed(1)).join(' '), 'best genome', JSON.stringify(decode(s.best, 0), (k, v) => typeof v === 'number' ? +v.toFixed(3) : v));
  expect(last).toBeGreaterThan(first * 1.15);
}, 60000);
