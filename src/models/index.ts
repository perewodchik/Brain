import type { Model } from '../core/types';
import { neuron } from './neuron';
import { network } from './network';
import { memory } from './memory';
import { assemblies } from './assemblies';
import { workspace } from './workspace';
import { choice } from './choice';
import { sleep } from './sleep';
import { perception } from './perception';
import { agent } from './agent';
import { evolution } from './evolution';

/** Реестр моделей в порядке изложения: от клетки к поведению. */
export const MODELS: Model[] = [neuron, network, memory, assemblies, workspace, choice, sleep, perception, agent, evolution];
export const byHash = (h: string) => MODELS.find(m => m.hash === h);
