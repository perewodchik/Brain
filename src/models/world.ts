import { makeRng, randInt, type Rng } from '../core/rng';

/** Мир агента: решётка 15×15 со стенами по краю, 3 кормушки, запах. Чистые функции над данными. */
export const WS = 15, NF = 3, RADIUS = 3;
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
export const DIRS = ['вверх', 'вправо', 'вниз', 'влево'];
export interface World { t: number; ax: number; ay: number; fx: Int16Array; fy: Int16Array; food: Int8Array; regrowAt: Float32Array; eaten: number; bumps: number; lastAte: number; lastBump: number; trail: number[] }
export const isWall = (x: number, y: number) => x <= 0 || y <= 0 || x >= WS - 1 || y >= WS - 1;
export function smellAt(w: World, x: number, y: number) {
  let m = 0; for (let f = 0; f < NF; f++) if (w.food[f]) { const d = Math.abs(w.fx[f] - x) + Math.abs(w.fy[f] - y); m = Math.max(m, 1 - d / (RADIUS + 1)); }
  return Math.max(0, m);
}
export function placeFood(r: Rng, fx: Int16Array, fy: Int16Array) {
  for (let f = 0; f < NF; f++) for (let tries = 0; tries < 200; tries++) {
    const x = 2 + randInt(r, WS - 4), y = 2 + randInt(r, WS - 4);
    let ok = Math.abs(x - 7) + Math.abs(y - 7) > 3;
    for (let g = 0; g < f; g++) if (Math.abs(fx[g] - x) + Math.abs(fy[g] - y) < 7) ok = false;
    fx[f] = x; fy[f] = y; if (ok) break;
  }
}
export function worldInit(seed: number): World {
  const fx = new Int16Array(NF), fy = new Int16Array(NF); placeFood(makeRng(seed), fx, fy);
  return { t: 0, ax: 7, ay: 7, fx, fy, food: new Int8Array(NF).fill(1), regrowAt: new Float32Array(NF), eaten: 0, bumps: 0, lastAte: 0, lastBump: 0, trail: [] };
}
/** Сенсоры: 0–3 запах в соседних клетках, 4–7 стена, 8 запах здесь, 9 съел, 10–11 координаты, 12 удар о стену. */
export function sense(w: World) {
  const o = new Float32Array(13);
  for (let d = 0; d < 4; d++) { const x = w.ax + DX[d], y = w.ay + DY[d]; o[d] = isWall(x, y) ? 0 : smellAt(w, x, y); o[4 + d] = isWall(x, y) ? 1 : 0; }
  o[8] = smellAt(w, w.ax, w.ay); o[9] = w.lastAte; o[10] = w.ax; o[11] = w.ay; o[12] = w.lastBump;
  return o;
}
export function worldStep(w: World, regrow: number, action: number) {
  w.t++; w.lastAte = 0; w.lastBump = 0;
  for (let f = 0; f < NF; f++) if (!w.food[f] && w.t >= w.regrowAt[f]) w.food[f] = 1;
  if (action >= 0 && action < 4) { const x = w.ax + DX[action], y = w.ay + DY[action]; if (isWall(x, y)) { w.bumps++; w.lastBump = 1; } else { w.ax = x; w.ay = y; } }
  for (let f = 0; f < NF; f++) if (w.food[f] && w.fx[f] === w.ax && w.fy[f] === w.ay) { w.food[f] = 0; w.regrowAt[f] = w.t + regrow; w.eaten++; w.lastAte = 1; }
  w.trail.push(w.ay * WS + w.ax); if (w.trail.length > 40) w.trail.shift();
}
