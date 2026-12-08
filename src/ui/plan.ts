/** Вкладка «Разбор и план»: статичный текст из прототипа, обновлённый под готовое приложение. */
export const PLAN_HTML = `
<div class="hero">
 <div>
  <h2>Мозг не симулируют целиком: его понимают по механизмам</h2>
  <p>Полная модель мозга невозможна даже в научных центрах, и она мало что объясняет: в ней так же темно, как в оригинале. Работает другой путь. Каждое явление (воспоминание, поток мыслей, выбор, сон, восприятие) сводится к небольшому механизму, который можно запустить, сломать и починить. Здесь собраны девять таких механизмов — от одного нейрона до существа, которое ищет еду, и популяции, которая эволюционирует.</p>
  <p class="mut small">Нажми на блок схемы, чтобы открыть модель. У каждой модели есть seed, пауза, пошаговый режим, графики датчиков и журнал экспериментов.</p>
 </div>
 <svg class="map" viewBox="0 0 400 452" role="img" aria-label="Схема: восприятие, память, сон, мысли, ансамбли, выбор, дофамин, нейроны, агент и эволюция">
  <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--mut)"/></marker></defs>
  <g stroke="var(--mut)" stroke-width="1.6" fill="none" marker-end="url(#ar)">
   <path d="M200 50V84"/><path d="M134 130H144" marker-start="url(#ar)"/><path d="M258 130H268"/>
   <path d="M330 92V40H254"/><path d="M330 228V178"/><path d="M70 178V192"/><path d="M200 178V192"/>
  </g>
  <g stroke="var(--mut)" stroke-dasharray="3 4" stroke-width="1.4"><path d="M70 236V290M200 236V290M330 276V290"/></g>
  <g class="go" data-go="perception"><rect x="140" y="12" width="120" height="36" rx="18" fill="var(--panel)" stroke="var(--line)"/><text x="200" y="35" text-anchor="middle" font-size="14">Восприятие</text></g>
  <g class="go" data-go="memory"><rect x="8" y="86" width="124" height="90" rx="14" fill="var(--panel)" stroke="var(--ex)" stroke-width="2"/><text x="70" y="124" text-anchor="middle" font-size="16" font-weight="600">Память</text><text x="70" y="146" text-anchor="middle" class="sub">аттракторы</text></g>
  <g class="go" data-go="thought"><rect x="146" y="86" width="108" height="90" rx="14" fill="var(--ex)"/><text x="200" y="124" text-anchor="middle" font-size="16" font-weight="600" style="fill:var(--bg)">Мысли</text><text x="200" y="146" text-anchor="middle" font-size="12.5" style="fill:var(--bg)">конкуренция</text></g>
  <g class="go" data-go="choice"><rect x="270" y="94" width="122" height="82" rx="14" fill="var(--panel)" stroke="var(--in)" stroke-width="2"/><text x="331" y="128" text-anchor="middle" font-size="16" font-weight="600">Выбор</text><text x="331" y="150" text-anchor="middle" class="sub">ганглии</text></g>
  <g class="go" data-go="sleep"><rect x="8" y="194" width="124" height="40" rx="12" fill="var(--panel)" stroke="var(--line)"/><text x="70" y="219" text-anchor="middle" font-size="14" font-weight="600">Сон</text></g>
  <g class="go" data-go="assemblies"><rect x="146" y="194" width="108" height="40" rx="12" fill="var(--panel)" stroke="var(--line)"/><text x="200" y="219" text-anchor="middle" font-size="14" font-weight="600">Ансамбли</text></g>
  <g class="go" data-go="choice"><rect x="276" y="230" width="110" height="44" rx="12" fill="var(--da)"/><text x="331" y="257" text-anchor="middle" font-size="14" font-weight="600" style="fill:#fff">Дофамин</text></g>
  <g class="go" data-go="neurons"><rect x="8" y="292" width="384" height="62" rx="14" fill="var(--panel)" stroke="var(--line)"/>
   <g fill="var(--ex)"><circle cx="40" cy="323" r="4"/><circle cx="62" cy="313" r="3"/><circle cx="84" cy="331" r="4"/><circle cx="106" cy="318" r="3"/></g>
   <g fill="var(--in)"><circle cx="128" cy="328" r="3"/><circle cx="150" cy="314" r="4"/></g>
   <text x="172" y="319" font-size="15" font-weight="600">Нейроны</text><text x="172" y="340" class="sub">спайки — общий субстрат</text></g>
  <g class="go" data-go="agent"><rect x="8" y="370" width="186" height="72" rx="14" fill="var(--ink)"/><text x="101" y="402" text-anchor="middle" font-size="16" font-weight="600" style="fill:var(--bg)">Агент</text><text x="101" y="424" text-anchor="middle" font-size="12.5" style="fill:var(--bg)">всё вместе в мире</text></g>
  <g class="go" data-go="evolution"><rect x="206" y="370" width="186" height="72" rx="14" fill="var(--panel)" stroke="var(--ink)" stroke-width="2"/><text x="299" y="402" text-anchor="middle" font-size="16" font-weight="600">Эволюция</text><text x="299" y="424" text-anchor="middle" class="sub">отбор параметров</text></g>
 </svg>
</div>

<h3>Что именно ты хочешь понять, и где это в модели</h3>
<div class="scroll"><table class="stack">
 <thead><tr><th>Вопрос</th><th>Механизм</th><th>Вкладка</th><th>Классика</th></tr></thead>
 <tbody>
  <tr><td>Как хранится и всплывает память</td><td>Связи между нейронами создают «ямы» устойчивых состояний; обрывок скатывается к целому</td><td><a href="#memory">Память</a></td><td>Hopfield, 1982</td></tr>
  <tr><td>Из чего вообще сделана активность</td><td>Спайки, баланс возбуждения и торможения, ритмы, обучение по времени спайков</td><td><a href="#neurons">Нейроны</a></td><td>Izhikevich, 2003</td></tr>
  <tr><td>Как возникает мысль и почему она сменяется</td><td>Содержания конкурируют; победитель «зажигается» и транслируется всем; утомление уступает место ассоциации</td><td><a href="#thought">Мысли</a></td><td>Baars; Dehaene</td></tr>
  <tr><td>Как мозг управляет вниманием</td><td>Префронтальная кора держит цель и подкручивает конкуренцию сверху вниз</td><td><a href="#thought">Мысли</a>, сила контроля</td><td>Miller &amp; Cohen, 2001</td></tr>
  <tr><td>Как выбирается действие и учится на опыте</td><td>Ганглии держат все действия заторможенными и открывают одно; дофамин сообщает ошибку прогноза</td><td><a href="#choice">Выбор</a></td><td>Schultz, 1997; Frank, 2005</td></tr>
  <tr><td>Почему память закрепляется во сне</td><td>Быстрый гиппокамп запоминает эпизод сразу, медленная кора учится на его повторах</td><td><a href="#sleep">Сон</a></td><td>McClelland и др., 1995</td></tr>
  <tr><td>Может ли мысль возникнуть без «выбирающего»</td><td>Ансамбли нейронов с адаптацией и общим торможением сами сменяют друг друга</td><td><a href="#assemblies">Ансамбли</a></td><td>Hebb, 1949; Dehaene, 2011</td></tr>
  <tr><td>Почему мы видим то, что ожидаем</td><td>Мозг предсказывает вход и передаёт наверх только ошибку</td><td><a href="#perception">Восприятие</a></td><td>Rao &amp; Ballard, 1999; Friston</td></tr>
  <tr><td>Как всё это работает вместе</td><td>Сенсоры → память и рабочее пространство → ганглии → движение, дофамин от еды</td><td><a href="#agent">Агент</a></td><td>Sutton &amp; Barto; O'Keefe</td></tr>
  <tr><td>Откуда берутся настройки мозга</td><td>Эволюция подбирает параметры, обучение при жизни — связи</td><td><a href="#evolution">Эволюция</a></td><td>Hinton &amp; Nowlan, 1987</td></tr>
 </tbody>
</table></div>

<h3>Честные границы</h3>
<p>Эти модели объясняют принцип, а не воспроизводят мозг. Хопфилд не похож на гиппокамп анатомически, а «концепты» во вкладке «Мысли» в мозге распределены по миллионам нейронов. Модель рабочего пространства объясняет доступ к информации, но не отвечает, почему он ощущается изнутри: это открытый вопрос, и симулятор его не закроет. В «Сне» кора учит случайные пары, а не язык; в «Восприятии» знакомые фигуры заданы заранее. Зато видно, почему память путается, мысли скачут, без сна новое стирает старое, ожидание рождает иллюзии, а без дофамина действие не запускается.</p>

<h3>Архитектура приложения</h3>
<p>Всё приложение держится на одном контракте: каждая модель — это модуль с состоянием, шагом времени, параметрами и отрисовкой. Состояние — только данные, поэтому его можно сохранить, загрузить и продолжить с того же места. Модули соединяются шиной сигналов: в агенте мир отдаёт сенсоры, мозг — действие.</p>
<div class="copyrow"><span class="mut small">Интерфейс модуля</span><button id="cp">Копировать</button></div>
<pre id="code">// TypeScript: общий контракт для всех моделей
interface BrainModule&lt;S, P&gt; {
  id: string;                        // 'hopfield' | 'spiking' | 'workspace' | ...
  params: ParamSpec&lt;P&gt;;              // ползунки генерируются из описания
  init(p: P, seed: number): S;       // детерминированно: тот же seed даёт тот же опыт
  step(s: S, p: P, inputs: Signals): Signals;   // выходы для других модулей
  draw(ctx: CanvasRenderingContext2D, s: S, p: P, view: View): void;
  probes(s: S, p: P): Record&lt;string, number&gt;;   // числа для графиков и журнала
}

// Шина сигналов: модули не знают друг о друге
type Signals = Record&lt;string, Float32Array&gt;;   // 'world.sense', 'agent.action', 'da.phasic'

// Ядро: фиксированный шаг симуляции, отрисовка отдельно
loop: acc += frameTime * rate * speed;
      while (acc &gt;= 1 &amp;&amp; frameBudget) { step(); acc -= 1; }
      draw();</pre>
<div class="pills"><span>Vite + TypeScript</span><span>Canvas 2D</span><span>генератор sfc32 в состоянии модуля</span><span>IndexedDB для экспериментов</span><span>Vitest: тест-явление на каждую модель</span><span>сборка в одну HTML-страницу</span></div>

<h3>Дорожная карта: пройдена целиком</h3>
<ol class="road">
 <li><b>Стенд из четырёх моделей</b><span>Память, спайки, мысли, выбор. <a href="#memory">Память</a> · <a href="#neurons">Нейроны</a> · <a href="#thought">Мысли</a> · <a href="#choice">Выбор</a></span><span class="crit">Готово: каждую модель можно сломать ползунком и понять почему. Тесты: восстановление при 20% шума, 5–15 Гц, поток мыслей, обучение выбора.</span></li>
 <li><b>Каркас приложения</b><span>Контракт модулей, seed, пауза, пошаговый режим, скорость, сохранение и загрузка экспериментов, экспорт в JSON, графики любых датчиков, журнал «ожидал → увидел → почему».</span><span class="crit">Готово: один и тот же seed даёт одинаковую картину — проверяется тестом для всех девяти моделей.</span></li>
 <li><b>Две системы памяти и сон</b><span>Быстрый гиппокамп (плотная сеть Хопфилда) и медленная кора (перцептрон с обратным распространением). Во сне гиппокамп проигрывает эпизоды коре. <a href="#sleep">Сон</a></span><span class="crit">Готово: без сна точность на старом наборе падает ниже 60%, со сном остаётся выше 85%.</span></li>
 <li><b>Мысли на спайках</b><span>Шесть ансамблей нейронов Ижикевича с адаптацией и общим тормозным пулом. Мысль только читается из частот. <a href="#assemblies">Ансамбли</a></span><span class="crit">Готово: за 6 секунд побеждают все шесть ансамблей по очереди, ни один не держится больше 60% времени.</span></li>
 <li><b>Предсказывающий мозг</b><span>Два уровня предсказывающего кодирования над картинкой 8×8: ожидание дорисовывает закрытое и вычищает шум. <a href="#perception">Восприятие</a></span><span class="crit">Готово: предсказание ближе к чистой фигуре, чем зашумлённый вход, в 20 случаях из 20.</span></li>
 <li><b>Агент в мире</b><span>Существо в 2D-мире: запах и стены → память мест и рабочее пространство → ганглии → шаг; дофамин от еды. Окно «что агент думает». <a href="#agent">Агент</a></span><span class="crit">Готово: обученный агент ест в 4–5 раз чаще случайного, с памятью мест — заметно больше, чем без неё.</span></li>
 <li><b>Эволюция мозгов</b><span>Популяция агентов с наследуемыми порогом зажигания, тонусом дофамина, забыванием, скоростью обучения, исследованием и утомлением. <a href="#evolution">Эволюция</a></span><span class="crit">Готово: средняя приспособленность растёт в 3–4 раза за 12 поколений.</span></li>
</ol>

<h3>Что дальше</h3>
<ul>
 <li>Web Worker для сетей от 5 000 нейронов и WebGPU для 100 000+: контракт модуля этого не меняет.</li>
 <li>Ансамбли, обученные STDP с нуля, а не заданные заранее; затем — агент, у которого рабочее пространство на спайках.</li>
 <li>Последовательности в гиппокампе: проигрывание маршрутов агента во сне.</li>
</ul>

<h3>Как вайбкодить это без каши</h3>
<ul>
 <li>Одна модель — одна сессия. Сначала проси ИИ записать уравнения словами и формулами, потом код. Если объяснение не понятно тебе, код тоже будет неправильным.</li>
 <li>Для каждой модели держи «тест-явление» и прогоняй его после каждого изменения: здесь их 36, команда <code>npm test</code>.</li>
 <li>Никогда не принимай «улучшение», которое ломает воспроизводимость. Seed и пошаговый режим важнее красоты.</li>
 <li>Параметры храни отдельно от кода, с единицами: мс, мВ, Гц. Половина багов в нейросимуляциях — перепутанные масштабы времени.</li>
 <li>Держи журнал экспериментов: «что я ожидал → что увидел → почему». Он есть внизу каждой модели.</li>
</ul>

<h3>Что почитать</h3>
<ul>
 <li>Gerstner и др., «Neuronal Dynamics»: бесплатный онлайн-учебник от нейрона до сетей памяти, с упражнениями на Python.</li>
 <li>Dehaene, «Сознание и мозг»: популярно о глобальном рабочем пространстве и «зажигании».</li>
 <li>Sutton и Barto, «Reinforcement Learning»: глава о TD-обучении объясняет дофаминовую ошибку прогноза.</li>
 <li>McClelland, McNaughton, O'Reilly, «Why there are complementary learning systems» (1995): почему нужен сон.</li>
 <li>Rao и Ballard, «Predictive coding in the visual cortex» (1999): статья, по которой сделано «Восприятие».</li>
 <li>Izhikevich, «Simple Model of Spiking Neurons» (2003): статья на 4 страницы, код сети на 1000 нейронов умещается в один экран.</li>
</ul>`;
