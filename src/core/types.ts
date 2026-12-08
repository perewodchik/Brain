import type { Rng } from './rng';

export type Signals = Record<string, Float32Array>;

export type ParamDef =
  | { kind: 'range'; label: string; min: number; max: number; step: number; value: number; unit?: string; digits?: number; hint?: string }
  | { kind: 'toggle'; label: string; value: boolean; hint?: string }
  | { kind: 'select'; label: string; value: number; options: string[]; hint?: string };

export type Params = Record<string, number | boolean>;
export type ParamSpec<P extends Params> = { [K in keyof P]: ParamDef };

/** Состояние модуля — только данные: структурно клонируется и сохраняется в IndexedDB. */
export interface ModuleState { rng: Rng; t: number; seed: number }

export interface Palette { ink: string; mut: string; line: string; ex: string; in: string; da: string; bg: string; panel: string }
export interface View { w: number; h: number; k: Palette }
export interface Readout { label: string; value: string }
export interface StreamItem { text: string; mark?: 'jump' | 'da' | 'in' }
export interface PointerInfo { type: 'down' | 'move' | 'up'; x: number; y: number; w: number; h: number }

export interface Action<S, P> { id: string; label: string; run(s: S, p: P): void; primary?: boolean }

export interface Explain { what: string; tryit: string; brain: string }

export interface BrainModule<S extends ModuleState = any, P extends Params = any> {
  id: string;
  tab: string;               // короткое имя вкладки
  title: string;             // заголовок-суть
  hash: string;              // имя в адресе
  dt: number;                // модельное время шага
  unit: string;              // единица dt
  rate: number;              // шагов в секунду при скорости ×1
  aspect: number;            // ширина / высота холста
  canvasLabel: string;       // описание холста для экранных читалок
  caption: string;           // подпись под прибором
  params: ParamSpec<P>;
  defaultProbes?: string[];
  explain: Explain;
  init(p: P, seed: number): S;
  step(s: S, p: P, inputs?: Signals): Signals;
  draw(ctx: CanvasRenderingContext2D, s: S, p: P, v: View): void;
  probes(s: S, p: P): Record<string, number>;
  readouts?(s: S, p: P): Readout[];
  actions?: Action<S, P>[];
  pointer?(s: S, p: P, e: PointerInfo): boolean;
  stream?(s: S): StreamItem[];
  streamLabel?: string;
  /** Начинать на паузе (например, модели, где пользователь сначала что-то делает). */
  startPaused?: boolean;
}

export function defaults<P extends Params>(spec: ParamSpec<P>): P {
  const p: Params = {};
  for (const k in spec) p[k] = spec[k].value;
  return p as P;
}

/** Прогнать модуль без интерфейса (тесты, эволюция). */
export function run<S extends ModuleState, P extends Params>(m: BrainModule<S, P>, s: S, p: P, n: number, every = 1, rec?: (pr: Record<string, number>) => void) {
  for (let i = 0; i < n; i++) { m.step(s, p); if (rec && i % every === 0) rec(m.probes(s, p)); }
  return s;
}
