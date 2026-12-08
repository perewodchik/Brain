/** Детерминированный генератор sfc32. Состояние — Uint32Array(4), живёт в состоянии модуля. */
export type Rng = Uint32Array;

export function makeRng(seed: number): Rng {
  const r = new Uint32Array(4);
  r[0] = 0x9e3779b9; r[1] = 0x243f6a88; r[2] = 0xb7e15162; r[3] = (seed >>> 0) ^ 0xdeadbeef;
  for (let i = 0; i < 15; i++) next(r);
  return r;
}

export function next(r: Rng): number {
  const a = r[0], b = r[1], c = r[2], d = r[3];
  const t = (((a + b) >>> 0) + d) >>> 0;
  r[3] = (d + 1) >>> 0;
  r[0] = b ^ (b >>> 9);
  r[1] = (c + (c << 3)) >>> 0;
  const c2 = ((c << 21) | (c >>> 11)) >>> 0;
  r[2] = (c2 + t) >>> 0;
  return t;
}

/** [0, 1) */
export const rand = (r: Rng) => next(r) / 4294967296;
export const randInt = (r: Rng, n: number) => Math.floor(rand(r) * n);
export function randn(r: Rng): number {
  let u = rand(r);
  if (u < 1e-12) u = 1e-12;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand(r));
}
export function shuffle<T>(r: Rng, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(r, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** Отдельный поток из основного: новый генератор, засеянный текущим. */
export const fork = (r: Rng) => makeRng(next(r));
