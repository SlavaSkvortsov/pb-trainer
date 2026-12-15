// Самопроверка логики без браузера: node test.js
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const els = {}, store = {};
const el = () => ({innerHTML: '', addEventListener() {}});
const ctx = vm.createContext({
  document: {querySelector: s => els[s] ??= el(), addEventListener() {}},
  localStorage: {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }},
  addEventListener() {}, confirm: () => true, alert: m => { throw new Error(m); }, console,
});
ctx.window = ctx;
const run = code => vm.runInContext(code, ctx);
// прогресс, сохранённый прежними версиями, должен пережить любые обновления приложения
const legacy = {q: {243205: {box: 4, due: 1, ok: 5, bad: 1}}, days: {'2026-11-30': {ok: 5, bad: 1}}, exams: [{d: 1, ok: 18, n: 20}]};
store['tests24-trainer-v1'] = JSON.stringify({1004: legacy});
run(fs.readFileSync(__dirname + '/questions.js', 'utf8'));
run(fs.readFileSync(__dirname + '/index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]);

// данные: у каждого вопроса есть варианты и правильные ответы в их пределах
for (const t of Object.values(ctx.TESTS)) for (const q of t.questions)
  assert(q.q && q.o.length >= 2 && q.c.length && q.c.every(i => i < q.o.length), 'битый вопрос ' + q.id);

// учёба: неверный ответ -> вопрос в ошибках; верный -> уходит из ошибок
const first = run('cards.learn.q');
run(`choose(cards.learn.q.o.findIndex((_, i) => !cards.learn.q.c.includes(i)))`);
if (first.c.length > 1) run('submit()');
assert.equal(run('cards.learn.ok'), false);
assert.equal(run('counts().err'), 1);
run('next()');
assert.notEqual(run('cards.learn.q.id'), first.id, 'тот же вопрос подряд');
run(`view = 'errors'; render()`);
assert.equal(run('cards.errors.q.id'), first.id);
run('cards.errors.q.c.forEach(i => choose(i)); submit()');
assert.equal(run('cards.errors.ok'), true);
assert.equal(run('counts().err'), 0);

// экзамен: все ответы верные -> 20 из 20, запись в истории и в хранилище
run(`view = 'exam'; startExam(); while (!exam.done) { exam.cur.q.c.forEach(i => choose(i)); submit(); }`);
assert.deepEqual(run('[exam.res.length, P().exams.at(-1).ok]'), [20, 20]);
assert.equal(JSON.parse(store['tests24-trainer-v1'])[run('tid')].exams.length, 1);

// экзамен по коду: один код -> те же вопросы и тот же порядок вариантов; другой код -> другой набор
const snap = code => run(`startExam('${code}'); const o = []; while (!exam.done) { o.push([exam.cur.q.id, ...exam.cur.order]); exam.cur.q.c.forEach(i => choose(i)); submit(); } JSON.stringify(o)`.replace(/const o/, 'var o'));
const a1 = snap(4821);
assert.equal(snap(4821), a1);
assert.notEqual(snap(4822), a1);
assert.equal(new Set(JSON.parse(a1).map(r => r[0])).size, 20);
assert.equal(run('P().exams.at(-1).code'), '4822');
run(`render(); exam = null; render()`);

// ссылка с кодом: разбирается только существующий тест и числовой код
assert.deepEqual(run(`parseLink('#1004-4821')`), ['1004', '4821']);
for (const h of ['', '#', '#999-4821', '#1004-', '#1004-abc', '#1004-0', '#1004-1234567']) assert.equal(run(`parseLink('${h}')`), null, h);

// билеты: ошибка возвращает вопрос в конец прогона; после 2 ошибок вопрос «трудный», после 3 верных подряд — нет
run(`view = 'tickets'; render()`);
const t1 = run('QS().filter(q => q.t === 3)');
run(`startDrill('Билет 3', QS().filter(q => q.t === 3))`);
const wrong = `choose(drill.cur.q.o.findIndex((_, i) => !drill.cur.q.c.includes(i))); submit(); next();`;
const right = `drill.cur.q.c.forEach(i => choose(i)); submit(); next();`;
run(wrong);
assert.equal(run('drill.queue.length'), t1.length, 'ошибочный вопрос не вернулся в очередь');
run(`while (drill.queue.length > 1) { ${right} }`);
assert.equal(run('drill.queue[0].id'), t1[0].id);
run(wrong); assert.equal(run('isHard(drill.cur.q)'), true);
run(right); assert.deepEqual(run('[drill.done, drill.miss.size]'), [true, 1]);
assert.equal(run('tickets().find(t => t.t === 3).cls'), 'bad');
run(`startDrill('Трудные вопросы', QS().filter(isHard)); ${right}`);
run(`startDrill('Трудные вопросы', QS().filter(isHard)); ${right}`);
assert.equal(run('QS().filter(isHard).length'), 0);
run('drill = null');

// остальные экраны рендерятся; весь пул проходится без зацикливания
for (const v of ['tickets', 'list', 'stats', 'learn']) { run(`view = '${v}'; render()`); assert(els['#app'].innerHTML.length > 100, v); }
run(`for (let n = 0; n < 2000 && counts().neu; n++) { next(); cards.learn.q.c.forEach(i => choose(i)); submit(); }`);
assert.equal(run('counts().neu'), 0, 'остались непоказанные вопросы');
assert.deepEqual(JSON.parse(store['tests24-trainer-v1'])[1004], legacy, 'старая статистика изменилась');

// повтор: >3 верных без ошибок — не показываем; из просроченных первым идёт тот, где больше ошибок; с ошибками интервал короче
run(`var keep = P().q, qs = QS(); view = 'learn'; cards = {}; recent = []; P().q = Object.fromEntries(qs.map(q => [q.id, {box: 5, due: 1, ok: 4, bad: 0}]))`);
assert.equal(run('pick()'), undefined);
assert.equal(run('counts().due'), 0);
run('render()'); assert(els['#app'].innerHTML.includes('Повторять нечего'));
run(`P().q[qs[3].id].ok = 3`); assert.equal(run('pick() === qs[3]'), true, 'ровно 3 ответа — ещё повторяем');
run(`P().q[qs[5].id] = {box: 3, due: 2, ok: 9, bad: 1}; P().q[qs[7].id] = {box: 3, due: 3, ok: 9, bad: 4}`);
assert.equal(run('pick() === qs[7]'), true);
run(`grade(qs[5], new Set(qs[5].c)); grade(qs[7], new Set(qs[7].c))`);
assert(run('st(qs[7]).due < st(qs[5]).due'), 'вопрос с большим числом ошибок должен вернуться раньше');
run(`P().q = {[qs[0].id]: {box: 1, due: 1, ok: 0, bad: 1}, [qs[1].id]: {box: 1, due: 1, ok: 0, bad: 9}}; view = 'errors'; recent = []; var hits = 0; for (let i = 0; i < 1000; i++) hits += pick() === qs[1]`);
assert(run('hits') > 700, 'в «Ошибках» частые ошибки должны выпадать чаще');
// не по кругу: всё пройдено, повторять не пора, у трёх вопросов много ошибок — подряд 11 разных
run(`view = 'learn'; recent = []; P().q = Object.fromEntries(qs.map((q, i) => [q.id, {box: 5, due: Date.now() + 1e9, ok: 5, bad: i < 3 ? 12 : 1}]));
  var seq = []; for (let i = 0; i < 60; i++) { const q = pick(); seq.push(q.id); grade(q, new Set(q.c)); }`);
for (let i = 0; i + 11 <= 60; i++) assert.equal(new Set(run('seq').slice(i, i + 11)).size, 11, 'вопросы идут по кругу');
run(`P().q = {[qs[0].id]: {box: 1, due: 1, ok: 0, bad: 1}}; view = 'errors'`);
assert.equal(run('pick() === qs[0]'), true, 'единственная ошибка должна показываться');
run('P().q = keep; cards = {}; save()');

run(`tid = '1004'; view = 'stats'; render()`);
assert(els['#app'].innerHTML.includes('18 из 20'), 'старый экзамен не виден в статистике');
console.log('ok (включая сохранность старой статистики)');
