import assert from 'node:assert/strict';
import { test } from 'node:test';
import { library } from '../src/engine/content.ts';
import { compute, type Fact, forget } from '../src/engine/progress.ts';
import { EMPTY, merge, read, type Saved } from '../src/engine/store.ts';

const fact = (t: number, k: Fact['k'], rest: Partial<Fact> = {}): Fact => ({ id: `${k}${t}${rest.lesson ?? rest.item ?? ''}`, t, k, ...rest });
const exam = { asked: 1, right: 1, minutes: 1, above: true, kind: 'fixed' as const, domains: Array.from({ length: 8 }, (): [number, number] => [0, 0]) };
const life = [fact(1, 'answer', { lesson: '3.1.1', ok: true }), fact(2, 'done', { lesson: '3.1.1' }), fact(3, 'note', { lesson: '3.1.1', text: 'mine' }), fact(4, 'answer', { lesson: '4.1.1', ok: true }), fact(5, 'exam', { exam }), fact(6, 'tick', { item: 'x' })];
const kinds = (facts: Fact[]) => facts.map((f) => f.k + (f.lesson?.[0] ?? '')).join(' ');

test('one domain starts over: its answers go, the notes, the exams and the other domains stay', () => {
  assert.equal(kinds(forget([...life, fact(7, 'reset', { item: '3' })])), 'note3 answer4 exam tick reset');
});
test('everything starts over, except the notes', () => {
  assert.equal(kinds(forget([...life, fact(7, 'reset', { item: '3' }), fact(8, 'reset', { item: 'all' })])), 'note3 reset');
});
test('what is learned after a reset counts', () => {
  assert.equal(kinds(forget([fact(7, 'reset', { item: '3' }), fact(8, 'answer', { lesson: '3.1.1', ok: true })])), 'reset answer3');
});
test('a reset travels to the other device and is kept in the file', () => {
  const saved = (facts: Fact[]): Saved => ({ app: 'athena', version: 1, settings: EMPTY, facts });
  const here = read(JSON.stringify(saved(forget([...life, fact(7, 'reset', { item: 'all' })]))));
  for (const both of [merge(here, saved(life)), merge(saved(life), here)]) assert.equal(kinds(forget(both.facts)), 'note3 reset');
});
test('the days worked stay after one domain starts over, not after everything does', () => {
  const lib = library([]);
  const days = ['2028-01-01', '2028-01-02'];
  const file = (item: string) => read(JSON.stringify({ app: 'athena', version: 1, settings: EMPTY, facts: forget([fact(7, 'reset', { item: '3', days }), ...(item ? [fact(8, 'reset', { item })] : [])]) }));
  assert.deepEqual([...compute(file('').facts, lib).days], days);
  assert.equal(compute(file('all').facts, lib).days.size, 0);
});
