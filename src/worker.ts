import { MODELS } from './models/index';

/** Фоновый поток расчётных опытов: интерфейс не замирает во время серии прогонов. */
self.onmessage = (e: MessageEvent<{ id: number; model: string; exp: string }>) => {
  const { id, model, exp } = e.data;
  try {
    const ex = MODELS.find(m => m.id === model)?.experiments.find(x => x.id === exp);
    if (!ex?.compute) throw new Error('нет такого опыта');
    let last = 0;
    const fig = ex.compute(f => { const now = performance.now(); if (now - last > 100) { last = now; (self as any).postMessage({ id, progress: f }); } });
    (self as any).postMessage({ id, result: fig });
  } catch (err) { (self as any).postMessage({ id, error: String((err as Error)?.message ?? err) }); }
};
