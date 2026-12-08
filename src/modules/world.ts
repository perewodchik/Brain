import type { BrainModule, ModuleState } from '../core/types';
import { makeRng, randInt } from '../core/rng';

/** 2D-мир: решётка со стенами по краю, кормушки, запах. Вход 'agent.action', выход 'world.sense'. */
export const WS_ = 15, NF = 3;
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export interface WorldS extends ModuleState {
  ax: number; ay: number; fx: Int16Array; fy: Int16Array; food: Int8Array; regrowAt: Float32Array;
  eaten: number; bumps: number; lastAte: number; lastBump: number; trail: number[];
}
export type WorldP = { regrow: number; radius: number };

export const isWall = (x: number, y: number) => x <= 0 || y <= 0 || x >= WS_ - 1 || y >= WS_ - 1;
export function smellAt(w: WorldS, x: number, y: number, radius: number) {
  let m = 0; for (let f = 0; f < NF; f++) if (w.food[f]) { const d = Math.abs(w.fx[f] - x) + Math.abs(w.fy[f] - y); m = Math.max(m, 1 - d / (radius + 1)); }
  return Math.max(0, m);
}
export function worldInit(seed: number): WorldS {
  const r = makeRng(seed), fx = new Int16Array(NF), fy = new Int16Array(NF);
  for (let f = 0; f < NF; f++) {
    for (let tries = 0; tries < 200; tries++) {
      const x = 2 + randInt(r, WS_ - 4), y = 2 + randInt(r, WS_ - 4);
      let ok = Math.abs(x - 7) + Math.abs(y - 7) > 3;
      for (let g = 0; g < f; g++) if (Math.abs(fx[g] - x) + Math.abs(fy[g] - y) < 7) ok = false;
      fx[f] = x; fy[f] = y; if (ok) break;
    }
  }
  return { rng: r, t: 0, seed, ax: 7, ay: 7, fx, fy, food: new Int8Array(NF).fill(1), regrowAt: new Float32Array(NF), eaten: 0, bumps: 0, lastAte: 0, lastBump: 0, trail: [] };
}
/** Сенсоры: запах в 4 соседних клетках, стена в 4 направлениях, запах здесь, съел ли, координаты (клетки места). */
export function sense(w: WorldS, radius: number) {
  const o = new Float32Array(13);
  for (let d = 0; d < 4; d++) { const x = w.ax + DX[d], y = w.ay + DY[d]; o[d] = isWall(x, y) ? 0 : smellAt(w, x, y, radius); o[4 + d] = isWall(x, y) ? 1 : 0; }
  o[8] = smellAt(w, w.ax, w.ay, radius); o[9] = w.lastAte; o[10] = w.ax; o[11] = w.ay; o[12] = w.lastBump;
  return o;
}
export function worldStep(w: WorldS, p: WorldP, action: number) {
  w.t++; w.lastAte = 0; w.lastBump = 0;
  for (let f = 0; f < NF; f++) if (!w.food[f] && w.t >= w.regrowAt[f]) w.food[f] = 1;
  if (action >= 0 && action < 4) {
    const x = w.ax + DX[action], y = w.ay + DY[action];
    if (isWall(x, y)) { w.bumps++; w.lastBump = 1; } else { w.ax = x; w.ay = y; }
  }
  for (let f = 0; f < NF; f++) if (w.food[f] && w.fx[f] === w.ax && w.fy[f] === w.ay) { w.food[f] = 0; w.regrowAt[f] = w.t + p.regrow; w.eaten++; w.lastAte = 1; }
  w.trail.push(w.ay * WS_ + w.ax); if (w.trail.length > 40) w.trail.shift();
}

export const world: BrainModule<WorldS, WorldP> = {
  id: 'world', tab: 'Мир', hash: 'world', title: 'Мир', dt: 1, unit: 'шаг', rate: 10, aspect: 1, canvasLabel: 'Мир', caption: '',
  params: { regrow: { kind: 'range', label: 'Еда отрастает, шагов', min: 10, max: 300, step: 10, value: 60 }, radius: { kind: 'range', label: 'Радиус запаха, клеток', min: 1, max: 8, step: 1, value: 3 } },
  explain: { what: '', tryit: '', brain: '' },
  init: (_p, seed) => worldInit(seed),
  step(s, p, inputs) { const a = inputs?.['agent.action']; worldStep(s, p, a ? a[0] : -1); return { 'world.sense': sense(s, p.radius) }; },
  probes: s => ({ 'съедено': s.eaten }), draw() { /* рисует агент */ },
};
