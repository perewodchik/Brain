import type { Model, Experiment, FigureData } from '../src/core/types';
import { defaults } from '../src/core/types';

/** Живой опыт без интерфейса: то же, что делает Runner. */
export function runLive<S, P extends Record<string, number | boolean>>(m: Model<any, P>, id: string) {
  const e = m.experiments.find(x => x.id === id) as Experiment<S, P>;
  const p = { ...defaults(m.params), ...(e.params ?? {}) } as P;
  const s = m.init(p, e.seed ?? 1);
  for (let n = 0; n < (e.duration ?? 0); n++) { for (const it of e.script ?? []) if (it.at === n) it.run?.(s, p); m.step(s, p); }
  return { s: s as S, p, text: e.result?.(s, p) ?? '' };
}
const cache = new Map<string, FigureData>();
export function runCompute(m: Model, id: string): FigureData {
  const k = m.id + '/' + id;
  if (!cache.has(k)) cache.set(k, m.experiments.find(x => x.id === id)!.compute!(() => {}));
  return cache.get(k)!;
}
export const ser = (f: FigureData, name: string) => f.series.find(s => s.name === name)!.y;
