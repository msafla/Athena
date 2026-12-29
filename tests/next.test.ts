import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Asked, readPlan } from '../src/engine/made.ts';
import { checkCard, converse, defend, remember } from '../src/engine/ai.ts';
import { type Crisis, nextRound, readCrisis, verdict } from '../src/engine/crisis.ts';
import { askedId, askedIn, course, type Desk, memoryOf } from '../src/engine/learner.ts';
import { alike, learned, readMemory, without } from '../src/engine/memory.ts';
import { onUsage, type Send, Trouble } from '../src/engine/mistral.ts';
import { flaw, illustrate, readPlay, readPlaySets } from '../src/engine/play.ts';
import { OUTLINES } from '../src/engine/outline.ts';
import { compute, DAY, dayOf, type Fact } from '../src/engine/progress.ts';
import { EMPTY, read } from '../src/engine/store.ts';
import { dateOf, planOf, review, weekOf, weekReady } from '../src/engine/week.ts';
import { lib } from './content.test.ts';
import { more, sources } from './more.test.ts';

const NOW = new Date('2027-01-04T18:00').getTime();
const L = lib.lesson.get('5.6')!;
const Q = L.quiz.find((q) => q.type === 'choice' && q.options.length === 4)!;
if (Q.type !== 'choice') throw new Error('A question with four options is needed.');
const desk = (facts: Fact[] = []): Desk => ({ lib, more, sources, facts, progress: compute(facts, lib), settings: EMPTY, outline: OUTLINES[2024], now: NOW });
function mistral(...answers: (object | number)[]) {
  const got: { messages: { role: string; content: string }[]; tools?: { function: { name: string } }[] }[] = [];
  const send: Send = async (body) => { got.push(JSON.parse(body)); const a = answers.shift(); return typeof a === 'number' ? { status: a, body: '' } : { status: 200, body: JSON.stringify({ usage: { prompt_tokens: 100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 60 } }, choices: [{ message: { role: 'assistant', content: typeof a === 'object' && 'text' in a ? a.text : JSON.stringify(a) } }] }) }; };
  return { send, got };
}

test('the whole course opens each conversation, always the same, and a refusal falls back to one lesson', async () => {
  assert.equal(course(desk()), course(desk([{ id: 'a', t: NOW, k: 'answer', lesson: L.id, item: Q.id, ok: false }])), 'the learner never changes the part that Mistral reuses');
  const { send, got } = mistral({ text: 'A' });
  await converse(send, desk(), [{ who: 'learner', text: 'Hi' }], L);
  assert.ok(got[0]!.messages[0]!.content.includes(lib.lessons.at(-1)!.essence));
  assert.ok(!got[0]!.tools!.some((t) => t.function.name === 'read_lesson'));
  const second = mistral(500, { text: 'B' });
  assert.equal((await converse(second.send, desk(), [{ who: 'learner', text: 'Hi' }], L)).text, 'B');
  assert.ok(!second.got[1]!.messages[0]!.content.includes('The course, one lesson a line'));
  assert.ok(second.got[1]!.tools!.some((t) => t.function.name === 'read_lesson'));
});
test('the memory is short, and what the learner deleted never returns', async () => {
  assert.equal(readMemory({ lines: Array.from({ length: 20 }, (_, i) => ({ kind: 'helps', text: `line ${i} ${'x'.repeat(200)}` })) })!.lines.length, 12);
  assert.ok(alike('Mixes up tailgating and piggybacking', 'The learner mixes up piggybacking and tailgating'));
  const old = without({ lines: [{ kind: 'confuses', text: 'Mixes up tailgating and piggybacking' }], gone: [] }, 'Mixes up tailgating and piggybacking');
  assert.deepEqual(learned(old, [{ kind: 'confuses', text: 'Still mixes up piggybacking and tailgating' }, { kind: 'knows', text: 'Explains RPO well' }, { kind: 'mood', text: 'Sad' }])!.lines, [{ kind: 'knows', text: 'Explains RPO well' }]);
  const facts: Fact[] = [{ id: 'm', t: NOW, k: 'memory', memory: old }];
  assert.deepEqual(memoryOf(read(JSON.stringify({ app: 'athena', version: 1, facts })).facts), old);
  assert.equal(await remember(mistral({ lines: [] }).send, desk(facts), 'x'), undefined);
});
test("the answers to the tutor's questions are told apart, and prove no level", () => {
  const q: Asked = { text: 'Who?', explain: '', options: [{ text: 'A', ok: true, say: '' }, { text: 'B', ok: false, say: '' }, { text: 'C', ok: false, say: '' }] };
  const facts: Fact[] = [{ id: 'a', t: 1, k: 'made', lesson: L.id, made: { what: 'quiz', title: 'T', text: '', questions: [q] } }, { id: 'b', t: 2, k: 'asked', lesson: L.id, item: askedId(q), ok: false, picked: 'B' }];
  assert.deepEqual(askedIn(facts, L.id), [{ question: 'Who?', result: 'missed, chose: B' }]);
  assert.match(askedIn([...facts, { id: 'c', t: 3, k: 'flag', item: askedId(q), said: 'two right' }], L.id)[0]!.result, /wrong: two right/);
  assert.equal(compute(facts, lib).level.size, 0);
});
test('tokens are counted', async () => {
  let sum = { sent: 0, reused: 0, written: 0 };
  onUsage((u) => { sum = u; });
  await checkCard(mistral({ say: 'Fine.', had: true }).send, desk(), L.cards[0]!, 'words');
  onUsage(() => undefined);
  assert.deepEqual(sum, { sent: 100, reused: 60, written: 20 });
});
test('a defense is weighed for each rejected option', async () => {
  const right = Q.options.find((o) => o.ok)!.text;
  const d = await defend(mistral({ options: [{ option: 1, weight: 'solid', say: 'Yes' }, { option: 2, weight: 'huge', say: '' }], rightForAWrongReason: true, say: 'Look.' }).send, desk(), Q, right, 'because');
  assert.deepEqual(d.options.map((o) => o.weight), ['solid', 'missing', 'missing']);
  assert.ok(d.lucky && !d.options.some((o) => o.text === right));
});
const good = { title: 'T', say: 'S', html: '<button>Go</button>', css: '', js: 'x()' };
test('an illustration is tried, repaired once, then given up', async () => {
  const order = { diagram: more.get(L.id)!.diagram, lesson: L, detail: 1 as const };
  const tries = ['It broke', ''];
  const { send, got } = mistral(good, { ...good, title: 'Repaired' });
  assert.equal((await illustrate(send, desk(), order, async () => tries.shift()!)).title, 'Repaired');
  assert.ok(got[1]!.messages[1]!.content.includes('It broke'));
  await assert.rejects(illustrate(mistral(good, good).send, desk(), order, async () => 'no'), (e) => e instanceof Trouble && e.reason === 'BROKEN');
  assert.ok(flaw({ ...good, html: '<script>1</script>' }) && flaw({ ...good, html: '<a onclick="x">' }) && flaw({ ...good, css: 'a{background:url(//evil.example/x)}' }));
  assert.equal(flaw({ ...good, html: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' }), '');
  assert.equal(readPlay({ ...good, js: 'x'.repeat(50_000) }), undefined);
  assert.equal(readPlaySets([{ id: 'p/abc', t: 1, title: 'T', levels: { 1: good, 7: good } }, { id: '../x', t: 1, levels: { 1: good } }]).length, 1);
});
const round = (n: number) => ({ company: 'Acme', clock: '07:40', scene: `Scene ${n}`, voices: [{ who: 'CEO', says: 'Pay' }], ask: 'What now?', choices: ['a', 'b', 'c'], danger: '' });
test('a crisis follows the decisions, resumes, and its review quotes them', async () => {
  const first = await nextRound(mistral(round(1)).send, desk(), 'fire', undefined);
  const c: Crisis = { kind: 'fire', company: first.company, startedAt: 1, rounds: [{ ...first.round, said: 'Evacuate the building before anything else' }] };
  assert.deepEqual(readCrisis(JSON.parse(JSON.stringify(c))), c);
  assert.equal(readCrisis({ ...c, kind: 'toString' }), undefined);
  const { send, got } = mistral(round(2));
  await nextRound(send, desk(), 'fire', c);
  assert.ok(got[0]!.messages[1]!.content.includes('Evacuate the building'));
  const says = (quote: string) => verdict(mistral({ title: 'T', decisions: [{ decision: 1, quote, worth: 'People first.', instead: '' }], habit: 'Keep it.', lessons: ['5.6', '99.9'] }).send, desk(), c);
  assert.match((await says('Evacuate the building')).text, /“Evacuate the building”/);
  assert.match((await says('invented words')).text, /“Evacuate the building before/);
  assert.deepEqual((await says('')).lessons, ['5.6']);
});
test('the weekly review waits for enough work, counts by itself, and its plan is ticked by what is done', async () => {
  const items = lib.lessons.flatMap((l) => l.quiz).slice(0, 24);
  const facts: Fact[] = items.map((q, i) => ({ id: `f${i}`, t: NOW - (i % 3) * DAY - i, k: 'answer', lesson: q.lesson, item: q.id, ok: i % 4 !== 0 }));
  assert.ok(weekReady(facts, lib, NOW) && !weekReady(facts.slice(0, 19), lib, NOW) && !weekReady(facts.filter((_, i) => i % 3 !== 0), lib, NOW));
  assert.deepEqual([weekOf(facts, lib, NOW).answered, weekOf(facts, lib, NOW).right], [24, 18]);
  const week = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, do: day === 1 ? 'lesson' : day === 2 ? 'review' : day === 3 ? 'lesson' : 'rest', work: `Work ${day}`, lesson: day === 1 ? '5.6' : day === 3 ? '9.9.9' : '' }));
  const made = await review(mistral({ title: 'T', better: 'B', stuck: 'S', trap: 'P', week }).send, desk(facts));
  assert.match(made.text, /^24 test questions on 3 days, 75% right/);
  assert.deepEqual(readPlan(week.map((d) => ({ ...d, day: `2027-01-0${d.day}` }))).map((d) => d.day), [1, 2, 3, 4, 5, 6, 7], 'dates in place of numbers');
  const all: Fact[] = [...facts, { id: 'w', t: NOW, k: 'made', made }];
  assert.ok(!weekReady(all, lib, NOW + DAY));
  assert.equal(planOf(all, lib)!.days[2]!.do, 'review', 'a lesson that does not exist is not proposed');
  assert.equal(planOf(all, lib)!.days[0]!.date, dayOf(NOW + DAY));
  assert.ok(planOf(all, lib)!.days.every((d) => !d.done));
  const later: Fact[] = [...all, { id: 'x', t: NOW + DAY, k: 'done', lesson: '5.6' }, { id: 'y', t: NOW + DAY, k: 'tick', item: 'w/4' }];
  assert.deepEqual(planOf(read(JSON.stringify({ app: 'athena', version: 1, facts: later })).facts, lib)!.days.map((d) => d.done), [true, false, false, true, false, false, false]);
  assert.equal(dateOf(new Date('2027-03-27T23:30').getTime(), 2), '2027-03-29');
});
