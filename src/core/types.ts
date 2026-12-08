import type { Rng } from './rng';

export type ParamDef =
  | { kind: 'range'; label: string; min: number; max: number; step: number; value: number; unit?: string; digits?: number; note?: string }
  | { kind: 'toggle'; label: string; value: boolean; note?: string }
  | { kind: 'select'; label: string; value: number; options: { v: number; t: string }[]; note?: string };

export type Params = Record<string, number | boolean>;
export type ParamSpec<P extends Params> = { [K in keyof P]: ParamDef };

/** Состояние модели — только данные: клонируется, передаётся в поток, сохраняется. */
export interface State { rng: Rng; t: number; seed: number }

export interface Palette { paper: string; ink: string; ink2: string; rule: string; wash: string; exc: string; inh: string; rew: string; cat: string[] }
export interface View { w: number; h: number; k: Palette }
export interface PointerInfo { type: 'down' | 'move' | 'up'; x: number; y: number; w: number; h: number }

/** run() может вернуть 'play', чтобы включить воспроизведение (действие запускает процесс). */
export interface Action<S, P> { id: string; label: string; run(s: S, p: P): void | 'play'; title?: string }

export type ColorToken = 'ink' | 'ink2' | 'exc' | 'inh' | 'rew' | 'c0' | 'c1' | 'c2' | 'c3' | 'c4' | 'c5';
export interface Series { name: string; y: number[]; sd?: number[]; color: ColorToken; dashed?: boolean }
export interface FigureData {
  kind: 'xy' | 'bars' | 'traces';
  title?: string; xLabel: string; yLabel: string;
  x?: number[]; categories?: string[];
  series: Series[];
  xRange?: [number, number]; yRange?: [number, number];
  refLines?: { x?: number; y?: number; label: string }[];
  /** для 'traces': малые панели, у каждой x — время */
  traces?: { title: string; x: number[]; y: number[]; color: ColorToken; note?: string }[];
  summary: string;
}

export interface ScriptItem<S, P> { at: number; label: string; run?(s: S, p: P): void }
export interface Experiment<S, P> {
  id: string; title: string; question: string; hypothesis: string; procedure: string[];
  kind: 'live' | 'compute';
  seed?: number; params?: Partial<P>; duration?: number; span?: string; script?: ScriptItem<S, P>[];
  result?(s: S, p: P): string;
  compute?(progress: (f: number) => void): FigureData;
}

export type Level = 'Клетка' | 'Сеть' | 'Система' | 'Поведение';

export interface Model<S extends State = any, P extends Params = any> {
  id: string; hash: string; level: Level; title: string; short: string; question: string;
  intro: string[]; equations: string; schematic: string; caption: string;
  explains: string; limits: string; refs: string[];
  dt: number; unit: string; rate: number;
  height(w: number): number;
  params: ParamSpec<P>; main: (keyof P & string)[];
  init(p: P, seed: number): S;
  step(s: S, p: P): void;
  draw(ctx: CanvasRenderingContext2D, s: S, p: P, v: View): void;
  status(s: S, p: P): string;
  series(s: S, p: P): Record<string, number>;
  actions?: Action<S, P>[];
  pointer?(s: S, p: P, e: PointerInfo): boolean;
  onParam?(s: S, p: P, key: string): void;
  /** Пауза, которую модель ставит сама (например, вспоминание сошлось). */
  done?(s: S, p: P): boolean;
  experiments: Experiment<S, P>[];
}

export function defaults<P extends Params>(spec: ParamSpec<P>): P {
  const p: Params = {};
  for (const k in spec) p[k] = spec[k].value;
  return p as P;
}
export function run<S extends State, P extends Params>(m: Model<S, P>, s: S, p: P, n: number) { for (let i = 0; i < n; i++) m.step(s, p); return s; }
