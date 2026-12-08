import type { BrainModule } from '../core/types';
import { hopfield } from './hopfield';
import { spiking } from './spiking';
import { workspace } from './workspace';
import { ganglia } from './ganglia';
import { cls } from './cls';
import { assemblies } from './assemblies';
import { predictive } from './predictive';
import { agent } from './agent';
import { evolution } from './evolution';

/** Порядок вкладок = порядок этапов дорожной карты. */
export const MODULES: BrainModule[] = [hopfield, spiking, workspace, ganglia, cls, assemblies, predictive, agent, evolution];
