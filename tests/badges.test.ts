import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { badges, earned } from '../src/engine/badges.ts';
import { isCall, library, testable } from '../src/engine/content.ts';
import { DAY, dayOf, type Fact, forget, pausedYesterday, streak } from '../src/engine/progress.ts';

const lib = library([1, 2, 3, 4, 5, 6, 7, 8].map((n) => readFileSync(`content/${n}.md`, 'utf8')));
const T0 = new Date('2028-03-06T10:00').getTime(); // a Monday
let n = 0;
const fact = (t: number, k: Fact['k'], rest: Partial<Fact> = {}): Fact => ({ id: `b${n++}`, t, k, ...rest });
const get = (facts: Fact[], id: string) => badges(facts, lib).find((b) => b.id === id)!;
const two = lib.lessons.filter((l) => l.domain === 2);
const answers = (t: number, count: number, ok = true) => two.flatMap((l) => testable(l).slice(0, count).map((q, i) => fact(t + i, 'answer', { lesson: l.id, item: q.id, ok })));

test('without work, nothing is earned and every badge says how', () => {
  const all = badges([], lib);
  assert.equal(all.length, 20);
  assert.deepEqual(earned(all), []);
  for (const b of all) assert.ok(b.how && b.of > 0 && b.have === 0, b.id);
  assert.equal(new Set(all.map((b) => b.id)).size, 20);
});
test('the seal of a domain goes from bronze to gold, and stays after a miss', () => {
  const done = two.map((l) => fact(T0, 'done', { lesson: l.id }));
  assert.equal(get(done.slice(1), 'seal-2').tier, 0);
  assert.equal(get(done, 'seal-2').tier, 1);
  const silver = [...done, ...answers(T0 + 1000, 2)];
  assert.equal(get(silver, 'seal-2').tier, 2);
  const gold = [...silver, ...answers(T0 + 3 * DAY, 3)];
  assert.equal(get(gold, 'seal-2').tier, 3);
  assert.equal(get([...gold, ...answers(T0 + 9 * DAY, 3, false)], 'seal-2').tier, 3);
  assert.equal(get(answers(T0, 3), 'seal-2').tier, 0, 'tests alone do not finish a lesson');
  assert.equal(get(forget([...gold, fact(T0 + 20 * DAY, 'reset', { item: '2' })]), 'seal-2').tier, 0);
});
const some = lib.lessons.flatMap((l) => testable(l).slice(0, 2)).slice(0, 60);
const ask = (t: number, ok: boolean, count = 60) => some.slice(0, count).map((q, i) => fact(t + i, 'answer', { lesson: q.lesson, item: q.id, ok }));
test('long memory counts questions found again after fifteen days, once each', () => {
  assert.equal(get([...ask(T0, true), ...ask(T0 + 14 * DAY, true)], 'memory').have, 0);
  assert.equal(get([...ask(T0, true, 49), ...ask(T0 + 16 * DAY, true, 49), ...ask(T0 + 40 * DAY, true, 49)], 'memory').have, 49);
  assert.ok(get([...ask(T0, true), ...ask(T0 + 16 * DAY, true)], 'memory').at);
});
test('a comeback needs another day, even after a success on the day of the miss', () => {
  assert.equal(get([...ask(T0, false, 25), ...ask(T0 + 60_000, true, 25)], 'comeback').have, 0);
  assert.ok(get([...ask(T0, false, 25), ...ask(T0 + 60_000, true, 25), ...ask(T0 + 2 * DAY, true, 25)], 'comeback').at);
  assert.equal(get([...ask(T0, false, 1), ...ask(T0 + DAY, true, 1), ...ask(T0 + 2 * DAY, true, 1)], 'comeback').have, 1);
});
test('the others: manager, teacher, habit, exams, secrets', () => {
  const calls = lib.lessons.flatMap(testable).filter(isCall).slice(0, 30);
  assert.ok(get(calls.map((q, i) => fact(T0 + i, 'answer', { lesson: q.lesson, item: q.id, ok: true })), 'manager').at);
  assert.equal(get(lib.lessons.slice(0, 10).map((l) => fact(T0, 'teach', { lesson: l.id, ok: false })), 'teacher').have, 0);
  const weeks = (count: number, days: number[]) => Array.from({ length: count }, (_, w) => days.map((d) => fact(T0 + (w * 7 + d) * DAY, 'card', { lesson: '1.1', ok: true }))).flat();
  assert.ok(get(weeks(4, [0, 2, 6]), 'habit').at);
  assert.equal(get(weeks(4, [0, 2]), 'habit').have, 0);
  assert.equal(get(weeks(3, [0, 2, 6]), 'habit').have, 3);
  const exam = (kind: 'cat' | 'fixed', above: boolean) => fact(T0, 'exam', { exam: { asked: 100, right: 70, minutes: 90, above, kind, domains: [] } });
  assert.equal(get([exam('fixed', true)], 'exam').at, undefined);
  assert.deepEqual([!!get([exam('cat', false)], 'exam').at, !!get([exam('cat', false)], 'above').at, !!get([exam('cat', true)], 'above').at], [true, false, true]);
  assert.ok(get(ask(T0, true, 20), 'clean').at);
  assert.equal(get([...ask(T0, true, 19), ...ask(T0 + DAY, false, 1), ...ask(T0 + 2 * DAY, true, 19)], 'clean').at, undefined);
  assert.ok(get([0, 1, 2].flatMap((d) => ask(T0 + d * DAY, false, 1)).concat(ask(T0 + 4 * DAY, true, 1)), 'stubborn').at);
  assert.ok(get([...ask(T0, true, 1), ...ask(T0 + 61 * DAY, true, 1)], 'friend').at);
});
test('the streak forgives one missed day a week, never two in a row', () => {
  const days = (...back: number[]) => new Set(back.map((d) => dayOf(T0 - d * DAY)));
  assert.equal(streak(days(0, 1, 2), T0), 3);
  assert.equal(streak(days(1, 2), T0), 2);
  assert.equal(streak(days(0, 1, 3, 4), T0), 4);
  assert.equal(streak(days(0, 1, 4, 5), T0), 2);
  assert.equal(streak(days(0, 2, 4, 5), T0), 2, 'a second miss in the same week ends it');
  assert.equal(streak(days(0, 2, 3, 4, 5, 6, 7, 9, 10), T0), 9, 'one a week goes on');
  assert.equal(streak(days(2, 3), T0), 2);
  assert.equal(streak(days(3, 4), T0), 0);
  assert.equal(streak(new Set(), T0), 0);
  assert.deepEqual([pausedYesterday(days(2, 3), T0), pausedYesterday(days(0, 2), T0), pausedYesterday(days(1), T0)], [true, false, false]);
});
