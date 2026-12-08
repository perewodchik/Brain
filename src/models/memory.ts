import type { Model, State } from '../core/types';
import { makeRng, rand, randInt, type Rng } from '../core/rng';
import { mean, sd } from '../core/math';
import { Axes, rows, cols, text, type Box } from '../core/plot';
import { Sch } from '../core/schematic';

/** М3. Сеть Хопфилда 12×12. Один шаг модели — проход: 144 асинхронных обновления. */
export const G = 12, N = G * G, MAXP = 24, HIST = 40;
const shape = (fn: (dx: number, dy: number, x: number, y: number) => boolean) => {
  const p = new Int8Array(N);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) p[y * G + x] = fn(x - 5.5, y - 5.5, x, y) ? 1 : -1;
  return p;
};
export const PRESETS: [string, Int8Array][] = [
  ['кольцо', shape((dx, dy) => { const r = Math.hypot(dx, dy); return r > 2.6 && r < 5.4; })],
  ['крест', shape((dx, dy) => Math.abs(Math.abs(dx) - Math.abs(dy)) < 1.1)],
  ['буква Т', shape((dx, _dy, _x, y) => y < 3 || Math.abs(dx) < 1.6)],
  ['полосы', shape((_dx, _dy, x, y) => (x + y) % 6 < 3)],
];

export type MemP = { noise: number; T: number };
export interface MemS extends State {
  s: Int8Array; W: Float32Array; pats: Int8Array[]; names: string[];
  recall: boolean; pass: number; changed: number; paint: number;
  hm: number[][]; he: number[];      // сходство с каждым образом и энергия по проходам
  note: number[];
}

export function learn(W: Float32Array, pats: Int8Array[]) {
  W.fill(0);
  for (const p of pats) for (let i = 0; i < N; i++) { const pi = p[i] / N, row = i * N; for (let j = 0; j < N; j++) W[row + j] += pi * p[j]; }
  for (let i = 0; i < N; i++) W[i * N + i] = 0;
}
const field = (W: Float32Array, s: Int8Array, i: number) => { let h = 0; const row = i * N; for (let j = 0; j < N; j++) h += W[row + j] * s[j]; return h; };
export function energy(W: Float32Array, s: Int8Array) { let e = 0; for (let i = 0; i < N; i++) e += s[i] * field(W, s, i); return -e / 2; }
export const overlap = (a: Int8Array, b: Int8Array) => { let m = 0; for (let i = 0; i < N; i++) m += a[i] * b[i]; return m / N; };
export function corrupt(r: Rng, s: Int8Array, f: number) { const idx = Array.from({ length: N }, (_, i) => i); for (let k = 0; k < Math.round(f * N); k++) { const j = k + randInt(r, N - k); [idx[k], idx[j]] = [idx[j], idx[k]]; s[idx[k]] = -s[idx[k]] as -1 | 1; } }
/** Один проход: N обновлений случайных нейронов. Возвращает число изменившихся. */
export function pass(r: Rng, W: Float32Array, s: Int8Array, T: number) {
  let ch = 0;
  for (let k = 0; k < N; k++) {
    const i = randInt(r, N), h = field(W, s, i);
    const v = T > 0 ? (rand(r) < 1 / (1 + Math.exp((-2 * h) / T)) ? 1 : -1) : h > 0 ? 1 : h < 0 ? -1 : s[i];
    if (v !== s[i]) { s[i] = v; ch++; }
  }
  return ch;
}
/** Вспоминание до сходимости (проход без изменений) или maxPass. */
export function recallUntil(r: Rng, W: Float32Array, s: Int8Array, maxPass = 30) { for (let k = 1; k <= maxPass; k++) if (!pass(r, W, s, 0)) return k; return maxPass; }

function record(st: MemS) {
  st.hm.push(st.pats.map(p => overlap(p, st.s))); st.he.push(st.pats.length ? energy(st.W, st.s) : 0);
  if (st.hm.length > HIST) { st.hm.shift(); st.he.shift(); }
}
function best(st: MemS) { let k = -1, m = 0; st.pats.forEach((p, i) => { const o = overlap(p, st.s); if (Math.abs(o) > Math.abs(m)) { m = o; k = i; } }); return { k, m }; }

interface Lay { grid: Box; gal: Box; tw: number; per: number; plotM: Box; plotE: Box }
function layout(w: number, h: number): Lay {
  const wide = w >= 700, topH = wide ? 280 : Math.min(w, 380) + 0;
  const gs = Math.min(topH - 24, wide ? 280 : w);
  const grid = { x: 0, y: 20, w: gs, h: gs };
  const gal = wide ? { x: gs + 28, y: 20, w: w - gs - 28, h: gs } : { x: 0, y: gs + 44, w, h: 150 };
  const tw = Math.max(36, Math.min(64, (gal.w - 12 * 3) / 4)), per = Math.max(1, Math.floor((gal.w + 12) / (tw + 12)));
  const top = (wide ? gs + 20 : gal.y + gal.h) + 30;
  const [plotM, plotE] = wide ? cols({ x: 0, y: top, w, h: h - top }, [1.6, 1], 24) : rows({ x: 0, y: top, w, h: h - top }, [1.4, 1], 16);
  return { grid, gal, tw, per, plotM, plotE };
}
const thumbBox = (L: Lay, j: number): Box => ({ x: L.gal.x + (j % L.per) * (L.tw + 12), y: L.gal.y + 16 + Math.floor(j / L.per) * (L.tw + 30), w: L.tw, h: L.tw });

const sch = new Sch(560, 170, 'Схема: обрывок воспоминания подаётся на сеть; нейроны связаны симметричными весами Хебба; сеть скатывается к ближайшему сохранённому образу')
  .box(10, 60, 120, 50, ['обрывок', 'с шумом'], 'mut')
  .box(200, 30, 170, 110, ['144 нейрона', '±1, все связаны', 'Wᵢⱼ = Σ ξᵢξⱼ / N'], 'exc')
  .box(440, 60, 110, 50, ['воспоминание', 'образ ξ'], 'ink')
  .arrow([[130, 85], [198, 85]], 'ink')
  .arrow([[370, 85], [438, 85]], 'ink', { label: 'сходимость', dy: -8 })
  .arrow([[250, 30], [250, 12], [320, 12], [320, 28]], 'exc', { label: 'sᵢ ← sign(Σ Wᵢⱼ sⱼ)', at: 0.5, dy: -2 })
  .text(285, 162, 'запоминание: правило Хебба', { small: true });

export const memory: Model<MemS, MemP> = {
  id: 'memory', hash: 'memory', level: 'Сеть', title: 'Ассоциативная память', short: 'Память Хопфилда',
  question: 'Как сеть восстанавливает целое воспоминание по обрывку?',
  intro: [
    'Каждый из 144 нейронов либо активен, либо нет. При запоминании связь между двумя нейронами усиливается, если в образе они активны вместе, и ослабевает, если по-разному (правило Хебба: «вместе возбуждаются — вместе связываются»).',
    'При вспоминании нейроны по одному подстраиваются под сумму входов от остальных. У такой сети есть «энергия», которая при каждом изменении только уменьшается. Сохранённые образы — её минимумы: испорченное состояние скатывается в ближайший, как шарик в ямку.',
    'Если запомнить слишком много образов, ямки сливаются: сеть начинает выдавать смеси и ложные воспоминания. Для случайных образов предел около 0.14·N, то есть примерно 20 образов для 144 нейронов.',
  ],
  equations: `<pre>Wᵢⱼ = (1/N) Σ_μ ξᵢ^μ ξⱼ^μ,   Wᵢᵢ = 0
hᵢ = Σⱼ Wᵢⱼ sⱼ;   sᵢ ← sign(hᵢ)            (T = 0)
P(sᵢ = +1) = 1 / (1 + e^(−2hᵢ/T))          (T > 0)
E = −½ Σᵢⱼ Wᵢⱼ sᵢ sⱼ;   m_μ = (1/N) Σᵢ ξᵢ^μ sᵢ</pre>
<p>Обновления асинхронные, в случайном порядке. Шаг модели — проход: 144 обновления. Вспоминание останавливается, когда за проход не изменился ни один нейрон (при T &gt; 0 — через 30 проходов).</p>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — состояние сети 12×12: синий — активный нейрон; по решётке можно рисовать. <b>B</b> — сохранённые образы; полоса под каждым — сходство m с текущим состоянием (красная при m &lt; 0, то есть с негативом); щелчок загружает образ. <b>C</b> — сходство с каждым образом по проходам. <b>D</b> — энергия сети по проходам: при T = 0 она не растёт.',
  explains: 'Модель объясняет память, адресуемую содержимым: часть воспоминания вызывает целое. Она показывает предел ёмкости и происхождение ложных воспоминаний.',
  limits: 'Связи симметричны, нейроны двоичные, образы хранятся в одной сети без отдельного кодирования. В мозге за быструю эпизодическую память отвечает гиппокамп (CA3 часто сравнивают с сетью Хопфилда), но его устройство сложнее.',
  refs: [
    'Hopfield J. J. Neural networks and physical systems with emergent collective computational abilities // PNAS. 1982. 79. P. 2554.',
    'Amit D. J., Gutfreund H., Sompolinsky H. Storing infinite numbers of patterns in a spin-glass model of neural networks // PRL. 1985. 55. P. 1530.',
    'Hertz J., Krogh A., Palmer R. Introduction to the Theory of Neural Computation. 1991. Гл. 2.',
  ],
  dt: 1, unit: 'проход', rate: 4,
  height: w => (w >= 700 ? 560 : Math.min(w, 380) + 200 + 380),
  params: {
    noise: { kind: 'range', label: 'Доля шума для «Испортить»', min: 0.05, max: 0.6, step: 0.05, value: 0.3, digits: 2, note: 'Подействует при следующем нажатии «Испортить»' },
    T: { kind: 'range', label: 'Температура T', min: 0, max: 1, step: 0.05, value: 0, digits: 2, note: 'Случайность обновлений; действует сразу' },
  },
  main: ['noise', 'T'],
  init(_p, seed) {
    const st: MemS = { rng: makeRng(seed), t: 0, seed, s: PRESETS[0][1].slice(), W: new Float32Array(N * N), pats: PRESETS.map(([, p]) => p.slice()), names: PRESETS.map(([n]) => n), recall: false, pass: 0, changed: 0, paint: 0, hm: [], he: [], note: [] };
    learn(st.W, st.pats); record(st); return st;
  },
  step(st, p) {
    st.t++;
    if (!st.recall || !st.pats.length) return;
    st.changed = pass(st.rng, st.W, st.s, p.T); st.pass++; record(st);
    if ((p.T === 0 && st.changed === 0) || st.pass >= 30) st.recall = false;
  },
  done: st => !st.recall,
  actions: [
    { id: 'recall', label: 'Вспомнить', run: st => { if (!st.pats.length) return; st.recall = true; st.pass = 0; st.hm = []; st.he = []; record(st); return 'play'; } },
    { id: 'noise', label: 'Испортить', run: (st, p) => { corrupt(st.rng, st.s, p.noise); st.recall = false; st.pass = 0; record(st); } },
    { id: 'store', label: 'Запомнить рисунок', run: st => { if (st.pats.length >= MAXP) return; st.pats.push(st.s.slice()); st.names.push('рисунок ' + (st.pats.length - PRESETS.length)); learn(st.W, st.pats); st.hm = []; st.he = []; record(st); } },
    { id: 'rand', label: '+5 случайных', run: st => { for (let q = 0; q < 5 && st.pats.length < MAXP; q++) { const v = new Int8Array(N); for (let i = 0; i < N; i++) v[i] = rand(st.rng) < 0.5 ? 1 : -1; st.pats.push(v); st.names.push('случайный'); } learn(st.W, st.pats); st.hm = []; st.he = []; record(st); } },
    { id: 'clear', label: 'Очистить решётку', run: st => { st.s.fill(-1); st.recall = false; record(st); } },
    { id: 'forget', label: 'Забыть всё', run: st => { st.pats = []; st.names = []; learn(st.W, st.pats); st.recall = false; st.hm = []; st.he = []; record(st); } },
  ],
  pointer(st, _p, e) {
    const L = layout(e.w, e.h), g = L.grid, c = g.w / G;
    if (e.type === 'up') { st.paint = 0; return false; }
    if (e.x >= g.x && e.x < g.x + g.w && e.y >= g.y && e.y < g.y + g.h) {
      const i = Math.floor((e.y - g.y) / c) * G + Math.floor((e.x - g.x) / c);
      if (e.type === 'down') { st.paint = -st.s[i]; st.recall = false; }
      if (st.paint && st.s[i] !== st.paint) { st.s[i] = st.paint as 1 | -1; record(st); return true; }
      return false;
    }
    if (e.type !== 'down') return false;
    for (let j = 0; j < st.pats.length; j++) { const b = thumbBox(L, j); if (e.x >= b.x && e.x <= b.x + b.w && e.y >= b.y && e.y <= b.y + b.h + 14) { st.s = st.pats[j].slice(); st.recall = false; st.hm = []; st.he = []; record(st); return true; } }
    return false;
  },
  draw(c, st, _p, { w, h, k }) {
    const L = layout(w, h), g = L.grid, cs = g.w / G;
    text(c, 'A. Состояние сети', 0, 12, { size: 12, weight: 600, color: k.ink });
    for (let i = 0; i < N; i++) { c.fillStyle = st.s[i] > 0 ? k.exc : k.wash; c.fillRect(g.x + (i % G) * cs + 0.5, g.y + ((i / G) | 0) * cs + 0.5, cs - 1, cs - 1); }
    c.strokeStyle = k.rule; c.lineWidth = 1; c.strokeRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1);
    text(c, `B. Сохранённые образы (${st.pats.length}; предел ≈ 20)`, L.gal.x, L.gal.y - 8, { size: 12, weight: 600, color: k.ink });
    const maxShow = L.per * Math.max(1, Math.floor((L.gal.h - 16) / (L.tw + 30)));
    for (let j = 0; j < Math.min(st.pats.length, maxShow); j++) {
      const b = thumbBox(L, j), tc = b.w / G, pt = st.pats[j];
      c.fillStyle = k.wash; c.fillRect(b.x, b.y, b.w, b.h);
      c.fillStyle = j < 6 ? k.cat[j] : k.ink2; for (let i = 0; i < N; i++) if (pt[i] > 0) c.fillRect(b.x + (i % G) * tc, b.y + ((i / G) | 0) * tc, tc, tc);
      const m = overlap(pt, st.s), bw = b.w * Math.abs(m);
      c.fillStyle = k.rule; c.fillRect(b.x, b.y + b.h + 4, b.w, 4); c.fillStyle = m < 0 ? k.inh : k.ink; c.fillRect(b.x, b.y + b.h + 4, bw, 4);
      text(c, (m < 0 ? '−' : '') + Math.abs(m).toFixed(2), b.x, b.y + b.h + 20, { size: 10.5, mono: true, color: k.ink2 });
    }
    if (st.pats.length > maxShow) text(c, `и ещё ${st.pats.length - maxShow}`, L.gal.x, L.gal.y + L.gal.h, { size: 11, color: k.ink2 });
    if (!st.pats.length) text(c, 'Память пуста: нарисуйте образ и нажмите «Запомнить рисунок».', L.gal.x, L.gal.y + 30, { size: 12, color: k.ink2 });
    // C, D
    const n = st.hm.length, xs = Array.from({ length: n }, (_, i) => i);
    const xr: [number, number] = [0, Math.max(5, n - 1)];
    const am = new Axes(c, L.plotM, xr, [-1, 1], k, { title: 'C. Сходство m с образами', xLabel: 'проход', yTicks: [-1, -0.5, 0, 0.5, 1], right: 70 }).draw();
    am.hline(0, k.rule, undefined, []);
    const lab: number[] = [];
    st.pats.forEach((_, j) => {
      const ys = st.hm.map(r => r[j] ?? NaN), col = j < 6 ? k.cat[j] : k.ink2;
      am.line(xs, ys, col, { width: j < 6 ? 1.6 : 0.8 }); am.dots(xs, ys, col, j < 6 ? 2.2 : 1.2);
      if (j < 6 && n) { let y = am.Y(ys[n - 1]); for (const u of lab) if (Math.abs(u - y) < 13) y = u + 13; lab.push(y); text(c, st.names[j], am.X(n - 1) + 6, y + 4, { size: 10.5, color: col }); }
    });
    const ev = st.he.filter(isFinite), lo = Math.min(-10, ...ev), hi = Math.max(0, ...ev);
    const ae = new Axes(c, L.plotE, xr, [Math.floor(lo / 10) * 10, Math.ceil(hi / 10) * 10], k, { title: 'D. Энергия E', xLabel: 'проход' }).draw();
    ae.line(xs, st.he, k.ink); ae.dots(xs, st.he, k.ink, 2.2);
  },
  status(st, p) {
    const { k: b, m } = best(st);
    const near = b < 0 ? 'память пуста' : `ближе всего ${m < 0 ? 'негатив ' : ''}«${st.names[b]}», m = ${m.toFixed(2)}`;
    if (st.recall) return `Сеть вспоминает: проход ${st.pass}, изменилось нейронов: ${st.changed}. Сейчас ${near}.`;
    if (st.pass > 0) return p.T === 0 && st.changed === 0 ? `Сеть сошлась за ${st.pass} ${st.pass === 1 ? 'проход' : st.pass < 5 ? 'прохода' : 'проходов'}: ${near}.` : `Остановлено после ${st.pass} проходов при T = ${p.T}: ${near}.`;
    return `Сеть ждёт: ${near}. Нарисуйте на решётке, испортьте образ или нажмите «Вспомнить».`;
  },
  series: st => { const { m } = best(st); return { 'проход': st.pass, 'энергия': st.pats.length ? energy(st.W, st.s) : 0, 'лучшее сходство |m|': Math.abs(m), 'образов': st.pats.length }; },
  experiments: [
    {
      id: 'recall', title: 'Вспоминание по обрывку', kind: 'live',
      question: 'Восстановит ли сеть образ, если испортить треть нейронов?',
      hypothesis: 'Да: испорченное состояние лежит в «яме» сохранённого образа, и за несколько проходов сеть скатывается на дно.',
      procedure: ['Загружаем «кольцо» (m = 1).', 'Переворачиваем 30% нейронов.', 'Запускаем вспоминание до сходимости.'],
      seed: 11, params: { noise: 0.3, T: 0 }, duration: 14, span: '14 проходов',
      script: [
        { at: 0, label: 'Загружено «кольцо»', run: st => { st.s = st.pats[0].slice(); st.hm = []; st.he = []; record(st); st.note = [overlap(st.pats[0], st.s)]; } },
        { at: 3, label: 'Переворачиваем 30% нейронов', run: st => { corrupt(st.rng, st.s, 0.3); record(st); st.note.push(overlap(st.pats[0], st.s)); } },
        { at: 6, label: 'Вспоминание', run: st => { st.recall = true; st.pass = 0; } },
      ],
      result: st => `Сходство с «кольцом»: до шума ${st.note[0]?.toFixed(2)}, после шума ${st.note[1]?.toFixed(2)}, после вспоминания ${overlap(st.pats[0], st.s).toFixed(2)} за ${st.pass} ${st.pass === 1 ? 'проход' : st.pass < 5 ? 'прохода' : 'проходов'}.`,
    },
    {
      id: 'capacity', title: 'Ёмкость памяти', kind: 'compute',
      question: 'Сколько воспоминаний вмещает сеть из 144 нейронов?',
      hypothesis: 'До P ≈ 0.14·N ≈ 20 случайных образов вспоминаются почти все; дальше доля резко падает.',
      procedure: ['Запоминаем P случайных образов, P = 2…40.', 'Для каждого образа: портим 10% нейронов и вспоминаем до сходимости.', 'Успех — сходство с исходным образом выше 0.95. Три зерна.'],
      compute(progress) {
        const Ps: number[] = []; for (let P = 2; P <= 40; P += 2) Ps.push(P);
        const seeds = [1, 2, 3], M: number[] = [], S: number[] = [];
        Ps.forEach((P, pi) => {
          const v = seeds.map(seed => {
            const r = makeRng(seed * 1000 + P), pats: Int8Array[] = [];
            for (let q = 0; q < P; q++) { const a = new Int8Array(N); for (let i = 0; i < N; i++) a[i] = rand(r) < 0.5 ? 1 : -1; pats.push(a); }
            const W = new Float32Array(N * N); learn(W, pats); let ok = 0;
            for (const pt of pats) { const s = pt.slice(); corrupt(r, s, 0.1); recallUntil(r, W, s); if (overlap(pt, s) > 0.95) ok++; }
            return ok / P;
          });
          M.push(+mean(v).toFixed(3)); S.push(+sd(v).toFixed(3)); progress((pi + 1) / Ps.length);
        });
        const half = Ps[M.findIndex(v => v < 0.5)] ?? '> 40', ninety = Ps[M.findIndex(v => v < 0.9)] ?? '> 40';
        return {
          kind: 'xy', xLabel: 'число образов P', yLabel: 'доля восстановленных', x: Ps, yRange: [0, 1.05],
          series: [{ name: 'доля', y: M, sd: S, color: 'exc' }], refLines: [{ x: 0.138 * N, label: '0.138·N' }],
          summary: `Доля восстановленных образов падает ниже 0.9 при P = ${ninety} и ниже 0.5 при P = ${half}; теоретический предел 0.138·N ≈ ${(0.138 * N).toFixed(0)}.`,
        };
      },
    },
    {
      id: 'basin', title: 'Бассейн притяжения', kind: 'compute',
      question: 'Насколько испорченный обрывок ещё узнаётся?',
      hypothesis: 'Почти всегда, пока испорчено меньше четверти нейронов. Около 50% шума обрывок одинаково похож на образ и на его негатив, и узнавание исчезает.',
      procedure: ['Сохраняем 4 образа: кольцо, крест, букву Т, полосы.', 'Портим долю нейронов от 0 до 0.6, по 20 попыток на уровень и образ.', 'Успех — сходство с исходным образом после вспоминания выше 0.95.'],
      compute(progress) {
        const W = new Float32Array(N * N), pats = PRESETS.map(([, p]) => p); learn(W, pats);
        const fs: number[] = []; for (let f = 0; f <= 0.6001; f += 0.05) fs.push(+f.toFixed(2));
        const r = makeRng(5), ok: number[] = [], neg: number[] = [];
        fs.forEach((f, fi) => {
          let a = 0, b = 0;
          for (const pt of pats) for (let q = 0; q < 20; q++) { const s = pt.slice(); corrupt(r, s, f); recallUntil(r, W, s); const m = overlap(pt, s); if (m > 0.95) a++; else if (m < -0.95) b++; }
          ok.push(+(a / 80).toFixed(3)); neg.push(+(b / 80).toFixed(3)); progress((fi + 1) / fs.length);
        });
        const i90 = ok.findIndex(v => v < 0.9);
        return {
          kind: 'xy', xLabel: 'доля испорченных нейронов', yLabel: 'доля попыток', x: fs, yRange: [0, 1.05],
          series: [{ name: 'узнан образ', y: ok, color: 'exc' }, { name: 'получен негатив', y: neg, color: 'inh' }],
          summary: `Образ узнаётся в ≥ 90% попыток, пока испорчено не больше ${i90 > 0 ? fs[i90 - 1] : 0} нейронов; при 0.5 узнан в ${(ok[10] * 100).toFixed(0)}% и даёт негатив в ${(neg[10] * 100).toFixed(0)}% попыток.`,
        };
      },
    },
  ],
};
