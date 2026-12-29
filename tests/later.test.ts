import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkCard } from '../src/engine/ai.ts';
import { addTo, advance, type Batch, type Later, NOTHING, readLater } from '../src/engine/later.ts';
import type { Desk } from '../src/engine/learner.ts';
import { LIGHT, MODEL, type Send, type Step } from '../src/engine/mistral.ts';
import { OUTLINES } from '../src/engine/outline.ts';
import { compute, type Fact } from '../src/engine/progress.ts';
import { EMPTY } from '../src/engine/store.ts';
import { lib } from './content.test.ts';
import { more, sources } from './more.test.ts';

const NOW = new Date('2027-01-04T18:00').getTime();
const HOUR = 3_600_000;
const desk = (facts: Fact[] = []): Desk => ({ lib, more, sources, facts, progress: compute(facts, lib), settings: EMPTY, outline: OUTLINES[2024], now: NOW });
const lines = [{ kind: 'confuses', text: 'Mixes up RTO and RPO' }];
const answer = (o: object, model: string = LIGHT.id) => ({ model, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(o) } }] });
const done = (o: object) => ({ status: 200, body: { status: 'SUCCESS', outputs: [{ custom_id: 'memory', response: { status_code: 200, body: answer(o) } }] } });
function mistral(...replies: { status: number; body?: object }[]) {
  const calls: string[] = [];
  const bodies: string[] = [];
  const batch: Batch = async (how, job, body) => { calls.push(`${how} ${job}`); if (body) bodies.push(body); if (how === 'DELETE') return { status: 200, body: '{}' }; const r = replies.shift()!; return { status: r.status, body: JSON.stringify(r.body ?? {}) }; };
  let direct = 0;
  const send: Send = async () => { direct++; return { status: 200, body: JSON.stringify(answer({ lines })) }; };
  return { batch, send, calls, bodies, direct: () => direct };
}
const run = (state: Later, m: ReturnType<typeof mistral>, facts: Fact[] = [], now = NOW) => advance(state, { batch: m.batch, send: m.send, desk: () => desk(facts), now });

test('the memory waits in a batch at half the price, and is read once ready', async () => {
  const left = mistral({ status: 200, body: { id: 'job-1', status: 'QUEUED' } });
  const first = await run(addTo(NOTHING, 'Learner: RTO is the data lost.'), left);
  const sent = JSON.parse(left.bodies[0]!);
  assert.equal(sent.model, LIGHT.id);
  assert.equal(sent.endpoint, '/v1/chat/completions');
  assert.ok(JSON.stringify(sent.requests).includes('RTO is the data lost'));
  assert.equal(first.state.job!.id, 'job-1');
  assert.equal(first.state.queue, '');
  assert.deepEqual(readLater(JSON.parse(JSON.stringify(first.state))), first.state, 'it survives a restart');
  const waiting = await run(first.state, mistral({ status: 200, body: { status: 'RUNNING' } }));
  assert.deepEqual(waiting, { state: first.state });
  const ready = mistral(done({ lines }));
  const read = await run(first.state, ready);
  assert.deepEqual(read.memory!.lines, lines);
  assert.equal(read.state.job, undefined);
  assert.deepEqual(ready.calls, ['GET job-1', 'DELETE job-1'], 'the texts do not stay at Mistral');
  assert.equal(left.direct() + ready.direct(), 0);
});
test('a refused, failed or lost batch falls back to one request, and no connection loses nothing', async () => {
  const state = addTo(NOTHING, 'talk');
  const refused = mistral({ status: 402 });
  assert.deepEqual((await run(state, refused)).memory!.lines, lines);
  assert.equal(refused.direct(), 1);
  assert.deepEqual((await run(state, mistral({ status: 0 }))).state, state);
  const job = { id: 'j', t: NOW, text: 'talk', base: JSON.stringify({ lines: [], gone: [] }) };
  for (const reply of [{ status: 200, body: { status: 'FAILED' } }, { status: 404 }, { status: 200, body: { status: 'SUCCESS', outputs: [] } }]) {
    const m = mistral(reply);
    assert.deepEqual((await run({ job, queue: '' }, m)).memory!.lines, lines);
    assert.equal(m.direct(), 1);
  }
  const stuck = mistral({ status: 200, body: { status: 'RUNNING' } });
  assert.ok((await run({ job, queue: '' }, stuck, [], NOW + 27 * HOUR)).memory);
});
test('a memory corrected meanwhile is not undone: the work is sent again from the new one', async () => {
  const facts: Fact[] = [{ id: 'm', t: NOW, k: 'memory', memory: { lines: [], gone: ['Mixes up RTO and RPO'] } }];
  const m = mistral(done({ lines }), { status: 200, body: { id: 'job-2' } });
  const after = await run({ job: { id: 'job-1', t: NOW, text: 'first', base: JSON.stringify({ lines: [], gone: [] }) }, queue: 'second' }, m, facts);
  assert.equal(after.memory, undefined);
  assert.equal(after.state.job!.id, 'job-2');
  assert.equal(after.state.job!.text, 'first\n\nsecond');
});
test('what is kept is checked when read, and a job is never a path', () => {
  assert.deepEqual(readLater(null), NOTHING);
  assert.deepEqual(readLater({ job: { id: '../files', t: 1, text: '', base: '' }, queue: 3 }), NOTHING);
  assert.equal(addTo({ queue: 'x'.repeat(16_000) }, 'end').queue.length, 16_000);
});
test('a card is checked by the light model, and by the other one if it is refused', async () => {
  const l = lib.lesson.get('5.6')!;
  const asked: string[] = [];
  const steps: Step[] = [];
  const reply = { verdict: 'right', text: 'Good.', had: ['a'], missing: [] };
  const by = (refuse: boolean): Send => async (body) => { const { model } = JSON.parse(body); asked.push(model); return refuse && model === LIGHT.id ? { status: 404, body: '{}' } : { status: 200, body: JSON.stringify(answer(reply, model)) }; };
  await checkCard(by(false), desk(), l.cards[0]!, 'words', { step: (s) => steps.push(s) }).catch(() => undefined);
  assert.equal(asked[0], LIGHT.id);
  assert.equal(steps[0]!.model, LIGHT);
  asked.length = 0;
  await checkCard(by(true), desk(), l.cards[0]!, 'words').catch(() => undefined);
  assert.deepEqual(asked.slice(0, 2), [LIGHT.id, MODEL.id]);
});
