import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCall, testable } from '../src/engine/content.ts';
import { drill, readNumber } from '../src/engine/drills.ts';
import { ability, type Exam, finished, PASS, pick, placement, result, series } from '../src/engine/exam.ts';
import { OUTLINES, outlineFor } from '../src/engine/outline.ts';
import { callsToday, compute, DAY, dayOf, dueItems, type Fact, isExam, nextLesson, overall, pace, streak } from '../src/engine/progress.ts';
import { trapsMet } from '../src/engine/learner.ts';
import { EMPTY, merge, read, type Saved } from '../src/engine/store.ts';
import { lib } from './content.test.ts';

const T0 = new Date('2027-01-04T09:00').getTime();
const L = lib.lesson.get('1.1')!;
let n = 0;
const fact = (t: number, k: Fact['k'], more: Partial<Fact> = {}): Fact => ({ id: `f${n++}`, t: T0 + t, k, lesson: L.id, ...more });
const right = (t: number, i: number) => fact(t, 'answer', { item: L.quiz[i]!.id, ok: true });
const wrong = (t: number, i: number) => fact(t, 'answer', { item: L.quiz[i]!.id, ok: false });
const level = (...facts: Fact[]) => compute(facts, lib).level.get(L.id) ?? 0;

test('weights add up to 100 and the exam date picks the outline', () => {
  for (const o of Object.values(OUTLINES)) assert.ok(Math.abs(o.domains.reduce((s, d) => s + d.weight, 0) - 100) < 1e-9);
  assert.equal(outlineFor('2027-04-14', '2027-01-01').id, '2024');
  assert.equal(outlineFor('2027-04-15', '2027-01-01').id, '2027');
  assert.equal(outlineFor('', '2027-05-01').id, '2027');
});
test('levels are earned by independent checks, and recall is needed for independence', () => {
  assert.equal(level(), 0);
  assert.equal(level(fact(0, 'step', { item: L.steps[0]!.id, ok: true })), 1);
  assert.equal(level(fact(0, 'done')), 2);
  assert.equal(level(fact(0, 'done'), right(1, 0), right(2, 1), right(3, 2)), 3, 'right after the lesson is an echo');
  assert.equal(level(fact(0, 'done'), right(1, 0), right(2, 1), right(DAY, 2)), 4);
  const full = [fact(0, 'done'), fact(1, 'teach', { ok: true }), right(2, 0), right(DAY, 1), right(DAY, 2), right(2 * DAY, 3)];
  assert.equal(level(...full), 5);
});
test('the same question answered twice is one check', () => assert.equal(level(right(0, 0), right(DAY, 0), right(9 * DAY, 0)), 2));
test('a failed review lowers the level', () => {
  const four = [fact(0, 'done'), right(1, 0), right(2, 1), right(DAY, 2)];
  assert.equal(level(...four, wrong(3 * DAY, 2)), 3);
  assert.equal(level(...four, wrong(3 * DAY, 3)), 3, 'even on a question never seen');
});
test('an item comes back later after each success and soon after a miss', () => {
  const id = L.quiz[0]!.id;
  const s = (...f: Fact[]) => compute(f, lib).schedule.get(id)!;
  assert.equal(s(right(0, 0)).due, T0 + 2 * DAY);
  assert.equal(s(right(0, 0), right(2 * DAY, 0)).due, T0 + 8 * DAY);
  assert.equal(s(right(0, 0), right(1000, 0)).due, T0 + 2 * DAY, 'repeating early changes nothing');
  assert.ok(s(right(0, 0), right(2 * DAY, 0), wrong(8 * DAY, 0)).due < T0 + 9 * DAY);
});
test('a finished lesson feeds the review the next day, mixed with others', () => {
  const other = lib.lesson.get('4.2')!;
  const facts = [fact(0, 'done'), fact(5, 'done', { lesson: other.id })];
  assert.equal(dueItems(compute(facts, lib), lib, T0 + 3_600_000).length, 0);
  const due = dueItems(compute(facts, lib), lib, T0 + DAY);
  assert.equal(due.length, 2);
  assert.notEqual(due[0]!.lesson, due[1]!.lesson);
  const later = dueItems(compute(facts, lib), lib, T0 + 60 * DAY);
  assert.equal(later.length, testable(L).length + testable(other).length, 'then the other questions, one by one');
});
test('a review asks only in the formats of the exam', () => {
  const facts = [fact(0, 'done'), ...L.cards.map((c) => fact(1, 'card', { item: c.id, ok: false })), ...L.steps.map((c) => fact(1, 'step', { item: c.id, ok: false })), wrong(2, 0)];
  const due = dueItems(compute(facts, lib), lib, T0 + 60 * DAY);
  assert.ok(due.length && due.every(isExam));
});
test('a short test corrected at once: the number asked, no repeat, the domain chosen', () => {
  const e = (max: number, domains: number[]): Exam => ({ kind: 'fixed', min: max, max, minutes: 1, domains, weights: OUTLINES[2024].domains.map((d) => d.weight), startedAt: 0, answers: [], current: '' });
  const all = series(e(25, [1, 2, 3, 4, 5, 6, 7, 8]), lib, compute([], lib));
  assert.equal(new Set(all).size, 25);
  assert.ok(new Set(all.map((id) => id[0])).size === 8 && all.every((id) => isExam(lib.item.get(id)!)));
  assert.ok(series(e(10, [6]), lib, compute([], lib)).every((id) => id.startsWith('6.')));
});
test('every test question has four options, one right', () => {
  for (const q of lib.lessons.flatMap((l) => l.quiz)) assert.ok(q.options.length === 4 && q.options.filter((o) => o.ok).length === 1, q.text);
});
test('next lesson: stay in the domain, then go to the weakest', () => {
  assert.equal(nextLesson(compute([], lib), lib)!.id, '1.1');
  assert.equal(nextLesson(compute([fact(0, 'done', { lesson: '6.1' })], lib), lib)!.id, '6.2');
  const tried = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((d) => { const l = lib.lessons.find((x) => x.domain === d)!; return [fact(d, 'answer', { lesson: l.id, item: l.quiz[0]!.id, ok: d !== 5 })]; });
  assert.equal(nextLesson(compute(tried, lib), lib)!.domain, 5, 'the weakest in the placement test');
  const all = lib.lessons.map((l, i) => fact(i, 'done', { lesson: l.id }));
  assert.ok(nextLesson(compute(all, lib), lib));
});
test('pace and streak', () => {
  const p = compute([], lib);
  assert.equal(pace(p, lib, '', T0), undefined);
  assert.equal(pace(p, lib, dayOf(T0 + 81 * DAY), T0)!.perDay, 1);
  assert.equal(pace(p, lib, dayOf(T0 + 5 * DAY), T0)!.late, true);
  assert.equal(pace(p, lib, dayOf(T0 - DAY), T0), undefined);
  assert.equal(streak(new Set([dayOf(T0 - DAY), dayOf(T0 - 2 * DAY)]), T0), 2);
  assert.equal(overall(p, lib, OUTLINES[2024].domains.map((d) => d.weight)), 0);
});

/** A learner who knows a given share of the answers, less for hard ones. */
function sit(skill: number, seed = 7): { exam: Exam; answers: number } {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const exam: Exam = { kind: 'cat', min: 100, max: 150, minutes: 180, domains: [1, 2, 3, 4, 5, 6, 7, 8], weights: OUTLINES[2027].domains.map((d) => d.weight), startedAt: T0, answers: [], current: '' };
  const p = compute([], lib);
  while (!finished(exam, T0)) {
    const id = pick(exam, lib, p, random);
    assert.ok(id);
    const item = lib.item.get(id)!;
    const l = lib.lesson.get(item.lesson)!;
    const level = 'level' in item ? item.level : 2;
    exam.answers.push({ item: id, domain: l.domain, level, ok: random() < 1 / (1 + Math.exp([0, -1, 0, 1][level]! - skill)) });
  }
  return { exam, answers: exam.answers.length };
}
test('the adaptive exam stays within 100 to 150, never repeats and follows the weights', () => {
  for (const skill of [-1, PASS, 3]) {
    const { exam, answers } = sit(skill);
    assert.ok(answers >= 100 && answers <= 150);
    assert.equal(new Set(exam.answers.map((a) => a.item)).size, answers);
    exam.weights.forEach((w, i) => assert.ok(Math.abs(exam.answers.filter((a) => a.domain === i + 1).length - (w / 100) * answers) <= 3));
  }
});
test('a strong candidate stops early above the line, a weak one below', () => {
  const [strong, weak] = [sit(3), sit(-1)];
  assert.equal(result(strong.exam, T0).above, true);
  assert.equal(result(weak.exam, T0).above, false);
  assert.equal(strong.answers, 100);
  assert.equal(weak.answers, 100);
});
test('time ends the exam, and an unfinished one is not above the line', () => {
  const { exam } = sit(3);
  exam.answers.length = 20;
  assert.equal(finished(exam, T0), false);
  assert.equal(finished(exam, T0 + 181 * 60_000), true);
  assert.equal(result(exam, T0 + 181 * 60_000).above, false);
  assert.ok(Number.isFinite(ability([]).theta));
});
test('placement covers each domain twice, with different lessons', () => {
  const ids = placement(lib);
  assert.equal(new Set(ids).size, 16);
  for (let d = 1; d <= 8; d++) assert.equal(new Set(ids.filter((i) => i.startsWith(`${d}.`)).map((i) => i.split('/')[0])).size, 2);
});
test('drills give whole answers and numbers are read as people write them', () => {
  for (let i = 0; i < 500; i++) { const d = drill(); assert.ok(Math.abs(d.answer - Math.round(d.answer * 100) / 100) < 1e-9, d.text); }
  assert.equal(readNumber('$12,000'), 12000);
  assert.equal(readNumber('−5 000'), -5000);
  assert.ok(Number.isNaN(readNumber('')));
});
test('two devices merge without loss, twice without effect', () => {
  const make = (facts: Fact[], examDay: string, examDaySetAt: number): Saved => ({ app: 'athena', version: 1, settings: { ...EMPTY, examDay, examDaySetAt }, facts });
  const pc = make([right(0, 0)], '2027-03-01', 5);
  const phone = make([right(9, 1)], '2027-05-01', 9);
  const once = merge(pc, phone);
  assert.equal(once.facts.length, 2);
  assert.equal(once.settings.examDay, '2027-05-01');
  assert.deepEqual(merge(once, phone), once);
  assert.deepEqual(read(JSON.stringify(once)), once);
});
test('a foreign or damaged file is refused or cleaned', () => {
  assert.throws(() => read('nonsense'));
  assert.throws(() => read('{"app":"other","facts":[]}'));
  assert.throws(() => read('null'));
  const odd = read(JSON.stringify({ app: 'elencho', version: 1, settings: { examDay: '<b>' }, facts: [null, { id: 'a', t: 'x', k: 'answer' }, { id: 'b', t: 1, k: 'exam', exam: { domains: 4 } }, { id: 'c', t: 1, k: 'done', lesson: '1.1', evil: 1 }] }));
  assert.deepEqual(odd.facts, [{ id: 'c', t: 1, k: 'done', lesson: '1.1' }]);
  assert.equal(odd.settings.examDay, '');
});
test('the traps that catch the learner are counted from the options chosen', () => {
  const calls = lib.lessons.flatMap((l) => l.quiz).filter(isCall);
  const fall = (kind: string, t: number) => { const q = calls.find((c) => c.options.some((o) => o.trap === kind))!; return fact(t, 'answer', { lesson: q.lesson, item: q.id, ok: false, picked: q.options.find((o) => o.trap === kind)!.text.slice(0, 240) }); };
  assert.deepEqual(trapsMet([fall('tech', 1), fall('soon', 2), fall('tech', 3), right(4, 0), wrong(5, 1)], lib), [{ kind: 'tech', times: 2 }, { kind: 'soon', times: 1 }]);
  assert.deepEqual(trapsMet([fall('tech', 1), fall('soon', 2)], lib, 1), [{ kind: 'soon', times: 1 }], 'only the latest');
  const [a, b] = calls;
  const seen = (q: typeof a, t: number, ok: boolean) => fact(t, 'answer', { lesson: q!.lesson, item: q!.id, ok });
  assert.equal(callsToday([seen(a, 0, true), seen(a, 1, true), seen(b, 2, false), seen(b, -2 * DAY, true), right(3, 0)], lib, T0 + 10), 2, 'different ones, today');
});
