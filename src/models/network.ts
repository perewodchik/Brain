import type { Model, State } from '../core/types';
import { makeRng, rand, randn } from '../core/rng';
import { powerSpectrum, ring, push, back, at, mean, sd, type Ring } from '../core/math';
import { Axes, rows, cols, text } from '../core/plot';
import { Sch } from '../core/schematic';
import { izh } from './neuron';

/** М2. Сеть 800 E + 200 I нейронов Ижикевича (Izhikevich, 2003). Шаг 1 мс. */
export const NE = 800, NI = 200, N = NE + NI;
const RAST = 1000, CAP = 400000, NFFT = 1024;

export type NetP = { gE: number; gI: number; sigma: number };
export interface NetS extends State {
  v: Float32Array; u: Float32Array; a: Float32Array; b: Float32Array; c: Float32Array; d: Float32Array;
  S: Float32Array;            // S[j*N + i] — связь от j к i
  fired: Int32Array; nf: number;
  spT: Int32Array; spN: Int16Array; spHead: number; spLen: number;
  rE: Ring; rI: Ring;         // спайков за 1 мс
  spec: Float64Array; peak: number;
  note: number[];             // заметки сценария опыта
}

export function netInit(seed: number): NetS {
  const r = makeRng(seed), S = new Float32Array(N * N);
  const s: NetS = {
    rng: r, t: 0, seed, v: new Float32Array(N), u: new Float32Array(N), a: new Float32Array(N), b: new Float32Array(N), c: new Float32Array(N), d: new Float32Array(N),
    S, fired: new Int32Array(N), nf: 0, spT: new Int32Array(CAP), spN: new Int16Array(CAP), spHead: 0, spLen: 0,
    rE: ring(NFFT), rI: ring(NFFT), spec: new Float64Array(NFFT / 2 + 1), peak: 0, note: [],
  };
  for (let i = 0; i < N; i++) {
    const q = rand(r);
    if (i < NE) { s.a[i] = 0.02; s.b[i] = 0.2; s.c[i] = -65 + 15 * q * q; s.d[i] = 8 - 6 * q * q; }
    else { s.a[i] = 0.02 + 0.08 * q; s.b[i] = 0.25 - 0.05 * q; s.c[i] = -65; s.d[i] = 2; }
    s.v[i] = -65; s.u[i] = s.b[i] * -65;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) S[j * N + i] = j < NE ? 0.5 * rand(r) : -rand(r);
  return s;
}

const Ie = new Float32Array(N), Ii = new Float32Array(N);
export function netStep(s: NetS, p: NetP) {
  const r = s.rng; let nE = 0, nI = 0;
  Ie.fill(0); Ii.fill(0);
  // спайки прошлого шага → синаптические токи этого шага
  for (let q = 0; q < s.nf; q++) {
    const j = s.fired[q], row = j * N, tgt = j < NE ? Ie : Ii;
    for (let i = 0; i < N; i++) tgt[i] += s.S[row + i];
  }
  s.nf = 0;
  for (let i = 0; i < N; i++) {
    const I = p.sigma * (i < NE ? 5 : 2) * randn(r) + p.gE * Ie[i] + p.gI * Ii[i];
    let v = s.v[i], u = s.u[i];
    v += 0.5 * (0.04 * v * v + 5 * v + 140 - u + I);
    if (v < 30) v += 0.5 * (0.04 * v * v + 5 * v + 140 - u + I);
    if (!(v < 30)) v = 30;
    u += s.a[i] * (s.b[i] * v - u);
    if (v >= 30) {
      v = s.c[i]; u += s.d[i]; s.fired[s.nf++] = i;
      if (i < NE) nE++; else nI++;
      s.spT[s.spHead] = s.t; s.spN[s.spHead] = i; s.spHead = (s.spHead + 1) % CAP; if (s.spLen < CAP) s.spLen++;
    }
    s.v[i] = v; s.u[i] = u;
  }
  push(s.rE, nE); push(s.rI, nI);
  s.t++;
  if (s.t % 100 === 0 && s.rE.len >= 256) updateSpectrum(s);
}

/** Спектр частоты популяции E по последним ≤1024 мс; пик ищем в 4–100 Гц. */
export function updateSpectrum(s: NetS) {
  const n = s.rE.len >= NFFT ? NFFT : s.rE.len >= 512 ? 512 : 256, x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = back(s.rE, n - 1 - i);
  const P = powerSpectrum(x, n), df = 1000 / n;
  s.spec = new Float64Array(NFFT / 2 + 1);
  // приводим к сетке 1024 точек (≈0.98 Гц) линейной интерполяцией
  for (let k = 0; k <= NFFT / 2; k++) { const f = (k * 1000) / NFFT, q = f / df, i = Math.floor(q); s.spec[k] = i + 1 < P.length ? P[i] + (P[i + 1] - P[i]) * (q - i) : 0; }
  let best = 0, bf = 0;
  for (let k = 0; k <= NFFT / 2; k++) { const f = (k * 1000) / NFFT; if (f >= 4 && f <= 100 && s.spec[k] > best) { best = s.spec[k]; bf = f; } }
  s.peak = bf;
}

/** Средняя частота за последние ms миллисекунд, Гц на нейрон. */
export function popRate(r: Ring, n: number, ms: number) { let c = 0; const m = Math.min(ms, r.len); for (let i = 0; i < m; i++) c += back(r, i); return m ? (c / n / m) * 1000 : 0; }

/** STDP на паре нейронов: 60 пар спайков, Δw в процентах от начального веса. */
export function stdpPairing(dtTarget: number) {
  const A_p = 0.01, A_m = 0.012, tau = 20, w0 = 0.5;
  const pre = { v: -65, u: -13 }, post = { v: -65, u: -13 };
  let w = w0, xPre = 0, yPost = 0; const dts: number[] = [];
  const dt = 0.1, period = 1000, base = 100;
  for (let k = 0; k < 60; k++) {
    let tPre = NaN, tPost = NaN;
    for (let st = 0; st < period / dt; st++) {
      const t = st * dt;
      // короткий импульс 0.5 мс вызывает ровно один спайк
      const Ipre = t >= base && t < base + 0.5 ? 150 : 0, Ipost = t >= base + dtTarget && t < base + dtTarget + 0.5 ? 150 : 0;
      xPre *= Math.exp(-dt / tau); yPost *= Math.exp(-dt / tau);
      if (izh(pre, 0.02, 0.2, -65, 8, Ipre, dt)) { xPre += 1; w -= A_m * w0 * yPost; if (isNaN(tPre)) tPre = t; }
      if (izh(post, 0.02, 0.2, -65, 8, Ipost, dt)) { yPost += 1; w += A_p * w0 * xPre; if (isNaN(tPost)) tPost = t; }
      w = Math.min(1, Math.max(0, w));
    }
    if (!isNaN(tPre) && !isNaN(tPost)) dts.push(tPost - tPre);
  }
  return { dw: ((w - w0) / w0) * 100, measured: dts.length ? mean(dts) : dtTarget };
}

export function runNet(p: NetP, seed: number, ms: number) { const s = netInit(seed); for (let i = 0; i < ms; i++) netStep(s, p); return s; }

const sch = new Sch(560, 190, 'Схема: внешний шумовой вход к возбуждающим (800) и тормозным (200) нейронам; E возбуждает всех, I тормозит всех')
  .box(10, 70, 110, 50, ['таламус', 'шумовой вход σ'], 'mut')
  .box(200, 20, 170, 56, ['800 возбуждающих', 'E, пирамидные'], 'exc')
  .box(200, 120, 170, 56, ['200 тормозных', 'I, интернейроны'], 'inh')
  .arrow([[120, 85], [198, 52]], 'ink').arrow([[120, 105], [198, 145]], 'ink')
  .arrow([[255, 78], [255, 118]], 'exc', { label: 'g_E', dx: -14, dy: 4 })
  .arrow([[315, 118], [315, 78]], 'inh', { label: 'g_I', dx: 16, dy: 4 })
  .arrow([[370, 34], [410, 34], [410, 62], [372, 62]], 'exc', { label: 'E → E', at: 0.5, dx: 22, dy: 4 })
  .arrow([[370, 134], [410, 134], [410, 162], [372, 162]], 'inh', { label: 'I → I', at: 0.5, dx: 22, dy: 4 })
  .text(480, 95, 'связи все со всеми,', { small: true }).text(480, 110, 'сила случайна', { small: true });

export const network: Model<NetS, NetP> = {
  id: 'network', hash: 'network', level: 'Сеть', title: 'Сеть возбуждения и торможения', short: 'Сеть E/I',
  question: 'Почему активность сети не затухает и не взрывается? Откуда берутся ритмы?',
  intro: [
    'Тысяча нейронов из предыдущей модели: 800 возбуждающих и 200 тормозных, как в коре (4 : 1). Каждый связан со всеми; возбуждающие подталкивают соседей к спайку, тормозные отталкивают. Снаружи приходит случайный ток — так моделируется вход из таламуса.',
    'Если возбуждение не уравновешено торможением, каждый спайк вызывает новые, и сеть «вспыхивает» вся сразу, как при эпилептическом приступе. Торможение срезает такие лавины и задаёт сети ритм: популяция разряжается волнами с частотой, которую видно в спектре.',
    'Рисунок слева — растр: каждая точка — спайк одного нейрона в момент времени. Вертикальные полосы — синхронные залпы.',
  ],
  equations: `<pre>Iᵢ(t) = σ·ξᵢ·Nᵢ(0,1) + g_E·Σ_{j∈E, спайк} Sᵢⱼ + g_I·Σ_{j∈I, спайк} Sᵢⱼ
ξ = 5 для E, 2 для I;  Sᵢⱼ = 0.5·U[0,1] от E,  −U[0,1] от I
E: a=0.02, b=0.2, c=−65+15r², d=8−6r²
I: a=0.02+0.08r, b=0.25−0.05r, c=−65, d=2   (r ~ U[0,1])</pre>
<p>Шаг 1 мс (v интегрируется двумя полушагами по 0.5 мс). Частота популяции — число спайков за 1 мс, делённое на число нейронов. Спектр — БПФ частоты E за последние 1024 мс с окном Ханна.</p>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — растр спайков за последние 1000 мс: нейроны 1–800 возбуждающие (синие), 801–1000 тормозные (красные). <b>B</b> — частота популяций, Гц на нейрон, усреднение 10 мс. <b>C</b> — спектр мощности частоты E за последние 1024 мс; отмечен пик в диапазоне 4–100 Гц.',
  explains: 'Модель показывает, что ритмы и устойчивая нерегулярная активность возникают из баланса возбуждения и торможения, без внешнего «водителя ритма».',
  limits: 'Связи все со всеми и без задержек; нет пространственной структуры, слоёв коры и синаптической динамики. Частота ритма зависит от этих упрощений и не должна сравниваться с ЭЭГ количественно.',
  refs: [
    'Izhikevich E. M. Simple model of spiking neurons // IEEE TNN. 2003. 14. P. 1569.',
    'Brunel N. Dynamics of sparsely connected networks of excitatory and inhibitory spiking neurons // J. Comput. Neurosci. 2000. 8. P. 183.',
    'Buzsáki G. Rhythms of the Brain. Oxford, 2006.',
    'Bi G., Poo M. Synaptic modifications in cultured hippocampal neurons // J. Neurosci. 1998. 18. P. 10464.',
  ],
  dt: 1, unit: 'мс', rate: 250,
  height: w => (w >= 760 ? 470 : 820),
  params: {
    gE: { kind: 'range', label: 'Усиление возбуждения g_E', min: 0, max: 3, step: 0.05, value: 1, unit: '×', digits: 2 },
    gI: { kind: 'range', label: 'Усиление торможения g_I', min: 0, max: 3, step: 0.05, value: 1, unit: '×', digits: 2 },
    sigma: { kind: 'range', label: 'Внешний вход σ', min: 0, max: 2, step: 0.05, value: 1, unit: '×', digits: 2 },
  },
  main: ['gE', 'gI', 'sigma'],
  init: (_p, seed) => netInit(seed),
  step: netStep,
  draw(c, s, _p, { w, h, k }) {
    const wide = w >= 760;
    const [L, R] = wide ? cols({ x: 0, y: 0, w, h }, [2, 1], 24) : rows({ x: 0, y: 0, w, h }, [2.2, 1], 18);
    const [bR, bF] = rows(L, [2.2, 1], 12), t0 = Math.max(0, s.t - RAST), t1 = t0 + RAST;
    const ax = new Axes(c, bR, [t0, t1], [N, 0], k, { title: 'A. Растр спайков', yLabel: '', yTicks: [0, 200, 400, 600, 800, 1000], noXAxis: true }).draw();
    const pxw = ax.in.w / RAST, pxh = Math.max(1, ax.in.h / N);
    let cnt = 0; for (let q = 0; q < s.spLen; q++) { if (s.spT[(s.spHead - 1 - q + CAP) % CAP] < t0) break; cnt++; }
    const skip = Math.max(1, Math.ceil(cnt / 40000));
    c.fillStyle = k.exc;
    for (let q = 0; q < cnt; q += skip) { const id = (s.spHead - 1 - q + CAP) % CAP, n = s.spN[id]; if (n >= NE) continue; c.fillRect(ax.in.x + (s.spT[id] - t0) * pxw, ax.Y(n), Math.max(1.2, pxw), Math.max(1.2, pxh)); }
    c.fillStyle = k.inh;
    for (let q = 0; q < cnt; q += skip) { const id = (s.spHead - 1 - q + CAP) % CAP, n = s.spN[id]; if (n < NE) continue; c.fillRect(ax.in.x + (s.spT[id] - t0) * pxw, ax.Y(n), Math.max(1.2, pxw), Math.max(1.2, pxh)); }
    text(c, 'E', ax.in.x + ax.in.w + 2, ax.Y(400), { size: 11, color: k.exc, weight: 600, base: 'middle' });
    text(c, 'I', ax.in.x + ax.in.w + 2, ax.Y(900), { size: 11, color: k.inh, weight: 600, base: 'middle' });
    // частоты
    const n = Math.min(RAST, s.rE.len), xs: number[] = [], fe: number[] = [], fi: number[] = [];
    for (let i = 0; i < n; i += 2) {
      let ce = 0, ci = 0, m = 0; for (let j = Math.max(0, i - 9); j <= i; j++) { ce += at(s.rE, s.rE.len - n + j); ci += at(s.rI, s.rI.len - n + j); m++; }
      xs.push(s.t - n + i); fe.push((ce / NE / m) * 1000); fi.push((ci / NI / m) * 1000);
    }
    const top = Math.max(40, Math.ceil(Math.max(...fe, ...fi, 1) / 20) * 20);
    const af = new Axes(c, bF, [t0, t1], [0, Math.min(1000, top)], k, { title: 'B. Частота популяций, Гц', xLabel: 'время, мс', xFmt: v => String(Math.round(v)) }).draw();
    af.line(xs, fi, k.inh, { width: 1.2 }); af.line(xs, fe, k.exc, { width: 1.4 });
    // спектр
    const fr: number[] = [], pw: number[] = [];
    for (let i = 0; i <= NFFT / 2; i++) { const f = (i * 1000) / NFFT; if (f > 100) break; fr.push(f); pw.push(s.spec[i]); }
    const pm = Math.max(1e-9, ...pw.slice(4));
    const asx = new Axes(c, R, [0, 100], [0, 1.05], k, { title: 'C. Спектр частоты E', xLabel: 'частота, Гц', yLabel: 'мощность, отн.', yTicks: [0, 0.5, 1], xTicks: [0, 20, 40, 60, 80, 100] }).draw();
    asx.line(fr, pw.map(v => v / pm), k.exc, { width: 1.4 });
    if (s.peak) asx.vline(s.peak, k.ink2, `пик ${s.peak.toFixed(0)} Гц`);
    if (s.t < 256) text(c, 'накапливаем 256 мс…', asx.in.x + 8, asx.in.y + asx.in.h / 2, { size: 12, color: k.ink2 });
  },
  status(s) {
    const e = popRate(s.rE, NE, 200), i = popRate(s.rI, NI, 200);
    const mode = e > 60 ? 'Сеть в режиме лавинной активности: возбуждение не сдерживается.' : e < 0.5 ? 'Сеть почти молчит.' : 'Сеть активна.';
    return `${mode} Частота E ${e.toFixed(1)} Гц, I ${i.toFixed(1)} Гц (последние 200 мс)${s.peak ? `; пик спектра ${s.peak.toFixed(0)} Гц` : ''}.`;
  },
  series: s => ({ 'частота E, Гц': s.rE.len ? back(s.rE, 0) / NE * 1000 : 0, 'частота I, Гц': s.rI.len ? back(s.rI, 0) / NI * 1000 : 0, 'пик спектра, Гц': s.peak }),
  experiments: [
    {
      id: 'balance', title: 'Баланс возбуждения и торможения', kind: 'compute',
      question: 'Что будет, если усиливать возбуждение — при нормальном торможении и без него?',
      hypothesis: 'Пока возбуждение уравновешено торможением, частота остаётся низкой. Без торможения сеть переходит в лавинный режим при меньшем усилении возбуждения.',
      procedure: ['Меняем g_E от 0 до 3 с шагом 0.25.', 'Для каждого значения — прогон 600 мс при g_I = 1 и при g_I = 0, по 3 зерна.', 'Измеряем среднюю частоту E за последние 400 мс (если сеть уже в лавинном режиме, прогон останавливается раньше).'],
      compute(progress) {
        const gs: number[] = []; for (let g = 0; g <= 3.001; g += 0.25) gs.push(+g.toFixed(2));
        const seeds = [1, 2, 3], out: { m: number[]; s: number[] }[] = [];
        let done = 0; const tot = gs.length * 2 * seeds.length;
        for (const gI of [1, 0]) {
          const m: number[] = [], sdv: number[] = [];
          for (const gE of gs) {
            const v = seeds.map(seed => { const s = netInit(seed); let r = 0; for (let i = 0; i < 600; i++) { netStep(s, { gE, gI, sigma: 1 }); if (i >= 150 && i % 50 === 0 && popRate(s.rE, NE, 50) > 200) break; } r = popRate(s.rE, NE, Math.min(400, s.t - 150)); progress(++done / tot); return r; });
            m.push(+mean(v).toFixed(2)); sdv.push(+sd(v).toFixed(2));
          }
          out.push({ m, s: sdv });
        }
        const jump = (a: number[]) => { const i = a.findIndex(v => v > 50); return i < 0 ? '> 3' : String(gs[i]); };
        return {
          kind: 'xy', xLabel: 'усиление возбуждения g_E', yLabel: 'частота E, Гц', x: gs,
          series: [{ name: 'g_I = 1', y: out[0].m, sd: out[0].s, color: 'exc' }, { name: 'g_I = 0', y: out[1].m, sd: out[1].s, color: 'inh' }],
          summary: `При g_E = 1 частота E ${out[0].m[4]} Гц с торможением и ${out[1].m[4]} Гц без него. Без торможения частота превышает 50 Гц уже при g_E = ${jump(out[1].m)} (с торможением — при g_E = ${jump(out[0].m)}).`,
        };
      },
    },
    {
      id: 'rhythm', title: 'Ритм сети', kind: 'live',
      question: 'Есть ли у сети собственный ритм и от чего он зависит?',
      hypothesis: 'Залпы возбуждения вызывают залпы торможения, которые на время гасят сеть: возникает ритм. Более сильное торможение меняет его частоту и чёткость.',
      procedure: ['Сброс, стандартные параметры, 2000 мс.', 'Отмечаем пик спектра.', 'Усиливаем торможение: g_I = 2, ещё 2000 мс.', 'Сравниваем пик спектра и частоту E.'],
      seed: 7, params: { gE: 1, gI: 1, sigma: 1 }, duration: 4000, span: '4 с модельного времени',
      script: [
        { at: 0, label: 'Стандартные параметры: накапливаем 2 с активности' },
        { at: 2000, label: 'Усиливаем торможение: g_I = 2', run: (s, p) => { s.note = [s.peak, popRate(s.rE, NE, 1000)]; p.gI = 2; } },
      ],
      result(s) {
        const [pk, rt] = s.note.length ? s.note : [0, 0];
        return `При g_I = 1: пик спектра ${pk.toFixed(0)} Гц, частота E ${rt.toFixed(1)} Гц. При g_I = 2: пик ${s.peak.toFixed(0)} Гц, частота E ${popRate(s.rE, NE, 1000).toFixed(1)} Гц.`;
      },
    },
    {
      id: 'stdp', title: 'Окно пластичности STDP', kind: 'compute',
      question: 'Как изменение связи зависит от того, какой нейрон сработал раньше?',
      hypothesis: 'Если пресинаптический спайк предшествует постсинаптическому, связь усиливается; если наоборот — ослабевает. Эффект спадает с ростом интервала.',
      procedure: ['Берём пару нейронов RS, начальный вес w = 0.5.', 'Короткими импульсами тока вызываем спайк «до» и «после» со сдвигом Δt от −50 до +50 мс.', '60 повторений с интервалом 1 с; правило: Δw = A₊e^(−Δt/τ) при Δt > 0, −A₋e^(Δt/τ) при Δt < 0.', 'Измеряем изменение веса, %.'],
      compute(progress) {
        const ts: number[] = []; for (let d = -50; d <= 50; d += 5) if (d) ts.push(d);
        const xs: number[] = [], ys: number[] = [];
        ts.forEach((d, i) => { const r = stdpPairing(d); xs.push(+r.measured.toFixed(1)); ys.push(+r.dw.toFixed(1)); progress((i + 1) / ts.length); });
        const imax = ys.indexOf(Math.max(...ys)), imin = ys.indexOf(Math.min(...ys));
        return {
          kind: 'xy', xLabel: 'Δt = t_пост − t_пре, мс', yLabel: 'изменение веса, %', x: xs, xRange: [-55, 55],
          series: [{ name: 'Δw', y: ys, color: 'ink' }], refLines: [{ x: 0, label: '' }, { y: 0, label: '' }],
          summary: `Наибольшее усиление +${ys[imax]}% при Δt ≈ ${xs[imax]} мс, наибольшее ослабление ${ys[imin]}% при Δt ≈ ${xs[imin]} мс; при |Δt| ≈ 50 мс изменение меньше ${Math.max(Math.abs(ys[0]), Math.abs(ys[ys.length - 1])).toFixed(0)}%.`,
        };
      },
    },
  ],
};
