import type { BrainModule, ModuleState, Params, Signals } from './types';

/**
 * Граф модулей. Модули выполняются по порядку; каждый видит самые свежие сигналы:
 * от модулей раньше в списке — этого шага, от модулей позже — прошлого (задержка в один шаг).
 */
export interface Node { m: BrainModule; s: ModuleState; p: Params }
export interface GraphState { nodes: Node[]; bus: Signals }

export function graphStep(g: GraphState) {
  for (const n of g.nodes) Object.assign(g.bus, n.m.step(n.s, n.p, g.bus));
}
