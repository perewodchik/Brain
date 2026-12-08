import { test, expect } from 'vitest';
import { MODULES } from '../src/modules/registry';
import { defaults } from '../src/core/types';

const trace = (m: any, seed: number, n: number) => { const p = defaults(m.params); if (m.id === 'evolution') { p.budget = 300; p.life = 200; p.size = 8; } const s = m.init(p, seed); const out: string[] = []; for (let i = 0; i < n; i++) { m.step(s, p); out.push(JSON.stringify(m.probes(s, p))); } return out.join('|'); };
for (const m of MODULES) test('один seed — одна картина: ' + m.id, () => {
  const n = m.id === 'spiking' || m.id === 'assemblies' ? 300 : 120;
  const a = trace(m, 42, n), b = trace(m, 42, n), c = trace(m, 43, n);
  expect(a).toBe(b);
  expect(a).not.toBe(c);
});
