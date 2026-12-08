import type { Model, State } from '../core/types';
import { makeRng, rand, randn } from '../core/rng';
import { mean, sd } from '../core/math';
import { Axes, rows, cols, text, type Box } from '../core/plot';
import { Sch } from '../core/schematic';

/** М6. Выбор действия: пути Go/NoGo базальных ганглиев, дофамин как ошибка прогноза награды. */
export const ACT = ['A', 'B', 'C'];
const HMAX = 1200, SHOW = 300;
export type ChP = { da: number; noise: number; lr: number };
export interface ChS extends State {
  go: Float32Array; nogo: Float32Array; P: Float32Array; V: number; net: Float32Array;
  ch: Int8Array; rw: Int8Array; dl: Float32Array; bestOf: Int8Array; n: number;   // история попыток
  reversals: number[];
}
export function chInit(seed: number): ChS {
  return { rng: makeRng(seed), t: 0, seed, go: new Float32Array([0.5, 0.5, 0.5]), nogo: new Float32Array([0.5, 0.5, 0.5]), P: new Float32Array([0.2, 0.5, 0.8]), V: 0.5, net: new Float32Array(3), ch: new Int8Array(HMAX), rw: new Int8Array(HMAX), dl: new Float32Array(HMAX), bestOf: new Int8Array(HMAX), n: 0, reversals: [] };
}
const bestArm = (s: ChS) => { let b = 0; for (let k = 1; k < 3; k++) if (s.P[k] > s.P[b]) b = k; return b; };
export function chStep(s: ChS, p: ChP) {
  const r = s.rng; let a = -1, bv = 0.02;
  for (let k = 0; k < 3; k++) { s.net[k] = (1 + p.da) * s.go[k] - (1 - p.da) * s.nogo[k] + p.noise * randn(r); if (s.net[k] > bv) { bv = s.net[k]; a = k; } }
  const rew = a >= 0 && rand(r) < s.P[a] ? 1 : 0, d = rew - s.V;
  s.V += 0.1 * d;
  if (a >= 0) {
    const q = p.lr * Math.abs(d);
    if (d > 0) { s.go[a] += q * (1 - s.go[a]); s.nogo[a] -= q * s.nogo[a]; }
    else { s.nogo[a] += q * (1 - s.nogo[a]); s.go[a] -= q * s.go[a]; }
  }
  const i = s.n % HMAX; s.ch[i] = a; s.rw[i] = rew; s.dl[i] = d; s.bestOf[i] = bestArm(s); s.n++; s.t++;
}
export function reverse(s: ChS) { const b = bestArm(s); let w = 0; for (let k = 1; k < 3; k++) if (s.P[k] < s.P[w]) w = k; const t = s.P[b]; s.P[b] = s.P[w]; s.P[w] = t; s.reversals.push(s.n); }
/** Доля выбора лучшего действия в попытках [from, to). */
export function bestFrac(s: ChS, from: number, to: number) { let c = 0, n = 0; for (let t = Math.max(0, from, s.n - HMAX); t < Math.min(to, s.n); t++) { n++; if (s.ch[t % HMAX] === s.bestOf[t % HMAX]) c++; } return n ? c / n : 0; }
export function frac(s: ChS, from: number, to: number, f: (i: number) => boolean) { let c = 0, n = 0; for (let t = Math.max(0, from, s.n - HMAX); t < Math.min(to, s.n); t++) { n++; if (f(t % HMAX)) c++; } return n ? c / n : 0; }

function lay(w: number, h: number) {
  const wide = w >= 760;
  if (wide) { const [A, R] = cols({ x: 0, y: 0, w, h }, [0.8, 2], 28); const [B, C, D] = rows(R, [1, 0.9, 1], 14); return { A, B, C, D }; }
  const [A, B, C, D] = rows({ x: 0, y: 0, w, h }, [1.1, 0.9, 0.8, 0.9], 14); return { A, B, C, D };
}
function gates(c: CanvasRenderingContext2D, b: Box, s: ChS, p: ChP, k: any) {
  text(c, 'A. Ворота действий', b.x, b.y + 12, { size: 12, weight: 600, color: k.ink });
  const last = s.n ? s.ch[(s.n - 1) % HMAX] : -2, rh = (b.h - 30) / 3, bw = b.w - 60;
  for (let a = 0; a < 3; a++) {
    const y = b.y + 26 + a * rh;
    text(c, ACT[a], b.x, y + 18, { size: 15, weight: 600, color: last === a ? k.ink : k.ink2 });
    if (last === a) { c.fillStyle = k.ink; c.fillRect(b.x + 16, y + 6, 3, 30); }
    const bar = (yy: number, v: number, col: string, lab: string) => {
      c.fillStyle = k.wash; c.fillRect(b.x + 60, yy, bw, 9); c.fillStyle = col; c.fillRect(b.x + 60, yy, bw * v, 9);
      text(c, lab, b.x + 24, yy + 8, { size: 10.5, color: k.ink2 }); text(c, v.toFixed(2), b.x + 60 + bw, yy + 8, { size: 10, color: k.ink2, mono: true, align: 'right' });
    };
    bar(y + 4, s.go[a], k.exc, 'Go'); bar(y + 18, s.nogo[a], k.inh, 'NoGo');
    const net = (1 + p.da) * s.go[a] - (1 - p.da) * s.nogo[a];
    text(c, `итог ${net >= 0 ? '+' : '−'}${Math.abs(net).toFixed(2)} · награда с p = ${s.P[a].toFixed(1)}`, b.x + 24, y + 42, { size: 10.5, color: k.ink2 });
  }
  if (last === -1) text(c, 'последняя попытка: ворота закрыты', b.x, b.y + b.h, { size: 11, color: k.inh });
}

const sch = new Sch(560, 200, 'Схема: кора предлагает действия; путь Go стриатума растормаживает действие, путь NoGo тормозит; дофамин как ошибка прогноза усиливает Go при удаче и NoGo при неудаче')
  .box(10, 75, 100, 50, ['кора', 'варианты A B C'], 'ink')
  .box(170, 20, 130, 46, ['стриатум Go', '(D1)'], 'exc').box(170, 134, 130, 46, ['стриатум NoGo', '(D2)'], 'inh')
  .box(360, 75, 90, 50, ['выход', 'ганглиев'], 'ink').box(484, 75, 72, 50, 'действие', 'ink')
  .arrow([[110, 90], [168, 45]], 'exc').arrow([[110, 110], [168, 155]], 'exc')
  .arrow([[300, 43], [358, 88]], 'exc', { label: 'за', dy: -4 }).arrow([[300, 157], [358, 112]], 'inh', { label: 'против', dy: 20, dx: 14 })
  .arrow([[450, 100], [482, 100]], 'ink')
  .box(170, 80, 130, 40, ['дофамин δ = r − V'], 'rew')
  .arrow([[235, 80], [235, 68]], 'rew').arrow([[235, 120], [235, 132]], 'rew', { head: 'bar' })
  .arrow([[520, 125], [520, 190], [300, 190], [300, 122]], 'rew', { label: 'награда r', at: 0.4, dy: -5, dash: true });

export const choice: Model<ChS, ChP> = {
  id: 'choice', hash: 'choice', level: 'Система', title: 'Выбор действия и дофамин', short: 'Выбор действия',
  question: 'Как выбирается действие и как оно закрепляется опытом?',
  intro: [
    'Модель решает простую задачу: есть три кнопки, каждая приносит награду с неизвестной вероятностью (20%, 50%, 80%). Нужно на опыте найти лучшую и перейти на другую, если правила поменяются.',
    'Базальные ганглии по умолчанию тормозят все действия. Для каждого варианта есть два пути: Go (за действие) и NoGo (против). Действие выполняется, если разница Go − NoGo больше порога и больше, чем у других вариантов. Если ни одно не проходит, модель ничего не делает.',
    'После каждой попытки дофаминовые нейроны сообщают ошибку прогноза: δ = полученная награда − ожидание V. Положительная δ усиливает Go выбранного действия, отрицательная — NoGo. Постоянный уровень (тонус) дофамина смещает баланс: при низком тонусе преобладает NoGo, и действия не запускаются.',
  ],
  equations: `<pre>net_k = (1 + DA)·Go_k − (1 − DA)·NoGo_k + ν·N(0,1)
действие = argmax_k net_k, если max net > 0.02, иначе бездействие
δ = r − V;   V ← V + 0.1·δ
δ > 0:  Go_a += λδ(1 − Go_a),   NoGo_a −= λδ·NoGo_a
δ < 0:  NoGo_a += λ|δ|(1 − NoGo_a),   Go_a −= λ|δ|·Go_a</pre>
<p>V — ожидание награды в задаче (один «критик»). Бездействие даёт r = 0 и тоже обновляет V.</p>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — веса Go (синие) и NoGo (красные) каждого действия, их итог при текущем тонусе дофамина и истинная вероятность награды. <b>B</b> — выбор в каждой попытке: залитая точка — награда, пустая — нет; красные штрихи внизу — бездействие. <b>C</b> — дофаминовый сигнал δ: оранжевый — лучше ожидания, красный — хуже. <b>D</b> — доля выбора лучшего действия, скользящее среднее по 20 попыткам. Вертикальные линии — обращение правил.',
  explains: 'Модель показывает, как ошибка прогноза награды обучает выбору, и почему уровень дофамина влияет на готовность действовать.',
  limits: 'Задача без состояний и без задержки награды; ганглии сведены к двум числам на действие. Реальные пути D1/D2 взаимодействуют сложнее, а дофамин несёт и другие сигналы.',
  refs: [
    'Schultz W., Dayan P., Montague P. R. A neural substrate of prediction and reward // Science. 1997. 275. P. 1593.',
    'Frank M. J. Dynamic dopamine modulation in the basal ganglia // J. Cogn. Neurosci. 2005. 17. P. 51.',
    'Collins A. G. E., Frank M. J. Opponent actor learning (OpAL) // Psychol. Rev. 2014. 121. P. 337.',
    'Sutton R. S., Barto A. G. Reinforcement Learning: An Introduction. 2nd ed. MIT Press, 2018. Гл. 2.',
  ],
  dt: 1, unit: 'попытка', rate: 10,
  height: w => (w >= 760 ? 470 : 860),
  params: {
    da: { kind: 'range', label: 'Тонус дофамина DA', min: -0.7, max: 0.7, step: 0.05, value: 0, digits: 2 },
    noise: { kind: 'range', label: 'Исследование ν', min: 0, max: 0.6, step: 0.02, value: 0.2, digits: 2 },
    lr: { kind: 'range', label: 'Скорость обучения λ', min: 0, max: 0.5, step: 0.01, value: 0.15, digits: 2 },
  },
  main: ['da', 'noise', 'lr'],
  init: (_p, seed) => chInit(seed),
  step: chStep,
  actions: [{ id: 'reverse', label: 'Обратить правила', run: s => reverse(s) }],
  draw(c, s, p, { w, h, k }) {
    const L = lay(w, h); gates(c, L.A, s, p, k);
    const t1 = Math.max(SHOW, s.n), t0 = t1 - SHOW, xr: [number, number] = [t0, t1];
    const idx: number[] = []; for (let t = Math.max(t0, s.n - HMAX); t < s.n; t++) idx.push(t);
    const aB = new Axes(c, L.B, xr, [3.6, -0.6], k, { title: 'B. Выбор и награда', noXAxis: true, yTicks: false, left: 26 }).draw();
    ACT.forEach((nm, a) => text(c, nm, aB.in.x - 16, aB.Y(a) + 4, { size: 11, color: k.ink2, weight: 600 }));
    for (const t of idx) {
      const i = t % HMAX, a = s.ch[i], X = aB.X(t);
      if (a < 0) { c.fillStyle = k.inh; c.fillRect(X - 0.5, aB.Y(3.3), 1.5, 8); continue; }
      c.beginPath(); c.arc(X, aB.Y(a), 2.6, 0, 7); c.strokeStyle = k.cat[a]; c.fillStyle = k.cat[a]; c.lineWidth = 1;
      if (s.rw[i]) c.fill(); else c.stroke();
    }
    const aC = new Axes(c, L.C, xr, [-1, 1], k, { title: 'C. Дофамин δ', noXAxis: true, yTicks: [-1, 0, 1] }).draw();
    const bw = Math.max(1, aC.in.w / SHOW - 0.5);
    for (const t of idx) { const d = s.dl[t % HMAX], X = aC.X(t), y0 = aC.Y(0), y1 = aC.Y(d); c.fillStyle = d >= 0 ? k.rew : k.inh; c.fillRect(X - bw / 2, Math.min(y0, y1), bw, Math.abs(y1 - y0)); }
    const aD = new Axes(c, L.D, xr, [0, 1], k, { title: 'D. Доля выбора лучшего действия', xLabel: 'попытка', yTicks: [0, 0.5, 1] }).draw();
    aD.hline(1 / 3, k.ink2, 'случайно');
    const xs: number[] = [], ys: number[] = [];
    for (const t of idx) if (t >= 19) { xs.push(t); ys.push(bestFrac(s, t - 19, t + 1)); }
    aD.line(xs, ys, k.ink, { width: 1.6 });
    for (const rv of s.reversals) if (rv >= t0) for (const ax of [aB, aC, aD]) ax.vline(rv, k.ink2, ax === aB ? 'обращение' : undefined);
  },
  status(s) {
    if (!s.n) return 'Модель ещё не делала попыток. Нажмите «Пуск».';
    const i = (s.n - 1) % HMAX, a = s.ch[i], d = s.dl[i];
    const what = a < 0 ? 'ничего не сделала (ворота закрыты)' : `выбрала ${ACT[a]} и ${s.rw[i] ? 'получила награду' : 'не получила награду'}`;
    return `Попытка ${s.n}: модель ${what}; дофамин δ = ${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}. Лучшее действие выбрано в ${(bestFrac(s, s.n - 20, s.n) * 100).toFixed(0)}% последних 20 попыток.`;
  },
  series: s => { const i = (s.n - 1 + HMAX) % HMAX; return { 'действие (−1 = нет)': s.n ? s.ch[i] : -1, 'награда': s.n ? s.rw[i] : 0, 'дофамин δ': s.n ? s.dl[i] : 0, 'ожидание V': s.V }; },
  experiments: [
    {
      id: 'reversal', title: 'Обучение и обращение правил', kind: 'live',
      question: 'Найдёт ли модель лучшее действие и переучится ли, когда правила поменяются?',
      hypothesis: 'Да. Сразу после обращения ожидание не оправдывается: пойдёт серия отрицательных δ, NoGo прежнего фаворита вырастет, и модель перейдёт на новое лучшее действие.',
      procedure: ['Сброс, стандартные параметры.', '150 попыток обучения.', 'Меняем местами лучшее (80%) и худшее (20%) действие.', 'Ещё 150 попыток. Сравниваем долю выбора лучшего действия в попытках 100–150 и 250–300.'],
      seed: 4, params: { da: 0, noise: 0.2, lr: 0.15 }, duration: 300, span: '300 попыток',
      script: [{ at: 0, label: 'Обучение: 150 попыток' }, { at: 150, label: 'Правила обращены: лучшее действие стало худшим', run: s => reverse(s) }],
      result(s) {
        const pre = bestFrac(s, 100, 150), post = bestFrac(s, 250, 300);
        let rec = -1; for (let t = 150; t + 20 <= s.n; t++) if (bestFrac(s, t, t + 20) >= 0.6) { rec = t + 20 - 150; break; }
        const neg = frac(s, 150, 170, i => s.dl[i] < 0);
        return `Лучшее действие выбрано: в попытках 100–150 — ${(pre * 100).toFixed(0)}%, в 250–300 — ${(post * 100).toFixed(0)}%. После обращения ${(neg * 100).toFixed(0)}% из первых 20 сигналов δ отрицательны; уровень 60% восстановлен через ${rec < 0 ? '> 150' : rec} попыток.`;
      },
    },
    {
      id: 'tone', title: 'Тонус дофамина', kind: 'compute',
      question: 'Как постоянный уровень дофамина влияет на выбор?',
      hypothesis: 'При низком тонусе NoGo преобладает, и действия перестают запускаться (аналог акинезии при болезни Паркинсона). При высоком модель действует в каждой попытке; как это скажется на доле наград — проверяем.',
      procedure: ['Тонус DA от −0.7 до 0.7 с шагом 0.1.', '400 попыток, 5 зёрен.', 'Измеряем долю попыток без действия и долю наград за последние 200 попыток.'],
      compute(progress) {
        const ds: number[] = []; for (let v = -0.7; v <= 0.7001; v += 0.1) ds.push(+v.toFixed(1));
        const nm: number[] = [], ns: number[] = [], rm: number[] = [], rs: number[] = [];
        ds.forEach((da, i) => {
          const none: number[] = [], rew: number[] = [];
          for (let seed = 1; seed <= 5; seed++) { const s = chInit(seed); for (let t = 0; t < 400; t++) chStep(s, { da, noise: 0.2, lr: 0.15 }); none.push(frac(s, 0, 400, q => s.ch[q] < 0)); rew.push(frac(s, 200, 400, q => s.rw[q] === 1)); }
          nm.push(+mean(none).toFixed(3)); ns.push(+sd(none).toFixed(3)); rm.push(+mean(rew).toFixed(3)); rs.push(+sd(rew).toFixed(3)); progress((i + 1) / ds.length);
        });
        const im = rm.indexOf(Math.max(...rm));
        return {
          kind: 'xy', xLabel: 'тонус дофамина DA', yLabel: 'доля попыток', x: ds, yRange: [0, 1],
          series: [{ name: 'без действия', y: nm, sd: ns, color: 'inh' }, { name: 'награда', y: rm, sd: rs, color: 'rew' }],
          summary: `При DA = −0.7 модель бездействует в ${(nm[0] * 100).toFixed(0)}% попыток, при DA = 0 — в ${(nm[7] * 100).toFixed(0)}%. Доля наград наибольшая (${(rm[im] * 100).toFixed(0)}%) при DA = ${ds[im]}, при DA = 0.7 — ${(rm[rm.length - 1] * 100).toFixed(0)}%.`,
        };
      },
    },
  ],
};
