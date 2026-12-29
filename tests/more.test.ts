import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inWords, readDiagram } from '../src/engine/diagram.ts';
import { METHODS, TIPS, tipFor } from '../src/engine/method.ts';
import { cited, parseMore, parseSources } from '../src/engine/more.ts';
import { lib } from './content.test.ts';

const file = (name: string) => readFileSync(new URL(`../content/${name}`, import.meta.url), 'utf8');
export const more = parseMore([1, 2, 3, 4, 5, 6, 7, 8].map((n) => file(`more/${n}.md`)).join('\n'));
export const sources = parseSources(file('sources.md'));

test('every lesson has an explanation, its sources, exact quotations and a schema', () => {
  assert.deepEqual([...more.keys()], lib.lessons.map((l) => l.id));
  const used = new Set<string>();
  for (const [id, m] of more) {
    assert.ok(m.explain.length >= 2 && m.quotes.length >= 1, id);
    const marks = m.explain.flatMap((p) => { assert.ok(!/\[/.test(cited(p, sources).filter((x) => typeof x === 'string').join('')), `${id}: unknown source mark`); return cited(p, sources).filter((x) => typeof x !== 'string').map((s) => s.id); });
    assert.ok(marks.length + m.quotes.length >= 2, id);
    for (const q of m.quotes) { assert.ok(sources.has(q.source), `${id} ${q.source}`); assert.ok(q.text.length > 25); used.add(q.source); }
    marks.forEach((s) => used.add(s));
    assert.deepEqual(readDiagram(m.diagram), m.diagram, `${id}: the schema survives the reader used for the tutor's schemas`);
    assert.ok(m.diagram.rows.length >= (m.diagram.kind === 'compare' ? 2 : 3) && inWords(m.diagram), id);
  }
  assert.deepEqual([...sources.keys()].filter((s) => !used.has(s)), [], 'no source without use');
});
test('a schema from outside is cleaned or refused', () => {
  assert.equal(readDiagram(null), undefined);
  assert.equal(readDiagram({ kind: 'pie', title: 'x', rows: [{ label: 'a' }, { label: 'b' }] }), undefined);
  assert.equal(readDiagram({ kind: 'compare', title: 'x', rows: [{ label: 'a' }, { label: 'b' }] }), undefined, 'a comparison needs columns');
  assert.equal(readDiagram({ kind: 'chat', title: 'x', rows: [{ label: 'a', note: 'hi' }, { label: 'b', to: 'a' }] }), undefined, 'a message needs a receiver');
  const tree = readDiagram({ kind: 'tree', title: '**T**', rows: [{ label: 'root', depth: 3 }, { label: 'child', depth: 9, note: 'n'.repeat(500) }, { label: '' }, 7] })!;
  assert.deepEqual(tree.rows.map((r) => r.depth), [0, 1]);
  assert.equal(tree.title, 'T');
  assert.equal(tree.rows[1]!.notes[0]!.length, 160);
  assert.deepEqual(readDiagram({ kind: 'compare', title: 'x', columns: ['A', 'B'], rows: [{ label: 'a', notes: ['1'] }, { label: 'b', notes: ['1', '2', '3'] }] })!.rows.map((r) => r.notes), [['1', ''], ['1', '2']]);
});
test('source marks become links only when the source is known', () => {
  assert.deepEqual(cited('One [csf2]. Two [nothing] [1].', sources).map((x) => (typeof x === 'string' ? x : x.id)), ['One', 'csf2', '. Two [nothing] [1].']);
});
test('every tip leads to a method, and every method to a study', () => {
  for (const t of TIPS) assert.ok(METHODS.some((m) => m.id === t.method), t.text);
  for (const m of METHODS) assert.ok(m.studies.length && m.studies.every((s) => s.url.startsWith('https://')), m.id);
  for (const place of new Set(TIPS.map((t) => t.place))) assert.ok(tipFor(place, '2027-01-04').text);
  assert.notEqual(tipFor('today', '2027-01-04').text, tipFor('today', '2027-01-05').text);
});
