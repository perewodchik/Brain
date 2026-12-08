import type { ModuleState, Params } from './types';

export interface Journal { expected: string; observed: string; why: string }
export interface Experiment {
  id: string; created: number; module: string; note: string;
  seed: number; t: number; params: Params; state: ModuleState; journal: Journal;
}

const TA: Record<string, any> = { Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array };

/** JSON с типизированными массивами: {"$ta":"Float32Array","d":[...]} */
export function toJSON(x: unknown): string {
  return JSON.stringify(x, (_k, v) => {
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) return { $ta: v.constructor.name, d: Array.from(v as any) };
    return v;
  });
}
export function fromJSON<T = any>(txt: string): T {
  return JSON.parse(txt, (_k, v) => (v && typeof v === 'object' && typeof v.$ta === 'string' && TA[v.$ta] && Array.isArray(v.d) ? new TA[v.$ta](v.d) : v));
}

const DB = 'brain-lab', OS = 'experiments';
let mem: Experiment[] = [];
let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise(res => {
    try {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(OS, { keyPath: 'id' });
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(null);
      rq.onblocked = () => res(null);
    } catch { res(null); }
  });
  return dbp;
}
export async function persistent() { return !!(await db()); }

function tx<T>(d: IDBDatabase, mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { const r = f(d.transaction(OS, mode).objectStore(OS)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
export async function save(e: Experiment) {
  const d = await db();
  if (!d) { mem = mem.filter(x => x.id !== e.id); mem.push(structuredClone(e)); return; }
  try { await tx(d, 'readwrite', o => o.put(e)); } catch { mem.push(structuredClone(e)); }
}
export async function list(module: string): Promise<Experiment[]> {
  const d = await db();
  let all = mem.slice();
  if (d) { try { all = all.concat(await tx<Experiment[]>(d, 'readonly', o => o.getAll())); } catch { /* память */ } }
  return all.filter(e => e.module === module).sort((a, b) => b.created - a.created);
}
export async function remove(id: string) {
  mem = mem.filter(e => e.id !== id);
  const d = await db();
  if (d) { try { await tx(d, 'readwrite', o => o.delete(id)); } catch { /* ничего */ } }
}
