import type { BrainModule, ModuleState, Signals } from '../core/types';
import { makeRng, rand, randInt, randn } from '../core/rng';
import { rrect, label, bar } from '../core/draw';
import { world, worldInit, WS_, NF, DX, DY, isWall, smellAt, type WorldS, type WorldP } from './world';

/** Мозг агента: память мест (гиппокамп) → рабочее пространство → ганглии Go/NoGo → движение; дофамин = TD-ошибка. */
const NC = WS_ * WS_, NFEAT = 5, NPSI = 3, RECOVER = 50, GMAX = 3;
export const THOUGHTS = ['чую еду', 'помню, где еда', 'исследую'];
export interface BrainS extends ModuleState {
  M: Float32Array; seen: Float32Array; visits: Float32Array;  // M — где была еда, seen — когда клетку видели пустой/съели
  go: Float32Array; nogo: Float32Array; v: Float32Array;
  a: Float32Array; f: Float32Array; w: number;
  phiPrev: Float32Array; psiPrev: Float32Array; Vprev: number; has: number;
  delta: number; V: number; lastAction: number; target: number;
  stream: number[]; das: number[]; thoughtSteps: Float32Array; frozen: number;
}
export type BrainP = { dopamine: number; lr: number; noise: number; threshold: number; fatigue: number; forget: number; memory: boolean; ctl: number; random: boolean };

export const brainDefaults: BrainP = { dopamine: 0, lr: 0.08, noise: 0.3, threshold: 0.2, fatigue: 0.03, forget: 0.002, memory: true, ctl: 1.5, random: false };

export function brainInit(seed: number): BrainS {
  const r = makeRng(seed ^ 0x51ed);
  const go = new Float32Array(NFEAT), nogo = new Float32Array(NFEAT);
  for (let i = 0; i < NFEAT; i++) { go[i] = 0.2 + 0.05 * rand(r); nogo[i] = 0.2 + 0.05 * rand(r); }
  return { rng: r, t: 0, seed, M: new Float32Array(NC), seen: new Float32Array(NC).fill(-1e6), visits: new Float32Array(NC), go, nogo, v: new Float32Array(NPSI), a: new Float32Array(3), f: new Float32Array(3), w: 2, phiPrev: new Float32Array(NFEAT), psiPrev: new Float32Array(NPSI), Vprev: 0, has: 0, delta: 0, V: 0, lastAction: -1, target: -1, stream: [2], das: [], thoughtSteps: new Float32Array(3), frozen: 0 };
}
const phi = new Float32Array(4 * NFEAT), psi = new Float32Array(NPSI);

export function brainStep(b: BrainS, p: BrainP, o: Float32Array): number {
  b.t++;
  const x = o[10], y = o[11], pos = y * WS_ + x, ate = o[9] > 0, bump = o[12] > 0;
  const r = (ate ? 1 : 0) - 0.01 - (bump ? 0.05 : 0);
  // 1. память мест
  for (let i = 0; i < NC; i++) { b.M[i] *= 1 - p.forget; b.visits[i] *= 0.995; }
  if (ate) b.M[pos] = 1;
  b.seen[pos] = b.t; b.visits[pos] += 1;
  // ожидание еды: место, где ел, + время с последнего визита (еда отрастает)
  let best = -1, bs = 0;
  if (p.memory) for (let i = 0; i < NC; i++) if (b.M[i] > 0.05 && i !== pos) { const d = Math.abs(i % WS_ - x) + Math.abs(((i / WS_) | 0) - y); const v = b.M[i] * Math.min(1, (b.t - b.seen[i]) / RECOVER) / (1 + 0.15 * d); if (v > bs) { bs = v; best = i; } }
  b.target = best;
  // 2. признаки для каждого действия
  let maxSmell = o[8], nov = 0;
  for (let d = 0; d < 4; d++) {
    const nx = x + DX[d], ny = y + DY[d], j = d * NFEAT;
    phi[j] = o[d]; if (o[d] > maxSmell) maxSmell = o[d];
    let m = 0; if (best >= 0) { const tx = best % WS_, ty = (best / WS_) | 0; if (Math.abs(tx - nx) + Math.abs(ty - ny) < Math.abs(tx - x) + Math.abs(ty - y)) m = bs; }
    phi[j + 1] = m;
    const nv = isWallXY(nx, ny) ? 0 : 1 / (1 + b.visits[ny * WS_ + nx]); phi[j + 2] = nv; nov += nv / 4;
    phi[j + 3] = o[4 + d]; phi[j + 4] = 1;
  }
  psi[0] = maxSmell; psi[1] = bs; psi[2] = 1;
  // 3. дофамин: TD-ошибка
  let V = 0; for (let i = 0; i < NPSI; i++) V += b.v[i] * psi[i];
  if (b.has) {
    const delta = r + 0.9 * V - b.Vprev; b.delta = delta;
    for (let i = 0; i < NPSI; i++) b.v[i] += 0.05 * delta * b.psiPrev[i];
    for (let i = 0; i < NFEAT - 1; i++) {  // смещение не учится: оно задаёт порог ворот
      const q = p.lr * Math.abs(delta) * b.phiPrev[i];  // как во вкладке «Выбор»: Go и NoGo — оппоненты
      if (delta > 0) { b.go[i] += q * (GMAX - b.go[i]) / GMAX; b.nogo[i] -= q * b.nogo[i] / GMAX; }
      else { b.nogo[i] += q * (GMAX - b.nogo[i]) / GMAX; b.go[i] -= q * b.go[i] / GMAX; }
    }
    b.das.push(delta); if (b.das.length > 80) b.das.shift();
  }
  b.V = V;
  // 4. рабочее пространство: какая мысль управляет вниманием
  const sal = [maxSmell, bs * 1.2, 0.15 + nov * 0.5];
  for (let i = 0; i < 3; i++) { b.a[i] = 0.8 * b.a[i] + 0.2 * sal[i] + p.noise * 0.03 * rand(b.rng); if (i === b.w) b.f[i] += p.fatigue * 0.1; else b.f[i] *= 0.9; }
  let c = -1, mc = -1e9; for (let i = 0; i < 3; i++) if (i !== b.w && b.a[i] - b.f[i] > mc) { mc = b.a[i] - b.f[i]; c = i; }
  if (c >= 0 && mc > Math.max(p.threshold, b.a[b.w] - b.f[b.w])) { b.w = c; b.f[c] = 0; b.stream.push(c); if (b.stream.length > 14) b.stream.shift(); }
  b.thoughtSteps[b.w]++;
  // 5. ганглии: каждое действие проходит, если Go пересилил NoGo
  if (p.random) { b.lastAction = randInt(b.rng, 4); }
  else {
    let act = -1, bv = -0.3;  // ворота открываются, только если Go заметно не уступает NoGo
    for (let d = 0; d < 4; d++) {
      const j = d * NFEAT; let gsum = 0, nsum = 0;
      for (let i = 0; i < NFEAT; i++) { const g = i === b.w ? 1 + p.ctl : 1; const f = phi[j + i] * (i < 3 ? g : 1); gsum += b.go[i] * f; nsum += b.nogo[i] * f; }
      const net = (1 + p.dopamine) * gsum - (1 - p.dopamine) * nsum + p.noise * 0.3 * randn(b.rng);
      if (net > bv) { bv = net; act = d; }
    }
    b.lastAction = act; if (act < 0) b.frozen++;
  }
  const j = Math.max(0, b.lastAction) * NFEAT;
  if (b.lastAction >= 0) for (let i = 0; i < NFEAT; i++) { const g = i === b.w ? 1 + p.ctl : 1; b.phiPrev[i] = phi[j + i] * (i < 3 ? g : 1); }
  else b.phiPrev.fill(0);
  b.psiPrev.set(psi); b.Vprev = V; b.has = 1;
  return b.lastAction;
}
const isWallXY = isWall;

export interface AgS extends ModuleState { world: WorldS; brain: BrainS; bus: Signals; eats: Int8Array; eHead: number; eLen: number; showMem: number }
type AgP = WorldP & BrainP;

export function agentInit(p: AgP, seed: number): AgS { return { rng: makeRng(seed), t: 0, seed, world: worldInit(seed), brain: brainInit(seed), bus: {}, eats: new Int8Array(200), eHead: 0, eLen: 0, showMem: 1 }; }
export function agentStep(s: AgS, p: AgP) {
  // граф: мир (действие прошлого шага) → мозг (сенсоры этого шага)
  Object.assign(s.bus, world.step(s.world, p, s.bus));
  const a = brainStep(s.brain, p, s.bus['world.sense']);
  s.bus['agent.action'] = Float32Array.of(a);
  s.eats[s.eHead] = s.world.lastAte; s.eHead = (s.eHead + 1) % 200; if (s.eLen < 200) s.eLen++;
  s.t++;
}
export const foodRate = (s: AgS) => { let n = 0; for (let i = 0; i < s.eLen; i++) n += s.eats[i]; return n; };

export const agent: BrainModule<AgS, AgP> = {
  id: 'agent', tab: 'Агент', hash: 'agent', title: 'Существо в мире: всё вместе',
  dt: 1, unit: 'шаг', rate: 12, aspect: 1.45,
  canvasLabel: 'Мир 15 на 15 клеток с кормушками и агентом, рядом окно «что агент думает»',
  caption: 'Оранжевые кружки — кормушки, бирюзовое облако — запах, полупрозрачная бирюза на полу — карта памяти «здесь была еда». Справа: текущая мысль агента, сила Go и NoGo по признакам и дофамин по шагам.',
  streamLabel: 'Что агент думает (смены мыслей)',
  params: {
    regrow: { kind: 'range', label: 'Еда отрастает, шагов', min: 10, max: 300, step: 10, value: 60 },
    radius: { kind: 'range', label: 'Радиус запаха, клеток', min: 1, max: 8, step: 1, value: 3 },
    dopamine: { kind: 'range', label: 'Тонус дофамина', min: -0.7, max: 0.7, step: 0.05, value: 0, digits: 2 },
    lr: { kind: 'range', label: 'Скорость обучения ганглиев', min: 0, max: 0.5, step: 0.01, value: 0.08, digits: 2 },
    noise: { kind: 'range', label: 'Исследование, шум', min: 0, max: 1.5, step: 0.05, value: 0.3, digits: 2 },
    threshold: { kind: 'range', label: 'Порог зажигания мысли', min: 0.02, max: 0.9, step: 0.01, value: 0.2, digits: 2 },
    fatigue: { kind: 'range', label: 'Утомление мысли', min: 0, max: 0.3, step: 0.005, value: 0.03, digits: 3 },
    forget: { kind: 'range', label: 'Забывание карты мест', min: 0, max: 0.05, step: 0.0005, value: 0.002, digits: 4 },
    ctl: { kind: 'range', label: 'Сила контроля мысли', min: 0, max: 4, step: 0.1, value: 1.5, digits: 1 },
    memory: { kind: 'toggle', label: 'Гиппокамп включён (память мест)', value: true },
    random: { kind: 'toggle', label: 'Без мозга: случайные шаги', value: false },
  },
  defaultProbes: ['еды за 200 шагов', 'дофамин δ'],
  explain: {
    what: 'Сенсоры дают запах в четырёх соседних клетках и стены. Гиппокамп ведёт карту «где я ел». Три мысли соревнуются за рабочее пространство: «чую еду», «помню, где еда», «исследую»; победившая усиливает свои признаки — это внимание. Ганглии решают, какой шаг пропустить, по балансу Go и NoGo. После шага дофамин сообщает, стало ли лучше, чем ожидалось, и переучивает Go и NoGo.',
    tryit: 'Посмотри, как в первые сотни шагов агент бьётся о стены и бродит, а потом начинает ходить по кругу между кормушками. Выключи гиппокамп и уменьши радиус запаха до 1: еды станет заметно меньше. Опусти дофамин до −0.6: агент начнёт застывать на месте. Включи «случайные шаги», чтобы увидеть, сколько ест существо без мозга.',
    brain: 'Ни один модуль здесь не умеет «искать еду». Поведение возникает из связки: память подсказывает, внимание выбирает, ганглии снимают торможение, дофамин закрепляет удачное. Так же и у животных: крыса в лабиринте использует клетки места гиппокампа и дофаминовое обучение одновременно.',
  },
  init: agentInit,
  step(s, p) { agentStep(s, p); return s.bus; },
  probes(s) { return { 'еды за 200 шагов': foodRate(s), 'дофамин δ': s.brain.delta, 'ценность V': s.brain.V, 'мысль': s.brain.w, 'всего съедено': s.world.eaten }; },
  readouts(s) { return [{ label: 'еды за 200 шагов', value: String(foodRate(s)) }, { label: 'всего съедено', value: String(s.world.eaten) }, { label: 'ударов о стену', value: String(s.world.bumps) }, { label: 'шагов', value: String(s.t) }]; },
  stream: s => s.brain.stream.map(t => ({ text: THOUGHTS[t], mark: t === 1 ? 'da' as const : undefined })),
  actions: [
    { id: 'move', label: 'Перенести еду', run: s => { const w2 = worldInit(s.world.seed + 1 + randInt(s.rng, 1000)); s.world.fx.set(w2.fx); s.world.fy.set(w2.fy); s.world.food.fill(1); } },
    { id: 'forget', label: 'Стереть память мест', run: s => { s.brain.M.fill(0); } },
  ],
  draw(x, s, p, { w, h, k }) {
    const side = Math.min(h, w * 0.62), c = side / WS_, W = s.world, B = s.brain;
    for (let yy = 0; yy < WS_; yy++) for (let xx = 0; xx < WS_; xx++) {
      const X = xx * c, Y = yy * c;
      if (isWall(xx, yy)) { x.fillStyle = k.line; x.fillRect(X, Y, c, c); continue; }
      x.fillStyle = k.bg; x.fillRect(X + 0.5, Y + 0.5, c - 1, c - 1);
      const sm = smellAt(W, xx, yy, p.radius); if (sm > 0) { x.fillStyle = k.ex; x.globalAlpha = sm * 0.22; x.fillRect(X + 0.5, Y + 0.5, c - 1, c - 1); }
      const m = B.M[yy * WS_ + xx]; if (m > 0.03) { x.fillStyle = k.ex; x.globalAlpha = Math.min(0.7, m * 0.7); rrect(x, X + c * 0.3, Y + c * 0.3, c * 0.4, c * 0.4, 3); x.fill(); }
      x.globalAlpha = 1;
    }
    // след
    x.strokeStyle = k.mut; x.globalAlpha = 0.5; x.lineWidth = 2; x.beginPath();
    W.trail.forEach((q, i) => { const X = (q % WS_ + 0.5) * c, Y = (((q / WS_) | 0) + 0.5) * c; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.stroke(); x.globalAlpha = 1;
    for (let f = 0; f < NF; f++) { x.beginPath(); x.arc((W.fx[f] + 0.5) * c, (W.fy[f] + 0.5) * c, c * 0.32, 0, 7); x.fillStyle = W.food[f] ? k.da : k.bg; x.fill(); x.strokeStyle = k.da; x.lineWidth = 2; x.stroke(); }
    if (B.target >= 0) { x.strokeStyle = k.ex; x.setLineDash([4, 4]); x.lineWidth = 1.5; x.strokeRect((B.target % WS_) * c + 2, ((B.target / WS_) | 0) * c + 2, c - 4, c - 4); x.setLineDash([]); }
    const AX = (W.ax + 0.5) * c, AY = (W.ay + 0.5) * c;
    x.beginPath(); x.arc(AX, AY, c * 0.36, 0, 7); x.fillStyle = k.ink; x.fill();
    if (B.lastAction >= 0) { x.beginPath(); x.arc(AX + DX[B.lastAction] * c * 0.18, AY + DY[B.lastAction] * c * 0.18, c * 0.1, 0, 7); x.fillStyle = k.bg; x.fill(); }
    // окно мыслей
    const px = side + 16, pw = w - px; if (pw < 120) return;
    label(x, 'Что агент думает', px, 14, k.mut, 12);
    label(x, THOUGHTS[B.w], px, 40, k.ink, 18, 700);
    THOUGHTS.forEach((t, i) => { const Y = 62 + i * 26; label(x, t, px, Y + 9, i === B.w ? k.ink : k.mut, 12, i === B.w ? 600 : 400); bar(x, px, Y + 13, pw - 4, 6, Math.max(0, B.a[i] - B.f[i]), i === B.w ? k.ex : k.mut, k.line); });
    const names = ['запах', 'память', 'новизна', 'стена', 'смещение'], Y1 = 150;
    label(x, 'Go / NoGo по признакам', px, Y1, k.mut, 12);
    names.forEach((n, i) => { const Y = Y1 + 10 + i * 22; label(x, n, px, Y + 10, k.ink, 12); const bw = (pw - 70) / 2; bar(x, px + 64, Y + 2, bw - 2, 6, B.go[i] / 3, k.ex, k.line); bar(x, px + 64 + bw, Y + 2, bw - 2, 6, B.nogo[i] / 3, k.in, k.line); });
    const Y2 = Y1 + 10 + 5 * 22 + 14, gh = Math.max(30, h - Y2 - 4), mid = Y2 + gh / 2;
    label(x, 'дофамин δ', px, Y2 - 2, k.mut, 12);
    x.strokeStyle = k.line; x.lineWidth = 1; x.beginPath(); x.moveTo(px, mid); x.lineTo(w, mid); x.stroke();
    const bw = pw / 80; B.das.forEach((d, i) => { const hh = Math.min(1, Math.abs(d)) * (gh / 2 - 2); x.fillStyle = d >= 0 ? k.da : k.in; x.fillRect(px + i * bw, d >= 0 ? mid - hh : mid, Math.max(1, bw - 1), hh); });
  },
};
