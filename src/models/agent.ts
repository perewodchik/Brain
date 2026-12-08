import type { Model, State } from '../core/types';
import { makeRng, rand, randInt, randn, type Rng } from '../core/rng';
import { mean, sd } from '../core/math';
import { Axes, cols, text, type Box } from '../core/plot';
import { Sch } from '../core/schematic';
import { WS, NF, DX, DY, DIRS, isWall, smellAt, sense, worldInit, worldStep, placeFood, type World } from './world';

/** М9. Агент: память мест → рабочее пространство → ганглии Go/NoGo → движение; дофамин = TD-ошибка. */
const NC = WS * WS, NFEAT = 5, NPSI = 3, RECOVER = 50, GMAX = 3, WIN = 100;
export const THOUGHTS = ['чую еду', 'помню, где еда', 'исследую'];
export const FEATS = ['запах', 'память', 'новизна', 'стена', 'смещение'];

export interface Brain {
  rng: Rng; t: number;
  M: Float32Array; seen: Float32Array; visits: Float32Array;
  go: Float32Array; nogo: Float32Array; v: Float32Array;
  a: Float32Array; f: Float32Array; w: number;
  phiPrev: Float32Array; psiPrev: Float32Array; Vprev: number; has: number;
  delta: number; V: number; action: number; target: number; net: Float32Array; frozen: number;
}
export type BrainP = { dopamine: number; lr: number; noise: number; threshold: number; fatigue: number; forget: number; memory: boolean; ctl: number; random: boolean; regrow: number };
export const BRAIN_DEFAULTS: BrainP = { dopamine: 0, lr: 0.08, noise: 0.3, threshold: 0.2, fatigue: 0.03, forget: 0.002, memory: true, ctl: 1.5, random: false, regrow: 60 };

export function brainInit(seed: number): Brain {
  const r = makeRng(seed ^ 0x51ed), go = new Float32Array(NFEAT), nogo = new Float32Array(NFEAT);
  for (let i = 0; i < NFEAT; i++) { go[i] = 0.2 + 0.05 * rand(r); nogo[i] = 0.2 + 0.05 * rand(r); }
  return { rng: r, t: 0, M: new Float32Array(NC), seen: new Float32Array(NC).fill(-1e6), visits: new Float32Array(NC), go, nogo, v: new Float32Array(NPSI), a: new Float32Array(3), f: new Float32Array(3), w: 2, phiPrev: new Float32Array(NFEAT), psiPrev: new Float32Array(NPSI), Vprev: 0, has: 0, delta: 0, V: 0, action: -1, target: -1, net: new Float32Array(4), frozen: 0 };
}
const phi = new Float32Array(4 * NFEAT), psi = new Float32Array(NPSI);
export function brainStep(b: Brain, p: BrainP, o: Float32Array): number {
  b.t++;
  const x = o[10], y = o[11], pos = y * WS + x, ate = o[9] > 0, bump = o[12] > 0;
  const r = (ate ? 1 : 0) - 0.01 - (bump ? 0.05 : 0);
  // 1. память мест
  for (let i = 0; i < NC; i++) { b.M[i] *= 1 - p.forget; b.visits[i] *= 0.995; }
  if (ate) b.M[pos] = 1;
  b.seen[pos] = b.t; b.visits[pos] += 1;
  let best = -1, bs = 0;
  if (p.memory) for (let i = 0; i < NC; i++) if (b.M[i] > 0.05 && i !== pos) { const d = Math.abs((i % WS) - x) + Math.abs(((i / WS) | 0) - y), v = (b.M[i] * Math.min(1, (b.t - b.seen[i]) / RECOVER)) / (1 + 0.15 * d); if (v > bs) { bs = v; best = i; } }
  b.target = best;
  // 2. признаки действий
  let maxSmell = o[8], nov = 0;
  for (let d = 0; d < 4; d++) {
    const nx = x + DX[d], ny = y + DY[d], j = d * NFEAT;
    phi[j] = o[d]; if (o[d] > maxSmell) maxSmell = o[d];
    let m = 0; if (best >= 0) { const tx = best % WS, ty = (best / WS) | 0; if (Math.abs(tx - nx) + Math.abs(ty - ny) < Math.abs(tx - x) + Math.abs(ty - y)) m = bs; }
    phi[j + 1] = m;
    const nv = isWall(nx, ny) ? 0 : 1 / (1 + b.visits[ny * WS + nx]); phi[j + 2] = nv; nov += nv / 4;
    phi[j + 3] = o[4 + d]; phi[j + 4] = 1;
  }
  psi[0] = maxSmell; psi[1] = bs; psi[2] = 1;
  // 3. дофамин: ошибка временных разностей
  let V = 0; for (let i = 0; i < NPSI; i++) V += b.v[i] * psi[i];
  if (b.has) {
    const delta = r + 0.9 * V - b.Vprev; b.delta = delta;
    for (let i = 0; i < NPSI; i++) b.v[i] += 0.05 * delta * b.psiPrev[i];
    for (let i = 0; i < NFEAT - 1; i++) {
      const q = p.lr * Math.abs(delta) * b.phiPrev[i];
      if (delta > 0) { b.go[i] += (q * (GMAX - b.go[i])) / GMAX; b.nogo[i] -= (q * b.nogo[i]) / GMAX; }
      else { b.nogo[i] += (q * (GMAX - b.nogo[i])) / GMAX; b.go[i] -= (q * b.go[i]) / GMAX; }
    }
  }
  b.V = V;
  // 4. рабочее пространство
  const sal = [maxSmell, bs * 1.2, 0.15 + nov * 0.5];
  for (let i = 0; i < 3; i++) { b.a[i] = 0.8 * b.a[i] + 0.2 * sal[i] + p.noise * 0.03 * rand(b.rng); if (i === b.w) b.f[i] += p.fatigue * 0.1; else b.f[i] *= 0.9; }
  let c = -1, mc = -1e9; for (let i = 0; i < 3; i++) if (i !== b.w && b.a[i] - b.f[i] > mc) { mc = b.a[i] - b.f[i]; c = i; }
  if (c >= 0 && mc > Math.max(p.threshold, b.a[b.w] - b.f[b.w])) { b.w = c; b.f[c] = 0; }
  // 5. ганглии
  if (p.random) { b.action = randInt(b.rng, 4); b.net.fill(0); }
  else {
    let act = -1, bv = -0.3;
    for (let d = 0; d < 4; d++) {
      const j = d * NFEAT; let gs = 0, ns = 0;
      for (let i = 0; i < NFEAT; i++) { const g = i === b.w ? 1 + p.ctl : 1, f = phi[j + i] * (i < 3 ? g : 1); gs += b.go[i] * f; ns += b.nogo[i] * f; }
      const net = (1 + p.dopamine) * gs - (1 - p.dopamine) * ns + p.noise * 0.3 * randn(b.rng); b.net[d] = net;
      if (net > bv) { bv = net; act = d; }
    }
    b.action = act; if (act < 0) b.frozen++;
  }
  const j = Math.max(0, b.action) * NFEAT;
  if (b.action >= 0) for (let i = 0; i < NFEAT; i++) { const g = i === b.w ? 1 + p.ctl : 1; b.phiPrev[i] = phi[j + i] * (i < 3 ? g : 1); }
  else b.phiPrev.fill(0);
  b.psiPrev.set(psi); b.Vprev = V; b.has = 1;
  return b.action;
}

export interface AgS extends State { world: World; brain: Brain; eats: Int8Array; hist: number[]; base: { random: number; nomem: number } }
export type AgP = BrainP;
export function agentInit(seed: number, withBase = false): AgS {
  return { rng: makeRng(seed), t: 0, seed, world: worldInit(seed), brain: brainInit(seed), eats: new Int8Array(WIN), hist: [], base: withBase ? baselines(seed) : { random: NaN, nomem: NaN } };
}
export function agentStep(s: AgS, p: AgP) {
  const a = brainStep(s.brain, p, sense(s.world));
  worldStep(s.world, p.regrow, a);
  s.eats[s.t % WIN] = s.world.lastAte; s.t++;
  if (s.t % WIN === 0) { let n = 0; for (let i = 0; i < WIN; i++) n += s.eats[i]; s.hist.push(n); }
}
export const foodRate = (s: AgS) => { let n = 0; for (let i = 0; i < Math.min(WIN, s.t); i++) n += s.eats[i]; return n; };
/** Добыча за 100 шагов после обучения: 4000 шагов обучения, затем 2000 шагов измерения. */
export function measure(seed: number, p: AgP, learn = 4000, test = 2000) {
  const s = agentInit(seed); for (let i = 0; i < learn; i++) agentStep(s, p);
  const e0 = s.world.eaten, f0 = s.brain.frozen; for (let i = 0; i < test; i++) agentStep(s, p);
  return { food: ((s.world.eaten - e0) / test) * 100, frozen: (s.brain.frozen - f0) / test };
}
function baselines(seed: number) {
  return { random: measure(seed, { ...BRAIN_DEFAULTS, random: true }, 0, 3000).food, nomem: measure(seed, { ...BRAIN_DEFAULTS, memory: false }, 3000, 3000).food };
}

function lay(w: number, h: number) {
  const wide = w >= 760;
  if (wide) { const side = Math.min(h * 0.62, w * 0.42); const [, R] = cols({ x: 0, y: 0, w, h: side + 20 }, [side, w - side - 24], 24); return { A: { x: 0, y: 20, w: side, h: side }, B: R, C: { x: 0, y: side + 50, w, h: h - side - 50 } }; }
  const side = Math.min(w, 380); return { A: { x: 0, y: 20, w: side, h: side }, B: { x: 0, y: side + 40, w, h: 300 }, C: { x: 0, y: side + 360, w, h: h - side - 360 } };
}
function diagram(c: CanvasRenderingContext2D, b: Box, s: AgS, p: AgP, k: any) {
  const B = s.brain, o = sense(s.world);
  text(c, 'B. Мозг агента сейчас', b.x, b.y + 12, { size: 12, weight: 600, color: k.ink });
  const colW = (b.w - 30) / 3, y0 = b.y + 26, H = b.h - 30;
  const box = (x: number, y: number, w: number, h: number, title: string, tone: string) => { c.strokeStyle = tone; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w, h); text(c, title, x + 6, y + 15, { size: 11.5, weight: 600, color: tone }); };
  const bar = (x: number, y: number, w: number, v: number, col: string, lab: string, val: string, bold = false) => {
    text(c, lab, x, y + 8, { size: 10.5, color: bold ? k.ink : k.ink2, weight: bold ? 600 : 400 });
    const bx = x + w * 0.5, bw = w * 0.32; c.fillStyle = k.wash; c.fillRect(bx, y, bw, 9); c.fillStyle = col; c.fillRect(bx, y, bw * Math.max(0, Math.min(1, v)), 9);
    text(c, val, x + w, y + 8, { size: 10, color: k.ink2, mono: true, align: 'right' });
  };
  // столбец 1: сенсоры и память
  const x1 = b.x, hh = H / 2 - 6;
  box(x1, y0, colW, hh, 'Сенсоры: запах', k.ink);
  for (let d = 0; d < 4; d++) bar(x1 + 8, y0 + 26 + d * 15, colW - 16, o[d], k.exc, DIRS[d], o[d].toFixed(2));
  box(x1, y0 + hh + 12, colW, hh, 'Память мест', k.ink);
  const nMem = Array.from(B.M).filter(v => v > 0.05).length;
  text(c, `мест с едой: ${nMem}`, x1 + 8, y0 + hh + 46, { size: 10.5, color: k.ink2 });
  text(c, B.target >= 0 ? `цель: (${B.target % WS}, ${(B.target / WS) | 0})` : 'цели нет', x1 + 8, y0 + hh + 62, { size: 10.5, color: k.ink2 });
  if (!p.memory) text(c, 'выключена', x1 + 8, y0 + hh + 78, { size: 10.5, color: k.inh });
  // столбец 2: рабочее пространство
  const x2 = b.x + colW + 15;
  box(x2, y0, colW, hh, 'Рабочее пространство', k.ink);
  for (let i = 0; i < 3; i++) bar(x2 + 8, y0 + 28 + i * 18, colW - 16, B.a[i] - B.f[i], i === B.w ? k.exc : k.ink2, THOUGHTS[i], (B.a[i] - B.f[i]).toFixed(2), i === B.w);
  box(x2, y0 + hh + 12, colW, hh, 'Дофамин', k.rew);
  const mid = x2 + colW / 2, dw = (colW / 2 - 12) * Math.max(-1, Math.min(1, B.delta));
  c.fillStyle = k.wash; c.fillRect(x2 + 12, y0 + hh + 40, colW - 24, 10); c.fillStyle = B.delta >= 0 ? k.rew : k.inh; c.fillRect(Math.min(mid, mid + dw), y0 + hh + 40, Math.abs(dw), 10);
  c.fillStyle = k.ink2; c.fillRect(mid - 0.5, y0 + hh + 36, 1, 18);
  text(c, `δ = ${B.delta >= 0 ? '+' : '−'}${Math.abs(B.delta).toFixed(3)}`, x2 + 8, y0 + hh + 70, { size: 10.5, color: k.ink2, mono: true });
  text(c, `ценность V = ${B.V.toFixed(2)}`, x2 + 8, y0 + hh + 86, { size: 10.5, color: k.ink2, mono: true });
  // столбец 3: ганглии
  const x3 = b.x + 2 * (colW + 15);
  box(x3, y0, colW, H, 'Ганглии: ворота', k.ink);
  for (let d = 0; d < 4; d++) { const v = B.net[d], on = d === B.action; bar(x3 + 8, y0 + 28 + d * 18, colW - 16, (v + 1) / 3, on ? k.exc : k.ink2, DIRS[d], (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2), on); }
  text(c, B.action < 0 && !p.random ? 'ворота закрыты' : `ход: ${DIRS[Math.max(0, B.action)]}`, x3 + 8, y0 + 120, { size: 10.5, color: B.action < 0 ? k.inh : k.ink });
  text(c, 'веса Go / NoGo:', x3 + 8, y0 + 142, { size: 10.5, color: k.ink2 });
  for (let i = 0; i < NFEAT; i++) text(c, `${FEATS[i]} ${B.go[i].toFixed(2)} / ${B.nogo[i].toFixed(2)}`, x3 + 8, y0 + 158 + i * 14, { size: 10, color: k.ink2, mono: true });
  c.strokeStyle = k.ink2; c.lineWidth = 1;
  const arrow = (xa: number, ya: number, xb: number, yb: number) => { c.beginPath(); c.moveTo(xa, ya); c.lineTo(xb, yb); c.stroke(); c.beginPath(); c.moveTo(xb, yb); c.lineTo(xb - 6, yb - 3); c.lineTo(xb - 6, yb + 3); c.fillStyle = k.ink2; c.fill(); };
  arrow(x1 + colW, y0 + hh / 2, x2 - 1, y0 + hh / 2); arrow(x1 + colW, y0 + hh * 1.5 + 12, x2 - 1, y0 + hh / 2 + 10); arrow(x2 + colW, y0 + hh / 2, x3 - 1, y0 + hh / 2); arrow(x2 + colW, y0 + hh * 1.5 + 12, x3 - 1, y0 + hh * 1.5);
}

const sch = new Sch(560, 190, 'Схема: сенсоры и память мест питают рабочее пространство; победившая мысль усиливает свой признак в ганглиях; ганглии выбирают ход; дофамин как ошибка прогноза обучает ганглии')
  .box(10, 20, 120, 44, 'сенсоры (запах)', 'ink').box(10, 120, 120, 44, ['память мест', '(гиппокамп)'], 'ink')
  .box(190, 60, 140, 60, ['рабочее', 'пространство'], 'exc').box(390, 60, 90, 60, ['ганглии', 'Go/NoGo'], 'ink').box(500, 70, 55, 40, 'ход', 'mut')
  .arrow([[130, 42], [188, 75]], 'ink').arrow([[130, 142], [188, 105]], 'ink').arrow([[330, 90], [388, 90]], 'exc', { label: 'κ', dy: -6 }).arrow([[480, 90], [498, 90]], 'ink')
  .box(390, 150, 90, 34, 'дофамин δ', 'rew').arrow([[435, 150], [435, 122]], 'rew')
  .arrow([[527, 112], [527, 167], [482, 167]], 'rew', { label: 'еда', at: 0.3, dx: 18, dash: true });

export const agent: Model<AgS, AgP> = {
  id: 'agent', hash: 'agent', level: 'Поведение', title: 'Агент в мире', short: 'Агент',
  question: 'Как механизмы памяти, внимания и выбора работают вместе в поведении?',
  intro: [
    'Агент живёт в мире 15×15 клеток с тремя кормушками. Съеденная еда отрастает через 60 шагов. Агент чувствует запах на расстоянии до трёх клеток и помнит, где ел раньше.',
    'Его мозг собран из механизмов предыдущих моделей. Память мест (как гиппокамп) хранит карту, где была еда, и учитывает, что еда отрастает. Рабочее пространство выбирает, чем руководствоваться: запахом, памятью или исследованием; победившая мысль усиливает свой признак. Базальные ганглии выбирают ход по весам Go и NoGo, а дофамин — ошибка прогноза ценности — обучает эти веса.',
    'Ни одно правило «иди к еде» не записано заранее: в начале веса почти одинаковы, и агент учится, чему доверять.',
  ],
  equations: `<pre>память: M_pos ← 1 при еде; M ← M(1 − f); ожидание = M·min(1, (t − визит)/50)/(1 + 0.15·d)
признаки хода d: φ = (запах, к цели памяти, новизна, стена, 1); мысль усиливает свой признак в (1 + κ)
net_d = (1 + DA)·Σ Go·φ − (1 − DA)·Σ NoGo·φ + 0.3ν·N(0,1);  ворота открыты, если max net > −0.3
V = v·ψ, ψ = (запах, ожидание памяти, 1);  δ = r + 0.9·V′ − V
r = +1 за еду, −0.01 за шаг, −0.05 за удар о стену
δ > 0: Go += λδφ(3 − Go)/3, NoGo −= λδφ·NoGo/3;  δ < 0 — наоборот</pre>`,
  schematic: sch.toString(),
  caption: '<b>A</b> — мир: оранжевые кружки — кормушки (пустой — еда съедена), голубая подложка — запах, серые точки — карта памяти «здесь была еда», пунктирная рамка — цель памяти, чёрный круг — агент и его след. <b>B</b> — состояние мозга на текущем шаге. <b>C</b> — добыча за каждые 100 шагов; пунктир — уровни случайного агента и агента без памяти (то же зерно, после обучения).',
  explains: 'Модель показывает, как простые механизмы — память мест, конкуренция за внимание и обучение с подкреплением — вместе дают целенаправленное поведение.',
  limits: 'Мир маленький, действия дискретны, механизмы упрощены до нескольких чисел. Агент не планирует путь и не строит модель мира.',
  refs: [
    'O\'Keefe J., Dostrovsky J. The hippocampus as a spatial map // Brain Res. 1971. 34. P. 171.',
    'Sutton R. S., Barto A. G. Reinforcement Learning: An Introduction. 2nd ed. 2018. Гл. 6, 13.',
    'Frank M. J. Dynamic dopamine modulation in the basal ganglia // J. Cogn. Neurosci. 2005. 17. P. 51.',
  ],
  dt: 1, unit: 'шаг', rate: 20,
  height: w => (w >= 760 ? 640 : Math.min(w, 380) + 600),
  params: {
    dopamine: { kind: 'range', label: 'Тонус дофамина DA', min: -0.7, max: 0.7, step: 0.05, value: 0, digits: 2 },
    lr: { kind: 'range', label: 'Скорость обучения ганглиев λ', min: 0, max: 0.5, step: 0.01, value: 0.08, digits: 2 },
    memory: { kind: 'toggle', label: 'Память мест включена', value: true },
    noise: { kind: 'range', label: 'Исследование ν', min: 0, max: 1.5, step: 0.05, value: 0.3, digits: 2 },
    threshold: { kind: 'range', label: 'Порог зажигания мысли', min: 0.02, max: 0.9, step: 0.01, value: 0.2, digits: 2 },
    fatigue: { kind: 'range', label: 'Утомление мысли', min: 0, max: 0.3, step: 0.005, value: 0.03, digits: 3 },
    forget: { kind: 'range', label: 'Забывание карты f', min: 0, max: 0.05, step: 0.0005, value: 0.002, digits: 4 },
    ctl: { kind: 'range', label: 'Усиление от мысли κ', min: 0, max: 4, step: 0.1, value: 1.5, digits: 1 },
    regrow: { kind: 'range', label: 'Еда отрастает через', min: 10, max: 300, step: 10, value: 60, unit: 'шагов' },
    random: { kind: 'toggle', label: 'Без мозга: случайные шаги', value: false },
  },
  main: ['dopamine', 'lr', 'memory'],
  init: (_p, seed) => agentInit(seed, true),
  step: agentStep,
  actions: [
    { id: 'move', label: 'Перенести еду', run: s => { placeFood(makeRng(s.seed + 1 + randInt(s.rng, 1000)), s.world.fx, s.world.fy); s.world.food.fill(1); } },
    { id: 'forget', label: 'Стереть память мест', run: s => { s.brain.M.fill(0); } },
  ],
  draw(c, s, p, { w, h, k }) {
    const L = lay(w, h), b = L.A, cs = b.w / WS, W = s.world, B = s.brain;
    text(c, 'A. Мир', b.x, b.y - 8, { size: 12, weight: 600, color: k.ink });
    for (let y = 0; y < WS; y++) for (let x = 0; x < WS; x++) {
      const X = b.x + x * cs, Y = b.y + y * cs;
      if (isWall(x, y)) { c.fillStyle = k.rule; c.fillRect(X, Y, cs, cs); continue; }
      c.fillStyle = k.paper; c.fillRect(X, Y, cs, cs);
      const sm = smellAt(W, x, y); if (sm > 0) { c.fillStyle = k.cat[4]; c.globalAlpha = sm * 0.35; c.fillRect(X, Y, cs, cs); c.globalAlpha = 1; }
      const m = B.M[y * WS + x]; if (m > 0.05) { c.fillStyle = k.ink2; c.globalAlpha = Math.min(1, m); c.beginPath(); c.arc(X + cs * 0.2, Y + cs * 0.2, cs * 0.09, 0, 7); c.fill(); c.globalAlpha = 1; }
    }
    c.strokeStyle = k.rule; c.lineWidth = 0.5; for (let i = 1; i < WS - 1; i++) { c.beginPath(); c.moveTo(b.x + i * cs, b.y + cs); c.lineTo(b.x + i * cs, b.y + b.h - cs); c.moveTo(b.x + cs, b.y + i * cs); c.lineTo(b.x + b.w - cs, b.y + i * cs); c.stroke(); }
    c.strokeStyle = k.ink2; c.globalAlpha = 0.5; c.lineWidth = 1.5; c.beginPath();
    W.trail.forEach((q, i) => { const X = b.x + ((q % WS) + 0.5) * cs, Y = b.y + (((q / WS) | 0) + 0.5) * cs; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.stroke(); c.globalAlpha = 1;
    for (let f = 0; f < NF; f++) { c.beginPath(); c.arc(b.x + (W.fx[f] + 0.5) * cs, b.y + (W.fy[f] + 0.5) * cs, cs * 0.3, 0, 7); c.fillStyle = W.food[f] ? k.rew : k.paper; c.fill(); c.strokeStyle = k.rew; c.lineWidth = 2; c.stroke(); }
    if (B.target >= 0) { c.strokeStyle = k.ink; c.setLineDash([3, 3]); c.lineWidth = 1.2; c.strokeRect(b.x + (B.target % WS) * cs + 2, b.y + ((B.target / WS) | 0) * cs + 2, cs - 4, cs - 4); c.setLineDash([]); }
    c.beginPath(); c.arc(b.x + (W.ax + 0.5) * cs, b.y + (W.ay + 0.5) * cs, cs * 0.34, 0, 7); c.fillStyle = k.ink; c.fill();
    diagram(c, L.B, s, p, k);
    const n = s.hist.length, xs = s.hist.map((_, i) => (i + 1) * WIN), top = Math.max(8, ...s.hist, s.base.nomem || 0) + 1;
    const ax = new Axes(c, L.C, [0, Math.max(2000, n * WIN)], [0, Math.ceil(top / 2) * 2], k, { title: 'C. Добыча за 100 шагов', xLabel: 'шаг' }).draw();
    if (isFinite(s.base.random)) ax.hline(s.base.random, k.ink2, `случайный агент ${s.base.random.toFixed(1)}`);
    if (isFinite(s.base.nomem)) ax.hline(s.base.nomem, k.inh, `без памяти ${s.base.nomem.toFixed(1)}`);
    ax.line(xs, s.hist, k.exc, { width: 1.6 }); ax.dots(xs, s.hist, k.exc, 2);
  },
  status(s, p) {
    const B = s.brain, act = p.random ? 'ходит случайно' : B.action < 0 ? 'стоит: ворота закрыты' : `идёт ${DIRS[B.action]}`;
    return `Шаг ${s.t}. Агент ${act}, мысль — «${THOUGHTS[B.w]}». Съедено ${s.world.eaten}, за последние 100 шагов ${foodRate(s)}.`;
  },
  series: s => ({ 'съедено всего': s.world.eaten, 'мысль': s.brain.w, 'действие (−1 = стоит)': s.brain.action, 'дофамин δ': s.brain.delta, 'ценность V': s.brain.V }),
  experiments: [
    {
      id: 'lesion', title: 'Вклад механизмов', kind: 'compute',
      question: 'Какие части мозга нужны агенту, чтобы добывать еду?',
      hypothesis: 'Полный мозг добывает больше всего; без памяти мест — меньше; без обучения (λ = 0) и при случайных шагах — меньше всего.',
      procedure: ['Четыре условия: полный мозг, без памяти, без обучения, случайные шаги.', '4000 шагов обучения, затем 2000 шагов измерения; 4 зерна.', 'Измеряем еду за 100 шагов в фазе измерения.'],
      compute(progress) {
        const conds: [string, Partial<AgP>][] = [['полный', {}], ['без памяти', { memory: false }], ['без обучения', { lr: 0 }], ['случайный', { random: true }]];
        const M: number[] = [], S: number[] = [];
        conds.forEach(([, d], i) => { const v = [1, 2, 3, 4].map(seed => measure(seed, { ...BRAIN_DEFAULTS, ...d }).food); M.push(+mean(v).toFixed(2)); S.push(+sd(v).toFixed(2)); progress((i + 1) / conds.length); });
        return { kind: 'bars', xLabel: '', yLabel: 'еда за 100 шагов', categories: conds.map(c => c[0]), series: [{ name: 'еда', y: M, sd: S, color: 'exc' }], summary: `Еда за 100 шагов: полный мозг ${M[0]} ± ${S[0]}, без памяти ${M[1]} ± ${S[1]}, без обучения ${M[2]} ± ${S[2]}, случайные шаги ${M[3]} ± ${S[3]}.` };
      },
    },
    {
      id: 'tone', title: 'Тонус дофамина и поведение', kind: 'compute',
      question: 'Что происходит с поведением при низком и высоком уровне дофамина?',
      hypothesis: 'При низком тонусе NoGo преобладает, ворота закрываются, и агент застывает. При высоком — двигается постоянно.',
      procedure: ['Тонус DA от −0.6 до 0.6 с шагом 0.2.', '4000 шагов обучения и 2000 шагов измерения; 3 зерна.', 'Измеряем еду за 100 шагов и долю шагов с закрытыми воротами.'],
      compute(progress) {
        const ds = [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6], fm: number[] = [], fs: number[] = [], zm: number[] = [];
        ds.forEach((dopamine, i) => { const v = [1, 2, 3].map(seed => measure(seed, { ...BRAIN_DEFAULTS, dopamine })); fm.push(+mean(v.map(q => q.food)).toFixed(2)); fs.push(+sd(v.map(q => q.food)).toFixed(2)); zm.push(+(mean(v.map(q => q.frozen)) * 100).toFixed(1)); progress((i + 1) / ds.length); });
        return { kind: 'xy', xLabel: 'тонус дофамина DA', yLabel: 'на 100 шагов', x: ds, series: [{ name: 'съедено', y: fm, sd: fs, color: 'exc' }, { name: 'шагов стоя', y: zm, color: 'inh', dashed: true }], summary: `При DA = −0.6 агент стоит ${zm[0].toFixed(0)} шагов из 100 и добывает ${fm[0]}; при DA = 0 — ${zm[3].toFixed(0)} и ${fm[3]}; при DA = 0.6 — ${zm[6].toFixed(0)} и ${fm[6]}.` };
      },
    },
  ],
};
export { worldInit };
