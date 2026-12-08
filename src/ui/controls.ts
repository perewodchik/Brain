import type { ParamDef, Params } from '../core/types';
import { h, fmt } from './dom';

/** Элементы управления из описания параметров. sync() обновляет их после внешней смены параметров. */
export interface Control { el: HTMLElement; sync(): void }
export function control(key: string, def: ParamDef, p: Params, onChange: (key: string) => void): Control {
  const id = 'p-' + key;
  if (def.kind === 'toggle') {
    const inp = h('input', { type: 'checkbox', id, onchange: () => { p[key] = inp.checked; onChange(key); } });
    const el = h('div', { class: 'ctl ctl-toggle' }, h('label', { for: id }, inp, ' ', def.label), def.note ? h('div', { class: 'note' }, def.note) : null);
    return { el, sync: () => { inp.checked = !!p[key]; } };
  }
  if (def.kind === 'select') {
    const sel = h('select', { id, onchange: () => { p[key] = +sel.value; onChange(key); } }, ...def.options.map(o => h('option', { value: o.v }, o.t)));
    const el = h('div', { class: 'ctl ctl-select' }, h('label', { for: id }, def.label), sel, def.note ? h('div', { class: 'note' }, def.note) : null);
    return { el, sync: () => { sel.value = String(p[key]); } };
  }
  const out = h('output', { for: id });
  const show = () => { out.textContent = fmt(p[key] as number, def.digits ?? 0) + (def.unit ? ' ' + def.unit : ''); };
  const inp = h('input', { type: 'range', id, min: def.min, max: def.max, step: def.step, oninput: () => { p[key] = +inp.value; show(); onChange(key); } });
  const el = h('div', { class: 'ctl ctl-range' }, h('div', { class: 'ctl-row' }, h('label', { for: id }, def.label), out), inp, def.note ? h('div', { class: 'note' }, def.note) : null);
  return { el, sync: () => { inp.value = String(p[key]); show(); } };
}
