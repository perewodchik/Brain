import type { BrainModule, ModuleState } from '../core/types';
import { makeRng, rand, randn } from '../core/rng';
import { rrect, label } from '../core/draw';

/** Мысли на спайках: ансамбли нейронов Ижикевича с адаптацией и общим торможением. */
export const NA = 6, PER = 40, NEx = NA * PER, NIn = 60, NT = NEx + NIn;
export const CONCEPTS = ['кофе', 'утро', 'солнце', 'море', 'музыка', 'сон'];
const RING = 30000, WIN = 6000;
export interface AS extends ModuleState {
  v: Float32Array; u: Float32Array; w: Float32Array; ge: Float32Array; gf: Float32Array; gi: Float32Array; // ge — медленные (NMDA), gf — быстрые (AMPA), gi — ГАМК; насыщаются в [0,1]
  a: Float32Array; b: Float32Array; c: Float32Array; d: Float32Array;
  W: Float32Array;           // E→E, W[i*NEx+j], от j к i (структура: 1 внутри, связь между ассоциированными)
  link: Float32Array;        // ассоциации между ансамблями NA×NA (0…1)
  last: Float32Array;
  rate: Float32Array;        // сглаженная частота ансамблей, Гц
  spT: Float32Array; spN: Int16Array; spHead: number; spLen: number;
  winner: number; winT: Float32Array; switches: number; seq: number[]; stim: number; stimA: number;
  hist: Float32Array; hHead: number; // история победителя (для полосы)
}
type AP = { jin: number; jassoc: number; inh: number; adapt: number; tauw: number; noise: number; theta: number; stdp: boolean };

const cntBuf = new Float32Array(NA);
function stdp(s: AS, k: number, T: number) {
  for (let j = 0; j < NEx; j++) { const dt = T - s.last[j]; if (j !== k && dt > 0 && dt < 40) { const q = k * NEx + j; s.W[q] = Math.min(2 / PER, s.W[q] + 0.02 / PER * Math.exp(-dt / 20)); } }
  for (let i = 0; i < NEx; i++) { const dt = T - s.last[i]; if (i !== k && dt > 0 && dt < 40) { const q = i * NEx + k; s.W[q] = Math.max(0, s.W[q] - 0.021 / PER * Math.exp(-dt / 20)); } }
}

export function readWinner(rate: Float32Array, theta: number) {
  let b = 0; for (let k = 1; k < NA; k++) if (rate[k] > rate[b]) b = k;
  let s2 = 0; for (let k = 0; k < NA; k++) if (k !== b && rate[k] > s2) s2 = rate[k];
  return rate[b] > theta && rate[b] > 2 * s2 ? b : -1;
}

export const assemblies: BrainModule<AS, AP> = {
  id: 'assemblies', tab: 'Ансамбли', hash: 'assemblies', title: 'Мысли на спайках: никто не назначает победителя',
  dt: 1, unit: 'мс', rate: 200, aspect: 1.3,
  canvasLabel: 'Растр спайков шести ансамблей и тормозного пула, справа частоты ансамблей и текущая мысль',
  caption: 'Шесть групп по 40 возбуждающих нейронов — шесть «понятий» — и общий пул из 60 тормозных. Внутри группы связи сильные, между ассоциированными группами слабее. Мысль только считывается из частот: в коде нет переменной, которая бы её назначала.',
  streamLabel: 'Поток мыслей, прочитанный из спайков',
  params: {
    jin: { kind: 'range', label: 'Связи внутри ансамбля', min: 0, max: 2, step: 0.05, value: 1, digits: 2, unit: '×' },
    jassoc: { kind: 'range', label: 'Ассоциации между ансамблями', min: 0, max: 3, step: 0.05, value: 0.6, digits: 2, unit: '×' },
    inh: { kind: 'range', label: 'Общее торможение', min: 0, max: 2, step: 0.05, value: 1, digits: 2, unit: '×' },
    adapt: { kind: 'range', label: 'Утомление нейронов (адаптация)', min: 0, max: 3, step: 0.05, value: 1, digits: 2, unit: '×' },
    tauw: { kind: 'range', label: 'Время восстановления', min: 100, max: 2000, step: 50, value: 600, unit: 'мс' },
    noise: { kind: 'range', label: 'Шумовой вход', min: 0, max: 2, step: 0.05, value: 1, digits: 2, unit: '×' },
    theta: { kind: 'range', label: 'Порог чтения мысли', min: 5, max: 60, step: 1, value: 20, unit: 'Гц' },
    stdp: { kind: 'toggle', label: 'STDP между нейронами', value: false },
  },
  defaultProbes: ['мысль №', 'синхрония'],
  explain: {
    what: 'Внутри ансамбля нейроны поддерживают друг друга, поэтому группа, однажды разогнавшись, может гореть сама. Тормозные нейроны получают от всех и тормозят всех: горит только одна группа. Каждый спайк копит ток адаптации, и горящая группа устаёт. Когда она гаснет, побеждает та, что получала от неё ассоциативную подпитку.',
    tryit: 'Убери адаптацию: одна мысль застрянет навсегда, как навязчивая. Убери торможение: загорятся все сразу. Подними ассоциации до 2.5: поток станет предсказуемой цепочкой по кругу. Нажми на ансамбль на холсте, чтобы подать ему внешний стимул.',
    brain: 'Здесь нет «главного» модуля, который выбирает мысль. Она возникает как временный аттрактор сети и распадается от утомления — так и предполагает теория глобального рабочего пространства: зажигание видно как вспышка синхронной активности целой группы.',
  },
  init(_p, seed) {
    const r = makeRng(seed);
    const s: AS = {
      rng: r, t: 0, seed, v: new Float32Array(NT).fill(-65), u: new Float32Array(NT), w: new Float32Array(NT), ge: new Float32Array(NT), gf: new Float32Array(NT), gi: new Float32Array(NT),
      a: new Float32Array(NT), b: new Float32Array(NT), c: new Float32Array(NT), d: new Float32Array(NT),
      W: new Float32Array(NEx * NEx), link: new Float32Array(NA * NA), last: new Float32Array(NT).fill(-1e9), rate: new Float32Array(NA),
      spT: new Float32Array(RING), spN: new Int16Array(RING), spHead: 0, spLen: 0, winner: -1, winT: new Float32Array(NA), switches: 0, seq: [], stim: 0, stimA: 0,
      hist: new Float32Array(WIN).fill(-1), hHead: 0,
    };
    for (let i = 0; i < NT; i++) {
      const q = rand(r);
      if (i < NEx) { s.a[i] = 0.02; s.b[i] = 0.2; s.c[i] = -65 + 10 * q * q; s.d[i] = 8 - 4 * q * q; }
      else { s.a[i] = 0.1; s.b[i] = 0.2; s.c[i] = -65; s.d[i] = 2; }
      s.u[i] = s.b[i] * s.v[i];
    }
    for (let A = 0; A < NA; A++) { s.link[A * NA + (A + 1) % NA] = 0.7 + 0.3 * rand(r); s.link[A * NA + (A + 3) % NA] = 0.3 * rand(r) + 0.2; }
    for (let i = 0; i < NEx; i++) for (let j = 0; j < NEx; j++) if (i !== j) s.W[i * NEx + j] = (0.5 + rand(r)) / PER;
    return s;
  },
  step(s, p) {
    const r = s.rng, T = s.t, dW = 0.45 * p.adapt, decw = Math.exp(-1 / p.tauw), dE = Math.exp(-1 / 80), dF = Math.exp(-1 / 5), dI = Math.exp(-1 / 10);
    const cnt = cntBuf; cnt.fill(0);
    for (let i = 0; i < NT; i++) if (s.v[i] >= 30) {
      s.v[i] = s.c[i]; s.u[i] += s.d[i]; s.last[i] = T;
      if (i < NEx) { s.w[i] += dW; s.ge[i] += 0.25 * (1 - s.ge[i]); s.gf[i] += 0.5 * (1 - s.gf[i]); cnt[(i / PER) | 0]++; if (p.stdp) stdp(s, i, T); }
      else s.gi[i] += 0.5 * (1 - s.gi[i]);
      s.spT[s.spHead] = T; s.spN[s.spHead] = i; s.spHead = (s.spHead + 1) % RING; if (s.spLen < RING) s.spLen++;
    }
    // средние воротные переменные пулов
    let mF = 0, mI = 0; for (let j = 0; j < NEx; j++) mF += s.gf[j]; for (let j = NEx; j < NT; j++) mI += s.gi[j]; mF /= NEx; mI /= NIn;
    for (let i = 0; i < NT; i++) {
      let I: number;
      if (i < NEx) {
        const A = (i / PER) | 0; let syn = 0;
        for (let B = 0; B < NA; B++) {
          const g = B === A ? 50 * p.jin : 5 * p.jassoc * s.link[B * NA + A]; if (!g) continue;
          let sum = 0; const row = i * NEx; for (let j = B * PER; j < (B + 1) * PER; j++) sum += s.W[row + j] * s.ge[j];
          syn += g * sum;
        }
        I = 4 * p.noise * randn(r) + syn - 40 * p.inh * mI - s.w[i];
        if (s.stim > 0 && A === s.stimA) I += 8;
      } else I = 2 * p.noise * randn(r) + 400 * mF - 10 * mI;
      for (let h = 0; h < 2; h++) s.v[i] += 0.5 * (0.04 * s.v[i] * s.v[i] + 5 * s.v[i] + 140 - s.u[i] + I);
      if (s.v[i] > 30 || s.v[i] !== s.v[i]) s.v[i] = 30;
      s.u[i] += s.a[i] * (s.b[i] * s.v[i] - s.u[i]);
      s.ge[i] *= dE; s.gf[i] *= dF; s.gi[i] *= dI; s.w[i] *= decw;
    }
    // чтение: частота ансамбля в Гц, окно ~50 мс
    for (let A = 0; A < NA; A++) s.rate[A] += (cnt[A] * 1000 / PER - s.rate[A]) / 50;
    const wv = readWinner(s.rate, p.theta);
    if (wv >= 0 && wv !== s.winner) { s.switches++; s.seq.push(wv); if (s.seq.length > 14) s.seq.shift(); }
    if (wv >= 0) { s.winner = wv; s.winT[wv]++; }
    s.hist[s.hHead] = wv; s.hHead = (s.hHead + 1) % WIN;
    if (s.stim > 0) s.stim--; s.t++;
    return { 'gw.rates': s.rate.slice() };
  },
  probes(s) {
    let sum = 0, mx = 0; for (let A = 0; A < NA; A++) { sum += s.rate[A]; if (s.rate[A] > mx) mx = s.rate[A]; }
    const cur = s.hist[(s.hHead - 1 + WIN) % WIN];
    return { 'мысль №': cur, 'синхрония': sum ? mx / sum : 0, 'смен мысли': s.switches, 'макс. частота, Гц': mx };
  },
  readouts(s) {
    const cur = s.hist[(s.hHead - 1 + WIN) % WIN];
    return [{ label: 'сейчас в рабочем пространстве', value: cur >= 0 ? CONCEPTS[cur] : '—' }, { label: 'смен мысли', value: String(s.switches) }, { label: 'модельное время, с', value: (s.t / 1000).toFixed(1) }];
  },
  stream: s => s.seq.map(a => ({ text: CONCEPTS[a] })),
  actions: [{ id: 'kick', label: 'Стимул случайному ансамблю', run: s => { s.stimA = Math.floor(rand(s.rng) * NA); s.stim = 40; } }],
  pointer(s, _p, e) {
    if (e.type !== 'down') return false;
    const rw = e.w * 0.7; if (e.x > rw) return false;
    const rh = e.h - 30, A = Math.floor(e.y / rh * NT / PER); if (A < 0 || A >= NA) return false;
    s.stimA = A; s.stim = 40; return true;
  },
  draw(x, s, p, { w, h, k }) {
    const rw = w * 0.7, rh = h - 30, t0 = s.t - 1000, sz = Math.max(1.2, Math.min(2, rh / NT));
    const cols = [k.ex, k.da, k.ink, k.ex, k.da, k.ink];
    for (let A = 0; A < NA; A++) if (A % 2 === 0) { x.fillStyle = k.bg; x.globalAlpha = 0.6; x.fillRect(0, A * PER / NT * rh, rw, PER / NT * rh); x.globalAlpha = 1; }
    for (let q = 0; q < s.spLen; q++) {
      const idx = (s.spHead - 1 - q + RING) % RING, tt = s.spT[idx]; if (tt < t0) break;
      const n = s.spN[idx]; x.fillStyle = n < NEx ? cols[(n / PER) | 0] : k.in; x.fillRect((tt - t0) / 1000 * rw - sz / 2, n / NT * rh, sz, sz);
    }
    // полоса победителя
    const n = Math.min(1000, s.t);
    for (let i = 0; i < n; i++) { const v = s.hist[(s.hHead - n + i + WIN) % WIN]; if (v >= 0) { x.fillStyle = cols[v]; x.fillRect((1000 - n + i) / 1000 * rw, rh + 10, rw / 1000 + 0.6, 10); } }
    label(x, 'рабочее пространство', 0, rh + 6, k.mut, 11);
    // частоты
    const bx = rw + 14, bw = w - bx;
    for (let A = 0; A < NA; A++) {
      const Y = A * PER / NT * rh, H = PER / NT * rh, on = s.hist[(s.hHead - 1 + WIN) % WIN] === A;
      rrect(x, bx, Y + 3, bw, H - 6, 8); x.fillStyle = on ? cols[A] : k.bg; x.globalAlpha = on ? 0.18 : 1; x.fill(); x.globalAlpha = 1;
      const f = Math.min(1, s.rate[A] / 80); rrect(x, bx + 6, Y + H - 16, Math.max(6, (bw - 12) * f), 6, 3); x.fillStyle = cols[A]; x.fill();
      x.strokeStyle = k.mut; x.lineWidth = 1; const th = bx + 6 + (bw - 12) * Math.min(1, p.theta / 80); x.beginPath(); x.moveTo(th, Y + H - 19); x.lineTo(th, Y + H - 7); x.stroke();
      label(x, CONCEPTS[A], bx + 8, Y + 20, k.ink, 13, on ? 700 : 500);
      label(x, Math.round(s.rate[A]) + ' Гц', bx + bw - 6, Y + 20, k.mut, 11, 400, 'right');
    }
    label(x, 'тормозной пул', bx, NEx / NT * rh + 16, k.in, 12);
  },
};
