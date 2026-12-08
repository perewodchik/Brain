import type { Model, State, FigureData } from '../core/types';
import { makeRng, randn, type Rng } from '../core/rng';
import { Axes, rows, cols, text } from '../core/plot';
import { Sch } from '../core/schematic';

/** М1. Нейрон Ижикевича (2003). Шаг 0.1 мс, развёртка 400 мс. */
export const TYPES = [
  { id: 'RS', name: 'RS — регулярный', a: 0.02, b: 0.2, c: -65, d: 8 },
  { id: 'IB', name: 'IB — пачка в начале', a: 0.02, b: 0.2, c: -55, d: 4 },
  { id: 'CH', name: 'CH — частые пачки', a: 0.02, b: 0.2, c: -50, d: 2 },
  { id: 'FS', name: 'FS — быстрый', a: 0.1, b: 0.2, c: -65, d: 2 },
  { id: 'LTS', name: 'LTS — низкий порог', a: 0.02, b: 0.25, c: -65, d: 2 },
];
export const STIM = ['ступенька', 'линейный рост', 'импульсы', 'шум'];
const DT = 0.1, SWEEP = 400, NS = SWEEP / DT;

export type NP = { type: number; stim: number; amp: number };
export interface NS_ extends State {
  v: number; u: number; i: number; noiseHold: number;
  V: Float32Array; U: Float32Array; I: Float32Array;          // текущий проход
  pV: Float32Array; pU: Float32Array; pI: Float32Array; pLen: number; // предыдущий
  spikes: number[]; pSpikes: number; rate: number; sweeps: number;
}

/** Ток стимула в момент x (мс от начала прохода). */
export function stimulus(kind: number, amp: number, x: number, rng: Rng | null, hold: { v: number }): number {
  switch (kind) {
    case 0: return x >= 50 && x < 350 ? amp : 0;
    case 1: return (amp * x) / SWEEP;
    case 2: return x % 50 < 5 && x >= 25 ? amp * 2 : 0;
    default:
      if (rng && Math.abs(x % 1) < DT / 2) hold.v = amp + 5 * randn(rng); // шум меняется раз в 1 мс
      return hold.v;
  }
}

/** Один шаг Эйлера 0.1 мс. Возвращает true при спайке. */
export function izh(st: { v: number; u: number }, a: number, b: number, c: number, d: number, I: number, dt = DT): boolean {
  st.v += dt * (0.04 * st.v * st.v + 5 * st.v + 140 - st.u + I);
  st.u += dt * a * (b * st.v - st.u);
  if (st.v >= 30) { st.v = c; st.u += d; return true; }
  return false;
}

/** Прогон одной клетки при постоянном/заданном токе: время спайков, мс; и (опционально) запись v. */
export function simulate(type: number, Ifn: (t: number) => number, T: number, rec = false) {
  const P = TYPES[type], st = { v: -65, u: P.b * -65 }, sp: number[] = [], v: number[] = [], ts: number[] = [];
  for (let k = 0; k < T / DT; k++) {
    const t = k * DT, s = izh(st, P.a, P.b, P.c, P.d, Ifn(t));
    if (s) sp.push(t);
    if (rec) { ts.push(t); v.push(s ? 30 : st.v); }
  }
  return { sp, v, ts };
}

const sch = new Sch(560, 190, 'Схема: ток стимула входит в клетку; две переменные v и u связаны; при v ≥ 30 мВ спайк и сброс')
  .box(10, 60, 110, 50, ['ток стимула', 'I(t)'], 'rew')
  .box(190, 30, 150, 50, ['потенциал', 'v, мВ'], 'exc')
  .box(190, 130, 150, 50, ['восстановление', 'u'], 'ink')
  .box(420, 30, 130, 50, ['спайк', 'v ≥ 30 мВ'], 'ink')
  .arrow([[120, 75], [188, 60]], 'rew')
  .arrow([[230, 82], [230, 128]], 'ink', { head: 'arrow' })
  .arrow([[300, 128], [300, 82]], 'inh')
  .text(222, 109, 'v влияет на u', { anchor: 'end', small: true })
  .text(308, 109, 'u вычитается из v', { anchor: 'start', small: true, tone: 'inh' })
  .arrow([[340, 55], [418, 55]], 'exc')
  .arrow([[485, 82], [485, 155], [342, 155]], 'ink', { label: 'сброс: v ← c, u ← u + d', at: 0.6, dy: 16, dash: true })
  .text(265, 20, 'клетка', { tone: 'mut' });

export const neuron: Model<NS_, NP> = {
  id: 'neuron', hash: 'neuron', level: 'Клетка', title: 'Нейрон', short: 'Нейрон Ижикевича',
  question: 'Как одна клетка превращает входной ток в последовательность спайков?',
  intro: [
    'Мембранный потенциал v растёт, пока в клетку течёт ток. Когда он достигает порога, клетка выдаёт спайк (потенциал действия) и сбрасывается. Вторая, медленная переменная u описывает каналы, которые после каждого спайка затрудняют следующий: из-за неё клетка «устаёт».',
    'Четыре числа a, b, c, d задают тип клетки. При одинаковом токе пирамидная клетка разряжается регулярно и замедляется, тормозная корзинчатая — часто и без замедления, а некоторые клетки отвечают пачками.',
    'Справа на рисунке — фазовая плоскость: каждая точка — состояние клетки (v, u). Пока парабола v′ = 0 пересекает прямую u′ = 0, у клетки есть точка покоя. Ток поднимает параболу; когда пересечение исчезает, клетка начинает разряжаться.',
  ],
  equations: `<pre>dv/dt = 0.04·v² + 5·v + 140 − u + I
du/dt = a·(b·v − u)
если v ≥ 30 мВ:  v ← c,  u ← u + d</pre>
<p>Метод Эйлера, шаг 0.1 мс. Ток I в условных единицах (в оригинале — пА при ёмкости 1 пФ).</p>
<table><tr><th>Тип</th><th>a</th><th>b</th><th>c, мВ</th><th>d</th></tr>${TYPES.map(t => `<tr><td>${t.id}</td><td>${t.a}</td><td>${t.b}</td><td>${t.c}</td><td>${t.d}</td></tr>`).join('')}</table>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — ток стимула I. <b>B</b> — мембранный потенциал v, мВ; пунктир — порог спайка 30 мВ. <b>C</b> — переменная восстановления u. <b>D</b> — фазовая плоскость (v, u): синяя парабола — нуль-изоклина v′ = 0 при текущем токе, серая прямая — нуль-изоклина u′ = 0, чёрная линия — траектория текущего прохода. Развёртка 400 мс; предыдущий проход показан бледно.',
  explains: 'Модель воспроизводит основные типы разряда корковых нейронов двумя уравнениями и объясняет, почему у клетки есть порог и адаптация.',
  limits: 'Модель точечная: нет дендритов и пространственного распространения. Форма спайка схематична, ионные каналы не названы поимённо: u обобщает их действие. Для биофизики используют модель Ходжкина–Хаксли.',
  refs: [
    'Izhikevich E. M. Simple model of spiking neurons // IEEE Trans. Neural Networks. 2003. 14(6). P. 1569–1572.',
    'Izhikevich E. M. Dynamical Systems in Neuroscience. MIT Press, 2007. Гл. 8.',
    'Gerstner W., Kistler W., Naud R., Paninski L. Neuronal Dynamics. Cambridge, 2014. Гл. 1, 6.',
  ],
  dt: DT, unit: 'мс', rate: 2000,
  height: w => (w >= 760 ? 430 : 720),
  params: {
    type: { kind: 'select', label: 'Тип клетки', value: 0, options: TYPES.map((t, i) => ({ v: i, t: t.name })) },
    stim: { kind: 'select', label: 'Стимул', value: 0, options: STIM.map((t, i) => ({ v: i, t })) },
    amp: { kind: 'range', label: 'Амплитуда тока', min: 0, max: 20, step: 0.5, value: 10, unit: 'у.е.', digits: 1, note: 'Действует сразу, с текущего момента прохода' },
  },
  main: ['type', 'stim', 'amp'],
  init(p, seed) {
    const P = TYPES[p.type];
    return {
      rng: makeRng(seed), t: 0, seed, v: -65, u: P.b * -65, i: 0, noiseHold: p.amp,
      V: new Float32Array(NS), U: new Float32Array(NS), I: new Float32Array(NS),
      pV: new Float32Array(NS), pU: new Float32Array(NS), pI: new Float32Array(NS), pLen: 0,
      spikes: [], pSpikes: 0, rate: 0, sweeps: 0,
    };
  },
  step(s, p) {
    const P = TYPES[p.type], k = s.i, x = k * DT, hold = { v: s.noiseHold };
    const I = stimulus(p.stim, p.amp, x, s.rng, hold); s.noiseHold = hold.v;
    const spk = izh(s, P.a, P.b, P.c, P.d, I);
    if (spk) s.spikes.push(x);
    s.V[k] = spk ? 30 : s.v; s.U[k] = s.u; s.I[k] = I;
    s.i++; s.t += DT;
    if (s.i >= NS) {
      s.pV.set(s.V); s.pU.set(s.U); s.pI.set(s.I); s.pLen = NS;
      s.pSpikes = s.spikes.length; s.rate = s.spikes.length / (SWEEP / 1000); s.spikes = []; s.i = 0; s.sweeps++;
    }
  },
  onParam(s, p, key) {
    if (key === 'type') { const P = TYPES[p.type]; s.v = -65; s.u = P.b * -65; s.i = 0; s.spikes = []; s.pLen = 0; }
    if (key === 'stim') { s.i = 0; s.spikes = []; }
  },
  draw(c, s, p, { w, h, k }) {
    const P = TYPES[p.type], wide = w >= 760;
    const [left, right] = wide ? cols({ x: 0, y: 0, w, h }, [1.7, 1], 24) : rows({ x: 0, y: 0, w, h }, [1.35, 1], 18);
    const [bI, bV, bU] = rows(left, [0.6, 1.5, 0.8], 10);
    const trace = (ax: Axes, cur: Float32Array, prev: Float32Array, col: string) => {
      if (s.pLen) { c.globalAlpha = 0.25; ax.line(i => i * DT * 2, decim(prev, s.pLen), col, { width: 1 }); c.globalAlpha = 1; }
      ax.line(i => i * DT * 2, decim(cur, s.i), col, { width: 1.3 });
    };
    const xr: [number, number] = [0, SWEEP];
    const aI = new Axes(c, bI, xr, [-5, 25], k, { title: 'A. Ток I, у.е.', noXAxis: true, yTicks: [0, 10, 20] }).draw();
    trace(aI, s.I, s.pI, k.rew);
    const aV = new Axes(c, bV, xr, [-90, 40], k, { title: 'B. Потенциал v, мВ', noXAxis: true, yTicks: [-80, -60, -40, -20, 0, 20] }).draw();
    aV.hline(30, k.ink2, 'порог 30 мВ');
    trace(aV, s.V, s.pV, k.exc);
    const aU = new Axes(c, bU, xr, [-20, 20], k, { title: 'C. Восстановление u', xLabel: 'время, мс', yTicks: [-20, 0, 20] }).draw();
    trace(aU, s.U, s.pU, k.ink);
    // фазовая плоскость
    const I = s.i ? s.I[s.i - 1] : 0;
    const ph = new Axes(c, right, [-90, 35], [-20, 20], k, { title: 'D. Фазовая плоскость', xLabel: 'v, мВ', yLabel: 'u', xTicks: [-80, -60, -40, -20, 0, 20] }).draw();
    const vs: number[] = [], pu: number[] = [], lu: number[] = [];
    for (let v = -90; v <= 35; v += 1) { vs.push(v); pu.push(0.04 * v * v + 5 * v + 140 + I); lu.push(P.b * v); }
    ph.line(vs, pu, k.exc, { width: 1.5 }); ph.line(vs, lu, k.ink2, { width: 1.2, dash: [5, 4] });
    ph.endLabel(Math.min(19, pu[pu.length - 1]), '', k.exc);
    const tv: number[] = [], tu: number[] = [], from = Math.max(0, s.i - 3000);
    for (let i = from; i < s.i; i += 3) { const jump = i >= 3 && Math.abs(s.V[i] - s.V[i - 3]) > 25; if (s.V[i] < 29 && !jump) { tv.push(s.V[i]); tu.push(s.U[i]); } else { tv.push(NaN); tu.push(NaN); } }
    ph.line(tv, tu, k.ink, { width: 1.2 });
    if (s.i) ph.dots([s.v], [s.u], k.ink, 3.5);
    const lbY = ph.in.y + 14;
    text(c, 'v′ = 0', ph.in.x + 8, lbY, { size: 11, color: k.exc });
    text(c, 'u′ = 0', ph.in.x + 8, lbY + 15, { size: 11, color: k.ink2 });
  },
  status(s, p) {
    const T = TYPES[p.type].id, n = s.spikes.length;
    const pr = s.pLen ? `; прошлый проход — ${s.pSpikes} сп. (${s.rate.toFixed(0)} Гц)` : '';
    return `Клетка ${T}, стимул «${STIM[p.stim]}», ${p.amp} у.е. В этом проходе ${n} ${plural(n, 'спайк', 'спайка', 'спайков')}${pr}.`;
  },
  series: (s, p) => ({ 'v, мВ': s.v, u: s.u, 'I, у.е.': s.i ? s.I[s.i - 1] : 0, 'частота прошлого прохода, Гц': s.rate, тип: p.type }),
  experiments: [
    {
      id: 'types', title: 'Типы разряда', kind: 'compute',
      question: 'Одинаково ли разные клетки отвечают на один и тот же ток?',
      hypothesis: 'Нет: при одном токе возбуждающие клетки замедляются, некоторые дают пачки, тормозные FS разряжаются быстро и ровно.',
      procedure: ['Подаём ступеньку тока I = 10 у.е. длительностью 300 мс.', 'Повторяем для RS, IB, CH, FS, LTS.', 'Сравниваем число спайков и межспайковые интервалы (ИСИ) в начале и в конце ступеньки.'],
      compute(progress) {
        const traces: FigureData['traces'] = []; const parts: string[] = [];
        TYPES.forEach((T, i) => {
          const r = simulate(i, t => (t >= 20 && t < 320 ? 10 : 0), 340, true);
          const isi = r.sp.slice(1).map((t, j) => t - r.sp[j]);
          const first = isi[0] ?? NaN, last = isi[isi.length - 1] ?? NaN;
          traces.push({ title: T.id, x: r.ts, y: r.v, color: (['c0', 'c1', 'c2', 'inh', 'c3'] as const)[i], note: `${r.sp.length} сп.; ИСИ ${first.toFixed(0)} → ${last.toFixed(0)} мс` });
          parts.push(`${T.id} ${r.sp.length}`); progress((i + 1) / 5);
        });
        return { kind: 'traces', xLabel: 'время, мс', yLabel: 'v, мВ', series: [], traces, yRange: [-85, 35], summary: `Число спайков за 300 мс при I = 10: ${parts.join(', ')}. У RS интервалы удлиняются (адаптация), IB и CH начинают с пачки, FS разряжается чаще всех.` };
      },
    },
    {
      id: 'fi', title: 'Кривая «частота — ток»', kind: 'compute',
      question: 'С какого тока клетка начинает разряжаться и как быстро растёт частота?',
      hypothesis: 'Есть порог (реобаза): ниже него клетка молчит. Выше порога частота растёт с током, у FS — круче, чем у RS.',
      procedure: ['Подаём ступеньки тока от 0 до 20 у.е. с шагом 0.5, по 1000 мс.', 'Считаем установившуюся частоту по спайкам второй половины ступеньки.', 'Делаем это для RS и FS.'],
      compute(progress) {
        const I: number[] = []; for (let v = 0; v <= 20.001; v += 0.5) I.push(+v.toFixed(1));
        const fr = (type: number) => I.map(a => { const r = simulate(type, () => a, 1000); return r.sp.filter(t => t >= 500).length * 2; });
        const rs = fr(0); progress(0.5); const fs = fr(3); progress(1);
        const rheo = (f: number[]) => I[f.findIndex(v => v > 0)];
        return {
          kind: 'xy', xLabel: 'ток I, у.е.', yLabel: 'частота, Гц', x: I,
          series: [{ name: 'RS', y: rs, color: 'exc' }, { name: 'FS', y: fs, color: 'inh' }],
          summary: `Реобаза: RS — ${rheo(rs)}, FS — ${rheo(fs)} у.е. При I = 20 частота RS ${rs[rs.length - 1]} Гц, FS ${fs[fs.length - 1]} Гц: FS отвечает на рост тока сильнее.`,
        };
      },
    },
  ],
};

function decim(a: Float32Array, n: number): number[] { const o: number[] = []; for (let i = 0; i < n; i += 2) o.push(i + 1 < n ? Math.max(a[i], a[i + 1]) : a[i]); return o; }
export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}
