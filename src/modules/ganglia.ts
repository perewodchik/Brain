import type { BrainModule, ModuleState } from '../core/types';
import { makeRng, rand, randn, shuffle } from '../core/rng';
import { rrect, label, bar } from '../core/draw';

const CN = ['A', 'B', 'C'], HN = 50, DN = 120;
export interface GS extends ModuleState {
  go: Float32Array; nogo: Float32Array; V: Float32Array; P: Float32Array; crit: number; // crit — критик: ожидание награды в этой ситуации
  hist: number[]; da: number[]; trials: number; none: number; last: number;
}
type GP = { da: number; noise: number; lr: number; show: boolean };

export function rewardRate(s: GS) { return s.hist.length ? s.hist.reduce((a, b) => a + b, 0) / s.hist.length : 0; }

export const ganglia: BrainModule<GS, GP> = {
  id: 'ganglia', tab: 'Выбор', hash: 'choice', title: 'Ворота действия и дофаминовая ошибка прогноза',
  dt: 1, unit: 'попытка', rate: 7.5, aspect: 1.5,
  canvasLabel: 'Три действия с полосами Go и NoGo и столбики дофаминового сигнала по попыткам',
  caption: 'Три кнопки, каждая даёт награду с неизвестной вероятностью. Go (бирюза) толкает действие, NoGo (малиновый) тормозит. Внизу дофамин по попыткам: вспышка, если вышло лучше ожидания, провал, если хуже. Один шаг — одна попытка.',
  params: {
    da: { kind: 'range', label: 'Тонус дофамина', min: -0.7, max: 0.7, step: 0.05, value: 0, digits: 2 },
    noise: { kind: 'range', label: 'Исследование, шум', min: 0, max: 0.6, step: 0.02, value: 0.2, digits: 2 },
    lr: { kind: 'range', label: 'Скорость обучения', min: 0.02, max: 0.5, step: 0.01, value: 0.15, digits: 2 },
    show: { kind: 'toggle', label: 'Показать настоящие вероятности', value: false },
  },
  defaultProbes: ['наград за 50', 'дофамин δ'],
  explain: {
    what: 'По умолчанию выход ганглиев тормозит таламус, и ни одно действие не запускается. Кора предлагает варианты; в стриатуме путь Go за действие, путь NoGo против. Действие проходит, если Go пересиливает NoGo. Дофамин после результата усиливает Go при удаче и NoGo при неудаче.',
    tryit: 'Дай модели научиться, затем нажми «Поменять правила»: увидишь серию дофаминовых провалов и переучивание. Опусти тонус до −0.6: действия почти перестанут запускаться. Подними до +0.6: модель станет импульсивной и хуже учится на неудачах.',
    brain: 'Управление поведением — это по большей части снятие торможения с одного варианта. Дофамин не «удовольствие», а сигнал «лучше или хуже, чем я ожидал». Модели такого рода (Frank, 2005) объясняют, почему при нехватке дофамина трудно начать движение.',
  },
  init(_p, seed) {
    return { rng: makeRng(seed), t: 0, seed, go: new Float32Array([0.5, 0.5, 0.5]), nogo: new Float32Array([0.5, 0.5, 0.5]), V: new Float32Array([0.5, 0.5, 0.5]), P: new Float32Array([0.2, 0.5, 0.8]), crit: 0.5, hist: [], da: [], trials: 0, none: 0, last: -2 };
  },
  step(s, p) {
    const r = s.rng; let best = -1, bv = -1e9;
    for (let k = 0; k < 3; k++) { const net = (1 + p.da) * s.go[k] - (1 - p.da) * s.nogo[k] + p.noise * randn(r); if (net > 0.02 && net > bv) { bv = net; best = k; } }
    s.trials++; s.t++; s.last = best; let d = 0;
    if (best < 0) { s.none++; s.hist.push(0); s.crit += 0.1 * (0 - s.crit); }  // бездействие тоже результат: ничего не получил
    else {
      const rw = rand(r) < s.P[best] ? 1 : 0; d = rw - s.crit; s.crit += 0.1 * d; s.V[best] += 0.15 * (rw - s.V[best]);
      if (d > 0) { s.go[best] += p.lr * d * (1 - s.go[best]); s.nogo[best] -= p.lr * d * s.nogo[best]; }
      else { s.nogo[best] += p.lr * -d * (1 - s.nogo[best]); s.go[best] -= p.lr * -d * s.go[best]; }
      s.hist.push(rw);
    }
    s.da.push(d); if (s.hist.length > HN) s.hist.shift(); if (s.da.length > DN) s.da.shift();
    const out = new Float32Array(3); if (best >= 0) out[best] = 1;
    return { 'ganglia.action': out, 'da.phasic': Float32Array.of(d) };
  },
  probes(s) { let b = 0; for (let k = 1; k < 3; k++) if (s.P[k] > s.P[b]) b = k; return { 'наград за 50': rewardRate(s), 'без действия': s.trials ? s.none / s.trials : 0, 'дофамин δ': s.da.length ? s.da[s.da.length - 1] : 0, 'Go лучшей': s.go[b], 'NoGo лучшей': s.nogo[b] }; },
  readouts(s) { return [{ label: 'наград за 50 попыток', value: s.hist.length ? Math.round(rewardRate(s) * 100) + '%' : '—' }, { label: 'раз без действия', value: String(s.none) }, { label: 'попыток', value: String(s.trials) }]; },
  actions: [{ id: 'swap', label: 'Поменять правила', run: s => { const q = shuffle(s.rng, Array.from(s.P)); if (q[2] === 0.8 && q[0] === 0.2) { q[0] = 0.8; q[2] = 0.2; } s.P.set(q); } }],
  draw(x, s, p, { w, h, k }) {
    const top = h * 0.56, gap = 10, cw = (w - gap * 2) / 3;
    for (let i = 0; i < 3; i++) {
      const X = i * (cw + gap), on = s.last === i;
      rrect(x, X, 0, cw, top - 6, 12); x.fillStyle = k.bg; x.fill();
      x.lineWidth = 2; x.strokeStyle = on ? k.ex : s.last === -1 ? k.in : 'transparent'; x.stroke();
      label(x, 'Кнопка ' + CN[i], X + cw / 2, 26, k.ink, 15, 600, 'center');
      const bx = X + 12, bw = cw - 24;
      label(x, 'Go', bx, 50, k.mut, 12); bar(x, bx, 56, bw, 10, s.go[i], k.ex, k.line);
      label(x, 'NoGo', bx, 84, k.mut, 12); bar(x, bx, 90, bw, 10, s.nogo[i], k.in, k.line);
      const ly = Math.min(top - 46, 128);
      x.beginPath(); x.arc(X + cw / 2, ly, 13, 0, 7); x.fillStyle = on ? k.ex : k.line;
      if (on) { x.shadowColor = k.ex; x.shadowBlur = 16; } x.fill(); x.shadowBlur = 0;
      label(x, p.show ? 'награда ' + Math.round(s.P[i] * 100) + '%' : 'ожидание ' + s.V[i].toFixed(2), X + cw / 2, ly + 32, k.mut, 12.5, 400, 'center');
    }
    const Y0 = top + 4, H = h - Y0, mid = Y0 + H / 2, bw = w / DN;
    x.strokeStyle = k.line; x.lineWidth = 1; x.beginPath(); x.moveTo(0, mid + 0.5); x.lineTo(w, mid + 0.5); x.stroke();
    s.da.forEach((d, i) => { x.fillStyle = d >= 0 ? k.da : k.in; const hh = Math.abs(d) * (H / 2 - 14); x.fillRect(i * bw + 0.5, d >= 0 ? mid - hh : mid, Math.max(1, bw - 1), hh); });
    label(x, 'лучше ожидания', 6, Y0 + 13, k.mut); label(x, 'хуже ожидания', 6, h - 5, k.mut);
  },
};
