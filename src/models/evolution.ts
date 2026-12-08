import type { Model, State } from '../core/types';
import { makeRng, rand, randInt, randn, next } from '../core/rng';
import { mean, sd } from '../core/math';
import { Axes, rows, cols, text, type Box } from '../core/plot';
import { Sch } from '../core/schematic';
import { agentInit, agentStep, BRAIN_DEFAULTS, type AgS, type AgP } from './agent';

/** М10. Эволюция параметров мозга агента. Шаг модели — 100 шагов жизни текущей особи. */
export const GENES: { key: 'threshold' | 'dopamine' | 'forget' | 'lr' | 'noise' | 'fatigue'; label: string; min: number; max: number }[] = [
  { key: 'threshold', label: 'порог зажигания θ', min: 0.02, max: 0.9 },
  { key: 'dopamine', label: 'тонус дофамина DA', min: -0.6, max: 0.6 },
  { key: 'forget', label: 'забывание карты f', min: 0, max: 0.05 },
  { key: 'lr', label: 'скорость обучения λ', min: 0.005, max: 0.5 },
  { key: 'noise', label: 'исследование ν', min: 0, max: 1.5 },
  { key: 'fatigue', label: 'утомление мысли φ', min: 0, max: 0.3 },
];
export const NG = GENES.length, POP = 24, CHUNK = 100;
export type EvP = { mut: number; life: number };
export interface EvS extends State {
  pop: Float32Array; fit: Float32Array; gen: number; idx: number; life: AgS; lifeT: number; genSeed: number;
  fitHist: Float32Array[]; geneHist: Float32Array[];   // по поколениям: приспособленность особей и их гены
}
export const decode = (g: Float32Array, o: number): AgP => {
  const p: any = { ...BRAIN_DEFAULTS };
  GENES.forEach((G, i) => (p[G.key] = G.min + (G.max - G.min) * g[o + i]));
  return p;
};
export function evInit(seed: number): EvS {
  const r = makeRng(seed), pop = new Float32Array(POP * NG);
  for (let i = 0; i < pop.length; i++) pop[i] = rand(r);
  const genSeed = next(r) % 100000;
  return { rng: r, t: 0, seed, pop, fit: new Float32Array(POP), gen: 0, idx: 0, life: agentInit(genSeed), lifeT: 0, genSeed, fitHist: [], geneHist: [] };
}
function nextGen(s: EvS, p: EvP) {
  const f = s.fit, old = s.pop.slice();
  s.fitHist.push(f.slice()); s.geneHist.push(old);
  const order = Array.from({ length: POP }, (_, i) => i).sort((a, b) => f[b] - f[a]);
  const pick = () => { let b = randInt(s.rng, POP); for (let q = 0; q < 2; q++) { const c = randInt(s.rng, POP); if (f[c] > f[b]) b = c; } return b; };
  for (let i = 0; i < POP; i++) {
    if (i < 2) { for (let g = 0; g < NG; g++) s.pop[i * NG + g] = old[order[i] * NG + g]; continue; }
    const a = pick(), b = pick();
    for (let g = 0; g < NG; g++) { let v = rand(s.rng) < 0.5 ? old[a * NG + g] : old[b * NG + g]; if (rand(s.rng) < 0.5) v += randn(s.rng) * p.mut; s.pop[i * NG + g] = Math.min(1, Math.max(0, v)); }
  }
  s.gen++; s.idx = 0; s.fit.fill(0); s.genSeed = next(s.rng) % 100000;
}
/** Прожить CHUNK шагов жизни текущей особи. */
export function evStep(s: EvS, p: EvP) {
  const ap = decode(s.pop, s.idx * NG);
  for (let q = 0; q < CHUNK; q++) {
    agentStep(s.life, ap); s.lifeT++;
    if (s.lifeT >= p.life) {
      s.fit[s.idx] = s.life.world.eaten; s.idx++;
      if (s.idx >= POP) nextGen(s, p);
      s.life = agentInit(s.genSeed); s.lifeT = 0; break;
    }
  }
  s.t++;
}
export function runGenerations(seed: number, p: EvP, gens: number, progress?: (f: number) => void) {
  const s = evInit(seed);
  while (s.gen < gens) { evStep(s, p); progress?.(s.gen / gens); }
  return s;
}
export const genMean = (s: EvS, g: number) => mean(s.fitHist[g]);

function lay(w: number, h: number) {
  const wide = w >= 760, [A, rest] = rows({ x: 0, y: 0, w, h }, [wide ? 1.2 : 1, wide ? 1.4 : 2.6], 26);
  const out: Box[] = [];
  if (wide) { const [r1, r2] = rows(rest, [1, 1], 18); out.push(...cols(r1, [1, 1, 1], 26), ...cols(r2, [1, 1, 1], 26)); }
  else { for (const r of rows(rest, [1, 1, 1], 16)) out.push(...cols(r, [1, 1], 20)); }
  return { A, G: out };
}

const sch = new Sch(560, 170, 'Схема цикла эволюции: популяция геномов, жизнь каждого агента в мире, приспособленность, отбор, скрещивание и мутация')
  .box(10, 60, 120, 50, ['популяция', '24 генома'], 'ink').box(170, 60, 120, 50, ['жизнь агента', '800 шагов'], 'exc')
  .box(330, 60, 100, 50, ['еда =', 'приспособл.'], 'rew').box(460, 60, 90, 50, ['отбор', 'турнир 3'], 'ink')
  .arrow([[130, 85], [168, 85]], 'ink').arrow([[290, 85], [328, 85]], 'ink').arrow([[430, 85], [458, 85]], 'ink')
  .arrow([[505, 110], [505, 150], [70, 150], [70, 112]], 'ink', { label: 'скрещивание и мутация N(0, σ)', at: 0.5, dy: -6, dash: true })
  .text(280, 30, 'геном: θ, DA, f, λ, ν, φ', { small: true });

export const evolution: Model<EvS, EvP> = {
  id: 'evolution', hash: 'evolution', level: 'Поведение', title: 'Эволюция настроек мозга', short: 'Эволюция',
  question: 'Какие настройки мозга отбирает среда?',
  intro: [
    'Агенты из предыдущей модели отличаются шестью параметрами мозга: порогом зажигания мысли, тонусом дофамина, забыванием карты мест, скоростью обучения, склонностью к исследованию и утомлением мысли. Эти числа — их геном.',
    'Каждое поколение из 24 агентов живёт по 800 шагов в одном и том же мире; приспособленность — сколько еды съедено. Два лучших переходят в следующее поколение без изменений, остальные — потомки победителей небольших турниров, с перемешанными генами и случайными мутациями.',
    'Так видно, какие значения параметров выгодны в этой среде, без того чтобы их подбирал человек. Панели B показывают, как распределение каждого гена сужается вокруг выгодных значений.',
  ],
  equations: `<pre>геном g ∈ [0,1]⁶; параметр = min + (max − min)·g
приспособленность = съеденная еда за 800 шагов (мир один на поколение)
отбор: турнир из 3; элита — 2 лучших без изменений
потомок: равномерное скрещивание; каждый ген с вероятностью 0.5 += N(0, σ), обрезка в [0,1]</pre>
<table><tr><th>Ген</th><th>Диапазон</th></tr>${GENES.map(g => `<tr><td>${g.label}</td><td>${g.min} … ${g.max}</td></tr>`).join('')}</table>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — приспособленность по поколениям: средняя по популяции (линия, полоса — ± ст. откл.) и лучшая особь (пунктир). <b>B</b> — значения каждого гена у всех особей поколения (точки) в единицах параметра; линия — среднее по поколению.',
  explains: 'Модель показывает, как отбор по поведению настраивает параметры механизмов мозга, и какие из них для данной среды важны (их распределение сужается), а какие нет.',
  limits: 'Эволюционирует 6 чисел при фиксированной архитектуре; среда одна и не меняется; нет развития и обучения между поколениями (эффект Болдуина не проявляется).',
  refs: [
    'Hinton G. E., Nowlan S. J. How learning can guide evolution // Complex Systems. 1987. 1. P. 495.',
    'Niv Y., Joel D., Meilijson I., Ruppin E. Evolution of reinforcement learning in uncertain environments // Adaptive Behavior. 2002. 10. P. 5.',
    'Eiben A. E., Smith J. E. Introduction to Evolutionary Computing. 2nd ed. Springer, 2015.',
  ],
  dt: CHUNK, unit: 'шаг жизни', rate: 120,
  height: w => (w >= 760 ? 620 : 980),
  params: {
    mut: { kind: 'range', label: 'Сила мутации σ', min: 0, max: 0.3, step: 0.01, value: 0.1, digits: 2, note: 'Действует со следующего поколения' },
    life: { kind: 'range', label: 'Длина жизни', min: 200, max: 2000, step: 100, value: 800, unit: 'шагов', note: 'Действует со следующей особи' },
  },
  main: ['mut', 'life'],
  init: (_p, seed) => evInit(seed),
  step: evStep,
  draw(c, s, _p, { w, h, k }) {
    const L = lay(w, h), n = s.fitHist.length, gx = Array.from({ length: n }, (_, i) => i + 1);
    const m = s.fitHist.map(f => mean(f)), d = s.fitHist.map(f => sd(f)), b = s.fitHist.map(f => Math.max(...f));
    const ax = new Axes(c, L.A, [0, Math.max(10, n + 1)], [0, Math.max(20, Math.ceil((Math.max(0, ...b) + 2) / 10) * 10)], k, { title: `A. Приспособленность (поколение ${s.gen + 1}, особь ${s.idx + 1} из ${POP})`, xLabel: 'поколение', yLabel: 'еда за жизнь', right: 64 }).draw();
    if (n) { ax.band(gx, m.map((v, i) => v - d[i]), m.map((v, i) => v + d[i]), k.exc); ax.line(gx, m, k.exc, { width: 1.8 }); ax.dots(gx, m, k.exc, 2.4); ax.line(gx, b, k.rew, { width: 1.3, dash: [5, 4] }); ax.endLabel(m[n - 1], 'средняя', k.exc); if (Math.abs(ax.Y(b[n - 1]) - ax.Y(m[n - 1])) > 12) ax.endLabel(b[n - 1], 'лучшая', k.rew); }
    else text(c, 'Первое поколение ещё живёт…', ax.in.x + 10, ax.in.y + 30, { size: 12, color: k.ink2 });
    GENES.forEach((G, g) => {
      const a = new Axes(c, L.G[g], [0, Math.max(10, n + 1)], [G.min, G.max], k, { title: G.label, xTicks: n > 0 ? undefined : false, left: 42 }).draw();
      c.fillStyle = k.ink2; c.globalAlpha = 0.45;
      s.geneHist.forEach((pop, gi) => { for (let i = 0; i < POP; i++) { const v = G.min + (G.max - G.min) * pop[i * NG + g]; c.beginPath(); c.arc(a.X(gi + 1) + ((i % 5) - 2) * 1.2, a.Y(v), 1.6, 0, 7); c.fill(); } });
      c.globalAlpha = 1;
      const mv = s.geneHist.map(pop => { let q = 0; for (let i = 0; i < POP; i++) q += pop[i * NG + g]; return G.min + ((G.max - G.min) * q) / POP; });
      a.line(gx, mv, k.ink, { width: 1.5 });
    });
  },
  status(s) {
    const n = s.fitHist.length;
    return `Поколение ${s.gen + 1}, живёт особь ${s.idx + 1} из ${POP} (шаг ${s.lifeT}).${n ? ` Прошлое поколение: средняя еда ${mean(s.fitHist[n - 1]).toFixed(1)}, лучшая ${Math.max(...s.fitHist[n - 1])}.` : ''}`;
  },
  series: s => { const n = s.fitHist.length; return { 'поколение': s.gen, 'средняя приспособленность прошлого поколения': n ? mean(s.fitHist[n - 1]) : NaN }; },
  experiments: [
    {
      id: 'evolve', title: 'Отбор', kind: 'live',
      question: 'Растёт ли приспособленность популяции от поколения к поколению?',
      hypothesis: 'Да: случайные стартовые геномы плохи; за 15 поколений средняя добыча должна вырасти в несколько раз.',
      procedure: ['Сброс: 24 случайных генома.', '15 поколений по 800 шагов жизни.', 'Сравниваем среднюю приспособленность первых и последних трёх поколений.'],
      seed: 1, params: { mut: 0.1, life: 800 }, duration: (15 * POP * 800) / CHUNK, span: '15 поколений',
      script: [{ at: 0, label: '15 поколений эволюции (ускорьте воспроизведение при желании)' }],
      result(s) {
        const n = s.fitHist.length; if (n < 6) return 'Недостаточно поколений.';
        const a = mean([0, 1, 2].map(g => genMean(s, g))), b = mean([n - 3, n - 2, n - 1].map(g => genMean(s, g)));
        return `Средняя еда за жизнь: поколения 1–3 — ${a.toFixed(1)}, поколения ${n - 2}–${n} — ${b.toFixed(1)} (рост в ${(b / Math.max(0.1, a)).toFixed(1)} раза).`;
      },
    },
    {
      id: 'genes', title: 'Какие настройки отбираются', kind: 'compute',
      question: 'Какие значения параметров мозга выгодны в этой среде?',
      hypothesis: 'Отбор сдвигает выгодные гены от середины диапазона, а у безразличных генов среднее остаётся случайным. Ожидаем рост тонуса дофамина (готовность действовать) и малое забывание карты (еда остаётся на месте).',
      procedure: ['3 независимые эволюции по 15 поколений (σ = 0.1, жизнь 800 шагов).', 'Для каждого гена — среднее положение в его диапазоне в 1-м и 15-м поколениях (0 — минимум, 1 — максимум).', 'Сравниваем сдвиг с разбросом между эволюциями.'],
      compute(progress) {
        const runs = [1, 2, 3].map((seed, j) => runGenerations(seed, { mut: 0.1, life: 800 }, 15, f => progress((j + f) / 3)));
        const pos = (r: EvS, gen: number, g: number) => { let q = 0; for (let i = 0; i < POP; i++) q += r.geneHist[gen][i * NG + g]; return q / POP; };
        const first = GENES.map((_, g) => runs.map(r => pos(r, 0, g))), last = GENES.map((_, g) => runs.map(r => pos(r, 14, g)));
        const m = (a: number[]) => +mean(a).toFixed(3), e = (a: number[]) => +sd(a).toFixed(3);
        const shift = GENES.map((G, g) => ({ G, d: mean(last[g]) - mean(first[g]), s: sd(last[g]) })).filter(x => Math.abs(x.d) > 0.15 && Math.abs(x.d) > x.s);
        return {
          kind: 'bars', xLabel: '', yLabel: 'положение в диапазоне гена', categories: GENES.map(G => G.label.split(' ').slice(0, -1).join(' ')), yRange: [0, 1.05],
          series: [{ name: 'поколение 1', y: first.map(m), sd: first.map(e), color: 'ink2' }, { name: 'поколение 15', y: last.map(m), sd: last.map(e), color: 'exc' }],
          summary: shift.length ? `Устойчиво сдвинулись (больше разброса между эволюциями): ${shift.map(x => `${x.G.label} ${x.d > 0 ? 'вверх' : 'вниз'} на ${Math.abs(x.d).toFixed(2)}`).join('; ')}. Остальные гены отбор почти не направляет.` : 'Ни один ген не сдвинулся устойчиво.',
        };
      },
    },
  ],
};
