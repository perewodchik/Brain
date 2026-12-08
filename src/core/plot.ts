import type { ColorToken, FigureData, Palette } from './types';

/** Примитивы научных рисунков на Canvas: оси с круглыми делениями, линии, растры, полосы. */
export const SANS = '"IBM Plex Sans", system-ui, sans-serif';
export const MONO = '"IBM Plex Mono", ui-monospace, monospace';
export interface Box { x: number; y: number; w: number; h: number }
type C = CanvasRenderingContext2D;

export function color(k: Palette, c: ColorToken | string): string {
  if (c[0] === 'c' && c.length === 2) return k.cat[+c[1]] ?? k.ink;
  return (k as any)[c] ?? c;
}
export function text(x: C, s: string, X: number, Y: number, o: { size?: number; color?: string; weight?: number; align?: CanvasTextAlign; base?: CanvasTextBaseline; mono?: boolean } = {}) {
  x.font = `${o.weight ?? 400} ${o.size ?? 12}px ${o.mono ? MONO : SANS}`;
  x.fillStyle = o.color ?? '#000'; x.textAlign = o.align ?? 'left'; x.textBaseline = o.base ?? 'alphabetic'; x.fillText(s, X, Y);
}
export function niceTicks(lo: number, hi: number, n = 5): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  const step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  const out: number[] = []; for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(10));
  return out;
}
export const fmtTick = (v: number) => (Math.abs(v) >= 1e4 ? v.toExponential(0) : String(+v.toPrecision(4)).replace('-', '−'));

export interface AxOpts {
  title?: string; xLabel?: string; yLabel?: string; xTicks?: number[] | false; yTicks?: number[] | false;
  xFmt?: (v: number) => string; yFmt?: (v: number) => string; grid?: boolean; left?: number; right?: number; bottom?: number; noXAxis?: boolean;
}
/** Оси панели. Внутренняя область — ax.in. */
export class Axes {
  in: Box;
  constructor(public c: C, public box: Box, public xr: [number, number], public yr: [number, number], public k: Palette, public o: AxOpts = {}) {
    const L = o.left ?? (o.yTicks === false ? 8 : 44), B = o.noXAxis ? 6 : o.bottom ?? (o.xLabel ? 34 : 20), T = o.title ? 20 : 6;
    this.in = { x: box.x + L, y: box.y + T, w: Math.max(10, box.w - L - (o.right ?? 8)), h: Math.max(10, box.h - T - B) };
  }
  X = (v: number) => this.in.x + ((v - this.xr[0]) / (this.xr[1] - this.xr[0] || 1)) * this.in.w;
  Y = (v: number) => this.in.y + this.in.h - ((v - this.yr[0]) / (this.yr[1] - this.yr[0] || 1)) * this.in.h;
  draw() {
    const { c, k, o, in: b } = this;
    if (o.title) text(c, o.title, this.box.x, this.box.y + 12, { size: 12, weight: 600, color: k.ink });
    const yt = o.yTicks === false ? [] : o.yTicks ?? niceTicks(this.yr[0], this.yr[1], b.h < 80 ? 2 : 4);
    const xt = o.xTicks === false || o.noXAxis ? [] : o.xTicks ?? niceTicks(this.xr[0], this.xr[1], Math.max(2, Math.floor(b.w / 90)));
    c.lineWidth = 1;
    if (o.grid !== false) { c.strokeStyle = k.rule; c.globalAlpha = 0.6; for (const v of yt) { const Y = Math.round(this.Y(v)) + 0.5; c.beginPath(); c.moveTo(b.x, Y); c.lineTo(b.x + b.w, Y); c.stroke(); } c.globalAlpha = 1; }
    c.strokeStyle = k.ink2; c.beginPath();
    if (o.yTicks !== false) { c.moveTo(b.x + 0.5, b.y); c.lineTo(b.x + 0.5, b.y + b.h); }
    if (!o.noXAxis) { c.moveTo(b.x, b.y + b.h + 0.5); c.lineTo(b.x + b.w, b.y + b.h + 0.5); }
    c.stroke();
    for (const v of yt) { const Y = this.Y(v); c.beginPath(); c.moveTo(b.x - 3, Y); c.lineTo(b.x, Y); c.stroke(); text(c, (o.yFmt ?? fmtTick)(v), b.x - 5, Y, { size: 10.5, mono: true, color: k.ink2, align: 'right', base: 'middle' }); }
    for (const v of xt) { const X = this.X(v); c.beginPath(); c.moveTo(X, b.y + b.h); c.lineTo(X, b.y + b.h + 3); c.stroke(); text(c, (o.xFmt ?? fmtTick)(v), X, b.y + b.h + 14, { size: 10.5, mono: true, color: k.ink2, align: 'center' }); }
    if (o.xLabel && !o.noXAxis) text(c, o.xLabel, b.x + b.w, b.y + b.h + 29, { size: 11, color: k.ink2, align: 'right' });
    if (o.yLabel) text(c, o.yLabel, b.x + 4, b.y + 10, { size: 11, color: k.ink2 });
    return this;
  }
  clip(f: () => void) { const c = this.c, b = this.in; c.save(); c.beginPath(); c.rect(b.x, b.y - 2, b.w + 1, b.h + 4); c.clip(); f(); c.restore(); }
  line(xs: ArrayLike<number> | ((i: number) => number), ys: ArrayLike<number>, col: string, o: { width?: number; dash?: number[]; n?: number } = {}) {
    const c = this.c, n = o.n ?? ys.length; if (n < 1) return;
    this.clip(() => {
      c.strokeStyle = col; c.lineWidth = o.width ?? 1.5; c.setLineDash(o.dash ?? []); c.lineJoin = 'round'; c.beginPath();
      let started = false;
      for (let i = 0; i < n; i++) { const xv = typeof xs === 'function' ? xs(i) : xs[i], yv = ys[i]; if (!isFinite(yv)) { started = false; continue; } const X = this.X(xv), Y = this.Y(yv); if (started) c.lineTo(X, Y); else { c.moveTo(X, Y); started = true; } }
      c.stroke(); c.setLineDash([]);
    });
  }
  hline(y: number, col: string, label?: string, dash = [4, 3]) {
    const c = this.c, Y = Math.round(this.Y(y)) + 0.5, b = this.in;
    c.strokeStyle = col; c.lineWidth = 1; c.setLineDash(dash); c.beginPath(); c.moveTo(b.x, Y); c.lineTo(b.x + b.w, Y); c.stroke(); c.setLineDash([]);
    if (label) text(c, label, b.x + b.w - 2, Y - 4, { size: 10.5, color: col, align: 'right' });
  }
  vline(x: number, col: string, label?: string, dash = [4, 3]) {
    const c = this.c, X = Math.round(this.X(x)) + 0.5, b = this.in;
    c.strokeStyle = col; c.lineWidth = 1; c.setLineDash(dash); c.beginPath(); c.moveTo(X, b.y); c.lineTo(X, b.y + b.h); c.stroke(); c.setLineDash([]);
    if (label) text(c, label, X + 4, b.y + 24, { size: 10.5, color: col });
  }
  band(xs: ArrayLike<number>, lo: ArrayLike<number>, hi: ArrayLike<number>, col: string, alpha = 0.18) {
    const c = this.c; this.clip(() => {
      c.fillStyle = col; c.globalAlpha = alpha; c.beginPath();
      for (let i = 0; i < xs.length; i++) { const X = this.X(xs[i]), Y = this.Y(hi[i]); i ? c.lineTo(X, Y) : c.moveTo(X, Y); }
      for (let i = xs.length - 1; i >= 0; i--) c.lineTo(this.X(xs[i]), this.Y(lo[i]));
      c.closePath(); c.fill(); c.globalAlpha = 1;
    });
  }
  dots(xs: ArrayLike<number>, ys: ArrayLike<number>, col: string, r = 2.5, fill = true) {
    const c = this.c; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 1.2;
    for (let i = 0; i < xs.length; i++) { if (!isFinite(ys[i])) continue; c.beginPath(); c.arc(this.X(xs[i]), this.Y(ys[i]), r, 0, 7); fill ? c.fill() : c.stroke(); }
  }
  /** Подпись у правого конца линии. */
  endLabel(y: number, s: string, col: string, dy = 0) { text(this.c, s, this.in.x + this.in.w + 4, this.Y(y) + 4 + dy, { size: 11, color: col, weight: 500 }); }
}

/** Раскладка: панели в строку на широком холсте, в столбец на узком. */
export function split(b: Box, n: number, gap = 16, vertical = false): Box[] {
  const out: Box[] = [];
  if (vertical) { const h = (b.h - gap * (n - 1)) / n; for (let i = 0; i < n; i++) out.push({ x: b.x, y: b.y + i * (h + gap), w: b.w, h }); }
  else { const w = (b.w - gap * (n - 1)) / n; for (let i = 0; i < n; i++) out.push({ x: b.x + i * (w + gap), y: b.y, w, h: b.h }); }
  return out;
}
export const rows = (b: Box, hs: number[], gap = 12): Box[] => {
  const tot = hs.reduce((a, v) => a + v, 0), free = b.h - gap * (hs.length - 1); let y = b.y;
  return hs.map(h => { const r = { x: b.x, y, w: b.w, h: (free * h) / tot }; y += r.h + gap; return r; });
};
export const cols = (b: Box, ws: number[], gap = 16): Box[] => {
  const tot = ws.reduce((a, v) => a + v, 0), free = b.w - gap * (ws.length - 1); let x = b.x;
  return ws.map(w => { const r = { x, y: b.y, w: (free * w) / tot, h: b.h }; x += r.w + gap; return r; });
};

/** Рисунок результата расчётного опыта. */
export function drawFigure(c: C, w: number, h: number, f: FigureData, k: Palette) {
  c.clearRect(0, 0, w, h);
  if (f.kind === 'traces' && f.traces) {
    const n = f.traces.length, ph = h / n;
    f.traces.forEach((tr, i) => {
      const ax = new Axes(c, { x: 0, y: i * ph, w: w - 70, h: ph }, [tr.x[0], tr.x[tr.x.length - 1]], f.yRange ?? [-80, 40], k, { noXAxis: i < n - 1, xLabel: i === n - 1 ? f.xLabel : undefined, yTicks: [-60, 0], left: 40 }).draw();
      ax.line(tr.x, tr.y, color(k, tr.color), { width: 1.2 });
      text(c, tr.title, ax.in.x + ax.in.w + 8, ax.in.y + 14, { size: 12, weight: 600, color: color(k, tr.color) });
      if (tr.note) text(c, tr.note, ax.in.x + ax.in.w + 8, ax.in.y + 29, { size: 10.5, color: k.ink2 });
    });
    text(c, f.yLabel, 0, 10, { size: 11, color: k.ink2 });
    return;
  }
  const right = Math.min(150, Math.max(70, w * 0.18));
  if (f.kind === 'bars' && f.categories) {
    const ys = f.series.flatMap(s => s.y.map((v, i) => v + (s.sd?.[i] ?? 0)));
    const yr: [number, number] = f.yRange ?? [0, Math.max(1e-9, ...ys) * 1.1];
    const ax = new Axes(c, { x: 0, y: 0, w: w - right / 2, h }, [0, f.categories.length], yr, k, { xTicks: false, yLabel: f.yLabel, bottom: 34 }).draw();
    const ns = f.series.length, slot = ax.in.w / f.categories.length, bw = Math.min(46, (slot * 0.7) / ns);
    f.categories.forEach((cat, i) => {
      f.series.forEach((s, j) => {
        const X = ax.in.x + slot * i + slot / 2 - (ns * bw) / 2 + j * bw, Y = ax.Y(s.y[i]);
        c.fillStyle = color(k, s.color); c.fillRect(X + 1, Y, bw - 2, ax.Y(yr[0]) - Y);
        const e = s.sd?.[i]; if (e) { c.strokeStyle = k.ink; c.lineWidth = 1; const cx = X + bw / 2; c.beginPath(); c.moveTo(cx, ax.Y(s.y[i] - e)); c.lineTo(cx, ax.Y(s.y[i] + e)); c.moveTo(cx - 4, ax.Y(s.y[i] + e)); c.lineTo(cx + 4, ax.Y(s.y[i] + e)); c.moveTo(cx - 4, ax.Y(s.y[i] - e)); c.lineTo(cx + 4, ax.Y(s.y[i] - e)); c.stroke(); }
      });
      text(c, cat, ax.in.x + slot * i + slot / 2, ax.in.y + ax.in.h + 15, { size: 11.5, color: k.ink, align: 'center' });
    });
    if (ns > 1) f.series.forEach((s, j) => text(c, '■ ' + s.name, ax.in.x + ax.in.w - 4, ax.in.y + 12 + j * 15, { size: 11, color: color(k, s.color), align: 'right' }));
    return;
  }
  const xs = f.x ?? [];
  const all = f.series.flatMap(s => s.y.flatMap((v, i) => [v - (s.sd?.[i] ?? 0), v + (s.sd?.[i] ?? 0)])).filter(isFinite);
  const yr: [number, number] = f.yRange ?? [Math.min(0, ...all), Math.max(...all) * 1.05 || 1];
  const xr: [number, number] = f.xRange ?? [xs[0], xs[xs.length - 1]];
  const ax = new Axes(c, { x: 0, y: 0, w: w - right, h }, xr, yr, k, { xLabel: f.xLabel, yLabel: f.yLabel }).draw();
  for (const r of f.refLines ?? []) { if (r.x != null) ax.vline(r.x, k.ink2, r.label); if (r.y != null) ax.hline(r.y, k.ink2, r.label); }
  const used: number[] = [];
  for (const s of f.series) {
    const col = color(k, s.color);
    if (s.sd) ax.band(xs, s.y.map((v, i) => v - s.sd![i]), s.y.map((v, i) => v + s.sd![i]), col);
    ax.line(xs, s.y, col, { dash: s.dashed ? [5, 4] : undefined }); ax.dots(xs, s.y, col, 2.2);
    let ly = ax.Y(s.y[s.y.length - 1]); for (const u of used) if (Math.abs(u - ly) < 14) ly = u + 14; used.push(ly);
    text(c, s.name, ax.in.x + ax.in.w + 6, ly + 4, { size: 11, color: col, weight: 500 });
  }
}
