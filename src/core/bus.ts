import type { BrainModule, ModuleState, Params, Signals } from './types';

/** Граф модулей: каждый шаг все модули получают сигналы предыдущего шага (задержка 1 шаг). */
export interface Node { m: BrainModule; s: ModuleState; p: Params }
export interface GraphState { nodes: Node[]; bus: Signals }

export function graphStep(g: GraphState) {
  const out: Signals = {};
  for (const n of g.nodes) Object.assign(out, n.m.step(n.s, n.p, g.bus));
  g.bus = out;
}
