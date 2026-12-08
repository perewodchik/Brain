import type { Model, FigureData, Experiment } from '../core/types';
import { defaults } from '../core/types';
import { h, download } from './dom';
import { control, type Control } from './controls';
import { Runner, type Session } from './runner';
import { FigureView, figureCsv } from './figure';
import { MODELS } from '../models/index';

let worker: Worker | null = null, reqId = 0;
const pending = new Map<number, { progress: (f: number) => void; done: (f: FigureData) => void; fail: (e: string) => void }>();
function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const d = e.data, p = pending.get(d.id); if (!p) return; if (d.progress != null) p.progress(d.progress); else { pending.delete(d.id); d.error ? p.fail(d.error) : p.done(d.result); } };
  }
  return worker;
}
function compute(model: string, exp: string, progress: (f: number) => void) {
  return new Promise<FigureData>((done, fail) => { const id = ++reqId; pending.set(id, { progress, done, fail }); getWorker().postMessage({ id, model, exp }); });
}

/** Результаты расчётных опытов и живых опытов живут, пока открыта вкладка. */
const expResults = new Map<string, { fig?: FigureData; text?: string }>();
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 32];

export interface PageHandle { el: HTMLElement; runner: Runner; dispose(): void }

export function modelPage(ses: Session, autoplay: boolean): PageHandle {
  const m = ses.m, num = MODELS.indexOf(m) + 1;
  const canvas = h('canvas', { role: 'img', 'aria-label': `Рисунок 1: ${m.title}. ${stripTags(m.caption)}` });
  const runner = new Runner(ses, canvas);
  const status = h('p', { class: 'status', 'aria-live': 'polite' });
  const banner = h('div', { class: 'banner', hidden: true });
  const figs: FigureView[] = [];

  // пульт
  const playBtn = h('button', { class: 'primary', onclick: () => { runner.setPlaying(!runner.playing); } }, 'Пуск');
  const stepBtn = h('button', { onclick: () => runner.stepOnce(), title: 'Пауза и ровно один шаг' }, 'Шаг');
  const resetBtn = h('button', { onclick: () => { runner.reset(); }, title: 'Начальное состояние с тем же зерном' }, 'Сброс');
  const speed = h('select', { 'aria-label': 'Скорость', onchange: () => (runner.speed = +speed.value) }, ...SPEEDS.map(v => h('option', { value: v, selected: v === 1 }, '×' + (v === 0.25 ? '¼' : v === 0.5 ? '½' : v))));
  runner.onPlayState = p => { playBtn.textContent = p ? 'Пауза' : 'Пуск'; playBtn.setAttribute('aria-pressed', String(p)); };
  runner.onStatus = t => { status.textContent = t; };

  const ctls: Control[] = [];
  const onParam = (key: string) => {
    if (runner.live) { runner.cancelLive(); liveCancelled(); }
    m.onParam?.(ses.s, ses.p, key); runner.redraw(); runner.status(true);
  };
  const mk = (key: string) => { const c = control(key, (m.params as any)[key], ses.p, onParam); ctls.push(c); return c.el; };
  const mainKeys = m.main as string[], restKeys = Object.keys(m.params).filter(k => !mainKeys.includes(k));
  const syncAll = () => ctls.forEach(c => c.sync());

  const actions = (m.actions ?? []).map(a => h('button', { onclick: () => { if (runner.live) { runner.cancelLive(); liveCancelled(); } const r = a.run(ses.s, ses.p); if (r === 'play') runner.setPlaying(true); runner.redraw(); runner.status(true); }, title: a.title }, a.label));

  // воспроизводимость
  const seedOut = h('output', { class: 'mono' });
  const json = h('textarea', { rows: 4, spellcheck: 'false', 'aria-label': 'Параметры и зерно в JSON' });
  const syncRepro = () => { seedOut.textContent = String(ses.seed); json.value = JSON.stringify({ seed: ses.seed, params: ses.p }, null, 1); };
  const repro = h('details', { class: 'fold' },
    h('summary', {}, 'Воспроизводимость и данные'),
    h('div', { class: 'repro' },
      h('p', {}, 'Модель детерминирована: одно зерно и одни параметры дают один и тот же прогон. Зерно: ', seedOut, ' ',
        h('button', { onclick: () => { runner.reset(((ses.seed * 48271) % 2147483647) % 100000 + 1); syncRepro(); } }, 'Новое зерно')),
      h('label', {}, 'Параметры (JSON) — можно скопировать или вставить свои'), json,
      h('div', { class: 'row' },
        h('button', { onclick: () => { try { const o = JSON.parse(json.value); Object.assign(ses.p, defaults(m.params), o.params ?? {}); runner.reset(+o.seed || ses.seed); syncAll(); syncRepro(); } catch { json.setCustomValidity('Неверный JSON'); json.reportValidity(); } } }, 'Применить'),
        h('button', { onclick: () => navigator.clipboard?.writeText(json.value) }, 'Копировать'),
        h('button', { onclick: () => { const c = runner.csv(); if (c) download(`${m.id}-датчики.csv`, c); } }, 'Датчики (CSV)'),
        h('button', { onclick: async () => { const b = await runner.png(); if (b) download(`${m.id}-рис1.png`, b, 'image/png'); } }, 'Рисунок (PNG)'))));
  repro.addEventListener('toggle', syncRepro);

  const exps = m.experiments.map((e, i) => experimentCard(e, i, runner, syncAll, figs, banner, m));
  function liveCancelled() { banner.hidden = true; }
  runner.onLive = (label, i, n) => {
    if (label == null) { banner.hidden = true; return; }
    banner.hidden = false;
    banner.replaceChildren(h('span', {}, h('b', {}, 'Опыт: '), label, h('span', { class: 'mono muted' }, `  ${Math.round((100 * Math.min(i, n)) / Math.max(1, n))}%`)), h('button', { onclick: () => { runner.cancelLive(); runner.setPlaying(false); } }, 'Остановить опыт'));
  };

  const el = h('article', { class: 'page' },
    h('header', { class: 'head' },
      h('div', { class: 'kicker' }, `${m.level} · модель ${num}`),
      h('h1', {}, m.title),
      h('p', { class: 'question' }, m.question)),
    h('section', { class: 'mech' },
      h('figure', { class: 'schematic-fig', html: m.schematic }),
      h('div', { class: 'prose' }, ...m.intro.map(t => h('p', {}, t)),
        h('details', { class: 'fold' }, h('summary', {}, 'Уравнения модели'), h('div', { class: 'eq', html: m.equations })))),
    h('section', { class: 'sim', 'aria-label': 'Симуляция' },
      h('h2', {}, 'Симуляция'),
      status,
      h('div', { class: 'stage' }, banner, h('div', { class: 'canvas-wrap' }, canvas)),
      h('p', { class: 'caption', html: `<b>Рис. 1.</b> ${m.caption}` }),
      h('div', { class: 'console' },
        h('div', { class: 'row' }, playBtn, stepBtn, resetBtn, h('label', { class: 'speed' }, 'Скорость ', speed), actions.length ? h('span', { class: 'sep' }) : null, ...actions),
        h('div', { class: 'params' }, ...mainKeys.map(mk)),
        restKeys.length ? h('details', { class: 'fold' }, h('summary', {}, 'Все параметры'), h('div', { class: 'params' }, ...restKeys.map(mk))) : null,
        repro)),
    h('section', { class: 'exps' }, h('h2', {}, 'Опыты'), ...exps),
    h('section', { class: 'outro' },
      h('h2', {}, 'Что объясняет модель'), h('p', {}, m.explains),
      h('h2', {}, 'Ограничения'), h('p', {}, m.limits),
      h('h2', {}, 'Литература'), h('ol', { class: 'refs' }, ...m.refs.map(r => h('li', {}, r)))));
  syncAll();

  // указатель
  const pos = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  let down = false;
  canvas.addEventListener('pointerdown', e => { down = true; canvas.setPointerCapture(e.pointerId); runner.pointer('down', ...pos(e)); });
  canvas.addEventListener('pointermove', e => { if (down) runner.pointer('move', ...pos(e)); });
  canvas.addEventListener('pointerup', e => { down = false; runner.pointer('up', ...pos(e)); });
  if (m.pointer) canvas.classList.add('interactive');

  const ro = new ResizeObserver(() => { runner.resize(); figs.forEach(f => f.draw()); });
  queueMicrotask(() => { ro.observe(canvas.parentElement!); runner.resize(); runner.start(); runner.status(true); if (autoplay && !m.done?.(ses.s, ses.p)) runner.setPlaying(true); });
  return { el, runner, dispose: () => { ro.disconnect(); runner.stop(); runner.cancelLive(); } };
}

function experimentCard(e: Experiment<any, any>, i: number, runner: Runner, syncAll: () => void, figs: FigureView[], banner: HTMLElement, m: Model): HTMLElement {
  const key = m.id + '/' + e.id, figNo = i + 2;
  const out = h('div', { class: 'exp-out' });
  const prog = h('progress', { max: 1, value: 0, hidden: true });
  const btn = h('button', { class: 'primary' }, e.kind === 'live' ? 'Запустить' : 'Рассчитать');
  const showFig = (f: FigureData) => {
    const fv = new FigureView(f, `Рисунок ${figNo}: ${e.title}`); figs.push(fv);
    out.replaceChildren(h('div', { class: 'canvas-wrap' }, fv.canvas),
      h('p', { class: 'caption' }, h('b', {}, `Рис. ${figNo}. `), `${e.title}. ${f.summary}`),
      h('div', { class: 'row' }, h('button', { onclick: () => download(`${m.id}-${e.id}.csv`, figureCsv(f)) }, 'Данные (CSV)'),
        h('button', { onclick: () => fv.canvas.toBlob(b => b && download(`${m.id}-${e.id}.png`, b, 'image/png')) }, 'Рисунок (PNG)')));
    requestAnimationFrame(() => fv.draw());
  };
  const showText = (t: string) => out.replaceChildren(h('p', { class: 'result' }, h('b', {}, 'Результат. '), t));
  const prev = expResults.get(key); if (prev?.fig) showFig(prev.fig); else if (prev?.text) showText(prev.text);
  btn.addEventListener('click', async () => {
    if (e.kind === 'live') {
      runner.runLive(e, runner.ses.p, text => { expResults.set(key, { text }); showText(text); });
      syncAll(); out.replaceChildren(h('p', { class: 'muted' }, 'Опыт идёт в главном рисунке (Рис. 1).'));
      banner.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    btn.disabled = true; prog.hidden = false; prog.value = 0;
    try { const f = await compute(m.id, e.id, v => (prog.value = v)); expResults.set(key, { fig: f }); showFig(f); }
    catch (err) { out.replaceChildren(h('p', { class: 'error' }, 'Расчёт не удался: ' + err)); }
    finally { btn.disabled = false; prog.hidden = true; }
  });
  const detail = e.kind === 'live' ? `живой опыт${e.span ? ', ' + e.span : ''}` : 'расчёт в фоне';
  return h('section', { class: 'exp', id: `exp-${e.id}` },
    h('div', { class: 'exp-head' }, h('h3', {}, `Опыт ${i + 1}. ${e.title}`), h('div', { class: 'row' }, h('span', { class: 'muted small' }, detail), btn)),
    h('dl', {}, h('dt', {}, 'Вопрос'), h('dd', {}, e.question), h('dt', {}, 'Гипотеза'), h('dd', {}, e.hypothesis), h('dt', {}, 'Порядок'), h('dd', {}, h('ol', {}, ...e.procedure.map(p => h('li', {}, p))))),
    prog, out);
}
const stripTags = (s: string) => s.replace(/<[^>]+>/g, '');
