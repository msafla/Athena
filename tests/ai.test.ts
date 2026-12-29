import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsonIn } from '../src/engine/ask.ts';
import { brief, check, converse, debrief, make, train } from '../src/engine/ai.ts';
import { MODEL, type Send, Stream, Trouble } from '../src/engine/mistral.ts';
import { type Desk, findLessons, mistakes, portrait, saidIn } from '../src/engine/learner.ts';
import { OUTLINES } from '../src/engine/outline.ts';
import { compute, DAY, dueAfter, type Fact } from '../src/engine/progress.ts';
import { EMPTY, merge, read, type Saved } from '../src/engine/store.ts';
import { lib } from './content.test.ts';
import { more, sources } from './more.test.ts';

const NOW = new Date('2027-01-04T09:00').getTime();
const L = lib.lesson.get('5.6')!;
const Q = L.quiz[0]!;
const wrong = Q.options.find((o) => !o.ok)!.text;
const facts: Fact[] = [
  { id: 'a', t: NOW - DAY, k: 'answer', lesson: L.id, item: Q.id, ok: false, picked: wrong },
  { id: 'b', t: NOW - DAY + 5, k: 'teach', lesson: L.id, ok: true, said: 'Kerberos gives tickets' },
];
const desk = (own = facts): Desk => ({ lib, more, sources, facts: own, progress: compute(own, lib), settings: { ...EMPTY, examDay: '2027-03-01' }, outline: OUTLINES[2024], now: NOW });
interface Body { model: string; messages: { role: string; content: string; tool_call_id?: string }[]; tools?: unknown[] }
/** A stand-in for Mistral: gives the prepared answers in order and keeps what it was sent. */
function mistral(...answers: (object | number)[]) {
  const got: Body[] = [];
  const send: Send = async (body) => { got.push(JSON.parse(body) as Body); const a = answers.shift(); return typeof a === 'number' ? { status: a, body: '' } : { status: 200, body: JSON.stringify({ choices: [{ message: { role: 'assistant', content: '', ...a } }] }) }; };
  return { send, got };
}
const call = (name: string, args: object, id = 'c1') => ({ id, function: { name, arguments: JSON.stringify(args) } });
const reason = (r: string) => (e: unknown) => e instanceof Trouble && e.reason === r;

test('the tutor sees what the learner did: the option chosen and their own words', () => {
  assert.deepEqual(mistakes(desk()).map((m) => [m.lesson, m.chose, m.right]), [[L.id, wrong, Q.options.find((o) => o.ok)!.text]]);
  assert.equal(saidIn(desk(), L.id)[0]!.words, 'Kerberos gives tickets');
  const p = portrait(desk());
  assert.equal(p.latestMistakes.length, 1);
  assert.equal(typeof p.exam === 'object' && p.exam.daysLeft, 56);
});
test('the search finds a lesson by its words', () => {
  assert.equal(findLessons(desk(), 'kerberos ticket')[0]!.id, '5.6');
  assert.deepEqual(findLessons(desk(), '?'), []);
});
test('the conversation looks things up, draws, and answers', async () => {
  const drawing = { kind: 'flow', title: 'Tickets', rows: [{ label: 'AS', notes: ['TGT'] }, { label: 'TGS', notes: ['Service ticket'] }] };
  const { send, got } = mistral({ tool_calls: [call('read_lesson', { id: '5.6' }), call('draw', drawing, 'c2'), call('draw', { kind: 'x' }, 'c3'), call('offer_lesson', { id: '9.9' }, 'c4')] }, { content: [{ type: 'thinking', thinking: 'hidden' }, { type: 'text', text: 'Which key signs the ticket? [rfc4120]' }] });
  const answer = await converse(send, desk(), [{ who: 'tutor', text: 'old' }, { who: 'learner', text: 'Kerberos?' }], L);
  assert.equal(answer.text, 'Which key signs the ticket? [rfc4120]');
  assert.deepEqual(answer.shown!.map((s) => s.type), ['schema']);
  assert.equal(answer.lesson, '5.6');
  assert.equal(got[0]!.messages[1]!.role, 'user', 'the learner speaks first');
  const results = got[1]!.messages.filter((m) => m.role === 'tool');
  assert.deepEqual(results.map((m) => m.tool_call_id), ['c1', 'c2', 'c3', 'c4']);
  assert.ok(results[0]!.content.includes('Kerberos gives tickets'));
  assert.ok(results[2]!.content.includes('error') && results[3]!.content.includes('error'));
});
test('a refusal says why, and an endless search stops', async () => {
  const ask = (...a: (object | number)[]) => converse(mistral(...a).send, desk(), [{ who: 'learner', text: 'Hi' }]);
  await assert.rejects(ask(401), reason('KEY'));
  await assert.rejects(ask(429, 429), reason('QUOTA'));
  await assert.rejects(ask(0), reason('NETWORK'));
  await assert.rejects(ask(500, 500), reason('FAILED'));
  await assert.rejects(ask({ content: '' }, { content: '' }), reason('FAILED'));
  await assert.rejects(ask(...Array.from({ length: 12 }, () => ({ tool_calls: [call('levels', {})] }))), reason('TIME'));
});
test('JSON is found inside chatter', () => {
  assert.deepEqual(jsonIn('Sure:\n```json\n{"a":{"b":1}}\n``` done }'), { a: { b: 1 } });
  assert.equal(jsonIn('none'), undefined);
});
const question = { text: 'Which is BEST?', options: ['a', 'b', 'c', 'd'].map((t, i) => ({ text: t, ok: i === 2, say: 'x' })), explain: 'because' };
test('what the tutor writes is checked, asked again once, then refused', async () => {
  const good = mistral({ content: 'no json' }, { content: JSON.stringify({ title: 'T', text: '', questions: [question, question, { ...question, options: question.options.map((o) => ({ ...o, ok: true })) }] }) }, { content: JSON.stringify({ answers: [{ question: 1, option: 2, alsoDefensible: [] }, { question: 2, option: 1, alsoDefensible: [] }] }) });
  const made = await make(good.send, desk(), 'quiz', L);
  assert.equal(made.questions!.length, 2, 'a question with four right answers is left out');
  assert.equal(good.got.length, 3);
  await assert.rejects(make(mistral({ content: '{}' }, { content: '{"title":"T","text":"no schema"}' }).send, desk(), 'schema', L), reason('UNREADABLE'));
  assert.equal((await brief(mistral({ content: '{"title":"T","text":"Go"}' }).send, desk())).what, 'brief');
  const v = await check(mistral({ content: '{"covered":[1,1,9,"2"],"say":"Good on tickets.","ask":"And the clock?"}' }).send, desk(), L, 'words', ['one', 'two']);
  assert.deepEqual(v.covered, [1]);
});
test('what the tutor made travels between devices and never counts as work', () => {
  const made: Fact = { id: 'm', t: NOW, k: 'made', lesson: '1.1', made: { what: 'schema', title: 'T', text: 'x', diagram: { kind: 'flow', title: 'D', columns: [], rows: [{ label: 'a', notes: [], depth: 0 }, { label: 'b', notes: ['n'], depth: 0 }] } } };
  const drop: Fact = { id: 'd', t: NOW + 1, k: 'drop', item: 'm' };
  const saved: Saved = { app: 'athena', version: 1, settings: { ...EMPTY, plan: 'After coffee' }, facts: [...facts, made, drop] };
  assert.deepEqual(read(JSON.stringify(saved)), saved);
  assert.equal(merge(saved, { ...saved, facts: [made] }).facts.length, 4);
  const p = compute([made, drop], lib);
  assert.equal(p.days.size, 0);
  assert.equal(p.level.get('1.1'), undefined);
  assert.equal(read(JSON.stringify({ ...saved, facts: [{ ...made, made: { what: 'schema', title: '' } }] })).facts.length, 0);
});
test('progress saved under the former name still opens', () => {
  assert.equal(read(JSON.stringify({ app: 'elencho', version: 1, settings: {}, facts })).app, 'athena');
});
test('what would come back after the exam comes back once in the last two weeks, on different days', () => {
  const exam = '2027-03-01';
  const at = new Date(`${exam}T08:00`).getTime();
  const items = lib.lessons.flatMap((l) => l.quiz);
  // Two spaced successes: the next pause would end after the exam.
  const facts = items.flatMap((q): Fact[] => [at - 40 * DAY, at - 37 * DAY, at - 30 * DAY].map((t, n) => ({ id: `${q.id}${n}`, t, k: 'answer', lesson: q.lesson, item: q.id, ok: true })));
  const due = items.map((q) => compute(facts, lib, exam).schedule.get(q.id)!.due).filter((_, i) => i % 9 === 0);
  assert.ok(due.every((t) => t <= at - 2 * DAY && t > at - 30 * DAY));
  const late = dueAfter(at - 20 * DAY, 35, at, 'x');
  assert.ok(late <= at - 2 * DAY && late >= at - 14 * DAY);
  const days = new Map<number, number>();
  for (const q of items) { const d = Math.round((at - dueAfter(at - 40 * DAY, 80, at, q.id)) / DAY); days.set(d, (days.get(d) ?? 0) + 1); }
  assert.ok(days.size >= 10 && Math.max(...days.values()) < items.length / 5, 'no wall of reviews');
  assert.equal(dueAfter(at - 4 * DAY, 6, at, 'x'), at + 2 * DAY, 'seen in the last days: left in peace');
  assert.equal(dueAfter(at - 60 * DAY, 2, at, 'x'), at - 58 * DAY, 'short pauses are not touched');
});

const event = (delta: object, end: string | null = null, model: string = MODEL.id) => `data: ${JSON.stringify({ model, choices: [{ index: 0, delta, finish_reason: end }] })}\n\n`;
/** A stand-in that streams, cutting the events anywhere. */
const streaming = (text: string, size = 7): Send => async (_, how) => { for (let i = 0; i < text.length; i += size) how?.heard?.(text.slice(i, i + size)); return { status: 200, body: '' }; };
const thinking = { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'hidden thought' }] }] };
test('a streamed answer is put back together, and its thinking stays hidden', async () => {
  const seen: string[] = [];
  const answer = await converse(streaming(event(thinking) + event({ content: [{ type: 'thinking', thinking: [], closed: true }, { type: 'text', text: 'Who ' }] }) + event({ content: 'decides?' }, 'stop') + 'data: [DONE]\n\n'), desk(), [{ who: 'learner', text: 'Hi' }], undefined, { step: (s) => seen.push(s.phase + (s.text ?? '')) });
  assert.equal(answer.text, 'Who decides?');
  assert.equal(answer.by, 'Mistral 5 Flash, max');
  assert.ok(seen.includes('writingWho ') && !seen.join().includes('hidden'));
});
test('a tool call cut into pieces is run, and the thinking goes back to the model', async () => {
  const got: Body[] = [];
  const parts = [event(thinking) + event({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_lesson', arguments: '{"id":' } }] }) + event({ tool_calls: [{ index: 0, function: { name: '', arguments: '"5.6"}' } }] }, 'tool_calls'), event({ content: 'Done.' }, 'stop')];
  const send: Send = async (body, how) => { got.push(JSON.parse(body) as Body); return streaming(parts.shift()!)(body, how); };
  assert.equal((await converse(send, desk(), [{ who: 'learner', text: 'Hi' }])).text, 'Done.');
  const back = got[1]!.messages;
  assert.ok(back.at(-1)!.content.includes('Kerberos gives tickets'));
  assert.ok(JSON.stringify(back.at(-2)).includes('hidden thought'));
});
test('the request names the model chosen, and the answer names the one that replied', async () => {
  const { send, got } = mistral({ content: 'Hi' });
  await converse(send, desk(), [{ who: 'learner', text: 'Hi' }]);
  const sent = got[0] as unknown as Record<string, unknown>;
  assert.deepEqual([sent.model, sent.reasoning_effort, sent.stream], ['mistral-5-0-flash', 'max', true]);
  assert.equal((await converse(streaming(event({ content: 'x' }, 'stop', 'other-model')), desk(), [{ who: 'learner', text: 'Hi' }])).by, 'other-model, max');
});
test('a cut answer is never shown as whole, and a refusal keeps the words of Mistral', async () => {
  const ask = (send: Send, live = {}) => converse(send, desk(), [{ who: 'learner', text: 'Hi' }], undefined, live);
  await assert.rejects(ask(streaming(event({ content: 'Half' }, 'length'))), reason('CUT'));
  await assert.rejects(ask(streaming(event({ content: 'Half' }))), reason('CUT'));
  await assert.rejects(ask(streaming('data: {"object":"error","message":"overloaded"}\n\n')), (e) => reason('FAILED')(e) && (e as Trouble).detail === 'overloaded');
  const refuse = (status: number, message: string): Send => async () => ({ status, body: JSON.stringify({ message }) });
  await assert.rejects(ask(refuse(403, 'Not on your plan')), (e) => reason('MODEL')(e) && (e as Trouble).detail === 'Not on your plan');
  await assert.rejects(ask(refuse(400, 'Invalid model: x')), reason('MODEL'));
  const stopped = new AbortController();
  await assert.rejects(ask(async () => { stopped.abort(); return { status: 0, body: '' }; }, { signal: stopped.signal }), reason('STOPPED'));
  assert.equal(new Stream().answer(), undefined);
});
test('when a schema is refused, the request is made again without it', async () => {
  const { send, got } = mistral(422, { content: '{"title":"T","text":"Go"}' });
  assert.equal((await brief(send, desk())).text, 'Go');
  assert.deepEqual(got.map((b) => 'response_format' in b), [true, false]);
});
/** Finds the right option of each question as the reviewer sees them, unless told to disagree. */
const reviewer = (body: string, wrongOn: number[] = [], doubtOn: number[] = []) => {
  const asked = (JSON.parse(body) as Body).messages[1]!.content.split('\n\n');
  return { answers: asked.map((q, n) => { const lines = q.split('\n').slice(1); const right = lines.findIndex((l) => l.endsWith(') c')) + 1; return { question: n + 1, option: wrongOn.includes(n + 1) ? (right % 4) + 1 : right, alsoDefensible: doubtOn.includes(n + 1) ? [(right % 4) + 1] : [] }; }) };
};
const written = (n: number) => ({ title: 'T', text: '', diagram: null, questions: Array.from({ length: n }, (_, i) => ({ ...question, text: `Question ${i + 1}` })) });
const author = (n: number, wrongOn: number[] = [], doubtOn: number[] = []) => {
  const bodies: string[] = [];
  const send: Send = async (body) => { bodies.push(body); return { status: 200, body: JSON.stringify({ choices: [{ message: { role: 'assistant', content: JSON.stringify(bodies.length === 1 ? written(n) : reviewer(body, wrongOn, doubtOn)) } }] }) }; };
  return { send, bodies };
};
test('new questions are solved again without the answers, and the doubtful ones are dropped', async () => {
  const all = author(4);
  assert.equal((await make(all.send, desk(), 'quiz', L)).questions!.length, 4);
  assert.ok(!all.bodies[1]!.includes('because') && !all.bodies[1]!.includes('\\"ok\\"'), 'the reviewer sees neither the key nor the reasons');
  const some = await make(author(4, [2], [3]).send, desk(), 'quiz', L);
  assert.deepEqual(some.questions!.map((q) => q.text), ['Question 1', 'Question 4']);
  assert.ok(some.text.startsWith('4 written, 2 kept'));
  await assert.rejects(make(author(2, [1, 2]).send, desk(), 'quiz', L), reason('DOUBT'));
});
test('training starts from the trap met most, in the lessons where it caught the learner', async () => {
  const traps = lib.lessons.flatMap((l) => l.quiz.flatMap((q) => q.options.filter((o) => o.trap === 'soon').map((o) => ({ q, o })))).slice(0, 3);
  const own = traps.map(({ q, o }, i): Fact => ({ id: `t${i}`, t: NOW - i, k: 'answer', lesson: q.lesson, item: q.id, ok: false, picked: o.text.slice(0, 200) }));
  const { send, bodies } = author(3);
  const t = await train(send, desk(own), {});
  assert.equal(t.trap, 'soon');
  assert.ok(own.some((f) => f.lesson === t.lesson));
  assert.ok(bodies[0]!.includes('Too soon'));
  await assert.rejects(train(send, desk([own[0]!])), reason('FAILED'));
});
test('the exam debrief reads every miss and names real lessons only', async () => {
  const { send, got } = mistral({ content: JSON.stringify({ title: 'Two habits', causes: [{ cause: 'You act first', evidence: 'You chose to patch.', lessons: ['5.6 Kerberos', '9.9'] }], week: [3, 1, 2].map((day) => ({ day, work: `Work ${day}`, lesson: day === 1 ? '1.1' : '' })) }) });
  const made = await debrief(send, desk(), { kind: 'cat', asked: 100, right: 60, minutes: 90, above: false, domains: [[10, 5]] }, [Q.id]);
  assert.deepEqual(made.lessons, ['5.6', '1.1']);
  assert.deepEqual(made.plan!.map((d) => d.day), [1, 2, 3]);
  assert.ok(made.text.includes('1. **You act first.**'));
  assert.ok(got[0]!.messages[1]!.content.includes(JSON.stringify(wrong)));
  const fact: Fact = { id: 'x', t: NOW, k: 'made', made };
  assert.deepEqual(read(JSON.stringify({ app: 'athena', version: 1, settings: EMPTY, facts: [fact] })).facts, [fact], 'kept in the progress file with its lessons and its model');
});
