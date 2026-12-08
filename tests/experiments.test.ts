import { describe, it, expect } from 'vitest';
import { runLive, runCompute, ser } from './helpers';
import { neuron } from '../src/models/neuron';
import { network, popRate, NE, type NetS } from '../src/models/network';
import { memory, overlap, type MemS } from '../src/models/memory';
import { assemblies, asStats, THETA, type AsS } from '../src/models/assemblies';
import { workspace } from '../src/models/workspace';
import { choice, bestFrac, frac, type ChS } from '../src/models/choice';
import { sleep, LESSONS, type SlS } from '../src/models/sleep';
import { perception, IMG, seen, type PcS } from '../src/models/perception';
import { corr } from '../src/core/math';
import { agent } from '../src/models/agent';
import { evolution, genMean, type EvS } from '../src/models/evolution';

/** Каждый опыт из docs/05-experiments.md проверяется здесь (E-6). Числа печатаются для журнала 07-validation.md. */
const log = (id: string, s: string) => console.log(`[${id}] ${s}`);
const mean = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0) / a.length;

describe('М1', () => {
  it('1.1 types', () => { const f = runCompute(neuron, 'types'); log('1.1', f.summary); expect(f.traces).toHaveLength(5); });
  it('1.2 fi', () => {
    const f = runCompute(neuron, 'fi'), rs = ser(f, 'RS'), fs = ser(f, 'FS'), I = f.x!;
    log('1.2', f.summary);
    const rheo = I[rs.findIndex(v => v > 0)]; expect(rheo).toBeGreaterThanOrEqual(3.5); expect(rheo).toBeLessThanOrEqual(4.5);
    expect(fs[fs.length - 1]).toBeGreaterThan(rs[rs.length - 1] * 2);
  });
});

describe('М2', () => {
  it('2.1 balance', () => {
    const f = runCompute(network, 'balance'), a = ser(f, 'g_I = 1'), b = ser(f, 'g_I = 0'); log('2.1', f.summary);
    for (let i = 0; i < a.length; i++) if (a[i] < 50) expect(b[i]).toBeGreaterThanOrEqual(a[i] - 1);
    expect(b.findIndex(v => v > 50)).toBeLessThan(a.findIndex(v => v > 50) < 0 ? 99 : a.findIndex(v => v > 50));
  });
  it('2.2 rhythm', () => {
    const { s, text } = runLive<NetS, any>(network, 'rhythm'); log('2.2', text);
    expect(s.note[0]).toBeGreaterThan(4); expect(popRate(s.rE, NE, 1000)).toBeLessThan(s.note[1]);
  });
  it('2.3 stdp', () => {
    const f = runCompute(network, 'stdp'), x = f.x!, y = f.series[0].y; log('2.3', f.summary);
    for (let i = 0; i < x.length; i++) expect(Math.sign(y[i])).toBe(Math.sign(x[i]));
    expect(Math.abs(y[0])).toBeLessThan(Math.abs(y[x.findIndex(v => v > -10)]));
  });
});

describe('М3', () => {
  it('3.1 recall', () => {
    const { s, text } = runLive<MemS, any>(memory, 'recall'); log('3.1', text);
    expect(s.note[1]).toBeLessThan(0.5); expect(overlap(s.pats[0], s.s)).toBeGreaterThan(0.95);
  });
  it('3.2 capacity', () => {
    const f = runCompute(memory, 'capacity'), y = f.series[0].y, P = f.x!; log('3.2', f.summary);
    expect(y[P.indexOf(10)]).toBeGreaterThan(0.9); expect(y[P.indexOf(40)]).toBeLessThan(0.3);
  });
  it('3.3 basin', () => {
    const f = runCompute(memory, 'basin'), y = ser(f, 'узнан образ'); log('3.3', f.summary);
    expect(y[f.x!.indexOf(0.2)]).toBeGreaterThan(0.9); expect(y[f.x!.indexOf(0.5)]).toBeLessThan(0.3);
  });
});

describe('М4', () => {
  it('4.1 flow', () => { const { s, text } = runLive<AsS, any>(assemblies, 'flow'); log('4.1', text); const st = asStats(s); expect(st.switches).toBeGreaterThanOrEqual(5); expect(st.distinct).toBeGreaterThanOrEqual(3); });
  it('4.2 dwell', () => {
    const f = runCompute(assemblies, 'dwell'), y = f.series[0].y; log('4.2', f.summary);
    expect(y[4]).toBeGreaterThan(y[8]); expect(y[0]).toBeGreaterThan(y[4]);
  });
  it('4.3 noinh', () => { const { s, text } = runLive<AsS, any>(assemblies, 'noinh'); log('4.3', text); expect(asStats(s).readFrac).toBeLessThan(0.1); expect(Array.from(s.rate).filter(v => v > THETA).length).toBeGreaterThanOrEqual(4); });
});

describe('М5', () => {
  it('5.1 noise', () => { const f = runCompute(workspace, 'noise'), y = f.series[0].y; log('5.1', f.summary); expect(y[y.length - 1]).toBeGreaterThan(y[0] + 0.15); });
  it('5.2 control', () => { const f = runCompute(workspace, 'control'), y = f.series[0].y; log('5.2', f.summary); expect(y[10]).toBeGreaterThan(y[0] + 0.15); });
});

describe('М6', () => {
  it('6.1 reversal', () => {
    const { s, text } = runLive<ChS, any>(choice, 'reversal'); log('6.1', text);
    expect(bestFrac(s, 100, 150)).toBeGreaterThan(0.6); expect(bestFrac(s, 250, 300)).toBeGreaterThan(0.6);
    expect(frac(s, 150, 170, i => s.dl[i] < 0)).toBeGreaterThan(0.5);
  });
  it('6.2 tone', () => { const f = runCompute(choice, 'tone'), none = ser(f, 'без действия'); log('6.2', f.summary); expect(none[0]).toBeGreaterThan(0.8); expect(none[7]).toBeLessThan(0.3); });
});

describe('М7', () => {
  it('7.1 sleep', () => {
    const { s, text } = runLive<SlS, any>(sleep, 'sleep'); log('7.1', text);
    const tail = (a: Float32Array) => mean(a.subarray(LESSONS - 20));
    expect(tail(s.c[0].accA)).toBeLessThan(0.6); expect(tail(s.c[1].accA)).toBeGreaterThan(0.85); expect(tail(s.c[1].accB)).toBeGreaterThan(0.85);
  });
  it('7.2 replays', () => { const f = runCompute(sleep, 'replays'), a = ser(f, 'набор A'); log('7.2', f.summary); expect(a[0]).toBeLessThan(0.5); expect(a[5]).toBeGreaterThan(0.85); });
});

describe('М8', () => {
  it('8.1 noise', () => {
    const f = runCompute(perception, 'noise'), i = ser(f, 'вход'), p = ser(f, 'восприятие'); log('8.1', f.summary);
    for (let k = 1; k < i.length; k++) expect(p[k]).toBeGreaterThan(i[k]);
  });
  it('8.2 prior', () => { const f = runCompute(perception, 'prior'), y = ser(f, 'увидена фигура'); log('8.2', f.summary); expect(y[0]).toBeLessThan(0.1); expect(y[y.length - 1]).toBeGreaterThan(0.5); });
  it('8.3 occlusion', () => { const { s, text } = runLive<PcS, any>(perception, 'occlusion'); log('8.3', text); expect(corr(s.pred, IMG[2])).toBeGreaterThan(corr(s.x, IMG[2]) + 0.1); expect(seen(s)).toBe(2); });
});

describe('М9', () => {
  it('9.1 lesion', () => { const f = runCompute(agent, 'lesion'), y = f.series[0].y; log('9.1', f.summary); expect(y[0]).toBeGreaterThan(y[1]); expect(y[1]).toBeGreaterThan(y[3]); expect(y[0]).toBeGreaterThan(y[2]); });
  it('9.2 tone', () => { const f = runCompute(agent, 'tone'), st = ser(f, 'шагов стоя'), food = ser(f, 'съедено'); log('9.2', f.summary); expect(st[0]).toBeGreaterThan(80); expect(food[3]).toBeGreaterThan(food[0]); });
});

describe('М10', () => {
  it('10.1 evolve', () => {
    const { s, text } = runLive<EvS, any>(evolution, 'evolve'); log('10.1', text);
    const n = s.fitHist.length, a = mean([0, 1, 2].map(g => genMean(s, g))), b = mean([n - 3, n - 2, n - 1].map(g => genMean(s, g)));
    expect(n).toBeGreaterThanOrEqual(14); expect(b).toBeGreaterThan(2 * a);
  });
  it('10.2 genes', () => { const f = runCompute(evolution, 'genes'); log('10.2', f.summary); expect(f.summary).toContain('тонус дофамина'); });
});
