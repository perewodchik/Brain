import type { BrainModule, ModuleState } from '../core/types';
import { makeRng, rand, randInt, randn } from '../core/rng';
import { sigmoid } from '../core/math';
import { rrect, label, bar } from '../core/draw';

/** Две системы памяти (McClelland, McNaughton, O'Reilly, 1995). */
export const NI = 16, NH = 24, NO = 8, NP = 6, NE = NI + NO;
export interface CS extends ModuleState {
  A_in: Float32Array; A_out: Float32Array; B_in: Float32Array; B_out: Float32Array; // NP × NI / NP × NO, 0/1
  W1: Float32Array; W2: Float32Array;  // (NH × (NI+1)), (NO × (NH+1))
  hip: Float32Array; hipN: number; hipSet: Int8Array; // эпизоды ±1, до 2·NP
  phase: number;          // 0 — день A, 1 — день B
  epoch: number; replays: number; lastReplay: number;
  hA: number[]; hB: number[];  // история точности
  act: Float32Array;       // активности для отрисовки (NI + NH + NO)
}
type CP = { day: number; sleep: boolean; reps: number; lr: number };

function fwd(s: CS, x: Float32Array, xo: number, hOut: Float32Array, yOut: Float32Array) {
  for (let j = 0; j < NH; j++) { let z = s.W1[j * (NI + 1) + NI]; for (let i = 0; i < NI; i++) z += s.W1[j * (NI + 1) + i] * x[xo + i]; hOut[j] = sigmoid(z); }
  for (let k = 0; k < NO; k++) { let z = s.W2[k * (NH + 1) + NH]; for (let j = 0; j < NH; j++) z += s.W2[k * (NH + 1) + j] * hOut[j]; yOut[k] = sigmoid(z); }
}
const H = new Float32Array(NH), Y = new Float32Array(NO), dY = new Float32Array(NO), dH = new Float32Array(NH);
function train(s: CS, x: Float32Array, xo: number, t: Float32Array, to: number, lr: number) {
  fwd(s, x, xo, H, Y);
  for (let k = 0; k < NO; k++) dY[k] = Y[k] - t[to + k]; // перекрёстная энтропия: нет залипания на насыщении
  for (let j = 0; j < NH; j++) { let e = 0; for (let k = 0; k < NO; k++) e += dY[k] * s.W2[k * (NH + 1) + j]; dH[j] = e * H[j] * (1 - H[j]); }
  for (let k = 0; k < NO; k++) { const o = k * (NH + 1); for (let j = 0; j < NH; j++) s.W2[o + j] -= lr * dY[k] * H[j]; s.W2[o + NH] -= lr * dY[k]; }
  for (let j = 0; j < NH; j++) { const o = j * (NI + 1); for (let i = 0; i < NI; i++) s.W1[o + i] -= lr * dH[j] * x[xo + i]; s.W1[o + NI] -= lr * dH[j]; }
}
export function accuracy(s: CS, set: 0 | 1) {
  const X = set ? s.B_in : s.A_in, T = set ? s.B_out : s.A_out; let ok = 0;
  for (let p = 0; p < NP; p++) { fwd(s, X, p * NI, H, Y); let all = true; for (let k = 0; k < NO; k++) if ((Y[k] > 0.5 ? 1 : 0) !== T[p * NO + k]) all = false; if (all) ok++; }
  return ok / NP;
}
/** Гиппокамп: современная сеть Хопфилда (плотная ассоциативная память), запоминает с одного раза. */
function hipStore(s: CS, x: Float32Array, xo: number, t: Float32Array, to: number, id: number) {
  if (s.hipSet[id]) return; s.hipSet[id] = 1; const o = s.hipN * NE;
  for (let i = 0; i < NI; i++) s.hip[o + i] = x[xo + i] ? 1 : -1;
  for (let k = 0; k < NO; k++) s.hip[o + NI + k] = t[to + k] ? 1 : -1;
  s.hipN++;
}
const st = new Float32Array(NE), w = new Float32Array(2 * NP);
/** Спонтанное проигрывание: из шума к ближайшему эпизоду. Возвращает номер эпизода. */
function hipReplay(s: CS): number {
  for (let i = 0; i < NE; i++) st[i] = rand(s.rng) < 0.5 ? 1 : -1;
  const cue = randInt(s.rng, s.hipN);  // спонтанная «подсказка»: половина битов от случайного эпизода
  for (let i = 0; i < NE; i++) if (rand(s.rng) < 0.5) st[i] = s.hip[cue * NE + i];
  for (let it = 0; it < 4; it++) {
    let mx = -1e9;
    for (let m = 0; m < s.hipN; m++) { let d = 0; for (let i = 0; i < NE; i++) d += s.hip[m * NE + i] * st[i]; w[m] = d; if (d > mx) mx = d; }
    let z = 0; for (let m = 0; m < s.hipN; m++) { w[m] = Math.exp(2 * (w[m] - mx) / 4); z += w[m]; }
    for (let i = 0; i < NE; i++) { let h = 0; for (let m = 0; m < s.hipN; m++) h += w[m] / z * s.hip[m * NE + i]; st[i] = h >= 0 ? 1 : -1; }
  }
  let best = 0, bd = -1e9; for (let m = 0; m < s.hipN; m++) { let d = 0; for (let i = 0; i < NE; i++) d += s.hip[m * NE + i] * st[i]; if (d > bd) { bd = d; best = m; } }
  return best;
}
const rx = new Float32Array(NI), ry = new Float32Array(NO);

export const cls: BrainModule<CS, CP> = {
  id: 'cls', tab: 'Сон', hash: 'sleep', title: 'Две системы памяти: гиппокамп запоминает сразу, кора учится во сне',
  dt: 1, unit: 'урок', rate: 30, aspect: 1.25,
  canvasLabel: 'Слева гиппокамп со списком эпизодов, справа трёхслойная сеть коры, внизу точность коры на наборах A и B',
  caption: 'Один шаг — один урок: кора видит все шесть примеров текущего дня по разу. Первые дни — набор A, потом приходит набор B. Гиппокамп запоминает каждый эпизод с первого раза; во сне он проигрывает их коре вперемешку.',
  params: {
    day: { kind: 'range', label: 'Длина дня A, уроков', min: 100, max: 1500, step: 50, value: 600 },
    sleep: { kind: 'toggle', label: 'Сон: гиппокамп проигрывает эпизоды коре', value: false },
    reps: { kind: 'range', label: 'Повторов во сне за урок', min: 1, max: 24, step: 1, value: 6 },
    lr: { kind: 'range', label: 'Скорость обучения коры', min: 0.05, max: 1, step: 0.05, value: 0.3, digits: 2 },
  },
  defaultProbes: ['точность A', 'точность B'],
  explain: {
    what: 'Кора — медленная сеть с обратным распространением ошибки: каждое новое знание немного сдвигает общие веса. Если учить её только новому, старое стирается: это «катастрофическая интерференция». Гиппокамп — быстрая ассоциативная память: эпизод запоминается с одного раза, но сам по себе не обобщается. Во сне он спонтанно проигрывает эпизоды, и кора учит старое и новое вперемешку.',
    tryit: 'Запусти с выключенным сном: когда начнётся день B, точность на A рухнет. Нажми «Сброс», включи сон и запусти снова: A сохранится, а B выучится. Уменьши число повторов до 1–2: консолидация станет неполной.',
    brain: 'Поэтому у мозга две системы памяти. Повреждение гиппокампа (пациент H. M.) лишает новых эпизодов, но старые воспоминания, уже перенесённые в кору, остаются. Во время медленного сна гиппокамп действительно «переигрывает» дневные последовательности (sharp-wave ripples).',
  },
  init(_p, seed) {
    const r = makeRng(seed);
    const bits = (n: number) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = rand(r) < 0.5 ? 1 : 0; return a; };
    const W1 = new Float32Array(NH * (NI + 1)), W2 = new Float32Array(NO * (NH + 1));
    for (let i = 0; i < W1.length; i++) W1[i] = randn(r) * 0.5; for (let i = 0; i < W2.length; i++) W2[i] = randn(r) * 0.5;
    return { rng: r, t: 0, seed, A_in: bits(NP * NI), A_out: bits(NP * NO), B_in: bits(NP * NI), B_out: bits(NP * NO), W1, W2, hip: new Float32Array(2 * NP * NE), hipN: 0, hipSet: new Int8Array(2 * NP), phase: 0, epoch: 0, replays: 0, lastReplay: -1, hA: [], hB: [], act: new Float32Array(NI + NH + NO) };
  },
  step(s, p) {
    s.t++; s.epoch++; if (s.phase === 0 && s.epoch > p.day) s.phase = 1;
    const X = s.phase ? s.B_in : s.A_in, T = s.phase ? s.B_out : s.A_out;
    for (let q = 0; q < NP; q++) {
      const k = randInt(s.rng, NP);
      train(s, X, k * NI, T, k * NO, p.lr);
      hipStore(s, X, k * NI, T, k * NO, s.phase * NP + k);
      if (p.sleep && s.phase === 1) for (let r = 0; r < p.reps / NP; r++) {
        const m = hipReplay(s); s.lastReplay = m; s.replays++;
        for (let i = 0; i < NI; i++) rx[i] = s.hip[m * NE + i] > 0 ? 1 : 0;
        for (let i = 0; i < NO; i++) ry[i] = s.hip[m * NE + NI + i] > 0 ? 1 : 0;
        train(s, rx, 0, ry, 0, p.lr);
      }
      if (q === NP - 1) { fwd(s, X, k * NI, H, Y); s.act.set(X.subarray(k * NI, k * NI + NI), 0); s.act.set(H, NI); s.act.set(Y, NI + NH); }
    }
    s.hA.push(accuracy(s, 0)); s.hB.push(accuracy(s, 1)); if (s.hA.length > 400) { s.hA.shift(); s.hB.shift(); }
    return { 'cortex.out': Y.slice() };
  },
  probes(s) { return { 'точность A': accuracy(s, 0), 'точность B': accuracy(s, 1), 'повторов': s.replays, 'эпизодов в гиппокампе': s.hipN }; },
  readouts(s) { return [{ label: 'кора помнит A', value: Math.round(accuracy(s, 0) * 100) + '%' }, { label: 'кора помнит B', value: Math.round(accuracy(s, 1) * 100) + '%' }, { label: 'сейчас', value: s.phase ? 'день B' : 'день A' }, { label: 'повторов во сне', value: String(s.replays) }]; },
  actions: [{ id: 'dayB', label: 'Сразу к дню B', run: s => { s.phase = 1; } }],
  draw(x, s, p, { w, h, k }) {
    const topH = h * 0.66, lw = Math.min(w * 0.38, 220);
    // гиппокамп
    label(x, 'Гиппокамп: эпизоды', 0, 14, k.ink, 13, 600);
    const rowH = Math.min(18, (topH - 30) / (2 * NP)), cw = (lw - 30) / NE;
    for (let m = 0; m < 2 * NP; m++) {
      const Y0 = 24 + m * rowH, stored = m < s.hipN;
      label(x, m < NP ? 'A' + (m + 1) : 'B' + (m - NP + 1), 0, Y0 + rowH * 0.75, k.mut, 11);
      for (let i = 0; i < NE; i++) {
        let on = false;
        const id = s.hipSet[m] ? m : -1;
        if (id >= 0) { const set = m < NP ? 0 : 1, pi = m % NP; on = i < NI ? (set ? s.B_in : s.A_in)[pi * NI + i] > 0 : (set ? s.B_out : s.A_out)[pi * NO + i - NI] > 0; }
        x.fillStyle = !stored && id < 0 ? k.line : on ? (i < NI ? k.ink : k.da) : k.bg;
        x.fillRect(26 + i * cw, Y0 + 1, cw - 1, rowH - 3);
      }
    }
    if (p.sleep && s.phase === 1 && s.lastReplay >= 0) {
      const Y0 = 24 + s.lastReplay * rowH; x.strokeStyle = k.ex; x.lineWidth = 2; x.strokeRect(25, Y0, lw - 29, rowH - 1);
    }
    // кора
    const cx0 = lw + 24, cw2 = w - cx0; label(x, 'Кора: 16 → 24 → 8', cx0, 14, k.ink, 13, 600);
    const layers = [NI, NH, NO], offs = [0, NI, NI + NH];
    const lx = (l: number) => cx0 + 14 + l * (cw2 - 28) / 2;
    const ly = (n: number, i: number) => 30 + (i + 0.5) * (topH - 40) / n;
    x.globalAlpha = 0.25; x.strokeStyle = k.line; x.lineWidth = 1;
    for (let l = 0; l < 2; l++) for (let i = 0; i < layers[l]; i += 2) for (let j = 0; j < layers[l + 1]; j += 3) { x.beginPath(); x.moveTo(lx(l), ly(layers[l], i)); x.lineTo(lx(l + 1), ly(layers[l + 1], j)); x.stroke(); }
    x.globalAlpha = 1;
    for (let l = 0; l < 3; l++) for (let i = 0; i < layers[l]; i++) {
      const a = s.act[offs[l] + i], r = Math.min(7, (topH - 40) / layers[l] / 2 - 1);
      x.beginPath(); x.arc(lx(l), ly(layers[l], i), r, 0, 7); x.fillStyle = k.bg; x.fill(); x.strokeStyle = k.mut; x.lineWidth = 1; x.stroke();
      x.globalAlpha = a; x.fillStyle = l === 2 ? k.da : k.ex; x.fill(); x.globalAlpha = 1;
    }
    // точность
    const Y1 = topH + 16, gh = h - Y1 - 4;
    rrect(x, 0, Y1, w, gh, 10); x.fillStyle = k.bg; x.fill();
    const n = s.hA.length;
    const line = (arr: number[], c: string) => { x.strokeStyle = c; x.lineWidth = 2; x.beginPath(); arr.forEach((v, i) => { const X = 8 + i / 400 * (w - 16), Yv = Y1 + gh - 8 - v * (gh - 26); i ? x.lineTo(X, Yv) : x.moveTo(X, Yv); }); x.stroke(); };
    line(s.hA, k.ex); line(s.hB, k.da);
    const tA = accuracy(s, 0), tB = accuracy(s, 1);
    label(x, 'точность коры: A', 10, Y1 + 15, k.ex, 12, 600); label(x, 'B', 118, Y1 + 15, k.da, 12, 600);
    bar(x, w - 130, Y1 + 7, 120, 6, tA, k.ex, k.line); bar(x, w - 130, Y1 + 16, 120, 6, tB, k.da, k.line);
    if (!n) label(x, 'нажми «Пуск»', w / 2, Y1 + gh / 2 + 6, k.mut, 13, 400, 'center');
  },
};
