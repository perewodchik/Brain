import type { BrainModule, ModuleState } from '../core/types';
import { makeRng, rand, randInt, randn } from '../core/rng';
import { corr } from '../core/math';
import { rrect, label, bar } from '../core/draw';

/** Предсказывающее кодирование (Rao & Ballard, 1999): два уровня над картинкой 8×8. */
export const S = 8, NX = S * S, N1 = 16, N2 = 5;
export const SHAPES = ['квадрат', 'крест', 'треугольник', 'кольцо', 'буква Т'];
const mk = (f: (x: number, y: number) => boolean) => { const a = new Float32Array(NX); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) a[y * S + x] = f(x, y) ? 1 : 0; return a; };
export const IMG = [
  mk((x, y) => (x === 1 || x === 6 || y === 1 || y === 6) && x >= 1 && x <= 6 && y >= 1 && y <= 6),
  mk((x, y) => x === 3 || x === 4 || y === 3 || y === 4),
  mk((x, y) => y >= 1 && y <= 6 && Math.abs(x - 3.5) <= (y - 0.5) * 0.6),
  mk((x, y) => { const r = Math.hypot(x - 3.5, y - 3.5); return r > 1.9 && r < 3.6; }),
  mk((x, y) => y <= 1 || x === 3 || x === 4),
];
export interface PS extends ModuleState {
  U1: Float32Array; U2: Float32Array; r1: Float32Array; r2: Float32Array;
  x: Float32Array; truth: number; e0: Float32Array; e1: Float32Array; pred: Float32Array; top: Float32Array;
  err0: number; err1: number; epochs: number; occl: number;
}
type PP = { shape: number; noise: number; occl: number; prior: number; iters: number; learn: boolean; auto: boolean };

function infer(s: PS, p: { prior: number }, n: number, learn = false) {
  const { U1, U2, r1, r2, x, e0, e1 } = s, eta = 0.08, pi1 = p.prior;
  for (let it = 0; it < n; it++) {
    for (let i = 0; i < NX; i++) { let h = 0; for (let j = 0; j < N1; j++) h += U1[i * N1 + j] * r1[j]; s.pred[i] = h; e0[i] = s.occl && isOccl(s, i) ? 0 : x[i] - h; }
    for (let j = 0; j < N1; j++) { let h = 0; for (let k = 0; k < N2; k++) h += U2[j * N2 + k] * r2[k]; e1[j] = r1[j] - h; }
    for (let j = 0; j < N1; j++) { let g = 0; for (let i = 0; i < NX; i++) g += U1[i * N1 + j] * e0[i]; r1[j] += eta * (g - pi1 * e1[j] - 0.02 * r1[j]); }
    for (let k = 0; k < N2; k++) { let g = 0; for (let j = 0; j < N1; j++) g += U2[j * N2 + k] * e1[j]; r2[k] = Math.max(0, r2[k] + eta * (pi1 * g - 0.05 * r2[k])); }
  }
  let a = 0, b = 0; for (let i = 0; i < NX; i++) a += e0[i] * e0[i]; for (let j = 0; j < N1; j++) b += e1[j] * e1[j];
  s.err0 = Math.sqrt(a / NX); s.err1 = Math.sqrt(b / N1);
  for (let i = 0; i < NX; i++) { let h = 0; for (let j = 0; j < N1; j++) { let r = 0; for (let k = 0; k < N2; k++) r += U2[j * N2 + k] * r2[k]; h += U1[i * N1 + j] * r; } s.top[i] = h; }
  if (learn) {
    const al = 0.05;
    for (let i = 0; i < NX; i++) for (let j = 0; j < N1; j++) U1[i * N1 + j] += al * e0[i] * r1[j];
    for (let j = 0; j < N1; j++) for (let k = 0; k < N2; k++) U2[j * N2 + k] += al * e1[j] * r2[k];
    // нормировка столбцов U1: масштаб живёт в r, а не в весах
    for (let j = 0; j < N1; j++) { let n = 0; for (let i = 0; i < NX; i++) n += U1[i * N1 + j] ** 2; n = Math.sqrt(n) || 1; for (let i = 0; i < NX; i++) U1[i * N1 + j] /= n; }
    for (let k = 0; k < N2; k++) { let n = 0; for (let j = 0; j < N1; j++) n += U2[j * N2 + k] ** 2; n = Math.sqrt(n) || 1; if (n > 3) for (let j = 0; j < N1; j++) U2[j * N2 + k] *= 3 / n; }
  }
}
const isOccl = (s: PS, i: number) => (i % S) >= S - s.occl;

export function present(s: PS, shape: number, noise: number, occl: number) {
  s.truth = shape; s.occl = occl;
  for (let i = 0; i < NX; i++) { const c = shape >= 0 ? IMG[shape][i] : 0; s.x[i] = rand(s.rng) < noise ? rand(s.rng) : c; if (isOccl(s, i)) s.x[i] = 0.5; }
  s.r1.fill(0); s.r2.fill(0);
}
/** Обучение на чистых фигурах; r2 подсказывается «ярлыком» только через начальное условие, дальше всё — минимизация ошибки. */
export function trainEpochs(s: PS, n: number) {
  for (let e = 0; e < n; e++) for (let k = 0; k < N2; k++) {
    s.x.set(IMG[k]); s.occl = 0; s.r1.fill(0); s.r2.fill(0); s.r2[k] = 1;
    infer(s, { prior: 1 }, 25, true); s.epochs++;
  }
}
export function similarity(s: PS) { return s.truth >= 0 ? corr(s.pred, IMG[s.truth]) : 0; }
export function inputSimilarity(s: PS) { return s.truth >= 0 ? corr(s.x, IMG[s.truth]) : 0; }
export { infer };

export const predictive: BrainModule<PS, PP> = {
  id: 'predictive', tab: 'Восприятие', hash: 'perception', title: 'Мозг предсказывает вход и передаёт наверх только ошибку',
  dt: 1, unit: 'итерация', rate: 30, aspect: 1.2,
  canvasLabel: 'Четыре картинки: вход, восприятие, ожидание сверху и ошибка; ниже уверенность по знакомым фигурам',
  caption: 'Вход — зашумлённая или частично закрытая картинка 8×8. Нижний уровень строит восприятие, верхний — ожидание, какая это фигура. Между уровнями ходит только ошибка прогноза.',
  params: {
    shape: { kind: 'select', label: 'Что показать', value: 2, options: SHAPES.concat(['ничего, только шум']) },
    noise: { kind: 'range', label: 'Шум входа', min: 0, max: 1, step: 0.05, value: 0.35, digits: 2 },
    occl: { kind: 'range', label: 'Закрыто столбцов справа', min: 0, max: 6, step: 1, value: 0 },
    prior: { kind: 'range', label: 'Сила ожидания сверху', min: 0, max: 4, step: 0.1, value: 1, digits: 1, hint: 'Точность прогноза верхнего уровня 1/σ²' },
    iters: { kind: 'range', label: 'Итераций вывода за шаг', min: 1, max: 20, step: 1, value: 2 },
    learn: { kind: 'toggle', label: 'Учиться на входе', value: false },
    auto: { kind: 'toggle', label: 'Новая картинка каждые 4 секунды', value: true },
  },
  defaultProbes: ['ошибка входа', 'сходство с фигурой'],
  explain: {
    what: 'Верхний уровень держит гипотезу «это треугольник» и посылает вниз прогноз. Нижний сравнивает прогноз со входом и отправляет наверх только расхождение. Обе стороны меняются, чтобы ошибка стала меньше: гипотеза уточняется, а восприятие подтягивается к ожиданию.',
    tryit: 'Подними шум до 0.6: вход почти нечитаем, но восприятие всё ещё похоже на фигуру. Закрой 4 столбца: модель дорисует закрытую часть. Выбери «ничего, только шум» и подними силу ожидания до 4: модель начнёт «видеть» фигуру там, где её нет — так устроена иллюзия.',
    brain: 'Кора, вероятно, работает так же: обратных связей сверху вниз в ней больше, чем прямых. Поэтому мы видим знакомое лицо в розетке, слышим своё имя в шуме и не замечаем опечаток. Сильное ожидание без проверки ошибкой — модель галлюцинаций.',
  },
  init(p, seed) {
    const r = makeRng(seed);
    const U1 = new Float32Array(NX * N1), U2 = new Float32Array(N1 * N2);
    for (let i = 0; i < U1.length; i++) U1[i] = randn(r) * 0.1; for (let i = 0; i < U2.length; i++) U2[i] = randn(r) * 0.1;
    const s: PS = { rng: r, t: 0, seed, U1, U2, r1: new Float32Array(N1), r2: new Float32Array(N2), x: new Float32Array(NX), truth: 0, e0: new Float32Array(NX), e1: new Float32Array(N1), pred: new Float32Array(NX), top: new Float32Array(NX), err0: 0, err1: 0, epochs: 0, occl: 0 };
    trainEpochs(s, 120);
    present(s, p.shape >= N2 ? -1 : p.shape, p.noise, p.occl); return s;
  },
  step(s, p) {
    s.t++;
    if (p.auto && s.t % 120 === 0) { const sh = p.shape >= N2 ? -1 : randInt(s.rng, N2); present(s, sh, p.noise, p.occl); }
    infer(s, p, p.iters, p.learn);
    return { 'pc.belief': s.r2.slice() };
  },
  probes(s) { const t = s.r2.reduce((a, b) => a + b, 0); return { 'ошибка входа': s.err0, 'ошибка сверху': s.err1, 'уверенность': t ? Math.max(...s.r2) / t : 0, 'сходство с фигурой': similarity(s) }; },
  readouts(s) {
    let k = 0; for (let i = 1; i < N2; i++) if (s.r2[i] > s.r2[k]) k = i;
    return [{ label: 'модель видит', value: s.r2[k] > 0.15 ? SHAPES[k] : '—' }, { label: 'на самом деле', value: s.truth >= 0 ? SHAPES[s.truth] : 'шум' }, { label: 'ошибка входа', value: s.err0.toFixed(2) }];
  },
  actions: [
    { id: 'new', label: 'Новая картинка', primary: true, run: (s, p) => present(s, p.shape >= N2 ? -1 : p.shape, p.noise, p.occl) },
    { id: 'rnd', label: 'Случайная фигура', run: (s, p) => present(s, randInt(s.rng, N2), p.noise, p.occl) },
    { id: 'retrain', label: 'Доучить на чистых', run: s => trainEpochs(s, 40) },
  ],
  draw(x, s, _p, { w, h, k }) {
    const gap = 12, cell = Math.min((w - gap * 3) / 4, h * 0.62), px = cell / S;
    const panels: [string, Float32Array, boolean][] = [['вход', s.x, false], ['восприятие', s.pred, false], ['ожидание сверху', s.top, false], ['ошибка', s.e0, true]];
    panels.forEach(([name, a, signed], n) => {
      const X = n * (cell + gap), Y = 20;
      label(x, name, X, 13, k.ink, 12.5, 600);
      rrect(x, X, Y, cell, cell, 8); x.fillStyle = k.bg; x.fill();
      for (let i = 0; i < NX; i++) {
        const v = a[i], cx = X + (i % S) * px, cy = Y + ((i / S) | 0) * px;
        if (n === 0 && s.occl && isOccl(s, i)) { x.fillStyle = k.line; x.fillRect(cx + 0.5, cy + 0.5, px - 1, px - 1); continue; }
        if (signed) { x.fillStyle = v > 0 ? k.ex : k.in; x.globalAlpha = Math.min(1, Math.abs(v) * 1.5); }
        else { x.fillStyle = n === 2 ? k.da : k.ex; x.globalAlpha = Math.max(0, Math.min(1, v)); }
        x.fillRect(cx + 0.5, cy + 0.5, px - 1, px - 1); x.globalAlpha = 1;
      }
    });
    const Y0 = 20 + cell + 22, rows = N2, rh = Math.min(26, (h - Y0) / rows);
    let tot = 0; for (let i = 0; i < N2; i++) tot = Math.max(tot, s.r2[i]);
    for (let i = 0; i < N2; i++) {
      const Y = Y0 + i * rh;
      label(x, SHAPES[i], 0, Y + rh * 0.62, i === s.truth ? k.ink : k.mut, 13, i === s.truth ? 600 : 400);
      bar(x, 110, Y + rh * 0.35, w - 120, 8, s.r2[i] / Math.max(1, tot), k.da, k.line);
    }
  },
};
