import { describe, it, expect } from 'vitest';
import { defaults } from '../src/core/types';
import { MODELS } from '../src/models/index';
import { niceTicks } from '../src/core/plot';
import { powerSpectrum } from '../src/core/math';
import { simulate, TYPES } from '../src/models/neuron';
import { netInit, netStep, popRate, NE } from '../src/models/network';
import { memory, PRESETS, overlap, energy, pass, learn, N } from '../src/models/memory';
import { makeRng } from '../src/core/rng';

describe('ядро', () => {
  it('круглые деления', () => {
    expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(-80, 40, 4)).toEqual([-80, -60, -40, -20, 0, 20, 40]);
  });
  it('спектр находит частоту синусоиды', () => {
    const x = Array.from({ length: 1024 }, (_, i) => Math.sin((2 * Math.PI * 40 * i) / 1000));
    const P = powerSpectrum(x, 1024); let k = 1; for (let i = 1; i < P.length; i++) if (P[i] > P[k]) k = i;
    expect(Math.abs((k * 1000) / 1024 - 40)).toBeLessThan(1.5);
  });
});

describe('контракт моделей', () => {
  it('у каждой модели ≤ 3 главных параметров, есть схема, опыты и литература', () => {
    expect(MODELS).toHaveLength(10);
    for (const m of MODELS) {
      expect(m.main.length).toBeLessThanOrEqual(3);
      expect(m.schematic).toContain('<svg');
      expect(m.experiments.length).toBeGreaterThanOrEqual(2);
      expect(m.refs.length).toBeGreaterThanOrEqual(2);
      for (const k of m.main) expect(m.params).toHaveProperty(k);
      for (const e of m.experiments) expect(e.kind === 'live' ? !!e.duration && !!e.result : !!e.compute).toBe(true);
    }
  });
  it('детерминизм: одно зерно — одинаковые датчики (V-2)', () => {
    for (const m of MODELS) {
      const p = defaults(m.params), a = m.init(p, 5), b = m.init(p, 5), n = Math.min(300, Math.ceil(m.rate * 2));
      for (let i = 0; i < n; i++) { m.step(a, p); m.step(b, p); }
      expect(m.series(a, p)).toEqual(m.series(b, p));
      expect(typeof m.status(a, p)).toBe('string');
    }
  });
  it('состояние клонируется (structuredClone)', () => {
    for (const m of MODELS) { const s = m.init(defaults(m.params), 1); expect(() => structuredClone(s)).not.toThrow(); }
  });
});

describe('М1 нейрон', () => {
  it('ниже реобазы молчит, выше — разряжается', () => {
    expect(simulate(0, () => 3, 1000).sp.length).toBe(0);
    expect(simulate(0, () => 10, 1000).sp.length).toBeGreaterThan(5);
  });
  it('RS адаптируется: последний ИСИ длиннее первого', () => {
    const sp = simulate(0, t => (t >= 20 ? 10 : 0), 400).sp, isi = sp.slice(1).map((t, i) => t - sp[i]);
    expect(isi[isi.length - 1]).toBeGreaterThan(isi[0] * 1.5);
  });
  it('FS при том же токе разряжается чаще RS', () => {
    expect(simulate(3, () => 10, 1000).sp.length).toBeGreaterThan(2 * simulate(0, () => 10, 1000).sp.length);
  });
  it('пять типов', () => expect(TYPES.map(t => t.id)).toEqual(['RS', 'IB', 'CH', 'FS', 'LTS']));
});

describe('М2 сеть', () => {
  it('стандартные параметры: нерегулярная активность 2–20 Гц с ритмом', () => {
    const s = netInit(1); for (let i = 0; i < 2000; i++) netStep(s, { gE: 1, gI: 1, sigma: 1 });
    const r = popRate(s.rE, NE, 1000); expect(r).toBeGreaterThan(2); expect(r).toBeLessThan(20);
    expect(s.peak).toBeGreaterThan(4);
  });
  it('без торможения активность взрывается', () => {
    const s = netInit(1); for (let i = 0; i < 1000; i++) netStep(s, { gE: 1, gI: 0, sigma: 1 });
    expect(popRate(s.rE, NE, 500)).toBeGreaterThan(40);
  });
});

describe('М3 память', () => {
  it('сохранённые образы устойчивы, энергия при вспоминании не растёт', () => {
    const W = new Float32Array(N * N); learn(W, PRESETS.map(p => p[1]));
    const r = makeRng(3), s = PRESETS[0][1].slice();
    for (let i = 0; i < 30; i++) s[i] = -s[i] as 1 | -1;
    let e = energy(W, s);
    for (let k = 0; k < 5; k++) { pass(r, W, s, 0); const e2 = energy(W, s); expect(e2).toBeLessThanOrEqual(e + 1e-6); e = e2; }
    expect(overlap(PRESETS[0][1], s)).toBeGreaterThan(0.95);
  });
  it('«Вспомнить» запускает воспроизведение и само останавливается (B-1, B-2)', () => {
    const p = { noise: 0.3, T: 0.3 }, s = memory.init(p, 1);
    expect(memory.actions!.find(a => a.id === 'recall')!.run(s, p)).toBe('play');
    let n = 0; while (!memory.done!(s, p) && n < 100) { memory.step(s, p); n++; }
    expect(n).toBeLessThanOrEqual(30);
  });
});
