import type { BrainModule, ModuleState, Signals } from '../core/types';
import { makeRng, rand, randInt } from '../core/rng';
import { rrect, label, bar } from '../core/draw';

const G = 12, N = G * G, CAP = 20;
export interface HS extends ModuleState {
  s: Int8Array; W: Float32Array; pats: Int8Array[]; names: string[];
  recall: boolean; stable: number; flips: number; paint: number;
}
type HP = { updates: number; temp: number; noise: number };

const shape = (fn: (dx: number, dy: number, x: number, y: number) => boolean) => {
  const p = new Int8Array(N);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) p[y * G + x] = fn(x - 5.5, y - 5.5, x, y) ? 1 : -1;
  return p;
};
export const PRESETS: [string, Int8Array][] = [
  ['кольцо', shape((dx, dy) => { const r = Math.hypot(dx, dy); return r > 2.6 && r < 5.4; })],
  ['крест', shape((dx, dy) => Math.abs(Math.abs(dx) - Math.abs(dy)) < 1.1)],
  ['Т', shape((dx, _dy, _x, y) => y < 3 || Math.abs(dx) < 1.6)],
  ['полосы', shape((_dx, _dy, x, y) => (x + y) % 6 < 3)],
];

export function learn(s: HS) {
  const W = s.W; W.fill(0);
  for (const p of s.pats) for (let i = 0; i < N; i++) { const pi = p[i] / N, row = i * N; for (let j = 0; j < N; j++) W[row + j] += pi * p[j]; }
  for (let i = 0; i < N; i++) W[i * N + i] = 0;
}
const field = (s: HS, i: number) => { let h = 0; const row = i * N; for (let j = 0; j < N; j++) h += s.W[row + j] * s.s[j]; return h; };
export function energy(s: HS) { let e = 0; for (let i = 0; i < N; i++) e += s.s[i] * field(s, i); return -e / 2; }
export const overlap = (a: Int8Array, b: Int8Array) => { let m = 0; for (let i = 0; i < N; i++) m += a[i] * b[i]; return m / N; };
export function addNoise(s: HS, f: number) { for (let i = 0; i < N; i++) if (rand(s.rng) < f) s.s[i] = -s.s[i] as any; s.recall = false; }
function best(s: HS) { let k = -1, m = 0; s.pats.forEach((p, i) => { const o = Math.abs(overlap(p, s.s)); if (o > m) { m = o; k = i; } }); return [k, m] as const; }

function layout(w: number, h: number) {
  const grid = Math.min(h, w * 0.72), ax = grid + 14, area = w - ax;
  const tw = Math.max(28, Math.min(54, (area - 8) / 2)), cols = Math.max(1, Math.floor((area + 8) / (tw + 8))), rowH = tw + 18;
  return { grid, ax, tw, cols, rowH, rows: Math.max(1, Math.floor((h + 6) / rowH)) };
}
const thumbAt = (L: ReturnType<typeof layout>, j: number) => [L.ax + (j % L.cols) * (L.tw + 8), Math.floor(j / L.cols) * L.rowH] as const;

export const hopfield: BrainModule<HS, HP> = {
  id: 'hopfield', tab: 'Память', hash: 'memory', title: 'Память как яма, в которую скатывается состояние',
  dt: 1, unit: 'шаг', rate: 60, aspect: 1.3,
  canvasLabel: 'Решётка 12 на 12 нейронов и миниатюры сохранённых воспоминаний',
  caption: 'Рисуй пальцем по решётке: 144 нейрона, каждый включён или выключен. Справа — сохранённые воспоминания и сходство с текущим состоянием; нажми на миниатюру, чтобы загрузить её.',
  params: {
    updates: { kind: 'range', label: 'Обновлений нейронов за шаг', min: 1, max: 100, step: 1, value: 25 },
    temp: { kind: 'range', label: 'Температура, шум вспоминания', min: 0, max: 1, step: 0.02, value: 0, digits: 2, hint: 'При T > 0 нейрон иногда идёт против поля: так шум выбивает из мелких ложных ям' },
    noise: { kind: 'range', label: 'Доля шума для кнопки «Шум»', min: 0.05, max: 0.5, step: 0.05, value: 0.25, digits: 2 },
  },
  defaultProbes: ['энергия', 'сходство'],
  explain: {
    what: 'При запоминании усиливаются связи между нейронами, которые были активны вместе (правило Хебба). Каждое воспоминание становится минимумом «энергии». При вспоминании нейроны по одному подстраиваются под соседей, и энергия падает, пока состояние не окажется на дне ближайшей ямы.',
    tryit: 'Загрузи кольцо, нажми «Шум», затем «Вспомнить». Потом нажми «+5 случайных» пару раз и повтори: появятся ложные воспоминания, смеси нескольких картинок. Предел такой сети около 14% от числа нейронов, то есть примерно 20 паттернов. Подними температуру до 0.3: сеть начнёт выбираться из мелких ям.',
    brain: 'Память адресуется содержимым: запах вызывает целую сцену. Похожие воспоминания мешают друг другу, а перегрузка рождает ложные. Негатив картинки тоже становится аттрактором: у симметричных связей это неизбежная «тень».',
  },
  init(_p, seed) {
    const s: HS = { rng: makeRng(seed), t: 0, seed, s: new Int8Array(N).fill(-1), W: new Float32Array(N * N), pats: PRESETS.map(([, p]) => p.slice()), names: PRESETS.map(([n]) => n), recall: false, stable: 0, flips: 0, paint: 0 };
    learn(s); s.s = s.pats[0].slice(); addNoise(s, 0.25); return s;
  },
  step(s, p): Signals {
    s.t++; s.flips = 0;
    if (!s.recall || !s.pats.length) return {};
    for (let k = 0; k < p.updates; k++) {
      const i = randInt(s.rng, N), h = field(s, i);
      let v: number;
      if (p.temp > 0) v = rand(s.rng) < 1 / (1 + Math.exp(-2 * h / (p.temp * 0.5))) ? 1 : -1;
      else v = h > 0 ? 1 : h < 0 ? -1 : s.s[i];
      if (v !== s.s[i]) { s.s[i] = v; s.flips++; s.stable = 0; } else s.stable++;
    }
    if (p.temp === 0 && s.stable > N * 2) s.recall = false;
    return { 'memory.state': Float32Array.from(s.s) };
  },
  probes(s) { const [, m] = best(s); return { 'энергия': s.pats.length ? energy(s) : 0, 'сходство': m, 'перевороты': s.flips }; },
  readouts(s) {
    return [
      { label: 'энергия', value: s.pats.length ? energy(s).toFixed(1) : '—' },
      { label: 'загрузка памяти', value: Math.round(s.pats.length / (0.138 * N) * 100) + '%' },
      { label: 'состояние', value: s.recall ? 'вспоминает' : 'покой' },
    ];
  },
  actions: [
    { id: 'recall', label: 'Вспомнить', primary: true, run: s => { if (s.pats.length) { s.recall = true; s.stable = 0; } } },
    { id: 'noise', label: 'Шум', run: (s, p) => addNoise(s, p.noise) },
    { id: 'half', label: 'Оставить половину', run: s => { for (let i = N / 2; i < N; i++) s.s[i] = -1; s.recall = false; } },
    { id: 'store', label: 'Запомнить рисунок', run: s => { if (s.pats.length < CAP) { s.pats.push(s.s.slice()); s.names.push('рисунок'); learn(s); } } },
    { id: 'rand5', label: '+5 случайных', run: s => { for (let k = 0; k < 5 && s.pats.length < CAP; k++) { const q = new Int8Array(N); for (let i = 0; i < N; i++) q[i] = rand(s.rng) < 0.5 ? 1 : -1; s.pats.push(q); s.names.push('случайный'); } learn(s); } },
    { id: 'clear', label: 'Очистить', run: s => { s.s.fill(-1); s.recall = false; } },
    { id: 'forget', label: 'Забыть всё', run: s => { s.pats = []; s.names = []; learn(s); s.recall = false; } },
  ],
  pointer(s, _p, e) {
    const L = layout(e.w, e.h), c = L.grid / G;
    if (e.type === 'up') { s.paint = 0; return false; }
    if (e.x < L.grid && e.y < L.grid) {
      const i = Math.floor(e.y / c) * G + Math.floor(e.x / c);
      if (i < 0 || i >= N) return false;
      if (e.type === 'down') { s.paint = -s.s[i]; s.recall = false; }
      if (s.paint && s.s[i] !== s.paint) { s.s[i] = s.paint; return true; }
      return false;
    }
    if (e.type !== 'down') return false;
    for (let j = 0; j < Math.min(s.pats.length, L.cols * L.rows); j++) { const [X, Y] = thumbAt(L, j); if (e.x >= X && e.x <= X + L.tw && e.y >= Y && e.y <= Y + L.tw + 12) { s.s = s.pats[j].slice(); s.recall = false; return true; } }
    return false;
  },
  draw(x, s, _p, { w, h, k }) {
    const L = layout(w, h), c = L.grid / G;
    for (let i = 0; i < N; i++) { rrect(x, (i % G) * c + 1.5, ((i / G) | 0) * c + 1.5, c - 3, c - 3, c * 0.22); x.fillStyle = s.s[i] > 0 ? k.ex : k.bg; x.fill(); }
    const fitN = L.cols * L.rows, shown = Math.min(s.pats.length, s.pats.length > fitN ? fitN - 1 : fitN);
    for (let j = 0; j < shown; j++) {
      const pt = s.pats[j], [X, Y] = thumbAt(L, j), tc = L.tw / G;
      rrect(x, X, Y, L.tw, L.tw, 6); x.fillStyle = k.bg; x.fill();
      x.fillStyle = k.ink; for (let i = 0; i < N; i++) if (pt[i] > 0) x.fillRect(X + (i % G) * tc, Y + ((i / G) | 0) * tc, tc, tc);
      const m = overlap(pt, s.s); bar(x, X, Y + L.tw + 5, L.tw, 6, Math.abs(m), m < 0 ? k.in : k.ex, k.line);
    }
    if (shown < s.pats.length) { const [X, Y] = thumbAt(L, shown); label(x, '+' + (s.pats.length - shown), X + L.tw / 2, Y + L.tw / 2 + 5, k.mut, 14, 600, 'center'); }
    if (!s.pats.length) { label(x, 'Память пуста:', L.ax, 18, k.mut, 13); label(x, 'нарисуй и нажми', L.ax, 36, k.mut, 13); label(x, '«Запомнить рисунок»', L.ax, 54, k.mut, 13); }
  },
};
