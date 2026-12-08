import { test, expect } from 'vitest';
import { predictive, present, infer, similarity, inputSimilarity, N2 } from '../src/modules/predictive';
import { defaults } from '../src/core/types';
import { argmax } from '../src/core/math';

test('модель видит знакомую фигуру в шуме', () => {
  const p = defaults(predictive.params); const s = predictive.init(p, 1);
  let wins = 0, ok = 0, n = 0;
  for (let k = 0; k < N2; k++) for (let rep = 0; rep < 4; rep++) {
    present(s, k, 0.3, 0); infer(s, p, 60);
    const a = similarity(s), b = inputSimilarity(s); if (a > b) wins++; if (argmax(s.r2) === k) ok++; n++;
  }
  console.log('wins', wins, '/', n, 'recognised', ok);
  expect(wins / n).toBeGreaterThan(0.8);
  expect(ok / n).toBeGreaterThan(0.8);
});
test('закрытая часть дорисовывается', () => {
  const p = defaults(predictive.params); const s = predictive.init(p, 2);
  present(s, 2, 0, 4); infer(s, p, 60);
  console.log('occluded sim', similarity(s), inputSimilarity(s));
  expect(similarity(s)).toBeGreaterThan(inputSimilarity(s));
});
