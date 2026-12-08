import { test, expect } from 'vitest';
import { spiking, meanRate } from '../src/modules/spiking';
import { defaults, run } from '../src/core/types';

test('стандартные параметры: 5–15 Гц', () => {
  const p = defaults(spiking.params); const s = spiking.init(p, 1); run(spiking, s, p, 1000);
  console.log('rate', meanRate(s));
  expect(meanRate(s)).toBeGreaterThan(5); expect(meanRate(s)).toBeLessThan(15);
});
test('без торможения и с сильным возбуждением — лавина', () => {
  const p = { ...defaults(spiking.params), ex: 4.5, inh: 0 }; const s = spiking.init(p, 1); run(spiking, s, p, 1000);
  console.log('rate hi', meanRate(s));
  expect(meanRate(s)).toBeGreaterThan(25);
});
test('без шума сеть молчит', () => {
  const p = { ...defaults(spiking.params), noise: 0.4 }; const s = spiking.init(p, 1); run(spiking, s, p, 1000);
  console.log('rate lo', meanRate(s));
  expect(meanRate(s)).toBeLessThan(3);
});
