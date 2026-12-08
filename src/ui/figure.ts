import type { FigureData } from '../core/types';
import { drawFigure } from '../core/plot';
import { palette } from './theme';

/** Холст для рисунка расчётного опыта: подстраивается под ширину и тему. */
export class FigureView {
  canvas = document.createElement('canvas');
  constructor(public data: FigureData, label: string) {
    this.canvas.setAttribute('role', 'img'); this.canvas.setAttribute('aria-label', label + '. ' + data.summary);
  }
  height(w: number) { return this.data.kind === 'traces' ? (this.data.traces?.length ?? 1) * 86 + 30 : Math.max(240, Math.min(340, w * 0.45)); }
  draw() {
    const w = this.canvas.parentElement?.clientWidth || 600, h = this.height(w), dpr = Math.min(3, devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    const c = this.canvas.getContext('2d')!; c.setTransform(dpr, 0, 0, dpr, 0, 0); drawFigure(c, w, h, this.data, palette());
  }
}
export function figureCsv(f: FigureData) {
  const q = (s: string) => '"' + s.replace(/"/g, '""') + '"', n = (v: number) => (Number.isFinite(v) ? String(v) : '');
  if (f.kind === 'traces' && f.traces) {
    const head = [f.xLabel, ...f.traces.map(t => `${t.title}: ${f.yLabel}`)], len = Math.max(...f.traces.map(t => t.x.length));
    const rows = Array.from({ length: len }, (_, i) => [n(f.traces![0].x[i]), ...f.traces!.map(t => n(t.y[i]))].join(','));
    return [head.map(q).join(','), ...rows].join('\n');
  }
  const cols = f.series.flatMap(s => (s.sd ? [s.name, s.name + ' (ст. откл.)'] : [s.name]));
  const xs: (string | number)[] = f.kind === 'bars' ? f.categories ?? [] : f.x ?? [];
  const head = [f.kind === 'bars' ? 'условие' : f.xLabel, ...cols.map(c => `${c}: ${f.yLabel}`)];
  const rows = xs.map((x, i) => [typeof x === 'string' ? q(x) : n(x), ...f.series.flatMap(s => (s.sd ? [n(s.y[i]), n(s.sd[i])] : [n(s.y[i])]))].join(','));
  return [head.map(q).join(','), ...rows].join('\n');
}
