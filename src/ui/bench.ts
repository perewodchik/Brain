import type { BrainModule, ModuleState, Params } from '../core/types';
import { defaults } from '../core/types';
import { el, fit, fmt } from './dom';
import { palette } from './theme';
import * as store from '../core/store';

const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
const HIST = 600;
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/** Прибор: один модуль, его состояние, пульт, график probes и журнал. */
export class Bench {
  m: BrainModule; p: Params; s: ModuleState; seed: number;
  playing: boolean; speed = 2; acc = 0;
  root: HTMLElement; cv: HTMLCanvasElement; pc: HTMLCanvasElement;
  readEl: HTMLElement; clock: HTMLElement; playBtn: HTMLButtonElement; seedIn: HTMLInputElement; streamEl: HTMLElement | null = null;
  chips: HTMLElement; hist: Record<string, number[]> = {}; on: Record<string, boolean> = {}; chipEls: Record<string, HTMLButtonElement> = {};
  knobs: Record<string, (v: any) => void> = {};
  lastRead = ''; lastStream = ''; dirty = true;

  constructor(m: BrainModule) {
    this.m = m; this.p = defaults(m.params); this.seed = 1 + Math.floor(Math.random() * 99999);
    this.s = m.init(this.p, this.seed); this.playing = !m.startPaused && !reduced();
    this.cv = el('canvas', { 'aria-label': m.canvasLabel, role: 'img', style: `aspect-ratio:${m.aspect}` });
    this.pc = el('canvas', { 'aria-label': 'График датчиков модели во времени', role: 'img', style: 'height:140px' });
    this.readEl = el('div', { class: 'read', 'aria-live': 'off' });
    this.clock = el('div', { class: 'clock' });
    this.chips = el('div', { class: 'chips' });
    this.playBtn = el('button', { class: 'pri', onclick: () => this.toggle() });
    this.seedIn = el('input', { type: 'number', min: 1, max: 999999, value: this.seed, 'aria-label': 'Seed', onchange: () => this.reset(+this.seedIn.value || 1) });
    this.root = this.build();
    this.bindPointer();
    this.setPlay(this.playing);
  }

  build() {
    const m = this.m;
    const stage = el('div', {}, el('div', { class: 'stage' }, this.cv), el('p', { class: 'mut small cap', text: m.caption }));
    if (m.stream) { this.streamEl = el('div', { class: 'stream', 'aria-live': 'polite' }); stage.append(el('div', { class: 'mut small', text: m.streamLabel || 'События' }), this.streamEl); }
    stage.append(el('div', { class: 'probes' }, el('div', { class: 'mut small', text: 'Датчики (нажми, чтобы показать или скрыть кривую):' }), this.chips, el('div', { class: 'stage' }, this.pc)));

    const time = el('div', { class: 'time' }, this.playBtn,
      el('button', { onclick: () => this.stepOnce(), text: 'Шаг', title: 'Ровно один шаг модели' }),
      el('button', { onclick: () => this.reset(this.seed), text: 'Сброс' }));
    const speed = el('input', { type: 'range', min: 0, max: SPEEDS.length - 1, step: 1, value: this.speed, id: m.id + '-speed' }) as HTMLInputElement;
    const so = el('output', { text: '×' + SPEEDS[this.speed] });
    speed.oninput = () => { this.speed = +speed.value; so.textContent = '×' + SPEEDS[this.speed]; };
    const seedRow = el('div', { class: 'seed' }, el('label', { for: m.id + '-seed', text: 'seed' }), this.seedIn,
      el('button', { onclick: () => this.reset(1 + Math.floor(Math.random() * 99999)), text: 'Новый seed' }));
    this.seedIn.id = m.id + '-seed';
    const ctl = el('div', {}, time, seedRow,
      el('div', { class: 'knob' }, el('label', { for: m.id + '-speed', text: `Скорость (×1 — ${m.rate} шаг. в секунду)` }), so, speed),
      this.clock, this.readEl);
    if (m.actions?.length) ctl.append(el('div', { class: 'ctl' }, ...m.actions.map(a => el('button', { class: a.primary ? 'pri' : '', text: a.label, onclick: () => { a.run(this.s, this.p); this.dirty = true; } }))));
    for (const k in m.params) ctl.append(this.knob(k));

    const why = el('div', { class: 'why' },
      el('div', {}, el('h3', { text: 'Что происходит' }), el('p', { text: m.explain.what })),
      el('div', {}, el('h3', { text: 'Попробуй' }), el('p', { text: m.explain.tryit })),
      el('div', {}, el('h3', { text: 'Что это говорит о мозге' }), el('p', { text: m.explain.brain })));

    return el('section', { id: m.hash, class: 'band', role: 'tabpanel', hidden: true },
      el('h2', { text: m.title }), el('div', { class: 'lab' }, stage, ctl), why, this.journal());
  }

  knob(k: string) {
    const d = this.m.params[k], id = `${this.m.id}-${k}`;
    if (d.kind === 'toggle') {
      const i = el('input', { type: 'checkbox', id }) as HTMLInputElement; i.checked = !!this.p[k];
      i.onchange = () => { this.p[k] = i.checked; this.dirty = true; };
      this.knobs[k] = v => { i.checked = !!v; };
      return el('label', { class: 'tog', title: d.hint }, i, d.label);
    }
    if (d.kind === 'select') {
      const sel = el('select', { id }) as HTMLSelectElement;
      const opts = (d.value === -1 ? [['-1', 'нет']] : []).concat(d.options.map((o, i) => [String(i), o]));
      sel.innerHTML = ''; for (const [v, t] of opts) sel.append(el('option', { value: v, text: t }));
      sel.value = String(this.p[k]); sel.onchange = () => { this.p[k] = +sel.value; this.dirty = true; };
      this.knobs[k] = v => { sel.value = String(v); };
      return el('div', { class: 'knob' }, el('label', { for: id, text: d.label }), el('output'), sel);
    }
    const i = el('input', { type: 'range', id, min: d.min, max: d.max, step: d.step, value: d.value }) as HTMLInputElement;
    const o = el('output', { for: id });
    const show = () => { o.textContent = fmt(+i.value, d.digits) + (d.unit ? (d.unit === '×' ? '×' : ' ' + d.unit) : ''); };
    i.oninput = () => { this.p[k] = +i.value; show(); this.dirty = true; }; show();
    this.knobs[k] = v => { i.value = String(v); show(); };
    return el('div', { class: 'knob' }, el('label', { for: id, text: d.label }), o, i, d.hint ? el('span', { class: 'hint', text: d.hint }) : null);
  }

  journal() {
    const ex = el('textarea', { 'aria-label': 'Что я ожидал' }) as HTMLTextAreaElement, ob = el('textarea', { 'aria-label': 'Что увидел' }) as HTMLTextAreaElement, wy = el('textarea', { 'aria-label': 'Почему' }) as HTMLTextAreaElement;
    const list = el('ul', { class: 'exl' }), note = el('p', { class: 'note' }), io = el('textarea', { 'aria-label': 'JSON эксперимента', style: 'min-height:110px;font-size:13px', placeholder: 'Сюда можно вставить JSON эксперимента для импорта' }) as HTMLTextAreaElement;
    const msg = (t: string) => { note.textContent = t; };
    const refresh = async () => {
      const items = await store.list(this.m.id); list.innerHTML = '';
      if (!items.length) list.append(el('li', {}, el('span', { class: 'mut', text: 'Сохранённых снимков этой модели пока нет.' })));
      for (const e of items) list.append(el('li', {},
        el('span', { text: `${new Date(e.created).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })} · seed ${e.seed} · шаг ${e.t}${e.note ? ' · ' + e.note : ''}` }),
        el('button', { text: 'Загрузить', onclick: () => { this.load(e); ex.value = e.journal.expected; ob.value = e.journal.observed; wy.value = e.journal.why; msg('Загружено. Модель стоит на паузе.'); } }),
        el('button', { text: 'Экспорт', onclick: () => { io.value = store.toJSON(e); msg('JSON снимка в поле ниже: его можно скопировать.'); } }),
        el('button', { text: 'Удалить', onclick: async () => { await store.remove(e.id); refresh(); } })));
    };
    const snap = (): store.Experiment => ({ id: 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: Date.now(), module: this.m.id, note: (ex.value.split('\n')[0] || '').slice(0, 60), seed: this.seed, t: this.s.t, params: { ...this.p }, state: structuredClone(this.s), journal: { expected: ex.value, observed: ob.value, why: wy.value } });
    const d = el('details', { class: 'exp' }, el('summary', { text: 'Эксперимент и журнал' }),
      el('p', { class: 'mut small', text: 'Запиши, что ожидаешь, запусти, запиши, что увидел и почему. Снимок сохраняет всё: параметры, seed и полное состояние модели — с него можно продолжить ровно с того же места.' }),
      el('div', { class: 'jr' }, el('label', {}, 'Что я ожидал', ex), el('label', {}, 'Что увидел', ob), el('label', {}, 'Почему', wy)),
      el('div', { class: 'ctl' },
        el('button', { class: 'pri', text: 'Сохранить снимок', onclick: async () => { try { await store.save(snap()); msg((await store.persistent()) ? 'Сохранено в этом браузере.' : 'Сохранено только до закрытия вкладки: хранилище браузера недоступно, используй экспорт.'); refresh(); } catch { msg('Не удалось сохранить. Используй экспорт.'); } } }),
        el('button', { text: 'Экспорт текущего', onclick: () => { io.value = store.toJSON(snap()); msg('JSON в поле ниже.'); } }),
        el('button', { text: 'Копировать JSON', onclick: async () => { try { await navigator.clipboard.writeText(io.value); msg('Скопировано.'); } catch { io.select(); msg('Не удалось скопировать автоматически: текст выделен, скопируй вручную.'); } } }),
        el('button', { text: 'Импорт из поля', onclick: () => { try { const e = store.fromJSON<store.Experiment>(io.value); if (e.module !== this.m.id) { msg('Этот снимок от другой модели: ' + e.module); return; } this.load(e); ex.value = e.journal?.expected || ''; ob.value = e.journal?.observed || ''; wy.value = e.journal?.why || ''; msg('Импортировано.'); } catch { msg('Не получилось прочитать JSON.'); } } })),
      list, io, note);
    d.addEventListener('toggle', () => { if (d.open) refresh(); });
    return d;
  }

  load(e: store.Experiment) {
    this.p = { ...defaults(this.m.params), ...e.params }; this.s = structuredClone(e.state); this.seed = e.seed; this.seedIn.value = String(e.seed);
    for (const k in this.knobs) this.knobs[k](this.p[k]);
    this.hist = {}; this.setPlay(false); this.dirty = true;
  }

  bindPointer() {
    const m = this.m; if (!m.pointer) return;
    const send = (type: 'down' | 'move' | 'up', e: PointerEvent) => {
      const r = this.cv.getBoundingClientRect();
      if (m.pointer!(this.s, this.p, { type, x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height })) this.dirty = true;
    };
    this.cv.addEventListener('pointerdown', e => { this.cv.setPointerCapture(e.pointerId); send('down', e); });
    this.cv.addEventListener('pointermove', e => { if (e.buttons) send('move', e); });
    this.cv.addEventListener('pointerup', e => send('up', e));
  }

  setPlay(v: boolean) { this.playing = v; this.playBtn.textContent = v ? 'Пауза' : 'Пуск'; this.acc = 0; }
  toggle() { this.setPlay(!this.playing); }
  stepOnce() { this.setPlay(false); this.m.step(this.s, this.p); this.record(); this.dirty = true; }
  reset(seed: number) { this.seed = seed; this.seedIn.value = String(seed); this.s = this.m.init(this.p, seed); this.hist = {}; this.dirty = true; }

  record() {
    const pr = this.m.probes(this.s, this.p);
    for (const k in pr) {
      if (!this.hist[k]) { this.hist[k] = []; if (!(k in this.on)) this.on[k] = this.m.defaultProbes ? this.m.defaultProbes.includes(k) : true; }
      const a = this.hist[k]; a.push(pr[k]); if (a.length > HIST) a.shift();
    }
  }

  /** Кадр: шаги по фиксированному времени, отрисовка. */
  frame(dtMs: number) {
    if (this.playing) {
      this.acc += Math.min(dtMs, 100) / 1000 * this.m.rate * SPEEDS[this.speed];
      const t0 = performance.now(); let n = 0;
      while (this.acc >= 1 && n < 400 && performance.now() - t0 < 12) { this.m.step(this.s, this.p); this.acc -= 1; n++; }
      if (this.acc > 5) this.acc = 0;   // не догоняем то, что не успели: лучше замедлиться, чем зависнуть
      if (n) { this.record(); this.dirty = true; }
    }
    if (this.dirty) { this.draw(); this.dirty = false; }
  }

  draw() {
    const k = palette(); const [x, w, h] = fit(this.cv); x.clearRect(0, 0, w, h);
    this.m.draw(x, this.s, this.p, { w, h, k });
    const r = this.m.readouts?.(this.s, this.p) || [];
    const sig = r.map(q => q.label + q.value).join('|');
    if (sig !== this.lastRead) { this.lastRead = sig; this.readEl.replaceChildren(...r.map(q => el('div', {}, el('b', { text: q.value }), el('span', { text: q.label })))); }
    this.clock.textContent = `модельное время: ${this.s.t * this.m.dt} ${this.m.unit === 'мс' ? 'мс' : this.m.unit === 'шаг' ? 'шагов' : '· ' + this.m.unit + ' № ' + this.s.t} · seed ${this.seed}`;
    if (this.streamEl && this.m.stream) {
      const st = this.m.stream(this.s), ss = st.map(q => q.text + q.mark).join('|');
      if (ss !== this.lastStream) { this.lastStream = ss; this.streamEl.replaceChildren(...st.map(q => el('span', { class: q.mark || '', text: q.text }))); }
    }
    this.drawProbes();
  }

  drawProbes() {
    const k = palette(), cols = [k.ex, k.da, k.in, k.ink, k.mut], keys = Object.keys(this.hist);
    keys.forEach((key, i) => {
      let b = this.chipEls[key];
      if (!b) {
        b = el('button', { 'aria-pressed': String(this.on[key]), onclick: () => { this.on[key] = !this.on[key]; b.setAttribute('aria-pressed', String(this.on[key])); this.drawProbes(); } }, el('i'), el('span'));
        this.chipEls[key] = b; this.chips.append(b);
      }
      (b.firstChild as HTMLElement).style.background = cols[i % cols.length];
      const a = this.hist[key], v = a[a.length - 1];
      (b.lastChild as HTMLElement).textContent = `${key}: ${Number.isInteger(v) || Math.abs(v) >= 100 ? Math.round(v) : fmt(v, Math.abs(v) < 1 ? 3 : 2)}`;
    });
    const [x, w, h] = fit(this.pc); x.clearRect(0, 0, w, h);
    x.strokeStyle = k.line; x.lineWidth = 1; x.beginPath(); x.moveTo(0, h - 0.5); x.lineTo(w, h - 0.5); x.stroke();
    if (!keys.length) { x.fillStyle = k.mut; x.font = '13px "Golos Text", sans-serif'; x.fillText('Запусти модель — здесь появятся графики', 8, h / 2); return; }
    keys.forEach((key, i) => {
      if (!this.on[key]) return; const a = this.hist[key]; if (a.length < 2) return;
      let lo = Infinity, hi = -Infinity; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo < 1e-9) { hi += 0.5; lo -= 0.5; }
      x.strokeStyle = cols[i % cols.length]; x.lineWidth = 1.6; x.beginPath();
      a.forEach((v, j) => { const X = (HIST - a.length + j) / (HIST - 1) * w, Y = h - 6 - (v - lo) / (hi - lo) * (h - 14); j ? x.lineTo(X, Y) : x.moveTo(X, Y); });
      x.stroke();
    });
  }
}
