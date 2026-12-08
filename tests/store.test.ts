import { test, expect } from 'vitest';
import { toJSON, fromJSON } from '../src/core/store';
import { spiking } from '../src/modules/spiking';
import { defaults, run } from '../src/core/types';

test('экспорт/импорт продолжает ту же картину', () => {
  const p = defaults(spiking.params); const a = spiking.init(p, 5); run(spiking, a, p, 200);
  const b = fromJSON<typeof a>(toJSON(a));
  expect(b.S).toBeInstanceOf(Float32Array); expect(b.rng).toBeInstanceOf(Uint32Array);
  run(spiking, a, p, 100); run(spiking, b, p, 100);
  expect(JSON.stringify(spiking.probes(b, p))).toBe(JSON.stringify(spiking.probes(a, p)));
  const c = structuredClone(a); run(spiking, a, p, 50); run(spiking, c, p, 50);
  expect(Array.from(c.v)).toEqual(Array.from(a.v));
});
