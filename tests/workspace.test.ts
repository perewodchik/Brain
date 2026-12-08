import { test, expect } from 'vitest';
import { workspace } from '../src/modules/workspace';
import { defaults, run } from '../src/core/types';

const go = (over: Record<string, any>, seed = 1) => { const p = { ...defaults(workspace.params), ...over }; const s = workspace.init(p, seed); run(workspace, s, p, 3000); return workspace.probes(s, p); };
test('поток мыслей идёт', () => { expect(go({})['мыслей']).toBeGreaterThanOrEqual(20); });
test('рассеянность даёт больше прыжков', () => {
  let lo = 0, hi = 0; for (const seed of [1, 2, 3]) { lo += go({ noise: 1, heb: false }, seed)['доля прыжков']; hi += go({ noise: 4, heb: false }, seed)['доля прыжков']; }
  expect(hi).toBeGreaterThan(lo);
});
test('контроль удерживает мысли у цели', () => {
  let off = 0, on = 0; for (const seed of [1, 2, 3]) { off += go({ goal: 12, ctl: 0 }, seed)['доля у цели']; on += go({ goal: 12, ctl: 0.9 }, seed)['доля у цели']; }
  expect(on).toBeGreaterThan(off);
});
