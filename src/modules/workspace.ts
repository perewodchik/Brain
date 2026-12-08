import type { BrainModule, ModuleState } from '../core/types';
import { makeRng, rand } from '../core/rng';

export const TC = ['кофе', 'утро', 'будильник', 'сон', 'мечта', 'море', 'отпуск', 'солнце', 'лето', 'мороженое', 'детство', 'школа', 'экзамен', 'тревога', 'музыка', 'пианино'];
const TL = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13], [13, 3], [14, 15], [15, 10], [14, 4], [0, 13], [1, 7], [5, 7], [6, 4], [12, 2], [14, 8]];
const TN = TC.length;
export interface WS extends ModuleState {
  W: Float32Array; linked: Float32Array; a: Float32Array; f: Float32Array; w: number; ws: number;
  stream: number[]; jumpsArr: number[]; jumps: number; count: number; nearGoal: number;
}
type WP = { fat: number; noise: number; thr: number; goal: number; ctl: number; heb: boolean };

function pos(w: number, h: number) {
  const cx = w / 2, cy = h / 2, rx = w / 2 - Math.min(78, w * 0.2), ry = h / 2 - 34;
  return TC.map((_, i) => { const a = i / TN * Math.PI * 2 - Math.PI / 2; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a), Math.cos(a), Math.sin(a)]; });
}

export const workspace: BrainModule<WS, WP> = {
  id: 'workspace', tab: 'Мысли', hash: 'thought', title: 'Поток мыслей: конкуренция, зажигание, утомление',
  dt: 1, unit: 'шаг', rate: 60, aspect: 1.05,
  canvasLabel: 'Кольцо из 16 понятий, связанных ассоциациями; текущая мысль подсвечена',
  caption: 'Нажми на понятие, чтобы подать внешний стимул. Толщина линий — сила ассоциации, оранжевый контур — цель внимания, малиновый — недавно утомлённая мысль.',
  streamLabel: 'Поток сознания (оранжевая рамка — прыжок без ассоциации)',
  params: {
    fat: { kind: 'range', label: 'Утомление мысли', min: 0.003, max: 0.04, step: 0.001, value: 0.01, digits: 3 },
    noise: { kind: 'range', label: 'Шум, рассеянность', min: 0, max: 5, step: 0.1, value: 1, digits: 1 },
    thr: { kind: 'range', label: 'Порог зажигания', min: 0.1, max: 0.9, step: 0.05, value: 0.35, digits: 2 },
    goal: { kind: 'select', label: 'Цель внимания', value: -1, options: TC },
    ctl: { kind: 'range', label: 'Сила контроля', min: 0, max: 1, step: 0.05, value: 0.4, digits: 2 },
    heb: { kind: 'toggle', label: 'Мысли подряд связываются (привычка)', value: true },
  },
  defaultProbes: ['доля прыжков', 'сила победителя'],
  explain: {
    what: 'Все понятия слегка активны и соревнуются. Когда одно превышает порог и всех соперников, оно «зажигается»: попадает в рабочее пространство и транслирует возбуждение ассоциациям. Затем оно утомляется, и место занимает самый подогретый сосед. Недавние мысли временно заторможены, поэтому поток не ходит по кругу.',
    tryit: 'Подними шум до 4: появятся прыжки без связи, как при рассеянности. Задай цель «экзамен» и контроль 0.8: мысли начнут возвращаться к цели. Это и есть управление вниманием сверху вниз. С привычкой новые случайные переходы со временем становятся тропинками.',
    brain: 'Мысль — не команда, а победитель конкуренции, который на время стал доступен всему мозгу. Управление здесь не «водитель», а небольшое смещение весов в пользу цели. Устал контроль — и поток снова блуждает.',
  },
  init(_p, seed) {
    const r = makeRng(seed), W = new Float32Array(TN * TN);
    for (const [a, b] of TL) W[a * TN + b] = W[b * TN + a] = 0.6 + rand(r) * 0.4;
    const s: WS = { rng: r, t: 0, seed, W, linked: W.slice(), a: new Float32Array(TN), f: new Float32Array(TN), w: -1, ws: 0, stream: [], jumpsArr: [], jumps: 0, count: 0, nearGoal: 0 };
    s.a[0] = 1; return s;
  },
  step(s, p) {
    s.t++; s.ws *= 1 - p.fat; const g = p.goal, W = s.W;
    for (let i = 0; i < TN; i++) {
      let d = (s.w >= 0 && i !== s.w ? W[s.w * TN + i] * 0.08 * s.ws : 0) + p.noise * rand(s.rng) * 0.04;
      if (g >= 0 && (i === g || W[g * TN + i] > 0)) d += p.ctl * (i === g ? 0.05 : 0.02);
      s.a[i] = s.a[i] * 0.92 + d; s.f[i] *= 0.995;
    }
    let c = -1, m = -1;
    for (let i = 0; i < TN; i++) if (i !== s.w && s.a[i] - s.f[i] > m) { m = s.a[i] - s.f[i]; c = i; }
    if (m > Math.max(p.thr, s.ws)) {
      const prev = s.w; let jump = false;
      if (prev >= 0) {
        s.f[prev] = 0.8; jump = !(s.linked[prev * TN + c] > 0); if (jump) s.jumps++;
        if (p.heb) W[prev * TN + c] = W[c * TN + prev] = Math.min(1.4, W[prev * TN + c] + 0.06);
        s.linked[prev * TN + c] = s.linked[c * TN + prev] = Math.max(s.linked[prev * TN + c], W[prev * TN + c]);
      }
      s.w = c; s.ws = 1; s.a[c] = 1; s.count++;
      if (g >= 0 && (c === g || s.linked[g * TN + c] > 0)) s.nearGoal++;
      s.stream.push(c); s.jumpsArr.push(jump ? 1 : 0); if (s.stream.length > 14) { s.stream.shift(); s.jumpsArr.shift(); }
    }
    const out = new Float32Array(TN); if (s.w >= 0) out[s.w] = s.ws; return { 'gw.winner': out };
  },
  probes(s) { return { 'мыслей': s.count, 'доля прыжков': s.count > 1 ? s.jumps / (s.count - 1) : 0, 'сила победителя': s.ws, 'доля у цели': s.count ? s.nearGoal / s.count : 0 }; },
  readouts(s) { return [{ label: 'мыслей', value: String(s.count) }, { label: 'прыжков', value: (s.count > 1 ? Math.round(s.jumps / (s.count - 1) * 100) : 0) + '%' }, { label: 'сейчас', value: s.w >= 0 ? TC[s.w] : '—' }]; },
  stream: s => s.stream.map((c, i) => ({ text: TC[c], mark: s.jumpsArr[i] ? 'jump' as const : undefined })),
  pointer(s, _p, e) {
    if (e.type !== 'down') return false;
    const P = pos(e.w, e.h); let b = -1, bd = 30;
    P.forEach(([X, Y], i) => { const d = Math.hypot(X - e.x, Y - e.y); if (d < bd) { bd = d; b = i; } });
    if (b >= 0) { s.a[b] += 1.2; s.f[b] = 0; return true; } return false;
  },
  draw(x, s, p, { w, h, k }) {
    const P = pos(w, h), g = p.goal;
    for (let i = 0; i < TN; i++) for (let j = i + 1; j < TN; j++) { const v = s.W[i * TN + j]; if (v > 0) { const hot = i === s.w || j === s.w; x.strokeStyle = hot ? k.ex : k.line; x.globalAlpha = hot ? 0.9 : 0.8; x.lineWidth = v * (hot ? 3.2 : 2); x.beginPath(); x.moveTo(P[i][0], P[i][1]); x.lineTo(P[j][0], P[j][1]); x.stroke(); } }
    x.globalAlpha = 1; x.font = '600 13px "Golos Text", system-ui, sans-serif'; x.textBaseline = 'middle';
    for (let i = 0; i < TN; i++) {
      const [X, Y, ca, sa] = P[i], a = Math.min(1, Math.max(0, s.a[i])), r = 7 + a * 13;
      if (i === s.w) { x.fillStyle = k.ex; x.globalAlpha = 0.18; x.beginPath(); x.arc(X, Y, r + 12, 0, 7); x.fill(); x.globalAlpha = 1; }
      x.fillStyle = i === s.w ? k.ex : k.bg; x.strokeStyle = i === g ? k.da : s.f[i] > 0.3 ? k.in : k.mut; x.lineWidth = i === g ? 3 : 1.5;
      x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill(); x.stroke();
      if (i !== s.w) { x.fillStyle = k.ex; x.globalAlpha = a; x.beginPath(); x.arc(X, Y, Math.max(0, r - 2), 0, 7); x.fill(); x.globalAlpha = 1; }
      x.fillStyle = k.ink; const tx = X + ca * (r + 7), tw = x.measureText(TC[i]).width;
      let al: CanvasTextAlign = Math.abs(ca) < 0.3 ? 'center' : ca > 0 ? 'left' : 'right', lx = tx;
      if (al === 'right' && tx - tw < 2) { al = 'left'; lx = 2; } if (al === 'left' && lx + tw > w - 2) { al = 'right'; lx = w - 2; }
      x.textAlign = al; x.fillText(TC[i], lx, Y + sa * (r + 11));
    }
    x.textBaseline = 'alphabetic';
  },
};
