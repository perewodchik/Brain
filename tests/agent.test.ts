import { test, expect } from 'vitest';
import { agent, agentInit, agentStep } from '../src/modules/agent';
import { defaults } from '../src/core/types';

function eatAfter(over: Record<string, any>, seed: number, train = 4000, measure = 2000) {
  const p = { ...defaults(agent.params), ...over }; const s = agentInit(p, seed);
  for (let i = 0; i < train; i++) agentStep(s, p);
  const e0 = s.world.eaten; for (let i = 0; i < measure; i++) agentStep(s, p);
  return { eaten: s.world.eaten - e0, s };
}
test('агент учится находить еду и помнит, где она была', () => {
  let L = 0, R = 0, NM = 0;
  for (const seed of [1, 2, 3, 4]) {
    const l = eatAfter({}, seed), r = eatAfter({ random: true }, seed), nm = eatAfter({ memory: false }, seed);
    console.log(seed, 'learned', l.eaten, 'random', r.eaten, 'nomem', nm.eaten, 'go', Array.from(l.s.brain.go).map(v => v.toFixed(2)).join(' '), 'nogo', Array.from(l.s.brain.nogo).map(v => v.toFixed(2)).join(' '), 'think', Array.from(l.s.brain.thoughtSteps).join(' '));
    L += l.eaten; R += r.eaten; NM += nm.eaten;
  }
  expect(L).toBeGreaterThanOrEqual(2 * R);
  expect(L).toBeGreaterThan(NM);
});
test('обучение: поздние шаги лучше ранних; низкий дофамин — застывание', () => {
  let early = 0, late = 0;
  for (const seed of [1, 2, 3, 4]) {
    const p = defaults(agent.params); const s = agentInit(p, seed);
    for (let i = 0; i < 1000; i++) agentStep(s, p); early += s.world.eaten;
    for (let i = 0; i < 3000; i++) agentStep(s, p); const e = s.world.eaten; for (let i = 0; i < 1000; i++) agentStep(s, p); late += s.world.eaten - e;
  }
  const p = { ...defaults(agent.params), dopamine: -0.6 }; const s = agentInit(p, 1); for (let i = 0; i < 2000; i++) agentStep(s, p);
  console.log('early', early, 'late', late, 'frozen at low DA', s.brain.frozen);
  expect(late).toBeGreaterThan(early * 1.3);
  expect(s.brain.frozen).toBeGreaterThan(1000);
});
