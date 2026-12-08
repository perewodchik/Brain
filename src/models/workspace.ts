import type { Model, State } from '../core/types';
import { makeRng, rand } from '../core/rng';
import { mean, sd } from '../core/math';
import { Axes, rows, cols, text, type Box } from '../core/plot';
import { Sch } from '../core/schematic';

/** М5. Глобальное рабочее пространство на уровне понятий. */
export const THEMES = ['утро', 'отдых', 'учёба', 'детство', 'музыка'];
export const CON: { name: string; theme: number }[] = [
  { name: 'кофе', theme: 0 }, { name: 'утро', theme: 0 }, { name: 'будильник', theme: 0 },
  { name: 'море', theme: 1 }, { name: 'отпуск', theme: 1 }, { name: 'солнце', theme: 1 }, { name: 'лето', theme: 1 }, { name: 'мороженое', theme: 1 },
  { name: 'школа', theme: 2 }, { name: 'экзамен', theme: 2 }, { name: 'тревога', theme: 2 },
  { name: 'детство', theme: 3 }, { name: 'мечта', theme: 3 }, { name: 'сон', theme: 3 },
  { name: 'музыка', theme: 4 }, { name: 'пианино', theme: 4 },
];
const NC = CON.length, ix = (n: string) => CON.findIndex(c => c.name === n);
const EDGES: [string, string][] = [
  ['кофе', 'утро'], ['утро', 'будильник'], ['кофе', 'будильник'], ['будильник', 'экзамен'], ['утро', 'солнце'],
  ['море', 'отпуск'], ['отпуск', 'солнце'], ['солнце', 'лето'], ['лето', 'мороженое'], ['море', 'лето'], ['мороженое', 'детство'],
  ['школа', 'экзамен'], ['экзамен', 'тревога'], ['школа', 'тревога'], ['тревога', 'сон'], ['школа', 'детство'],
  ['детство', 'мечта'], ['мечта', 'сон'], ['сон', 'будильник'],
  ['музыка', 'пианино'], ['пианино', 'детство'], ['музыка', 'мечта'], ['музыка', 'лето'],
];
export const EXAM = ix('экзамен');
// раскладка вручную: близкие по смыслу понятия рядом, рёбра не проходят через узлы
const XY: Record<string, [number, number]> = {
  'кофе': [0.05, 0.1], 'утро': [0.2, 0.02], 'будильник': [0.3, 0.2],
  'экзамен': [0.18, 0.45], 'школа': [0.02, 0.58], 'тревога': [0.15, 0.8],
  'сон': [0.4, 0.95], 'детство': [0.5, 0.62], 'мечта': [0.62, 0.92],
  'пианино': [0.7, 0.72], 'музыка': [0.88, 0.86],
  'солнце': [0.5, 0.15], 'море': [0.7, 0.05], 'отпуск': [0.9, 0.12], 'лето': [0.82, 0.32], 'мороженое': [0.64, 0.42],
};
const POS: [number, number][] = CON.map(c => XY[c.name]);

const HL = 400;
export type WsP = { fat: number; noise: number; thr: number; goal: number; ctl: number; habit: boolean };
export interface WsS extends State {
  W: Float32Array; base: Float32Array; a: Float32Array; f: Float32Array; w: number; s: number;
  path: number[]; jumps: number[]; count: number; jumpN: number; nearGoal: number;
  hS: Float32Array; hC: Float32Array; hT: Float32Array; hIgn: Int8Array;   // история (кольцо HL)
}

export function wsInit(seed: number): WsS {
  const r = makeRng(seed), W = new Float32Array(NC * NC);
  for (const [a, b] of EDGES) { const i = ix(a), j = ix(b); W[i * NC + j] = W[j * NC + i] = 0.6 + 0.4 * rand(r); }
  const s: WsS = { rng: r, t: 0, seed, W, base: W.slice(), a: new Float32Array(NC), f: new Float32Array(NC), w: ix('кофе'), s: 1, path: [ix('кофе')], jumps: [0], count: 1, jumpN: 0, nearGoal: 0, hS: new Float32Array(HL), hC: new Float32Array(HL), hT: new Float32Array(HL), hIgn: new Int8Array(HL) };
  s.a[s.w] = 1; return s;
}
const linked = (s: WsS, i: number, j: number) => s.base[i * NC + j] > 0;

export function wsStep(s: WsS, p: WsP) {
  const W = s.W, g = p.goal;
  s.s *= 1 - p.fat;
  for (let i = 0; i < NC; i++) {
    let d = (i !== s.w ? W[s.w * NC + i] * 0.08 * s.s : 0) + 0.04 * p.noise * rand(s.rng);
    if (g >= 0 && (i === g || W[g * NC + i] > 0)) d += p.ctl * (i === g ? 0.05 : 0.02);
    s.a[i] = 0.92 * s.a[i] + d; s.f[i] *= 0.995;
  }
  let c = -1, m = -1e9;
  for (let i = 0; i < NC; i++) if (i !== s.w && s.a[i] - s.f[i] > m) { m = s.a[i] - s.f[i]; c = i; }
  const thr = Math.max(p.thr, s.s), slot = s.t % HL;
  s.hS[slot] = s.s; s.hC[slot] = m; s.hT[slot] = thr; s.hIgn[slot] = 0;
  if (m > thr) {
    const prev = s.w, jump = !linked(s, prev, c);
    s.f[prev] = 0.8; if (jump) s.jumpN++;
    if (p.habit) W[prev * NC + c] = W[c * NC + prev] = Math.min(1.4, W[prev * NC + c] + 0.06);
    s.w = c; s.s = 1; s.a[c] = 1; s.count++;
    if (g >= 0 && (c === g || linked(s, g, c))) s.nearGoal++;
    s.path.push(c); s.jumps.push(jump ? 1 : 0); if (s.path.length > 12) { s.path.shift(); s.jumps.shift(); }
    s.hIgn[slot] = 1;
  }
  s.t++;
}
export const wsStats = (s: WsS) => ({ thoughts: s.count, jumpFrac: s.count > 1 ? s.jumpN / (s.count - 1) : 0, goalFrac: s.count > 1 ? s.nearGoal / (s.count - 1) : 0 });

function lay(w: number, h: number) { const wide = w >= 760; return wide ? cols({ x: 0, y: 0, w, h }, [1.15, 1], 28) : rows({ x: 0, y: 0, w, h }, [1.3, 1], 20); }
const P = (b: Box, i: number) => [b.x + 40 + POS[i][0] * (b.w - 80), b.y + 36 + POS[i][1] * (b.h - 74)] as const;

const sch = new Sch(560, 190, 'Схема: понятия получают возбуждение от текущей мысли по ассоциациям, от шума и от цели внимания; самое сильное зажигается и занимает рабочее пространство, затем утомляется')
  .box(10, 20, 140, 40, 'ассоциации', 'exc').box(10, 75, 140, 40, 'шум (рассеянность)', 'mut').box(10, 130, 140, 40, 'цель внимания', 'rew')
  .box(210, 60, 136, 70, ['16 понятий', 'конкуренция'], 'ink')
  .arrow([[150, 40], [208, 75]], 'exc').arrow([[150, 95], [208, 95]], 'ink').arrow([[150, 150], [208, 115]], 'rew', { label: 'контроль κ', at: 0.7, dy: 22, dx: 14 })
  .box(420, 60, 130, 70, ['рабочее', 'пространство', '(текущая мысль)'], 'exc', { fill: false })
  .arrow([[346, 95], [418, 95]], 'ink', { label: 'зажигание', dy: -8 })
  .arrow([[485, 60], [485, 30], [150, 30]], 'exc', { label: 'трансляция', at: 0.5, dy: -6, dash: true })
  .arrow([[520, 130], [520, 165], [455, 165], [455, 134]], 'inh', { label: 'утомление φ', at: 0.5, dy: 16 });

export const workspace: Model<WsS, WsP> = {
  id: 'workspace', hash: 'workspace', level: 'Система', title: 'Рабочее пространство', short: 'Поток мыслей',
  question: 'Почему мысли сменяют друг друга и как внимание удерживает тему?',
  intro: [
    'Это та же идея, что в модели ансамблей, но на уровне понятий: каждое понятие — одно число, его возбуждение. Текущая мысль занимает «рабочее пространство» и передаёт возбуждение связанным понятиям. Понятия соревнуются; когда самое сильное превышает порог и силу текущей мысли, оно «зажигается» (ignition) и становится новой мыслью.',
    'Текущая мысль слабеет (утомление), а недавние мысли на время заторможены, поэтому поток не ходит по кругу. Шум добавляет случайные скачки — «прыжки» между несвязанными понятиями, как при рассеянности.',
    'Внимание здесь — небольшое постоянное смещение в пользу цели и её соседей. Оно не выбирает мысль напрямую, но меняет исход конкуренции.',
  ],
  equations: `<pre>s ← s·(1 − φ)                                       сила текущей мысли w
aᵢ ← 0.92·aᵢ + 0.08·W_{w,i}·s + 0.04·η·U[0,1] + контроль
fᵢ ← 0.995·fᵢ                                       торможение недавних мыслей
c = argmax_{i≠w}(aᵢ − fᵢ);  если a_c − f_c > max(θ, s): w ← c, f_{прежн.} ← 0.8, s ← 1
контроль: +0.05κ цели g, +0.02κ её соседям</pre>
<p>Граф ассоциаций симметричный, веса 0.6–1.0. Прыжок — переход между понятиями, не связанными в исходном графе. Привычка (выключена по умолчанию): при каждом переходе связь усиливается на 0.06.</p>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — граф понятий; связанные по смыслу расположены рядом, толщина линии — сила ассоциации. Заливка круга — возбуждение aᵢ; синяя обводка — текущая мысль; оранжевая — цель внимания. Стрелки с номерами — путь последних 6 мыслей, пунктир — прыжок без ассоциации. <b>B</b> — сила текущей мысли s, сильнейший конкурент a_c − f_c и порог зажигания max(θ, s) за последние 400 шагов; вертикальные штрихи — моменты зажигания.',
  explains: 'Модель объясняет поток мыслей как цепочку побед в конкуренции и показывает, как шум и внимание меняют его структуру.',
  limits: 'Понятия и связи заданы вручную; нет языка, памяти о контексте и целей, возникающих изнутри. Механизм зажигания упрощён до одного порога.',
  refs: [
    'Baars B. J. A Cognitive Theory of Consciousness. Cambridge, 1988.',
    'Dehaene S., Kerszberg M., Changeux J.-P. A neuronal model of a global workspace in effortful cognitive tasks // PNAS. 1998. 95. P. 14529.',
    'Miller E. K., Cohen J. D. An integrative theory of prefrontal cortex function // Annu. Rev. Neurosci. 2001. 24. P. 167.',
  ],
  dt: 1, unit: 'шаг', rate: 30,
  height: w => (w >= 760 ? 460 : 780),
  params: {
    noise: { kind: 'range', label: 'Шум η (рассеянность)', min: 0, max: 5, step: 0.1, value: 1, digits: 1 },
    goal: { kind: 'select', label: 'Цель внимания', value: -1, options: [{ v: -1, t: 'нет' }, ...CON.map((c, i) => ({ v: i, t: c.name }))] },
    ctl: { kind: 'range', label: 'Сила контроля κ', min: 0, max: 1, step: 0.05, value: 0.5, digits: 2, note: 'Действует, если выбрана цель' },
    fat: { kind: 'range', label: 'Утомление мысли φ', min: 0.003, max: 0.04, step: 0.001, value: 0.01, digits: 3 },
    thr: { kind: 'range', label: 'Порог зажигания θ', min: 0.1, max: 0.9, step: 0.05, value: 0.35, digits: 2 },
    habit: { kind: 'toggle', label: 'Привычка: переходы усиливают связь', value: false },
  },
  main: ['noise', 'goal', 'ctl'],
  init: (_p, seed) => wsInit(seed),
  step: wsStep,
  pointer(s, _p, e) {
    if (e.type !== 'down') return false;
    const [A] = lay(e.w, e.h); let b = -1, bd = 26;
    for (let i = 0; i < NC; i++) { const [X, Y] = P(A, i), d = Math.hypot(X - e.x, Y - e.y); if (d < bd) { bd = d; b = i; } }
    if (b < 0) return false; s.a[b] += 1.2; s.f[b] = 0; return true;
  },
  draw(c, s, p, { w, h, k }) {
    const [A, B] = lay(w, h);
    text(c, 'A. Граф понятий (щелчок — стимул понятию)', A.x, A.y + 12, { size: 12, weight: 600, color: k.ink });
    for (let i = 0; i < NC; i++) for (let j = i + 1; j < NC; j++) {
      const v = s.W[i * NC + j]; if (!(v > 0)) continue; const [x1, y1] = P(A, i), [x2, y2] = P(A, j);
      c.strokeStyle = k.rule; c.lineWidth = 0.6 + v * 1.4; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    }
    // путь последних 6 мыслей
    const n = s.path.length, from = Math.max(1, n - 6);
    for (let q = from; q < n; q++) {
      const [x1, y1] = P(A, s.path[q - 1]), [x2, y2] = P(A, s.path[q]), L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L;
      const sx = x1 + ux * 15, sy = y1 + uy * 15, ex = x2 - ux * 17, ey = y2 - uy * 17, jump = s.jumps[q] === 1;
      c.strokeStyle = jump ? k.inh : k.exc; c.fillStyle = c.strokeStyle; c.lineWidth = 2; c.setLineDash(jump ? [5, 4] : []);
      c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]);
      c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex - ux * 8 - uy * 4, ey - uy * 8 + ux * 4); c.lineTo(ex - ux * 8 + uy * 4, ey - uy * 8 - ux * 4); c.fill();
      const mx = (sx + ex) / 2 - uy * 9, my = (sy + ey) / 2 + ux * 9;
      text(c, String(q - from + 1), mx, my + 4, { size: 10.5, color: jump ? k.inh : k.exc, weight: 600, align: 'center', mono: true });
    }
    for (let i = 0; i < NC; i++) {
      const [X, Y] = P(A, i), a = Math.max(0, Math.min(1, s.a[i] - s.f[i]));
      c.beginPath(); c.arc(X, Y, 11, 0, 7); c.fillStyle = k.paper; c.fill();
      c.globalAlpha = 0.15 + 0.85 * a; c.fillStyle = k.exc; c.beginPath(); c.arc(X, Y, 11, 0, 7); c.fill(); c.globalAlpha = 1;
      c.lineWidth = i === s.w ? 3 : i === p.goal ? 2.5 : 1; c.strokeStyle = i === s.w ? k.ink : i === p.goal ? k.rew : k.ink2;
      c.beginPath(); c.arc(X, Y, i === s.w ? 13 : 11, 0, 7); c.stroke();
      text(c, CON[i].name, X, Y + 26, { size: 11.5, color: k.ink, align: 'center', weight: i === s.w ? 600 : 400 });
    }
    // B: динамика
    const nn = Math.min(HL, s.t), xs: number[] = [], sv: number[] = [], cv: number[] = [], tv: number[] = [];
    for (let i = 0; i < nn; i++) { const t = s.t - nn + i, sl = t % HL; xs.push(t); sv.push(s.hS[sl]); cv.push(s.hC[sl]); tv.push(s.hT[sl]); }
    const T0 = Math.max(0, s.t - HL), ax = new Axes(c, B, [T0, T0 + HL], [0, 1.25], k, { title: 'B. Конкуренция за рабочее пространство', xLabel: 'шаг', yTicks: [0, 0.5, 1] }).draw();
    c.strokeStyle = k.rule; c.lineWidth = 1;
    for (let i = 0; i < nn; i++) if (s.hIgn[(s.t - nn + i) % HL]) { const X = ax.X(s.t - nn + i); c.beginPath(); c.moveTo(X, ax.in.y); c.lineTo(X, ax.in.y + ax.in.h); c.stroke(); }
    ax.line(xs, tv, k.ink2, { width: 1.2, dash: [5, 4] }); ax.line(xs, cv, k.rew, { width: 1.4 }); ax.line(xs, sv, k.exc, { width: 1.6 });
    const ly = ax.in.y + 10; let lx = ax.in.x + 8;
    for (const [t, col] of [['сила мысли s', k.exc], ['сильнейший конкурент', k.rew], ['порог зажигания (пунктир)', k.ink2]] as const) { c.fillStyle = col; c.fillRect(lx, ly - 4, 14, 2); text(c, t, lx + 18, ly, { size: 11, color: col }); c.font = '11px sans-serif'; lx += 30 + c.measureText(t).width; }
  },
  status(s, p) {
    const st = wsStats(s), path = s.path.slice(-5).map(i => CON[i].name).join(' → ');
    const g = p.goal >= 0 ? `; у цели «${CON[p.goal].name}» или рядом ${(st.goalFrac * 100).toFixed(0)}%` : '';
    return `Мысль: «${CON[s.w].name}». Последние: ${path}. Всего мыслей ${st.thoughts}, прыжков ${(st.jumpFrac * 100).toFixed(0)}%${g}.`;
  },
  series: s => { const st = wsStats(s); return { 'мысль №': s.w, 'сила мысли s': s.s, 'мыслей': st.thoughts, 'доля прыжков': st.jumpFrac }; },
  experiments: [
    {
      id: 'noise', title: 'Рассеянность', kind: 'compute',
      question: 'Как шум меняет поток мыслей?',
      hypothesis: 'С ростом шума всё чаще побеждают понятия, не связанные с текущей мыслью: растёт доля прыжков.',
      procedure: ['Шум η от 0 до 5 с шагом 0.5.', '3000 шагов, 3 зерна на значение, без цели.', 'Измеряем долю прыжков среди переходов.'],
      compute(progress) {
        const ns: number[] = []; for (let v = 0; v <= 5.001; v += 0.5) ns.push(+v.toFixed(1));
        const M: number[] = [], S: number[] = [];
        ns.forEach((noise, i) => { const v = [1, 2, 3].map(seed => { const s = wsInit(seed); for (let t = 0; t < 3000; t++) wsStep(s, { fat: 0.01, noise, thr: 0.35, goal: -1, ctl: 0, habit: false }); return wsStats(s).jumpFrac; }); M.push(+mean(v).toFixed(3)); S.push(+sd(v).toFixed(3)); progress((i + 1) / ns.length); });
        return { kind: 'xy', xLabel: 'шум η', yLabel: 'доля прыжков', x: ns, yRange: [0, 1], series: [{ name: 'прыжки', y: M, sd: S, color: 'inh' }], summary: `Доля прыжков между несвязанными понятиями: ${M[0].toFixed(2)} при η = 0, ${M[2].toFixed(2)} при η = 1, ${M[M.length - 1].toFixed(2)} при η = 5.` };
      },
    },
    {
      id: 'control', title: 'Контроль внимания', kind: 'compute',
      question: 'Удерживает ли слабое смещение в пользу цели мысли возле неё?',
      hypothesis: 'Да: с ростом силы контроля растёт доля мыслей на цели «экзамен» и рядом с ней.',
      procedure: ['Цель — «экзамен»; шум η = 1.', 'Сила контроля κ от 0 до 1 с шагом 0.1; 3000 шагов, 3 зерна.', 'Измеряем долю мыслей, которые совпадают с целью или связаны с ней.'],
      compute(progress) {
        const ks: number[] = []; for (let v = 0; v <= 1.001; v += 0.1) ks.push(+v.toFixed(1));
        const M: number[] = [], S: number[] = [];
        ks.forEach((ctl, i) => { const v = [1, 2, 3].map(seed => { const s = wsInit(seed); for (let t = 0; t < 3000; t++) wsStep(s, { fat: 0.01, noise: 1, thr: 0.35, goal: EXAM, ctl, habit: false }); return wsStats(s).goalFrac; }); M.push(+mean(v).toFixed(3)); S.push(+sd(v).toFixed(3)); progress((i + 1) / ks.length); });
        const near = CON.filter((_, i) => i === EXAM || EDGES.some(([a, b]) => (ix(a) === EXAM && ix(b) === i) || (ix(b) === EXAM && ix(a) === i))).length;
        return { kind: 'xy', xLabel: 'сила контроля κ', yLabel: 'доля мыслей у цели', x: ks, yRange: [0, 1], refLines: [{ y: near / NC, label: 'случайно' }], series: [{ name: 'у цели', y: M, sd: S, color: 'rew' }], summary: `Без контроля у цели ${(M[0] * 100).toFixed(0)}% мыслей, при κ = 0.5 — ${(M[5] * 100).toFixed(0)}%, при κ = 1 — ${(M[10] * 100).toFixed(0)}% (случайный уровень ${((near / NC) * 100).toFixed(0)}%).` };
      },
    },
  ],
};
