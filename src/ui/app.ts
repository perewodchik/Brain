import type { Level } from '../core/types';
import { MODELS, byHash } from '../models/index';
import { h } from './dom';
import { modelPage, type PageHandle } from './page';
import { newSession, type Session } from './runner';
import { reducedMotion, onThemeChange } from './theme';

const LEVELS: Level[] = ['Клетка', 'Сеть', 'Система', 'Поведение'];
const sessions = new Map<string, Session>();
let current: PageHandle | null = null;

function nav(active: string) {
  const list = h('nav', { class: 'side', 'aria-label': 'Модели' },
    h('a', { href: '#', class: 'brand' + (active ? '' : ' on') }, 'Лаборатория мозга'),
    ...LEVELS.flatMap(L => [h('div', { class: 'lvl' }, L), ...MODELS.filter(m => m.level === L).map(m => h('a', { href: '#' + m.hash, class: m.hash === active ? 'on' : '', 'aria-current': m.hash === active ? 'page' : undefined }, h('span', { class: 'n' }, String(MODELS.indexOf(m) + 1)), m.title))]));
  const sel = h('select', { 'aria-label': 'Перейти к модели', onchange: () => (location.hash = sel.value) },
    h('option', { value: '' }, 'Обзор'), ...MODELS.map((m, i) => h('option', { value: m.hash, selected: m.hash === active }, `${i + 1}. ${m.title}`)));
  const top = h('header', { class: 'topbar' }, h('a', { href: '#', class: 'brand' }, 'Лаборатория мозга'), sel);
  return { list, top };
}

function home() {
  return h('article', { class: 'page home' },
    h('header', { class: 'head' },
      h('h1', {}, 'Лаборатория мозга'),
      h('p', { class: 'question' }, 'Десять вычислительных моделей: от одной нервной клетки до поведения и эволюции.')),
    h('div', { class: 'prose' },
      h('p', {}, 'Каждая модель отвечает на один вопрос о работе мозга. Модели простые: в каждой несколько уравнений, и все они опубликованы в научной литературе. Зато их можно запустить, изменить и проверить самому.'),
      h('p', {}, 'На странице модели есть схема механизма, симуляция с подписанными осями и опыты. Живой опыт идёт прямо в главном рисунке; расчётный опыт — серия прогонов в фоне, результат которой — график с выводом, вычисленным из данных. Все прогоны воспроизводимы: зерно случайных чисел и параметры можно сохранить и загрузить.')),
    ...LEVELS.map(L => h('section', { class: 'level' }, h('h2', {}, L),
      h('ol', { class: 'models', start: MODELS.findIndex(m => m.level === L) + 1 }, ...MODELS.filter(m => m.level === L).map(m => h('li', {}, h('a', { href: '#' + m.hash }, m.title), h('span', { class: 'q' }, m.question)))))),
    h('section', { class: 'outro' }, h('h2', {}, 'Как читать модели'),
      h('p', {}, 'Модели — не описание мозга, а проверяемые гипотезы о механизмах. В конце каждой страницы указано, что модель объясняет и чего не объясняет, и даны ссылки на первоисточники. Цвета едины для всех рисунков: синий — возбуждение, красный — торможение, оранжевый — награда и дофамин.')));
}

function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const m = byHash(hash);
  current?.dispose(); current = null;
  const shell = document.getElementById('app')!;
  const { list, top } = nav(m ? m.hash : '');
  const main = h('main', { id: 'main' });
  if (m) {
    let ses = sessions.get(m.id); if (!ses) { ses = newSession(m); sessions.set(m.id, ses); }
    const first = ses.steps === 0;
    current = modelPage(ses, first && !reducedMotion());
    main.append(current.el);
    document.title = `${m.title} — Лаборатория мозга`;
  } else { main.append(home()); document.title = 'Лаборатория мозга'; }
  shell.replaceChildren(top, h('div', { class: 'layout' }, list, main));
  window.scrollTo(0, 0);
}

export function start() {
  window.addEventListener('hashchange', route);
  onThemeChange(() => current?.runner.redraw());
  document.addEventListener('visibilitychange', () => { if (document.hidden) current?.runner.setPlaying(false); });
  route();
}
