import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isCall, library, mindsetOf, parse, testable, TRAP_KINDS } from '../src/engine/content.ts';

export const lib = library([1, 2, 3, 4, 5, 6, 7, 8].map((n) => readFileSync(new URL(`../content/${n}.md`, import.meta.url), 'utf8')));
const OBJECTIVES = [12, 6, 10, 3, 6, 5, 15, 5];

test('every objective of the ISC2 outline has a lesson', () => {
  const have = new Set(lib.lessons.map((l) => l.objective));
  OBJECTIVES.forEach((n, d) => { for (let i = 1; i <= n; i++) assert.ok(have.has(`${d + 1}.${i}`), `${d + 1}.${i}`); });
  assert.equal(have.size, 62);
});
test('every lesson is complete', () => {
  for (const l of lib.lessons) {
    assert.ok(l.essence && l.teach && l.notes.length >= 4, l.id);
    assert.ok(l.steps.length >= 3 && l.cards.length >= 3 && l.quiz.length >= 4, l.id);
    assert.ok([1, 2, 3].every((n) => l.quiz.some((q) => q.level === n)), `${l.id} levels`);
    for (const s of l.steps) { assert.equal(s.options.length, 3, s.text); assert.ok(s.options.every((o) => o.say) && s.explain, s.text); }
    for (const s of l.steps) for (const o of s.options) if (!o.ok) assert.ok(o.say.includes('?'), `a wrong answer gets a question: ${s.text}`);
    for (const q of l.quiz) { assert.equal(q.options.length, 4, q.text); assert.ok(q.explain && (q.level === 1 || q.mindset) && mindsetOf(q, l), q.text); }
    for (const q of [...l.steps, ...l.quiz]) {
      assert.equal(q.options.filter((o) => o.ok).length, 1, q.text);
      assert.equal(new Set(q.options.map((o) => o.text)).size, q.options.length, q.text);
    }
    for (const c of l.cards) assert.ok(c.front && c.back, c.front);
    for (const e of l.exercises) assert.ok(e.type === 'order' ? e.items.length >= 4 : e.pairs.length >= 3, e.text);
  }
});
test('no two items share an identifier', () => {
  const count = lib.lessons.reduce((n, l) => n + l.steps.length + l.cards.length + testable(l).length, 0);
  assert.equal(lib.item.size, count);
});
test('the right answer cannot be guessed from its length', () => {
  const share = (items: { options: { text: string; ok: boolean }[] }[]) => items.filter((q) => q.options.every((o) => o.ok || o.text.length < q.options.find((x) => x.ok)!.text.length)).length / items.length;
  const [quiz, steps] = [share(lib.lessons.flatMap((l) => l.quiz)), share(lib.lessons.flatMap((l) => l.steps))];
  assert.ok(quiz > 0.18 && quiz < 0.32, `four options, chance 25%: ${quiz}`);
  assert.ok(steps > 0.25 && steps < 0.4, `three options, chance 33%: ${steps}`);
});
test('a full mock exam never runs out of questions', () => {
  assert.ok(lib.lessons.flatMap(testable).length >= 280);
  assert.ok(lib.lessons.filter((l) => l.domain === 8).flatMap(testable).length >= 0.112 * 150);
});
test('a mistake in a lesson file is reported with its line', () => {
  assert.throws(() => parse('# 1.1 A | b\n= orphan'), /line 2/);
});
test('a hard question says why each other option fails', () => {
  for (const q of lib.lessons.flatMap((l) => l.quiz).filter((x) => x.level === 3)) assert.ok(q.options.every((o) => o.ok || o.say), q.text);
});
test('the manager\'s calls are numerous, cover every domain and use every trap', () => {
  const calls = lib.lessons.flatMap((l) => l.quiz).filter(isCall);
  assert.ok(calls.length >= 100, String(calls.length));
  for (let d = 1; d <= 8; d++) assert.ok(calls.filter((c) => c.lesson.startsWith(`${d}.`)).length >= 4, `domain ${d}`);
  for (const kind of TRAP_KINDS) assert.ok(calls.some((c) => c.options.some((o) => o.trap === kind)), kind);
  assert.throws(() => parse('# 1.1 A | b\nQ3 c\nx d | [nothing] e'), /unknown trap/);
});
