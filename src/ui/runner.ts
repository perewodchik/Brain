import type { Model, Params, Experiment, State } from '../core/types';
import { defaults } from '../core/types';
import { palette } from './theme';

/** Состояние страницы модели, которое переживает уход со страницы (P-12г). */
export interface Session { m: Model; p: Params; s: State; seed: number; steps: number; rec: { t: number[]; rows: Record<string, number>[] } }
export function newSession(m: Model, seed = 1, p?: Params): Session {
  const params = p ?? defaults(m.params);
  return { m, p: params, s: m.init(params, seed), seed, steps: 0, rec: { t: [], rows: [] } };
}

interface Live { exp: Experiment<any, any>; n: number; done: (text: string) => void; label: string }
const REC_MAX = 2000;

/** Цикл воспроизведения: фиксированный шаг, бюджет кадра 10 мс, сценарии живых опытов. */
export class Runner {
  playing = false; speed = 1; live: Live | null = null;
  private acc = 0; private last = 0; private raf = 0; private dirty = true; private lastStatus = 0;
  private ctx: CanvasRenderingContext2D; private w = 0; private h = 0; private recEvery: number;
  onStatus: (text: string) => void = () => {};
  onPlayState: (playing: boolean) => void = () => {};
  onLive: (label: string | null, i: number, n: number) => void = () => {};

  constructor(public ses: Session, private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.recEvery = Math.max(1, Math.round(ses.m.rate / 50));
  }
  get m() { return this.ses.m; }
  resize() {
    if (!this.canvas.parentElement) return;
    const w = this.canvas.parentElement.clientWidth, h = this.m.height(w), dpr = Math.min(3, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.dirty = true;
  }
  start() { this.last = performance.now(); const loop = (t: number) => { this.frame(t); this.raf = requestAnimationFrame(loop); }; this.raf = requestAnimationFrame(loop); }
  stop() { cancelAnimationFrame(this.raf); this.setPlaying(false); }
  setPlaying(v: boolean) { if (this.playing === v) return; this.playing = v; this.acc = 0; this.last = performance.now(); this.onPlayState(v); }
  redraw() { this.dirty = true; }

  /** Один шаг модели с записью датчиков и сценарием опыта. */
  private tick() {
    const { m, s, p } = this.ses;
    if (this.live) {
      for (const it of this.live.exp.script ?? []) if (it.at === this.live.n) { it.run?.(s, p); if (it.label) this.live.label = it.label; }
    }
    m.step(s, p); this.ses.steps++;
    if (this.ses.steps % this.recEvery === 0) {
      const r = this.ses.rec; r.t.push(this.ses.steps * m.dt); r.rows.push(m.series(s, p));
      if (r.t.length > REC_MAX) { r.t.shift(); r.rows.shift(); }
    }
    if (this.live) {
      this.live.n++;
      if (this.live.n >= (this.live.exp.duration ?? 0)) { const L = this.live; this.live = null; this.setPlaying(false); this.onLive(null, 0, 0); L.done(L.exp.result?.(s, p) ?? ''); this.status(true); return false; }
    } else if (m.done?.(s, p)) { this.setPlaying(false); return false; }
    return true;
  }
  stepOnce() { this.setPlaying(false); this.tick(); this.dirty = true; this.status(true); }
  private frame(now: number) {
    const dt = Math.min(100, now - this.last); this.last = now;
    if (this.playing) {
      this.acc += (dt / 1000) * this.m.rate * this.speed;
      const t0 = performance.now();
      while (this.acc >= 1 && performance.now() - t0 < 10) { this.acc -= 1; if (!this.tick()) { this.acc = 0; break; } }
      if (this.acc > 5) this.acc = 0;
      this.dirty = true;
      if (this.live) this.onLive(this.live.label, this.live.n, this.live.exp.duration ?? 0);
    }
    if (this.dirty) { this.draw(); this.dirty = false; this.status(false); }
  }
  draw() { this.ctx.clearRect(0, 0, this.w, this.h); this.m.draw(this.ctx, this.ses.s, this.ses.p, { w: this.w, h: this.h, k: palette() }); }
  status(force: boolean) { const now = performance.now(); if (!force && now - this.lastStatus < 200) return; this.lastStatus = now; this.onStatus(this.m.status(this.ses.s, this.ses.p)); }

  reset(seed = this.ses.seed) {
    this.cancelLive();
    this.ses.seed = seed; this.ses.s = this.m.init(this.ses.p, seed); this.ses.steps = 0; this.ses.rec = { t: [], rows: [] };
    this.dirty = true; this.status(true);
  }
  runLive(exp: Experiment<any, any>, p: Params, done: (text: string) => void) {
    this.cancelLive();
    Object.assign(this.ses.p, defaults(this.m.params), exp.params ?? {});
    this.reset(exp.seed ?? this.ses.seed);
    void p;
    this.live = { exp, n: 0, done, label: exp.script?.[0]?.label ?? exp.title };
    this.onLive(this.live.label, 0, exp.duration ?? 0);
    this.setPlaying(true);
  }
  cancelLive() { if (this.live) { this.live = null; this.onLive(null, 0, 0); } }
  pointer(type: 'down' | 'move' | 'up', x: number, y: number) {
    if (this.m.pointer?.(this.ses.s, this.ses.p, { type, x, y, w: this.w, h: this.h })) { this.dirty = true; this.status(true); }
  }
  png() { return new Promise<Blob | null>(res => this.canvas.toBlob(res)); }
  csv() {
    const r = this.ses.rec; if (!r.rows.length) return '';
    const keys = Object.keys(r.rows[0]), head = [`время, ${this.m.unit}`, ...keys];
    return [head.map(q).join(','), ...r.rows.map((row, i) => [num(r.t[i]), ...keys.map(k => num(row[k]))].join(','))].join('\n');
  }
}
const q = (s: string) => '"' + s.replace(/"/g, '""') + '"';
const num = (v: number) => (Number.isFinite(v) ? String(+v.toPrecision(6)) : '');
