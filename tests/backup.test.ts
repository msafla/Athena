import assert from 'node:assert/strict';
import { test } from 'node:test';
import { due } from '../src/engine/backup.ts';
import { DAY, type Fact } from '../src/engine/progress.ts';

const T0 = 1_900_000_000_000;
const work = (n: number, t = T0): Fact[] => Array.from({ length: n }, (_, i) => ({ id: `w${t}${i}`, t: t + i, k: 'answer', item: 'x', ok: true }));
test('a copy is proposed when there is much to lose, not before', () => {
  assert.equal(due([], {}, T0), 0);
  assert.equal(due(work(400), {}, T0 + DAY), 0);
  assert.equal(due(work(100), {}, T0 + 90 * DAY), 0);
  assert.equal(due(work(150), {}, T0 + 15 * DAY), 150);
});
test('a saved file, or Later, gives two weeks of silence', () => {
  const facts = work(500);
  assert.equal(due(facts, { t: T0 + 20 * DAY, count: 300 }, T0 + 30 * DAY), 0);
  assert.equal(due(facts, { t: T0 + 20 * DAY, count: 300 }, T0 + 35 * DAY), 200);
  assert.equal(due(facts, { t: T0 + 20 * DAY, count: 500 }, T0 + 90 * DAY), 0);
  assert.equal(due(facts, { later: T0 + 20 * DAY }, T0 + 30 * DAY), 0);
  assert.equal(due(facts, { later: T0 + 20 * DAY }, T0 + 35 * DAY), 500);
  assert.equal(due(work(10), { t: T0, count: 500 }, T0 + 90 * DAY), 0);
});
