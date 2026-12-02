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
console.log('ok');
