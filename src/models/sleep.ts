import type { Model, State } from '../core/types';
import { makeRng, rand, randInt, randn, type Rng } from '../core/rng';
import { sigmoid, mean, sd } from '../core/math';
import { Axes, rows, cols, text, type Box } from '../core/plot';
import { Sch } from '../core/schematic';

/** М7. Две системы памяти (McClelland, McNaughton, O'Reilly, 1995): кора + гиппокамп, сон как проигрывание. */
export const NI = 16, NH = 24, NO = 8, NP = 6, NE = NI + NO, LESSONS = 500;

interface Cortex { W1: Float32Array; W2: Float32Array }
interface Copy { cx: Cortex; hip: Float32Array; hipN: number; hipId: Int8Array; rng: Rng; accA: Float32Array; accB: Float32Array; last: number; replays: number }
export type SlP = { R: number; lenA: number; lr: number };
export interface SlS extends State {
  A_in: Float32Array; A_out: Float32Array; B_in: Float32Array; B_out: Float32Array;
  c: [Copy, Copy];    // 0 — без сна, 1 — со сном
  lesson: number;
}

const H = new Float32Array(NH), Y = new Float32Array(NO), dY = new Float32Array(NO), dH = new Float32Array(NH);
function fwd(c: Cortex, x: ArrayLike<number>, xo: number) {
  for (let j = 0; j < NH; j++) { let z = c.W1[j * (NI + 1) + NI]; for (let i = 0; i < NI; i++) z += c.W1[j * (NI + 1) + i] * x[xo + i]; H[j] = sigmoid(z); }
  for (let k = 0; k < NO; k++) { let z = c.W2[k * (NH + 1) + NH]; for (let j = 0; j < NH; j++) z += c.W2[k * (NH + 1) + j] * H[j]; Y[k] = sigmoid(z); }
}
function train(c: Cortex, x: ArrayLike<number>, xo: number, t: ArrayLike<number>, to: number, lr: number) {
  fwd(c, x, xo);
  for (let k = 0; k < NO; k++) dY[k] = Y[k] - t[to + k];   // перекрёстная энтропия
  for (let j = 0; j < NH; j++) { let e = 0; for (let k = 0; k < NO; k++) e += dY[k] * c.W2[k * (NH + 1) + j]; dH[j] = e * H[j] * (1 - H[j]); }
  for (let k = 0; k < NO; k++) { const o = k * (NH + 1); for (let j = 0; j < NH; j++) c.W2[o + j] -= lr * dY[k] * H[j]; c.W2[o + NH] -= lr * dY[k]; }
  for (let j = 0; j < NH; j++) { const o = j * (NI + 1); for (let i = 0; i < NI; i++) c.W1[o + i] -= lr * dH[j] * x[xo + i]; c.W1[o + NI] -= lr * dH[j]; }
}
export function accuracy(c: Cortex, X: Float32Array, T: Float32Array) {
  let ok = 0;
  for (let p = 0; p < NP; p++) { fwd(c, X, p * NI); let all = true; for (let k = 0; k < NO; k++) if ((Y[k] > 0.5 ? 1 : 0) !== T[p * NO + k]) all = false; if (all) ok++; }
  return ok / NP;
}
function store(cp: Copy, x: Float32Array, xo: number, t: Float32Array, to: number, id: number) {
  for (let m = 0; m < cp.hipN; m++) if (cp.hipId[m] === id) return;
  const o = cp.hipN * NE;
  for (let i = 0; i < NI; i++) cp.hip[o + i] = x[xo + i] ? 1 : -1;
  for (let k = 0; k < NO; k++) cp.hip[o + NI + k] = t[to + k] ? 1 : -1;
  cp.hipId[cp.hipN++] = id;
}
const st = new Float32Array(NE), wq = new Float32Array(2 * NP);
/** Спонтанное проигрывание: старт — половина битов случайного эпизода, остальное шум; 4 итерации плотной сети Хопфилда. */
function replay(cp: Copy): number {
  const r = cp.rng, cue = randInt(r, cp.hipN);
  for (let i = 0; i < NE; i++) st[i] = rand(r) < 0.5 ? cp.hip[cue * NE + i] : rand(r) < 0.5 ? 1 : -1;
  for (let it = 0; it < 4; it++) {
    let mx = -1e9;
    for (let m = 0; m < cp.hipN; m++) { let d = 0; for (let i = 0; i < NE; i++) d += cp.hip[m * NE + i] * st[i]; wq[m] = d; if (d > mx) mx = d; }
    let z = 0; for (let m = 0; m < cp.hipN; m++) { wq[m] = Math.exp(0.5 * (wq[m] - mx)); z += wq[m]; }
    for (let i = 0; i < NE; i++) { let h = 0; for (let m = 0; m < cp.hipN; m++) h += (wq[m] / z) * cp.hip[m * NE + i]; st[i] = h >= 0 ? 1 : -1; }
  }
  let best = 0, bd = -1e9; for (let m = 0; m < cp.hipN; m++) { let d = 0; for (let i = 0; i < NE; i++) d += cp.hip[m * NE + i] * st[i]; if (d > bd) { bd = d; best = m; } }
  return best;
}

export function slInit(seed: number): SlS {
  const r = makeRng(seed);
  const bits = (n: number) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = rand(r) < 0.5 ? 1 : 0; return a; };
  const W1 = new Float32Array(NH * (NI + 1)), W2 = new Float32Array(NO * (NH + 1));
  for (let i = 0; i < W1.length; i++) W1[i] = randn(r) * 0.5; for (let i = 0; i < W2.length; i++) W2[i] = randn(r) * 0.5;
  const s0 = r[0] ^ r[3];
  const mk = (): Copy => ({ cx: { W1: W1.slice(), W2: W2.slice() }, hip: new Float32Array(2 * NP * NE), hipN: 0, hipId: new Int8Array(2 * NP).fill(-1), rng: makeRng(s0), accA: new Float32Array(LESSONS), accB: new Float32Array(LESSONS), last: -1, replays: 0 });
  return { rng: r, t: 0, seed, A_in: bits(NP * NI), A_out: bits(NP * NO), B_in: bits(NP * NI), B_out: bits(NP * NO), c: [mk(), mk()], lesson: 0 };
}
const rx = new Float32Array(NI), ry = new Float32Array(NO);
/** Один урок: 6 случайных примеров текущего набора; копия «со сном» после каждого урока набора B проигрывает R эпизодов. */
export function slStep(s: SlS, p: SlP) {
  if (s.lesson >= LESSONS) return;
  const phase = s.lesson < p.lenA ? 0 : 1, X = phase ? s.B_in : s.A_in, T = phase ? s.B_out : s.A_out;
  s.c.forEach((cp, ci) => {
    for (let q = 0; q < NP; q++) { const k = randInt(cp.rng, NP); train(cp.cx, X, k * NI, T, k * NO, p.lr); store(cp, X, k * NI, T, k * NO, phase * NP + k); }
    cp.last = -1;
    if (ci === 1 && phase === 1) for (let q = 0; q < p.R; q++) {
      const m = replay(cp); cp.last = m; cp.replays++;
      for (let i = 0; i < NI; i++) rx[i] = cp.hip[m * NE + i] > 0 ? 1 : 0;
      for (let i = 0; i < NO; i++) ry[i] = cp.hip[m * NE + NI + i] > 0 ? 1 : 0;
      train(cp.cx, rx, 0, ry, 0, p.lr);
    }
    cp.accA[s.lesson] = accuracy(cp.cx, s.A_in, s.A_out); cp.accB[s.lesson] = accuracy(cp.cx, s.B_in, s.B_out);
  });
  s.lesson++; s.t++;
}
export function runSleep(seed: number, p: SlP) { const s = slInit(seed); for (let i = 0; i < LESSONS; i++) slStep(s, p); return s; }
const tail = (a: Float32Array, n: number, k = 20) => mean(Array.from(a.subarray(Math.max(0, n - k), n)));

function lay(w: number, h: number) {
  const wide = w >= 760;
  if (wide) { const [top, bot] = rows({ x: 0, y: 0, w, h }, [1.5, 1], 22); const [A, B] = cols(top, [1, 1], 28); return { A, B, C: bot }; }
  const [A, B, C] = rows({ x: 0, y: 0, w, h }, [1, 1, 1.1], 20); return { A, B, C };
}

const sch = new Sch(560, 190, 'Схема: опыт попадает и в кору, и в гиппокамп; гиппокамп запоминает эпизод с одного раза; во сне он проигрывает эпизоды, и кора учится на них вперемешку')
  .box(10, 70, 100, 50, ['опыт', 'вход → выход'], 'mut')
  .box(200, 15, 180, 56, ['гиппокамп', 'запоминает с 1 раза'], 'rew')
  .box(200, 120, 180, 56, ['кора 16→24→8', 'учится медленно'], 'exc')
  .arrow([[110, 85], [198, 45]], 'ink').arrow([[110, 105], [198, 148]], 'ink', { label: 'день', dy: 18 })
  .arrow([[380, 43], [440, 43], [440, 148], [382, 148]], 'rew', { label: 'сон: проигрывание', at: 0.5, dx: 54, dy: 4, dash: true })
  .text(480, 175, 'A и B вперемешку', { small: true });

export const sleep: Model<SlS, SlP> = {
  id: 'sleep', hash: 'sleep', level: 'Система', title: 'Две системы памяти и сон', short: 'Сон и память',
  question: 'Зачем памяти нужен сон?',
  intro: [
    'Кора — медленно обучаемая сеть, которая хранит знания в общих связях. Если научить её набору ассоциаций A, а потом только набору B, обучение B перезапишет связи, нужные для A: возникает катастрофическое забывание.',
    'Гиппокамп устроен иначе: он запоминает каждый эпизод с одного раза, как отдельную запись. Теория дополнительных систем обучения предполагает, что во сне гиппокамп проигрывает старые и новые эпизоды, и кора учится на них вперемешку. Так новое добавляется, не стирая старого.',
    'На рисунке одновременно идут две копии с одинаковым зерном и опытом. Они различаются только тем, что у второй после каждого урока есть «сон».',
  ],
  equations: `<pre>кора: h = σ(W₁x + b₁), y = σ(W₂h + b₂); ошибка — перекрёстная энтропия; λ = 0.3
гиппокамп (плотная сеть Хопфилда): s ← sign(Σ_μ ξ^μ · softmax_μ(β ξ^μ·s)), β = 0.5
урок: 6 случайных примеров текущего набора; уроки 1…L — набор A, далее — набор B
сон: после каждого урока набора B — R проигрываний, старт из половины битов случайного эпизода</pre>
<p>Набор — 6 пар «вход 16 бит → выход 8 бит», случайных. Точность — доля примеров набора, у которых верны все 8 битов выхода.</p>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — точность коры без сна: синяя — на наборе A, оранжевая — на наборе B; пунктир — начало обучения набору B. <b>B</b> — то же для копии со сном. <b>C</b> — содержимое гиппокампа копии со сном: строки — эпизоды (16 бит входа серым, 8 бит выхода синим или оранжевым по набору); рамка — эпизод, проигранный последним.',
  explains: 'Модель объясняет катастрофическое забывание в одиночной сети и то, как проигрывание эпизодов (консолидация) его предотвращает.',
  limits: 'Сон сведён к проигрыванию; нет фаз сна, ритмов и выбора, что проигрывать. Наборы случайные и маленькие; кора — однослойный персептрон с обратным распространением, которое в мозге не реализовано буквально.',
  refs: [
    'McClelland J. L., McNaughton B. L., O\'Reilly R. C. Why there are complementary learning systems in the hippocampus and neocortex // Psychol. Rev. 1995. 102. P. 419.',
    'McCloskey M., Cohen N. J. Catastrophic interference in connectionist networks // Psychol. Learn. Motiv. 1989. 24. P. 109.',
    'Ramsauer H. et al. Hopfield networks is all you need // ICLR. 2021.',
    'Wilson M. A., McNaughton B. L. Reactivation of hippocampal ensemble memories during sleep // Science. 1994. 265. P. 676.',
  ],
  dt: 1, unit: 'урок', rate: 25,
  height: w => (w >= 760 ? 500 : 900),
  params: {
    R: { kind: 'range', label: 'Проигрываний за урок R', min: 0, max: 12, step: 1, value: 6, note: 'Действует на копию «со сном» с текущего урока' },
    lenA: { kind: 'range', label: 'Длина обучения A, уроков', min: 50, max: 400, step: 10, value: 150, note: 'Подействует после «Сброса», если набор B уже начался' },
    lr: { kind: 'range', label: 'Скорость обучения коры λ', min: 0.05, max: 1, step: 0.05, value: 0.3, digits: 2 },
  },
  main: ['R', 'lenA'],
  init: (_p, seed) => slInit(seed),
  step: slStep,
  done: s => s.lesson >= LESSONS,
  draw(c, s, p, { w, h, k }) {
    const L = lay(w, h), n = s.lesson, xs = Array.from({ length: n }, (_, i) => i + 1);
    const panel = (b: Box, cp: Copy, title: string) => {
      const ax = new Axes(c, b, [0, LESSONS], [0, 1.05], k, { title, xLabel: 'урок', yTicks: [0, 0.5, 1], right: 56 }).draw();
      ax.vline(p.lenA, k.ink2, 'начало B');
      ax.line(xs, Array.from(cp.accA.subarray(0, n)), k.exc, { width: 1.5 });
      ax.line(xs, Array.from(cp.accB.subarray(0, n)), k.rew, { width: 1.5 });
      if (n) { const a = tail(cp.accA, n), bb = tail(cp.accB, n); let ya = ax.Y(a), yb = ax.Y(bb); if (Math.abs(ya - yb) < 14) yb = ya + (yb >= ya ? 14 : -14); text(c, `A ${a.toFixed(2)}`, ax.X(n) + 4, ya + 4, { size: 11, color: k.exc }); text(c, `B ${bb.toFixed(2)}`, ax.X(n) + 4, yb + 4, { size: 11, color: k.rew }); }
    };
    panel(L.A, s.c[0], 'A. Кора без сна: точность'); panel(L.B, s.c[1], `B. Кора со сном (R = ${p.R}): точность`);
    const cp = s.c[1], b = L.C;
    text(c, 'C. Эпизоды в гиппокампе (копия со сном)', b.x, b.y + 12, { size: 12, weight: 600, color: k.ink });
    const rh = Math.min(16, (b.h - 26) / (2 * NP)), cw = Math.min(18, (b.w - 140) / NE), x0 = b.x + 80;
    for (let m = 0; m < 2 * NP; m++) {
      const y = b.y + 22 + m * rh, has = m < cp.hipN, set = has ? (cp.hipId[m] >= NP ? 1 : 0) : 0;
      text(c, has ? `${set ? 'B' : 'A'}${(cp.hipId[m] % NP) + 1}` : '—', b.x + 50, y + rh - 4, { size: 10.5, color: has ? (set ? k.rew : k.exc) : k.ink2, mono: true, align: 'right' });
      for (let i = 0; i < NE; i++) { const on = has && cp.hip[m * NE + i] > 0; c.fillStyle = !has ? k.wash : on ? (i < NI ? k.ink2 : set ? k.rew : k.exc) : k.wash; c.fillRect(x0 + i * cw + (i >= NI ? 6 : 0), y + 1, cw - 1.5, rh - 2.5); }
      if (m === cp.last) { c.strokeStyle = k.ink; c.lineWidth = 2; c.strokeRect(x0 - 3, y - 1, NE * cw + 9, rh + 1); }
    }
    text(c, 'вход (16 бит)', x0, b.y + 22 + 2 * NP * rh + 14, { size: 10.5, color: k.ink2 });
    text(c, 'выход (8 бит)', x0 + NI * cw + 6, b.y + 22 + 2 * NP * rh + 14, { size: 10.5, color: k.ink2 });
    text(c, `проиграно эпизодов: ${cp.replays}`, x0 + NE * cw + 24, b.y + 34, { size: 11, color: k.ink2 });
  },
  status(s, p) {
    const n = s.lesson; if (!n) return 'Обучение не начато. Нажмите «Пуск».';
    const ph = n <= p.lenA ? `урок ${n}: учим набор A` : n < LESSONS ? `урок ${n}: учим набор B` : 'обучение закончено (500 уроков)';
    return `${ph[0].toUpperCase() + ph.slice(1)}. Точность на A: без сна ${tail(s.c[0].accA, n).toFixed(2)}, со сном ${tail(s.c[1].accA, n).toFixed(2)}; на B: ${tail(s.c[0].accB, n).toFixed(2)} и ${tail(s.c[1].accB, n).toFixed(2)} (среднее за 20 уроков).`;
  },
  series: s => { const i = Math.max(0, s.lesson - 1); return { 'урок': s.lesson, 'A без сна': s.c[0].accA[i], 'B без сна': s.c[0].accB[i], 'A со сном': s.c[1].accA[i], 'B со сном': s.c[1].accB[i] }; },
  experiments: [
    {
      id: 'sleep', title: 'Сон против забывания', kind: 'live',
      question: 'Сохранит ли кора набор A после обучения набору B — без сна и со сном?',
      hypothesis: 'Без сна обучение B сотрёт A (катастрофическое забывание). Со сном, когда гиппокамп проигрывает старые эпизоды, точность на A сохранится.',
      procedure: ['Сброс; две копии с одним зерном.', 'Уроки 1–150 — набор A, 151–500 — набор B.', 'Копия «со сном» после каждого урока B проигрывает 6 эпизодов.', 'Сравниваем точность на A в конце.'],
      seed: 2, params: { R: 6, lenA: 150, lr: 0.3 }, duration: 500, span: '500 уроков',
      script: [{ at: 0, label: 'Учим набор A' }, { at: 150, label: 'Учим набор B; вторая копия спит после каждого урока' }],
      result: s => `Точность на A после 500 уроков: без сна ${tail(s.c[0].accA, LESSONS).toFixed(2)}, со сном ${tail(s.c[1].accA, LESSONS).toFixed(2)}. На B: ${tail(s.c[0].accB, LESSONS).toFixed(2)} и ${tail(s.c[1].accB, LESSONS).toFixed(2)}.`,
    },
    {
      id: 'replays', title: 'Сколько нужно проигрываний', kind: 'compute',
      question: 'Как сохранность старой памяти зависит от числа проигрываний?',
      hypothesis: 'Точность на A растёт с числом проигрываний и выходит на насыщение.',
      procedure: ['R = 0, 1, 2, 3, 4, 6, 8, 12 проигрываний за урок.', '500 уроков (150 — A, 350 — B), 4 зерна.', 'Измеряем точность на A и B в конце (среднее за 20 уроков).'],
      compute(progress) {
        const Rs = [0, 1, 2, 3, 4, 6, 8, 12], am: number[] = [], as: number[] = [], bm: number[] = [], bs: number[] = [];
        Rs.forEach((R, i) => {
          const A: number[] = [], B: number[] = [];
          for (let seed = 1; seed <= 4; seed++) { const s = runSleep(seed, { R, lenA: 150, lr: 0.3 }); A.push(tail(s.c[1].accA, LESSONS)); B.push(tail(s.c[1].accB, LESSONS)); }
          am.push(+mean(A).toFixed(3)); as.push(+sd(A).toFixed(3)); bm.push(+mean(B).toFixed(3)); bs.push(+sd(B).toFixed(3)); progress((i + 1) / Rs.length);
        });
        return {
          kind: 'xy', xLabel: 'проигрываний за урок R', yLabel: 'точность в конце', x: Rs, yRange: [0, 1.05],
          series: [{ name: 'набор A', y: am, sd: as, color: 'exc' }, { name: 'набор B', y: bm, sd: bs, color: 'rew' }],
          summary: `Точность на старом наборе A: ${am[0].toFixed(2)} без проигрываний, ${am[3].toFixed(2)} при R = 3, ${am[5].toFixed(2)} при R = 6, ${am[7].toFixed(2)} при R = 12. Новый набор B выучен во всех случаях (≥ ${Math.min(...bm).toFixed(2)}).`,
        };
      },
    },
  ],
};
