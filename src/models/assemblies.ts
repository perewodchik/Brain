import type { Model, State } from '../core/types';
import { makeRng, rand, randn } from '../core/rng';
import { mean, sd } from '../core/math';
import { Axes, rows, cols, text } from '../core/plot';
import { Sch } from '../core/schematic';

/** М4. Ансамбли: 6 × 40 возбуждающих + 60 тормозных нейронов Ижикевича, адаптация, насыщающиеся синапсы. */
export const NA = 6, PER = 40, NEx = NA * PER, NIn = 60, NT = NEx + NIn;
export const NAMES = ['кофе', 'утро', 'солнце', 'море', 'музыка', 'сон'];
const RING = 40000, WIN = 3000;

export type AsP = { jassoc: number; inh: number; adapt: number; noise: number };
export interface AsS extends State {
  v: Float32Array; u: Float32Array; w: Float32Array; ge: Float32Array; gf: Float32Array; gi: Float32Array;
  a: Float32Array; b: Float32Array; c: Float32Array; d: Float32Array;
  W: Float32Array; link: Float32Array;
  rate: Float32Array;                       // сглаженная частота ансамблей, Гц
  rh: Float32Array; wh: Float32Array;       // история частот и адаптации: [t % WIN][A]
  win: Int8Array;                           // история прочитанной мысли
  spT: Int32Array; spN: Int16Array; spHead: number; spLen: number;
  winner: number; switches: number; started: number; durations: number[]; seen: number[]; readT: number;
  stim: number; stimA: number;
}
export const THETA = 20;

export function readWinner(rate: Float32Array) {
  let b = 0; for (let k = 1; k < NA; k++) if (rate[k] > rate[b]) b = k;
  let s2 = 0; for (let k = 0; k < NA; k++) if (k !== b && rate[k] > s2) s2 = rate[k];
  return rate[b] > THETA && rate[b] > 2 * s2 ? b : -1;
}

export function asInit(seed: number): AsS {
  const r = makeRng(seed);
  const s: AsS = {
    rng: r, t: 0, seed, v: new Float32Array(NT).fill(-65), u: new Float32Array(NT), w: new Float32Array(NT), ge: new Float32Array(NT), gf: new Float32Array(NT), gi: new Float32Array(NT),
    a: new Float32Array(NT), b: new Float32Array(NT), c: new Float32Array(NT), d: new Float32Array(NT),
    W: new Float32Array(NEx * NEx), link: new Float32Array(NA * NA), rate: new Float32Array(NA),
    rh: new Float32Array(WIN * NA), wh: new Float32Array(WIN * NA), win: new Int8Array(WIN).fill(-1),
    spT: new Int32Array(RING), spN: new Int16Array(RING), spHead: 0, spLen: 0,
    winner: -1, switches: 0, started: 0, durations: [], seen: [], readT: 0, stim: 0, stimA: 0,
  };
  for (let i = 0; i < NT; i++) {
    const q = rand(r);
    if (i < NEx) { s.a[i] = 0.02; s.b[i] = 0.2; s.c[i] = -65 + 10 * q * q; s.d[i] = 8 - 4 * q * q; }
    else { s.a[i] = 0.1; s.b[i] = 0.2; s.c[i] = -65; s.d[i] = 2; }
    s.u[i] = s.b[i] * s.v[i];
  }
  for (let A = 0; A < NA; A++) { s.link[A * NA + ((A + 1) % NA)] = 0.7 + 0.3 * rand(r); s.link[A * NA + ((A + 3) % NA)] = 0.2 + 0.3 * rand(r); }
  for (let i = 0; i < NEx; i++) for (let j = 0; j < NEx; j++) if (i !== j) s.W[i * NEx + j] = (0.5 + rand(r)) / PER;
  return s;
}

const cnt = new Float32Array(NA);
export function asStep(s: AsS, p: AsP) {
  const r = s.rng, T = s.t, dW = 0.45 * p.adapt, decw = Math.exp(-1 / 600), dE = Math.exp(-1 / 80), dF = Math.exp(-1 / 5), dI = Math.exp(-1 / 10);
  cnt.fill(0);
  for (let i = 0; i < NT; i++) if (s.v[i] >= 30) {
    s.v[i] = s.c[i]; s.u[i] += s.d[i];
    if (i < NEx) { s.w[i] += dW; s.ge[i] += 0.25 * (1 - s.ge[i]); s.gf[i] += 0.5 * (1 - s.gf[i]); cnt[(i / PER) | 0]++; }
    else s.gi[i] += 0.5 * (1 - s.gi[i]);
    s.spT[s.spHead] = T; s.spN[s.spHead] = i; s.spHead = (s.spHead + 1) % RING; if (s.spLen < RING) s.spLen++;
  }
  let mF = 0, mI = 0; for (let j = 0; j < NEx; j++) mF += s.gf[j]; for (let j = NEx; j < NT; j++) mI += s.gi[j]; mF /= NEx; mI /= NIn;
  for (let i = 0; i < NT; i++) {
    let I: number;
    if (i < NEx) {
      const A = (i / PER) | 0; let syn = 0;
      for (let B = 0; B < NA; B++) {
        const g = B === A ? 50 : 5 * p.jassoc * s.link[B * NA + A]; if (!g) continue;
        let sum = 0; const row = i * NEx; for (let j = B * PER; j < (B + 1) * PER; j++) sum += s.W[row + j] * s.ge[j];
        syn += g * sum;
      }
      I = 4 * p.noise * randn(r) + syn - 40 * p.inh * mI - s.w[i];
      if (s.stim > 0 && A === s.stimA) I += 8;
    } else I = 2 * p.noise * randn(r) + 400 * mF - 10 * mI;
    for (let h = 0; h < 2; h++) s.v[i] += 0.5 * (0.04 * s.v[i] * s.v[i] + 5 * s.v[i] + 140 - s.u[i] + I);
    if (!(s.v[i] < 30)) s.v[i] = 30;
    s.u[i] += s.a[i] * (s.b[i] * s.v[i] - s.u[i]);
    s.ge[i] *= dE; s.gf[i] *= dF; s.gi[i] *= dI; s.w[i] *= decw;
  }
  const slot = T % WIN;
  for (let A = 0; A < NA; A++) {
    s.rate[A] += ((cnt[A] * 1000) / PER - s.rate[A]) / 50;
    s.rh[slot * NA + A] = s.rate[A];
    let wm = 0; for (let j = A * PER; j < (A + 1) * PER; j++) wm += s.w[j]; s.wh[slot * NA + A] = wm / PER;
  }
  // чтение (не влияет на динамику)
  const wv = readWinner(s.rate);
  s.win[slot] = wv;
  if (wv >= 0) {
    s.readT++;
    if (wv !== s.winner) {
      if (s.winner >= 0) { s.switches++; s.durations.push(T - s.started); }
      s.winner = wv; s.started = T; if (!s.seen.includes(wv)) s.seen.push(wv);
    }
  }
  if (s.stim > 0) s.stim--;
  s.t++;
}

export function asStats(s: AsS) {
  return { switches: s.switches, dwell: s.durations.length ? mean(s.durations) : NaN, distinct: s.seen.length, readFrac: s.t ? s.readT / s.t : 0 };
}

const sch = new Sch(560, 200, 'Схема: шесть ансамблей возбуждающих нейронов с сильными связями внутри и слабыми ассоциациями между; общий тормозный пул; адаптация утомляет активный ансамбль')
  .raw([0, 1, 2, 3, 4, 5].map(A => { const x = 40 + A * 70; return `<circle cx="${x}" cy="60" r="24" class="s-box s-exc"/><text x="${x}" y="64.5" class="s-t">${NAMES[A]}</text>`; }).join(''))
  .arrow([[64, 48], [106, 48]], 'exc').arrow([[134, 48], [176, 48]], 'exc').arrow([[204, 48], [246, 48]], 'exc').arrow([[274, 48], [316, 48]], 'exc').arrow([[344, 48], [386, 48]], 'exc')
  .text(225, 22, 'ассоциации A → A+1 (сильные) и A → A+3 (слабые)', { small: true })
  .box(130, 140, 200, 46, ['60 тормозных', 'общий пул'], 'inh')
  .arrow([[200, 86], [200, 138]], 'exc', { label: 'все E → I', dx: -40, dy: 4 })
  .arrow([[260, 138], [260, 88]], 'inh', { label: 'I → все E', dx: 40, dy: 4 })
  .box(440, 40, 110, 46, ['утомление', 'адаптация w'], 'mut')
  .arrow([[438, 63], [420, 63]], 'inh')
  .text(495, 110, 'каждый спайк', { small: true }).text(495, 124, 'увеличивает w', { small: true });

export const assemblies: Model<AsS, AsP> = {
  id: 'assemblies', hash: 'assemblies', level: 'Система', title: 'Ансамбли и смена мыслей', short: 'Ансамбли',
  question: 'Может ли сеть сама переходить от одной «мысли» к другой без управляющего?',
  intro: [
    'Шесть групп по 40 возбуждающих нейронов изображают шесть понятий. Внутри группы связи сильные: разогнавшись, группа поддерживает сама себя — это ансамбль Хебба. Все возбуждающие клетки возбуждают общий пул тормозных, а тот тормозит всех: поэтому активна только одна группа.',
    'Каждый спайк увеличивает медленный ток адаптации. Активная группа постепенно утомляется и гаснет, а её место занимает та, которую она подпитывала через ассоциации. Так возникает последовательность «мыслей».',
    '«Мысль» на рисунке только считывается по частотам ансамблей: в программе нет переменной, которая бы её назначала.',
  ],
  equations: `<pre>I_E,i = 50·Σ_{j∈свой} Wᵢⱼ gⱼ + 5·J_as·Σ_B L[B→A]·Σ_{j∈B} Wᵢⱼ gⱼ − 40·g_inh·⟨g⟩_I − wᵢ + 4σ·N(0,1)
I_I   = 400·⟨g_fast⟩_E − 10·⟨g⟩_I + 2σ·N(0,1)
dw/dt = −w/600 мс;  при спайке w += 0.45·α
g ← g·e^(−1/τ); при спайке g += k(1 − g);  τ: 80 мс (E медл.), 5 мс (E быстр.), 10 мс (I)</pre>
<p>Нейроны Ижикевича: E — RS с разбросом, I — FS. Wᵢⱼ = U[0.5, 1.5]/40. Частота ансамбля сглаживается с τ = 50 мс. Мысль — ансамбль с частотой выше 20 Гц и вдвое выше следующего.</p>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — растр спайков за последние 1000 мс; цвет — ансамбль, красный — тормозный пул. <b>B</b> — частота каждого ансамбля, Гц; пунктир — порог чтения 20 Гц. <b>C</b> — средний ток адаптации по ансамблям: он растёт у активной группы и спадает у остальных. <b>D</b> — прочитанная мысль за последние 3 с.',
  explains: 'Модель показывает, как последовательность состояний возникает из взаимодействия притяжения (связи внутри ансамбля), конкуренции (общее торможение) и утомления (адаптация).',
  limits: 'Понятия заданы заранее, ассоциации фиксированы. Реальные ансамбли перекрываются, а переходы между мыслями зависят от входа, внимания и памяти, а не только от утомления.',
  refs: [
    'Hebb D. O. The Organization of Behavior. Wiley, 1949.',
    'Treves A. Frontal latching networks: a possible neural basis for infinite recursion // Cognitive Neuropsychology. 2005. 22. P. 276.',
    'Dehaene S., Changeux J.-P. Experimental and theoretical approaches to conscious processing // Neuron. 2011. 70. P. 200.',
    'Wang X.-J. Synaptic reverberation underlying mnemonic persistent activity // Trends Neurosci. 2001. 24. P. 455.',
  ],
  dt: 1, unit: 'мс', rate: 300,
  height: w => (w >= 760 ? 560 : 860),
  params: {
    adapt: { kind: 'range', label: 'Утомление (адаптация) α', min: 0, max: 3, step: 0.05, value: 1, unit: '×', digits: 2 },
    inh: { kind: 'range', label: 'Общее торможение g_inh', min: 0, max: 2, step: 0.05, value: 1, unit: '×', digits: 2 },
    jassoc: { kind: 'range', label: 'Ассоциации J_as', min: 0, max: 3, step: 0.05, value: 0.6, unit: '×', digits: 2 },
    noise: { kind: 'range', label: 'Шумовой вход σ', min: 0, max: 2, step: 0.05, value: 1, unit: '×', digits: 2 },
  },
  main: ['adapt', 'inh', 'jassoc'],
  init: (_p, seed) => asInit(seed),
  step: asStep,
  actions: [{ id: 'kick', label: 'Стимул ансамблю «музыка»', run: s => { s.stimA = 4; s.stim = 60; } }],
  pointer(s, _p, e) {
    if (e.type !== 'down') return false;
    const L = lay(e.w, e.h), b = L.r;
    if (e.x < b.x || e.x > b.x + b.w || e.y < b.y || e.y > b.y + b.h) return false;
    const n = ((e.y - b.y - 20) / (b.h - 26)) * NT, A = Math.floor(n / PER);
    if (A < 0 || A >= NA) return false; s.stimA = A; s.stim = 60; return true;
  },
  draw(c, s, _p, { w, h, k }) {
    const L = lay(w, h), t0 = Math.max(0, s.t - 1000);
    const ax = new Axes(c, L.r, [t0, t0 + 1000], [NT, 0], k, { title: 'A. Растр спайков (щелчок по ансамблю — стимул)', yTicks: [0, 120, 240, 300], noXAxis: true }).draw();
    for (let A = 0; A < NA; A++) { c.fillStyle = k.cat[A]; c.fillRect(ax.in.x - 40, ax.Y(A * PER), 3, ax.Y((A + 1) * PER) - ax.Y(A * PER) - 1); }
    const pw = ax.in.w / 1000, ph = Math.max(1.5, ax.in.h / NT);
    for (let q = 0; q < s.spLen; q++) {
      const id = (s.spHead - 1 - q + RING) % RING, tt = s.spT[id]; if (tt < t0) break;
      const n = s.spN[id]; c.fillStyle = n < NEx ? k.cat[(n / PER) | 0] : k.inh; c.fillRect(ax.in.x + (tt - t0) * pw, ax.Y(n), Math.max(1.5, pw), ph);
    }
    for (let A = 0; A < NA; A++) text(c, NAMES[A], ax.in.x + ax.in.w + 4, ax.Y(A * PER + PER / 2) + 4, { size: 11, color: k.cat[A] });
    text(c, 'I', ax.in.x + ax.in.w + 4, ax.Y(NEx + NIn / 2) + 4, { size: 11, color: k.inh, weight: 600 });
    // B, C — последние 3 с
    const n = Math.min(WIN, s.t), T0 = Math.max(0, s.t - WIN), T1 = T0 + WIN, xs: number[] = [];
    for (let i = 0; i < n; i += 4) xs.push(s.t - n + i);
    const get = (arr: Float32Array, A: number) => xs.map(t => arr[(t % WIN) * NA + A]);
    const rmax = Math.max(80, Math.ceil(Math.max(...Array.from(s.rate)) / 20) * 20);
    const af = new Axes(c, L.f, [T0, T1], [0, Math.min(200, rmax)], k, { title: 'B. Частота ансамблей, Гц', noXAxis: true }).draw();
    af.hline(THETA, k.ink2, 'порог чтения');
    for (let A = 0; A < NA; A++) af.line(xs, get(s.rh, A), k.cat[A], { width: 1.4 });
    let wmax = 2; for (let i = 0; i < s.wh.length; i++) if (s.wh[i] > wmax) wmax = s.wh[i];
    const aw = new Axes(c, L.w, [T0, T1], [0, Math.ceil(wmax)], k, { title: 'C. Ток адаптации ⟨w⟩', noXAxis: true }).draw();
    for (let A = 0; A < NA; A++) aw.line(xs, get(s.wh, A), k.cat[A], { width: 1.2 });
    const at_ = new Axes(c, L.s, [T0, T1], [0, 1], k, { title: 'D. Прочитанная мысль', yTicks: false, xLabel: 'время, мс', xFmt: v => String(Math.round(v)) }).draw();
    let prev = -2, x0 = 0;
    const flush = (x1: number) => { if (prev >= 0) { c.fillStyle = k.cat[prev]; c.fillRect(at_.X(x0), at_.in.y, Math.max(1, at_.X(x1) - at_.X(x0)), at_.in.h); if (at_.X(x1) - at_.X(x0) > 40) text(c, NAMES[prev], at_.X(x0) + 4, at_.in.y + at_.in.h / 2 + 4, { size: 11, color: '#fff', weight: 600 }); } };
    for (let t = Math.max(0, s.t - n); t < s.t; t++) { const v = s.win[t % WIN]; if (v !== prev) { flush(t); prev = v; x0 = t; } }
    flush(s.t);
  },
  status(s) {
    const st = asStats(s), cur = s.win[(s.t - 1 + WIN) % WIN];
    const now = cur >= 0 ? `Сейчас активен ансамбль «${NAMES[cur]}»` : 'Сейчас ни один ансамбль не преобладает';
    return `${now}. Смен мысли: ${st.switches}${st.switches ? `, средняя длительность ${st.dwell.toFixed(0)} мс` : ''}; время ${(s.t / 1000).toFixed(1)} с.`;
  },
  series: s => { const cur = s.win[(s.t - 1 + WIN) % WIN]; const o: Record<string, number> = { 'мысль (−1 = нет)': cur }; NAMES.forEach((nm, A) => (o[`частота «${nm}», Гц`] = s.rate[A])); return o; },
  experiments: [
    {
      id: 'flow', title: 'Смена мыслей', kind: 'live',
      question: 'Сменяются ли «мысли» сами, без внешнего управления?',
      hypothesis: 'Да: активный ансамбль утомляется, и его место занимает ассоциированный. За 6 с должно пройти несколько смен через разные ансамбли.',
      procedure: ['Сброс со стандартными параметрами.', 'Наблюдаем 6000 мс.', 'Считаем смены, среднюю длительность мысли и число разных ансамблей.'],
      seed: 3, params: { adapt: 1, inh: 1, jassoc: 0.6, noise: 1 }, duration: 6000, span: '6 с',
      script: [{ at: 0, label: 'Наблюдаем поток мыслей 6 с' }],
      result: s => { const st = asStats(s); return `За 6 с: ${st.switches} смен, средняя длительность мысли ${isNaN(st.dwell) ? '—' : st.dwell.toFixed(0)} мс, побывали активными ${st.distinct} из 6 ансамблей; мысль читалась ${(st.readFrac * 100).toFixed(0)}% времени.`; },
    },
    {
      id: 'dwell', title: 'Утомление задаёт длительность мысли', kind: 'compute',
      question: 'Как сила адаптации влияет на то, сколько длится одна мысль?',
      hypothesis: 'Чем сильнее утомление, тем короче мысль. Без утомления мысль не сменяется.',
      procedure: ['Сила адаптации α от 0 до 2 с шагом 0.25.', 'Для каждого значения 3 прогона по 4000 мс.', 'Измеряем среднюю длительность мысли и число смен.'],
      compute(progress) {
        const as: number[] = []; for (let a = 0; a <= 2.001; a += 0.25) as.push(+a.toFixed(2));
        const M: number[] = [], S: number[] = [], SW: number[] = [];
        as.forEach((adapt, i) => {
          const dw: number[] = [], sw: number[] = [];
          for (const seed of [1, 2, 3]) { const s = asInit(seed); for (let t = 0; t < 4000; t++) asStep(s, { adapt, inh: 1, jassoc: 0.6, noise: 1 }); const st = asStats(s); sw.push(st.switches); dw.push(st.switches ? st.dwell : 4000); }
          M.push(+mean(dw).toFixed(0)); S.push(+sd(dw).toFixed(0)); SW.push(+mean(sw).toFixed(1)); progress((i + 1) / as.length);
        });
        return {
          kind: 'xy', xLabel: 'сила адаптации α', yLabel: 'длительность мысли, мс', x: as,
          series: [{ name: 'длительность', y: M, sd: S, color: 'ink' }],
          summary: `При α = 0 смен за 4 с: ${SW[0]} (мысль застревает). При α = 1 мысль длится ${M[4]} ± ${S[4]} мс, при α = 2 — ${M[8]} ± ${S[8]} мс.`,
        };
      },
    },
    {
      id: 'noinh', title: 'Без торможения нет победителя', kind: 'live',
      question: 'Что будет, если убрать общее торможение?',
      hypothesis: 'Ансамбли перестанут конкурировать: активны все сразу, и ни одна мысль не читается.',
      procedure: ['Сброс, торможение g_inh = 0.', 'Наблюдаем 3000 мс.', 'Измеряем долю времени, когда мысль читается, и среднюю частоту ансамблей.'],
      seed: 3, params: { adapt: 1, inh: 0, jassoc: 0.6, noise: 1 }, duration: 3000, span: '3 с',
      script: [{ at: 0, label: 'Торможение выключено: наблюдаем 3 с' }],
      result: s => { const st = asStats(s); return `Мысль читалась ${(st.readFrac * 100).toFixed(0)}% времени; средняя частота ансамблей ${mean(Array.from(s.rate)).toFixed(0)} Гц, все ${Array.from(s.rate).filter(v => v > THETA).length} из 6 выше порога.`; },
    },
  ],
};

function lay(w: number, h: number) {
  const wide = w >= 760;
  if (wide) { const [r, right] = cols({ x: 0, y: 0, w, h }, [1.15, 1], 40); const [f, ww, s] = rows(right, [1.5, 1, 0.45], 12); return { r, f, w: ww, s }; }
  const [r, f, ww, s] = rows({ x: 0, y: 0, w, h }, [1.6, 1.1, 0.8, 0.4], 12); return { r, f, w: ww, s };
}
