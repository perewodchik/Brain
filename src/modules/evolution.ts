import type { BrainModule, ModuleState } from '../core/types';
import { makeRng, rand, randInt, randn, next } from '../core/rng';
import { agent, agentInit, agentStep, type AgS } from './agent';
import { defaults } from '../core/types';
import { rrect, label } from '../core/draw';

/** Эволюция мозгов: геном — параметры архитектуры агента, приспособленность — съеденная еда. */
export const GENES: { key: 'threshold' | 'dopamine' | 'forget' | 'lr' | 'noise' | 'fatigue'; label: string; min: number; max: number }[] = [
  { key: 'threshold', label: 'порог зажигания', min: 0.02, max: 0.9 },
  { key: 'dopamine', label: 'тонус дофамина', min: -0.6, max: 0.6 },
  { key: 'forget', label: 'забывание мест', min: 0, max: 0.05 },
  { key: 'lr', label: 'скорость обучения', min: 0.005, max: 0.5 },
  { key: 'noise', label: 'исследование', min: 0, max: 1.5 },
  { key: 'fatigue', label: 'утомление мысли', min: 0, max: 0.3 },
];
const NG = GENES.length;
export interface ES extends ModuleState {
  pop: Float32Array;         // pop[i*NG+g] в [0,1]
  fit: Float32Array; gen: number; idx: number; life: AgS | null; lifeT: number; genSeed: number;
  meanHist: number[]; bestHist: number[]; geneHist: number[][]; best: Float32Array; bestFit: number;
}
type EP = { size: number; life: number; mut: number; budget: number; regrow: number };

export const decode = (g: Float32Array, o: number) => {
  const p: any = { ...defaults(agent.params) };
  GENES.forEach((G, i) => { p[G.key] = G.min + (G.max - G.min) * g[o + i]; });
  return p;
};
function startLife(s: EP_S, p: EP) { s.life = agentInit({} as any, s.genSeed); s.lifeT = 0; void p; }
type EP_S = ES;

function nextGen(s: ES, p: EP) {
  const n = p.size, f = s.fit, old = s.pop.slice(0, n * NG);
  let sum = 0, bi = 0; for (let i = 0; i < n; i++) { sum += f[i]; if (f[i] > f[bi]) bi = i; }
  s.meanHist.push(sum / n); s.bestHist.push(f[bi]);
  s.geneHist.push(GENES.map((_, g) => { let m = 0; for (let i = 0; i < n; i++) m += old[i * NG + g]; return m / n; }));
  if (f[bi] >= s.bestFit) { s.bestFit = f[bi]; s.best = old.slice(bi * NG, bi * NG + NG); }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => f[b] - f[a]);
  const pick = () => { let b = randInt(s.rng, n); for (let k = 0; k < 2; k++) { const c = randInt(s.rng, n); if (f[c] > f[b]) b = c; } return b; };
  for (let i = 0; i < n; i++) {
    if (i < 2) { for (let g = 0; g < NG; g++) s.pop[i * NG + g] = old[order[i] * NG + g]; continue; }
    const a = pick(), b = pick();
    for (let g = 0; g < NG; g++) { let v = rand(s.rng) < 0.5 ? old[a * NG + g] : old[b * NG + g]; if (rand(s.rng) < 0.5) v += randn(s.rng) * p.mut; s.pop[i * NG + g] = Math.min(1, Math.max(0, v)); }
  }
  s.gen++; s.idx = 0; s.fit.fill(0); s.genSeed = next(s.rng) % 100000; startLife(s, p);
}

/** Прожить кусок жизни текущей особи. Возвращает true, если поколение закончилось. */
export function evoStep(s: ES, p: EP, steps: number) {
  if (!s.life) startLife(s, p);
  const ap = { ...decode(s.pop, s.idx * NG), regrow: p.regrow };
  for (let k = 0; k < steps; k++) {
    agentStep(s.life!, ap); s.lifeT++;
    if (s.lifeT >= p.life) {
      s.fit[s.idx] = s.life!.world.eaten; s.idx++;
      if (s.idx >= p.size) { nextGen(s, p); return true; }
      startLife(s, p); return false;
    }
  }
  return false;
}

export const evolution: BrainModule<ES, EP> = {
  id: 'evolution', tab: 'Эволюция', hash: 'evolution', title: 'Эволюция мозгов: какие параметры отбираются',
  dt: 1, unit: 'шаг', rate: 30, aspect: 1.35,
  canvasLabel: 'График приспособленности по поколениям, точки генов популяции и мир текущей особи',
  caption: 'Популяция агентов с наследуемыми параметрами мозга. Каждый живёт в одинаковом мире, приспособленность — сколько еды он съел. Лучшие оставляют потомство с мутациями. Наверху — средняя (бирюза) и лучшая (оранжевая) приспособленность, ниже — гены каждой особи, справа — средние гены по поколениям.',
  params: {
    size: { kind: 'range', label: 'Размер популяции', min: 8, max: 40, step: 2, value: 24 },
    life: { kind: 'range', label: 'Длина жизни, шагов', min: 200, max: 2000, step: 100, value: 800 },
    mut: { kind: 'range', label: 'Сила мутации', min: 0, max: 0.3, step: 0.01, value: 0.1, digits: 2 },
    budget: { kind: 'range', label: 'Шагов жизни агентов за шаг модели', min: 50, max: 4000, step: 50, value: 400, hint: 'Скорость эволюции; расчёт дробится по кадрам, чтобы страница не замирала' },
    regrow: { kind: 'range', label: 'Еда отрастает, шагов', min: 10, max: 300, step: 10, value: 60 },
  },
  defaultProbes: ['средняя', 'лучшая'],
  explain: {
    what: 'Геном — шесть чисел: порог зажигания мысли, тонус дофамина, забывание карты мест, скорость обучения, уровень исследования и утомление мысли. Это не веса, а настройки архитектуры: чему и как быстро мозг будет учиться при жизни. Эволюция подбирает их, а обучение внутри жизни делает остальное.',
    tryit: 'Запусти и подожди 10–15 поколений: средняя приспособленность растёт, а гены сходятся в узкие полосы. Посмотри, куда уходит тонус дофамина: слишком низкий застывает, слишком высокий не учится на неудачах. Поставь мутацию 0: эволюция остановится на том, что было в начальной популяции.',
    brain: 'Мозги животных — результат такого же двухуровневого поиска: эволюция настраивает нейромодуляторы, скорости пластичности и размеры структур, а опыт настраивает связи. Похожие идеи используют в машинном обучении: мета-обучение и поиск архитектур.',
  },
  init(p, seed) {
    const r = makeRng(seed), pop = new Float32Array(40 * NG);
    for (let i = 0; i < pop.length; i++) pop[i] = rand(r);
    const s: ES = { rng: r, t: 0, seed, pop, fit: new Float32Array(40), gen: 0, idx: 0, life: null, lifeT: 0, genSeed: seed, meanHist: [], bestHist: [], geneHist: [], best: pop.slice(0, NG), bestFit: 0 };
    startLife(s, p); return s;
  },
  step(s, p) { s.t++; evoStep(s, p, p.budget); return {}; },
  probes(s) { const n = s.meanHist.length; return { 'средняя': n ? s.meanHist[n - 1] : 0, 'лучшая': n ? s.bestHist[n - 1] : 0, 'поколение': s.gen }; },
  readouts(s, p) { const n = s.meanHist.length; return [{ label: 'поколение', value: String(s.gen) }, { label: 'особь', value: `${s.idx + 1} из ${p.size}` }, { label: 'средняя еда', value: n ? s.meanHist[n - 1].toFixed(1) : '—' }, { label: 'лучшая за всё время', value: String(s.bestFit) }]; },
  draw(x, s, p, { w, h, k }) {
    const gh = h * 0.36, n = s.meanHist.length;
    rrect(x, 0, 0, w, gh, 10); x.fillStyle = k.bg; x.fill();
    const mx = Math.max(1, ...s.bestHist);
    const line = (a: number[], c: string) => { x.strokeStyle = c; x.lineWidth = 2; x.beginPath(); a.forEach((v, i) => { const X = 10 + (n > 1 ? i / (n - 1) : 0) * (w - 20), Y = gh - 10 - v / mx * (gh - 30); i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.stroke(); };
    line(s.meanHist, k.ex); line(s.bestHist, k.da);
    label(x, 'еда за жизнь по поколениям', 10, 16, k.mut, 12);
    label(x, 'макс. ' + mx, w - 10, 16, k.mut, 12, 400, 'right');
    if (!n) label(x, 'первое поколение ещё живёт: ' + (s.idx) + ' из ' + p.size, w / 2, gh / 2 + 6, k.mut, 13, 400, 'center');
    // гены популяции
    const Y0 = gh + 14, rowH = (h - Y0) / NG, lw = Math.min(150, w * 0.3), sw = (w - lw) * 0.62, hx = lw + sw + 12, hw = w - hx;
    GENES.forEach((G, g) => {
      const Y = Y0 + g * rowH, cy = Y + rowH / 2;
      label(x, G.label, 0, cy + 4, k.ink, 12.5);
      x.strokeStyle = k.line; x.lineWidth = 1; x.beginPath(); x.moveTo(lw, cy); x.lineTo(lw + sw, cy); x.stroke();
      for (let i = 0; i < p.size; i++) { const v = s.pop[i * NG + g]; x.beginPath(); x.arc(lw + v * sw, cy + ((i % 5) - 2) * 2.2, 3, 0, 7); x.fillStyle = i === s.idx ? k.da : k.ex; x.globalAlpha = 0.55; x.fill(); x.globalAlpha = 1; }
      const bv = s.best[g]; x.strokeStyle = k.da; x.lineWidth = 2; x.beginPath(); x.moveTo(lw + bv * sw, cy - 9); x.lineTo(lw + bv * sw, cy + 9); x.stroke();
      // история среднего гена
      x.strokeStyle = k.ink; x.lineWidth = 1.5; x.beginPath();
      s.geneHist.forEach((gv, i) => { const X = hx + (n > 1 ? i / (n - 1) : 0) * hw, Yv = Y + rowH - 6 - gv[g] * (rowH - 12); i ? x.lineTo(X, Yv) : x.moveTo(X, Yv); }); x.stroke();
      x.strokeStyle = k.line; x.strokeRect(hx, Y + 4, hw, rowH - 8);
    });
    label(x, 'мин', lw, h - 2, k.mut, 11); label(x, 'макс', lw + sw, h - 2, k.mut, 11, 400, 'right');
  },
};
