# 6. Архитектура

## 6.1. Стек

| Что | Выбор |
|---|---|
| Язык | TypeScript, `strict` |
| Сборка | Vite: статический сайт в `dist/` |
| Рисование | Canvas 2D (симуляции, графики), inline SVG (схемы) |
| Фоновые расчёты | Web Worker (модуль Vite) |
| Тесты | Vitest (модели, опыты, детерминизм), Playwright (дымовой тест интерфейса) |
| Хостинг | любой статический; сейчас Vercel |

Внешних зависимостей времени выполнения нет, кроме шрифтов IBM Plex (Google Fonts) с системными
запасными.

## 6.2. Каталоги

```
src/
  core/
    rng.ts        генератор sfc32; состояние — Uint32Array(4) внутри состояния модели
    math.ts       общие функции (clamp, sigmoid, corr, mean/sd, БПФ)
    types.ts      контракт Model, Experiment, FigureData, ParamSpec
    plot.ts       оси, деления, линии, растры, полосы погрешностей на Canvas
  models/
    neuron.ts network.ts memory.ts assemblies.ts workspace.ts
    choice.ts sleep.ts perception.ts world.ts agent.ts evolution.ts
    index.ts      реестр моделей по порядку
  ui/
    app.ts        навигация, маршрутизация по #hash, стартовая страница
    page.ts       страница модели: заголовок, схема, симуляция, пульт, опыты, выводы
    runner.ts     цикл анимации: фиксированный шаг, бюджет кадра, сценарии живых опытов
    figure.ts     отрисовка результатов расчётных опытов (FigureData)
    controls.ts   ползунки, переключатели, списки из ParamSpec
    theme.ts      цвета из CSS-переменных
    style.css
  worker.ts       выполняет compute() расчётных опытов
tests/            тесты моделей и опытов
scripts/smoke.mjs дымовой тест интерфейса
```

Правило зависимостей: `core` ни от кого не зависит; `models` зависят только от `core`;
`ui` и `worker` зависят от `models` и `core`. Модели не обращаются к DOM: их можно выполнять в
тестах и в фоновом потоке.

## 6.3. Контракт модели

```ts
interface Model<S extends State, P extends Params> {
  id: string; hash: string; level: 'Клетка' | 'Сеть' | 'Система' | 'Поведение';
  title: string; question: string;
  intro: string[];            // 3–5 предложений объяснения (абзацы)
  equations: string;          // HTML блока «Уравнения модели»
  schematic: string;          // SVG схемы; цвета через var(--…)
  caption: string;            // подпись «Рис. 1»
  explains: string; limits: string; refs: string[];
  dt: number; unit: UnitName; rate: number;   // шагов в секунду при ×1
  height(w: number): number;  // высота холста по ширине — раскладка панелей адаптивна
  params: ParamSpec<P>; main: (keyof P)[];    // главные параметры (≤ 3) на виду
  init(p: P, seed: number): S;
  step(s: S, p: P): void;
  draw(ctx, s: S, p: P, view: View): void;
  status(s: S, p: P): string;                 // строка состояния обычным языком
  series(s: S): Record<string, number>;       // датчики для выгрузки CSV
  actions?: Action<S, P>[];
  pointer?(s: S, p: P, e: PointerInfo): boolean;
  onParam?(s: S, p: P, key: keyof P): void;   // реакция на смену параметра (например, пересоздать вход)
  experiments: Experiment<S, P>[];
}
```

Состояние `S` — только данные (числа, массивы, типизированные массивы), поэтому его можно
клонировать `structuredClone`, передавать в поток и сохранять.

## 6.4. Опыты

```ts
interface Experiment<S, P> {
  id: string; title: string; question: string; hypothesis: string; procedure: string[];
  kind: 'live' | 'compute';
  // живой опыт
  seed?: number; params?: Partial<P>; duration?: number;
  script?: { at: number; label: string; run?(s: S, p: P): void }[];
  result?(s: S, p: P): string;
  // расчётный опыт: выполняется в Web Worker
  compute?(progress: (f: number) => void): FigureData;
}
```

`FigureData` — сериализуемое описание рисунка, которое поток возвращает интерфейсу:

```ts
type FigureData = {
  kind: 'xy' | 'bars' | 'traces';
  title: string; xLabel: string; yLabel: string;
  x?: number[]; categories?: string[];
  series: { name: string; y: number[]; sd?: number[]; color: ColorToken; dashed?: boolean }[];
  yRange?: [number, number]; refLines?: { x?: number; y?: number; label: string }[];
  summary: string;   // вывод одним предложением, с числами из расчёта
};
```

## 6.5. Цикл выполнения

```
каждый кадр:
  если идёт воспроизведение:
    накопитель += min(Δt_кадра, 100 мс) · rate · скорость
    пока накопитель ≥ 1 и время кадра < 10 мс: step(); накопитель −= 1
       если идёт живой опыт: выполнить пункты сценария с at == t
    если накопитель > 5: обнулить (модель замедляется вместо «догоняния»)
  если что-то изменилось: draw()
```

* Шаг фиксирован: от частоты кадров зависит только число шагов за кадр.
* Живой опыт: `init(params опыта, seed опыта)`, сценарий по шагам, по `duration` — пауза и `result()`.
* Расчётный опыт: `postMessage({model, experiment})` → поток вызывает `compute()`, присылает
  прогресс и `FigureData`.

## 6.6. Рисунки

`plot.ts` предоставляет примитивы, которыми модели рисуют свои панели:

* `axes(ctx, box, x: Scale, y: Scale, opts)` — оси, деления «1-2-5», подписи с единицами;
* `line(ctx, scale, xs, ys, color)`, `band(...)`, `errorBars(...)`, `raster(...)`;
* `niceTicks(min, max, n)` — круглые деления;
* `layout(w, rows)` — раскладка панелей по ширине (одна колонка на узком экране).

## 6.7. Воспроизводимость и данные

* Зерно, параметры и текущий шаг видны в блоке «Воспроизводимость».
* «Параметры (JSON)» — копирование и вставка набора параметров с зерном.
* «Данные (CSV)» — временные ряды датчиков за последние 2000 записей.
* Рисунки — PNG через `canvas.toBlob`.

## 6.8. Сборка и проверка

```
npm install
npm run dev       # разработка
npm test          # модели, опыты, детерминизм
npm run build     # dist/
npm run smoke     # дымовой тест интерфейса (Playwright)
```
