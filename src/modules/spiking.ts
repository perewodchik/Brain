import type { BrainModule, ModuleState } from '../core/types';
import { makeRng, rand, randn } from '../core/rng';
import { label } from '../core/draw';

export const Ne = 160, Ni = 40, NN = Ne + Ni;
const HIST = 1000, RING = 40000;
export interface SS extends ModuleState {
  a: Float32Array; b: Float32Array; c: Float32Array; d: Float32Array; v: Float32Array; u: Float32Array;
  S: Float32Array;        // S[i*NN+j]: от j к i
  last: Float32Array;     // время последнего спайка
  spT: Float32Array; spN: Int16Array; spHead: number; spLen: number;
  rate: Float32Array; vtr: Float32Array; hHead: number; hLen: number;
  stim: number; firedE: number; firedI: number;
}
type SP = { ex: number; inh: number; noise: number; stdp: boolean };

export function spikingInit(seed: number): SS {
  const r = makeRng(seed);
  const s: SS = {
    rng: r, t: 0, seed,
    a: new Float32Array(NN), b: new Float32Array(NN), c: new Float32Array(NN), d: new Float32Array(NN),
    v: new Float32Array(NN).fill(-65), u: new Float32Array(NN), S: new Float32Array(NN * NN), last: new Float32Array(NN).fill(-1e9),
    spT: new Float32Array(RING), spN: new Int16Array(RING), spHead: 0, spLen: 0,
    rate: new Float32Array(HIST), vtr: new Float32Array(HIST), hHead: 0, hLen: 0, stim: 0, firedE: 0, firedI: 0,
  };
  for (let i = 0; i < NN; i++) {
    const q = rand(r);
    if (i < Ne) { s.a[i] = 0.02; s.b[i] = 0.2; s.c[i] = -65 + 15 * q * q; s.d[i] = 8 - 6 * q * q; }
    else { s.a[i] = 0.02 + 0.08 * q; s.b[i] = 0.25 - 0.05 * q; s.c[i] = -65; s.d[i] = 2; }
    s.u[i] = s.b[i] * s.v[i];
    for (let j = 0; j < NN; j++) s.S[i * NN + j] = j < Ne ? 0.5 * rand(r) : -rand(r);
  }
  return s;
}
const I = new Float32Array(NN);
export function meanRate(s: SS) { let sum = 0; for (let k = 0; k < s.hLen; k++) sum += s.rate[k]; return s.hLen ? sum / NN / (s.hLen / 1000) : 0; }
export function meanW(s: SS) { let ws = 0; for (let i = 0; i < NN; i++) for (let j = 0; j < Ne; j++) ws += s.S[i * NN + j]; return ws / (NN * Ne); }

export const spiking: BrainModule<SS, SP> = {
  id: 'spiking', tab: 'Нейроны', hash: 'neurons', title: '200 спайковых нейронов в реальном времени',
  dt: 1, unit: 'мс', rate: 250, aspect: 1.45,
  canvasLabel: 'Растр спайков 200 нейронов за последнюю секунду и график частоты сети',
  caption: 'Каждая точка — спайк. Сверху 160 возбуждающих нейронов (бирюзовые), снизу 40 тормозных (малиновые). Последняя секунда модельного времени. Ниже: частота всей сети и потенциал одного нейрона.',
  params: {
    ex: { kind: 'range', label: 'Возбуждение, усиление синапсов', min: 0, max: 6, step: 0.1, value: 3, digits: 2, unit: '×' },
    inh: { kind: 'range', label: 'Торможение, усиление синапсов', min: 0, max: 6, step: 0.1, value: 2, digits: 2, unit: '×' },
    noise: { kind: 'range', label: 'Шумовой вход таламуса', min: 0, max: 2, step: 0.05, value: 1, digits: 2, unit: '×' },
    stdp: { kind: 'toggle', label: 'Обучение STDP: что срабатывает вместе, связывается', value: false },
  },
  defaultProbes: ['частота, Гц', 'сила связей'],
  explain: {
    what: 'Каждый нейрон — два уравнения Ижикевича: потенциал копится от входа, на пороге 30 мВ даёт спайк и сбрасывается. Разные параметры дают разные «характеры»: регулярные, пачечные, быстрые тормозные. Шаг модели — 1 мс.',
    tryit: 'Подними возбуждение до 4.5: сеть сорвётся в синхронную лавину, похожую на припадок. Убери торможение: то же самое. Опусти шум до 0.5: сеть замолчит. Включи STDP и жми «Стимул»: связи внутри стимулируемой группы начнут перестраиваться, смотри «силу связей» на графике.',
    brain: 'Здоровая активность держится на балансе возбуждения и торможения. Ритмы возникают сами из взаимодействия популяций, без «дирижёра». Обучение — это изменение связей в зависимости от точного времени спайков.',
  },
  init: (_p, seed) => spikingInit(seed),
  step(s, p) {
    const r = s.rng, T = s.t;
    for (let i = 0; i < NN; i++) I[i] = (i < Ne ? 5 : 2) * p.noise * randn(r) + (s.stim > 0 && i < 40 ? 12 : 0);
    let fe = 0, fi = 0; const fired: number[] = [];
    for (let i = 0; i < NN; i++) if (s.v[i] >= 30) {
      fired.push(i); s.v[i] = s.c[i]; s.u[i] += s.d[i]; s.last[i] = T;
      s.spT[s.spHead] = T; s.spN[s.spHead] = i; s.spHead = (s.spHead + 1) % RING; if (s.spLen < RING) s.spLen++;
      if (i < Ne) fe++; else fi++;
    }
    for (const j of fired) { const g = j < Ne ? p.ex : p.inh; for (let i = 0; i < NN; i++) I[i] += s.S[i * NN + j] * g; }
    if (p.stdp) for (const k of fired) {
      for (let j = 0; j < Ne; j++) { const dt = T - s.last[j]; if (j !== k && dt > 0 && dt < 40) { const q = k * NN + j; s.S[q] = Math.min(1, s.S[q] + 0.01 * Math.exp(-dt / 20)); } }
      if (k < Ne) for (let i = 0; i < NN; i++) { const dt = T - s.last[i]; if (i !== k && dt > 0 && dt < 40) { const q = i * NN + k; s.S[q] = Math.max(0, s.S[q] - 0.0105 * Math.exp(-dt / 20)); } }
    }
    for (let i = 0; i < NN; i++) {
      for (let h = 0; h < 2; h++) s.v[i] += 0.5 * (0.04 * s.v[i] * s.v[i] + 5 * s.v[i] + 140 - s.u[i] + I[i]);
      if (s.v[i] > 30 || s.v[i] !== s.v[i]) s.v[i] = 30;
      s.u[i] += s.a[i] * (s.b[i] * s.v[i] - s.u[i]);
    }
    s.rate[s.hHead] = fired.length; s.vtr[s.hHead] = s.v[0]; s.hHead = (s.hHead + 1) % HIST; if (s.hLen < HIST) s.hLen++;
    s.firedE = fe; s.firedI = fi;
    if (s.stim > 0) s.stim--; s.t++;
    return { 'spiking.rate': Float32Array.of(fired.length) };
  },
  probes(s) { return { 'частота, Гц': meanRate(s), 'сила связей': meanW(s), 'спайков за мс': s.firedE + s.firedI, 'потенциал №1, мВ': s.v[0] }; },
  readouts(s) { return [{ label: 'Гц, средняя частота', value: meanRate(s).toFixed(1) }, { label: 'средняя сила возб. связей', value: meanW(s).toFixed(3) }]; },
  actions: [{ id: 'stim', label: 'Стимул', run: s => { s.stim = 20; } }],
  draw(x, s, _p, { w, h, k }) {
    const rh = h * 0.74, th = h - rh - 8, t0 = s.t - 1000;
    const r = Math.max(1.2, Math.min(2.2, rh / NN * 0.9));
    for (let q = 0; q < s.spLen; q++) {
      const idx = (s.spHead - 1 - q + RING) % RING, tt = s.spT[idx]; if (tt < t0) break;
      const n = s.spN[idx]; x.fillStyle = n < Ne ? k.ex : k.in; x.fillRect((tt - t0) / 1000 * w - r / 2, n / NN * rh, r, r);
    }
    x.strokeStyle = k.line; x.lineWidth = 1; x.beginPath(); x.moveTo(0, Ne / NN * rh + 0.5); x.lineTo(w, Ne / NN * rh + 0.5); x.stroke();
    const Y0 = rh + 8, n = s.hLen, off = HIST - n;
    x.strokeStyle = k.ex; x.lineWidth = 1.5; x.beginPath(); let acc = 0;
    for (let i = 0; i < n; i++) { const v = s.rate[(s.hHead - n + i + HIST) % HIST]; acc = acc * 0.9 + v * 0.1; const X = (off + i) / HIST * w, Y = Y0 + th / 2 - Math.min(1, acc / 12) * (th / 2 - 4); i ? x.lineTo(X, Y) : x.moveTo(X, Y); }
    x.stroke();
    x.strokeStyle = k.mut; x.lineWidth = 1; x.beginPath();
    for (let i = 0; i < n; i++) { const v = s.vtr[(s.hHead - n + i + HIST) % HIST]; const X = (off + i) / HIST * w, Y = Y0 + th - 4 - (v + 80) / 110 * (th / 2 - 6); i ? x.lineTo(X, Y) : x.moveTo(X, Y); }
    x.stroke();
    label(x, 'частота сети', 6, Y0 + 14, k.mut); label(x, 'потенциал нейрона №1', 6, Y0 + th / 2 + 14, k.mut);
  },
};
