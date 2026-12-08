import type { Model, State } from '../core/types';
import { makeRng, rand, randInt, randn } from '../core/rng';
import { corr, mean, sd, argmax } from '../core/math';
import { Axes, rows, cols, text, type Box } from '../core/plot';
import { Sch } from '../core/schematic';

/** М8. Предсказывающее кодирование (Rao & Ballard, 1999): два уровня над картинкой 8×8. */
export const S = 8, NX = S * S, N1 = 16, N2 = 5, ITERS = 60, HOLD = 30;
export const SHAPES = ['квадрат', 'крест', 'треугольник', 'кольцо', 'буква Т'];
const mk = (f: (x: number, y: number) => boolean) => { const a = new Float32Array(NX); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) a[y * S + x] = f(x, y) ? 1 : 0; return a; };
export const IMG = [
  mk((x, y) => (x === 1 || x === 6 || y === 1 || y === 6) && x >= 1 && x <= 6 && y >= 1 && y <= 6),
  mk((x, y) => x === 3 || x === 4 || y === 3 || y === 4),
  mk((x, y) => y >= 1 && y <= 6 && Math.abs(x - 3.5) <= (y - 0.5) * 0.6),
  mk((x, y) => { const r = Math.hypot(x - 3.5, y - 3.5); return r > 1.9 && r < 3.6; }),
  mk((x, y) => y <= 1 || x === 3 || x === 4),
];

export type PcP = { shape: number; noise: number; prior: number; occl: number };
export interface PcS extends State {
  U1: Float32Array; U2: Float32Array; r1: Float32Array; r2: Float32Array;
  x: Float32Array; u1: Float32Array; u2: Float32Array; truth: number; occl: number;
  e0: Float32Array; e1: Float32Array; pred: Float32Array; top: Float32Array;
  it: number; errHist: Float32Array; presented: number;
}

const isOccl = (occl: number, i: number) => i % S >= S - occl;
/** Итерации вывода (и, при learn, шаг обучения весов). */
export function infer(s: PcS, prior: number, n: number, learn = false) {
  const { U1, U2, r1, r2, x, e0, e1 } = s, eta = 0.08;
  for (let it = 0; it < n; it++) {
    for (let i = 0; i < NX; i++) { let h = 0; for (let j = 0; j < N1; j++) h += U1[i * N1 + j] * r1[j]; s.pred[i] = h; e0[i] = isOccl(s.occl, i) ? 0 : x[i] - h; }
    for (let j = 0; j < N1; j++) { let h = 0; for (let k = 0; k < N2; k++) h += U2[j * N2 + k] * r2[k]; e1[j] = r1[j] - h; }
    for (let j = 0; j < N1; j++) { let g = 0; for (let i = 0; i < NX; i++) g += U1[i * N1 + j] * e0[i]; r1[j] += eta * (g - prior * e1[j] - 0.02 * r1[j]); }
    for (let k = 0; k < N2; k++) { let g = 0; for (let j = 0; j < N1; j++) g += U2[j * N2 + k] * e1[j]; r2[k] = Math.max(0, r2[k] + eta * (prior * g - 0.05 * r2[k])); }
  }
  for (let i = 0; i < NX; i++) { let h = 0; for (let j = 0; j < N1; j++) { let q = 0; for (let k = 0; k < N2; k++) q += U2[j * N2 + k] * r2[k]; h += U1[i * N1 + j] * q; } s.top[i] = h; }
  if (learn) {
    const al = 0.05;
    for (let i = 0; i < NX; i++) for (let j = 0; j < N1; j++) U1[i * N1 + j] += al * e0[i] * r1[j];
    for (let j = 0; j < N1; j++) for (let k = 0; k < N2; k++) U2[j * N2 + k] += al * e1[j] * r2[k];
    for (let j = 0; j < N1; j++) { let q = 0; for (let i = 0; i < NX; i++) q += U1[i * N1 + j] ** 2; q = Math.sqrt(q) || 1; for (let i = 0; i < NX; i++) U1[i * N1 + j] /= q; }
    for (let k = 0; k < N2; k++) { let q = 0; for (let j = 0; j < N1; j++) q += U2[j * N2 + k] ** 2; q = Math.sqrt(q) || 1; if (q > 3) for (let j = 0; j < N1; j++) U2[j * N2 + k] *= 3 / q; }
  }
}
const rms = (a: Float32Array) => { let q = 0; for (let i = 0; i < a.length; i++) q += a[i] * a[i]; return Math.sqrt(q / a.length); };

/** Новое предъявление: фигура (−1 — пустой фон), случайные маски шума сохраняются, чтобы ползунок шума менял картинку плавно. */
export function present(s: PcS, shape: number, freshNoise = true) {
  s.truth = shape;
  if (freshNoise) for (let i = 0; i < NX; i++) { s.u1[i] = rand(s.rng); s.u2[i] = rand(s.rng); }
  s.r1.fill(0); s.r2.fill(0); s.it = 0; s.errHist.fill(NaN); s.presented++;
}
export function applyInput(s: PcS, noise: number, occl: number) {
  s.occl = occl;
  for (let i = 0; i < NX; i++) { const c = s.truth >= 0 ? IMG[s.truth][i] : 0; s.x[i] = isOccl(occl, i) ? 0.5 : s.u1[i] < noise ? s.u2[i] : c; }
}
export function pcInit(seed: number): PcS {
  const r = makeRng(seed), U1 = new Float32Array(NX * N1), U2 = new Float32Array(N1 * N2);
  for (let i = 0; i < U1.length; i++) U1[i] = randn(r) * 0.1; for (let i = 0; i < U2.length; i++) U2[i] = randn(r) * 0.1;
  const s: PcS = { rng: r, t: 0, seed, U1, U2, r1: new Float32Array(N1), r2: new Float32Array(N2), x: new Float32Array(NX), u1: new Float32Array(NX), u2: new Float32Array(NX), truth: 0, occl: 0, e0: new Float32Array(NX), e1: new Float32Array(N1), pred: new Float32Array(NX), top: new Float32Array(NX), it: 0, errHist: new Float32Array(ITERS).fill(NaN), presented: 0 };
  // обучение на чистых фигурах: r2 стартует с метки, дальше — минимизация ошибки прогноза
  for (let e = 0; e < 120; e++) for (let k = 0; k < N2; k++) { s.x.set(IMG[k]); s.occl = 0; s.r1.fill(0); s.r2.fill(0); s.r2[k] = 1; infer(s, 1, 25, true); }
  return s;
}
/** Полное предъявление вне интерфейса: вывод 60 итераций. */
export function perceive(s: PcS, shape: number, noise: number, occl: number, prior: number) { present(s, shape); applyInput(s, noise, occl); infer(s, prior, ITERS); return s; }
export const confidence = (s: PcS) => Math.max(...Array.from(s.r2));
export const seen = (s: PcS) => (confidence(s) > 0.5 ? argmax(s.r2) : -1);
const pick = (s: PcS, p: PcP) => (p.shape === 5 ? randInt(s.rng, N2) : p.shape === 6 ? -1 : p.shape);

function lay(w: number, h: number) {
  const wide = w >= 760, n = wide ? 4 : 2, gap = 18;
  const cell = Math.min((w - gap * (n - 1)) / n, wide ? 170 : 200);
  const imgs: Box[] = []; for (let i = 0; i < 4; i++) imgs.push({ x: (i % n) * (cell + gap), y: 20 + Math.floor(i / n) * (cell + 34), w: cell, h: cell });
  const top = imgs[3].y + cell + 34, rest = { x: 0, y: top, w, h: h - top };
  const [E, F] = wide ? cols(rest, [1, 1], 28) : rows(rest, [1, 1], 18);
  return { imgs, E, F };
}

const sch = new Sch(560, 200, 'Схема: верхний уровень предсказывает нижний, нижний предсказывает вход; вверх передаётся только ошибка прогноза')
  .box(10, 140, 110, 46, ['вход x', '8×8'], 'mut')
  .box(200, 140, 150, 46, ['уровень 1', 'r₁ (16 признаков)'], 'exc')
  .box(200, 20, 150, 46, ['уровень 2', 'r₂ (5 фигур)'], 'rew')
  .arrow([[200, 175], [122, 175]], 'exc', { label: 'прогноз U₁r₁', dy: 16 })
  .arrow([[122, 150], [198, 150]], 'inh', { label: 'ошибка e₀', dy: -6, head: 'arrow' })
  .arrow([[245, 66], [245, 138]], 'rew', { label: 'прогноз U₂r₂', dx: -50, dy: 4 })
  .arrow([[305, 138], [305, 68]], 'inh', { label: 'ошибка e₁ · π', dx: 52, dy: 4, head: 'arrow' })
  .text(470, 100, 'π — сила ожидания', { small: true }).text(470, 115, '(точность прогноза сверху)', { small: true });

export const perception: Model<PcS, PcP> = {
  id: 'perception', hash: 'perception', level: 'Система', title: 'Предсказывающее кодирование', short: 'Восприятие',
  question: 'Почему мы видим то, что ожидаем?',
  intro: [
    'По теории предсказывающего кодирования каждый уровень коры пытается предсказать активность уровня ниже, а вверх передаёт только ошибку — то, что предсказать не удалось. Восприятие — это состояние, при котором прогноз и вход согласованы.',
    'Здесь два уровня над картинкой 8×8. Нижний описывает картинку набором признаков, верхний — тем, какая из пяти знакомых фигур перед ним. Модель заранее обучена на чистых фигурах. На каждом предъявлении 60 итераций вывода уменьшают ошибку прогноза; график F показывает, как она падает.',
    'Сила ожидания π определяет, насколько нижний уровень доверяет прогнозу сверху. При сильном ожидании модель дорисовывает закрытое и убирает шум, но может «увидеть» фигуру там, где её нет.',
  ],
  equations: `<pre>e₀ = x − U₁r₁        (закрытые пиксели ошибки не дают)
e₁ = r₁ − U₂r₂
r₁ ← r₁ + η(U₁ᵀe₀ − π·e₁ − 0.02·r₁)
r₂ ← max(0, r₂ + η(π·U₂ᵀe₁ − 0.05·r₂)),   η = 0.08</pre>
<p>Обучение при создании модели: 120 эпох на чистых фигурах; U₁ += αe₀r₁ᵀ, U₂ += αe₁r₂ᵀ, α = 0.05, столбцы U₁ нормированы; r₂ стартует с метки фигуры. Во время работы веса не меняются. Фигура считается узнанной, если max r₂ &gt; 0.5.</p>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — вход: шумные пиксели заменены случайной яркостью, закрытые показаны штриховкой. <b>B</b> — восприятие, прогноз нижнего уровня U₁r₁. <b>C</b> — ожидание верхнего уровня U₁U₂r₂. <b>D</b> — ошибка прогноза e₀: синий — вход ярче прогноза, красный — темнее. <b>E</b> — активность верхнего уровня r₂ по фигурам; пунктир — порог узнавания 0.5. <b>F</b> — средняя ошибка прогноза по итерациям текущего предъявления.',
  explains: 'Модель объясняет, как ожидания помогают видеть в шуме и дорисовывать скрытое, и почему сильные ожидания могут порождать иллюзии.',
  limits: 'Пять фигур и два уровня; нет внимания, движения глаз и обучения во время работы. Точность π задана вручную, а не оценивается моделью.',
  refs: [
    'Rao R. P. N., Ballard D. H. Predictive coding in the visual cortex // Nat. Neurosci. 1999. 2. P. 79.',
    'Friston K. A theory of cortical responses // Phil. Trans. R. Soc. B. 2005. 360. P. 815.',
    'Bogacz R. A tutorial on the free-energy framework for modelling perception and learning // J. Math. Psychol. 2017. 76. P. 198.',
  ],
  dt: 1, unit: 'итерация', rate: 30,
  height: w => (w >= 760 ? 470 : 2 * Math.min((w - 18) / 2, 200) + 88 + 380),
  params: {
    shape: { kind: 'select', label: 'Что показать', value: 5, options: [...SHAPES.map((t, v) => ({ v, t })), { v: 5, t: 'случайная фигура' }, { v: 6, t: 'ничего (только шум)' }] },
    noise: { kind: 'range', label: 'Шум входа', min: 0, max: 1, step: 0.05, value: 0.3, digits: 2, note: 'Картинка перерисовывается сразу' },
    prior: { kind: 'range', label: 'Сила ожидания π', min: 0, max: 4, step: 0.1, value: 1, digits: 1, note: 'Вывод текущего предъявления начинается заново' },
    occl: { kind: 'range', label: 'Закрыто столбцов справа', min: 0, max: 6, step: 1, value: 0 },
  },
  main: ['shape', 'noise', 'prior'],
  init(p, seed) { const s = pcInit(seed); present(s, pick(s, p)); applyInput(s, p.noise, p.occl); return s; },
  step(s, p) {
    if (s.it < ITERS) { infer(s, p.prior, 1); s.errHist[s.it] = rms(s.e0); }
    s.it++; s.t++;
    if (s.it >= ITERS + HOLD) { present(s, pick(s, p)); applyInput(s, p.noise, p.occl); }
  },
  onParam(s, p, key) {
    if (key === 'shape') present(s, pick(s, p));
    else { s.r1.fill(0); s.r2.fill(0); s.it = 0; s.errHist.fill(NaN); }
    applyInput(s, p.noise, p.occl);
  },
  actions: [{ id: 'next', label: 'Новое предъявление', run: (s, p) => { present(s, pick(s, p)); applyInput(s, p.noise, p.occl); return 'play'; } }],
  draw(c, s, _p, { w, h, k }) {
    const L = lay(w, h), names = ['A. Вход', 'B. Восприятие', 'C. Ожидание сверху', 'D. Ошибка прогноза'];
    const arrs = [s.x, s.pred, s.top, s.e0];
    L.imgs.forEach((b, n) => {
      text(c, names[n], b.x, b.y - 7, { size: 12, weight: 600, color: k.ink });
      const px = b.w / S;
      for (let i = 0; i < NX; i++) {
        const X = b.x + (i % S) * px, Y = b.y + ((i / S) | 0) * px, v = arrs[n][i];
        c.fillStyle = k.wash; c.fillRect(X, Y, px - 1, px - 1);
        if (n === 0 && isOccl(s.occl, i)) { c.strokeStyle = k.rule; c.lineWidth = 1; c.beginPath(); for (let d = -px; d < px; d += 5) { c.moveTo(X + Math.max(0, d), Y + Math.max(0, -d)); c.lineTo(X + Math.min(px - 1, d + px - 1), Y + Math.min(px - 1, px - 1 - d)); } c.stroke(); continue; }
        if (n === 3) { c.fillStyle = v > 0 ? k.exc : k.inh; c.globalAlpha = Math.min(1, Math.abs(v) * 1.5); }
        else { c.fillStyle = n === 2 ? k.rew : k.ink; c.globalAlpha = Math.max(0, Math.min(1, v)); }
        c.fillRect(X, Y, px - 1, px - 1); c.globalAlpha = 1;
      }
    });
    const ax = new Axes(c, L.E, [0, N2], [0, 1.5], k, { title: 'E. Верхний уровень r₂', xTicks: false, yTicks: [0, 0.5, 1, 1.5] }).draw();
    ax.hline(0.5, k.ink2, 'порог узнавания');
    const sl = ax.in.w / N2;
    for (let q = 0; q < N2; q++) {
      const X = ax.in.x + q * sl + sl * 0.2, Y = ax.Y(Math.min(1.5, s.r2[q]));
      c.fillStyle = q === s.truth ? k.rew : k.ink2; c.fillRect(X, Y, sl * 0.6, ax.Y(0) - Y);
      text(c, SHAPES[q], ax.in.x + q * sl + sl / 2, ax.in.y + ax.in.h + 14, { size: 10.5, color: q === s.truth ? k.ink : k.ink2, align: 'center' });
    }
    const af = new Axes(c, L.F, [0, ITERS], [0, 0.6], k, { title: 'F. Ошибка прогноза по итерациям', xLabel: 'итерация вывода', yLabel: 'RMS e₀' }).draw();
    af.line(i => i, Array.from(s.errHist), k.ink, { width: 1.5 });
  },
  status(s) {
    const v = seen(s), truth = s.truth >= 0 ? `«${SHAPES[s.truth]}»` : 'только шум';
    const st = s.it < ITERS ? `итерация ${s.it} из ${ITERS}` : 'вывод закончен';
    return `Предъявление ${s.presented}: на входе ${truth}, ${st}. Модель видит ${v >= 0 ? `«${SHAPES[v]}» (r₂ = ${confidence(s).toFixed(2)})` : 'ничего определённого'}; сходство восприятия с фигурой ${s.truth >= 0 ? corr(s.pred, IMG[s.truth]).toFixed(2) : '—'}, входа — ${s.truth >= 0 ? corr(s.x, IMG[s.truth]).toFixed(2) : '—'}.`;
  },
  series: s => ({ 'итерация': s.it, 'ошибка e₀ (RMS)': rms(s.e0), 'уверенность max r₂': confidence(s), 'фигура': s.truth, 'увидено (−1 = ничего)': seen(s) }),
  experiments: [
    {
      id: 'noise', title: 'Восприятие против шума', kind: 'compute',
      question: 'Помогает ли знание фигур видеть их в шуме?',
      hypothesis: 'Да: восприятие ближе к истинной фигуре, чем сам зашумлённый вход, и фигура узнаётся при заметном шуме.',
      procedure: ['Шум от 0 до 0.8 с шагом 0.1; 25 предъявлений случайных фигур на уровень; π = 1.', 'Измеряем корреляцию с истинной фигурой у входа и у восприятия (B).', 'Измеряем долю верных узнаваний.'],
      compute(progress) {
        const ns: number[] = []; for (let v = 0; v <= 0.8001; v += 0.1) ns.push(+v.toFixed(1));
        const s = pcInit(1), ci: number[] = [], cp: number[] = [], acc: number[] = [], cis: number[] = [], cps: number[] = [];
        ns.forEach((noise, i) => {
          const a: number[] = [], b: number[] = []; let ok = 0;
          for (let q = 0; q < 25; q++) { const sh = q % N2; perceive(s, sh, noise, 0, 1); a.push(corr(s.x, IMG[sh])); b.push(corr(s.pred, IMG[sh])); if (seen(s) === sh) ok++; }
          ci.push(+mean(a).toFixed(3)); cis.push(+sd(a).toFixed(3)); cp.push(+mean(b).toFixed(3)); cps.push(+sd(b).toFixed(3)); acc.push(ok / 25); progress((i + 1) / ns.length);
        });
        return {
          kind: 'xy', xLabel: 'доля шумных пикселей', yLabel: 'корреляция / доля', x: ns, yRange: [0, 1.05],
          series: [{ name: 'вход', y: ci, sd: cis, color: 'ink2' }, { name: 'восприятие', y: cp, sd: cps, color: 'exc' }, { name: 'узнано', y: acc, color: 'rew', dashed: true }],
          summary: `При шуме 0.4 корреляция входа с фигурой ${ci[4].toFixed(2)}, восприятия — ${cp[4].toFixed(2)}; узнано ${(acc[4] * 100).toFixed(0)}%. При шуме 0.8: ${ci[8].toFixed(2)} против ${cp[8].toFixed(2)}, узнано ${(acc[8] * 100).toFixed(0)}%.`,
        };
      },
    },
    {
      id: 'prior', title: 'Ожидание рождает образы', kind: 'compute',
      question: 'Может ли сильное ожидание заставить увидеть фигуру в чистом шуме?',
      hypothesis: 'Да: при большой π верхний уровень всё чаще уверенно «узнаёт» фигуру в случайном входе.',
      procedure: ['На вход подаётся чистый шум (фигуры нет).', 'Сила ожидания π от 0 до 4 с шагом 0.5; 40 предъявлений.', 'Измеряем долю предъявлений, где max r₂ > 0.5.'],
      compute(progress) {
        const ps: number[] = []; for (let v = 0; v <= 4.001; v += 0.5) ps.push(+v.toFixed(1));
        const s = pcInit(1), fr: number[] = [], cf: number[] = [];
        ps.forEach((prior, i) => { let n = 0; const c: number[] = []; for (let q = 0; q < 40; q++) { perceive(s, -1, 1, 0, prior); c.push(confidence(s)); if (confidence(s) > 0.5) n++; } fr.push(n / 40); cf.push(+mean(c).toFixed(3)); progress((i + 1) / ps.length); });
        return {
          kind: 'xy', xLabel: 'сила ожидания π', yLabel: 'доля / уверенность', x: ps, yRange: [0, 1.05],
          series: [{ name: 'увидена фигура', y: fr, color: 'rew' }, { name: 'средняя max r₂', y: cf, color: 'ink2', dashed: true }],
          summary: `В чистом шуме фигура «увидена» в ${(fr[0] * 100).toFixed(0)}% предъявлений при π = 0, ${(fr[2] * 100).toFixed(0)}% при π = 1 и ${(fr[fr.length - 1] * 100).toFixed(0)}% при π = 4.`,
        };
      },
    },
    {
      id: 'occlusion', title: 'Дорисовывание', kind: 'live',
      question: 'Дорисует ли модель закрытую часть знакомой фигуры?',
      hypothesis: 'Да: верхний уровень узнаёт треугольник по видимой части, и его прогноз заполняет закрытые пиксели.',
      procedure: ['Треугольник без шума, закрыты 4 правых столбца.', '60 итераций вывода, π = 1.', 'Сравниваем с полной фигурой корреляцию входа и восприятия.'],
      seed: 1, params: { shape: 2, noise: 0, prior: 1, occl: 4 }, duration: ITERS, span: '60 итераций вывода',
      script: [{ at: 0, label: 'Треугольник, правая половина закрыта: идёт вывод' }],
      result: s => `Корреляция с полным треугольником: вход ${corr(s.x, IMG[2]).toFixed(2)}, восприятие ${corr(s.pred, IMG[2]).toFixed(2)}. Верхний уровень: ${seen(s) >= 0 ? `«${SHAPES[seen(s)]}», r₂ = ${confidence(s).toFixed(2)}` : 'фигура не узнана'}.`,
    },
  ],
};
