export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
export const mean = (a: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; };
export const sd = (a: ArrayLike<number>) => { const m = mean(a); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2; return a.length > 1 ? Math.sqrt(s / (a.length - 1)) : 0; };
export function corr(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}
export const argmax = (a: ArrayLike<number>) => { let k = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[k]) k = i; return k; };
export const range = (a: number, b: number, step: number) => { const r: number[] = []; for (let x = a; x <= b + step * 1e-6; x += step) r.push(+x.toFixed(6)); return r; };

/** Спектр мощности (БПФ по основанию 2, окно Ханна). Возвращает мощность для частот 0..fs/2. */
export function powerSpectrum(x: ArrayLike<number>, n: number): Float64Array {
  const re = new Float64Array(n), im = new Float64Array(n), m = mean(x);
  for (let i = 0; i < n; i++) re[i] = ((x[i] ?? m) - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  const p = new Float64Array(n / 2 + 1); for (let i = 0; i <= n / 2; i++) p[i] = (re[i] ** 2 + im[i] ** 2) / n; return p;
}

/** Кольцевой буфер фиксированной длины, хранится как данные (клонируемый). */
export interface Ring { d: Float32Array; head: number; len: number }
export const ring = (n: number): Ring => ({ d: new Float32Array(n), head: 0, len: 0 });
export function push(r: Ring, v: number) { r.d[r.head] = v; r.head = (r.head + 1) % r.d.length; if (r.len < r.d.length) r.len++; }
/** i-й элемент с конца: 0 — последний. */
export const back = (r: Ring, i: number) => r.d[(r.head - 1 - i + 2 * r.d.length) % r.d.length];
/** i-й элемент от начала хранимого окна. */
export const at = (r: Ring, i: number) => r.d[(r.head - r.len + i + 2 * r.d.length) % r.d.length];
