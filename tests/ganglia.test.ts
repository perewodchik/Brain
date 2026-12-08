import { test, expect } from 'vitest';
import { ganglia, rewardRate } from '../src/modules/ganglia';
import { defaults, run } from '../src/core/types';

test('учится выбирать лучшее действие', () => {
  let sum = 0; for (const seed of [1, 2, 3, 4, 5]) { const p = defaults(ganglia.params); const s = ganglia.init(p, seed); run(ganglia, s, p, 600); sum += rewardRate(s); }
  expect(sum / 5).toBeGreaterThan(0.65);
});
test('без дофамина действие не запускается', () => {
  const p = { ...defaults(ganglia.params), da: -0.7 }; const s = ganglia.init(p, 1); run(ganglia, s, p, 200);
  expect(s.none / s.trials).toBeGreaterThan(0.5);
});
