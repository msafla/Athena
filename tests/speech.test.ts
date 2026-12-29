import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { library } from '../src/engine/content.ts';
import { readMade } from '../src/engine/made.ts';
import { notesOn } from '../src/engine/learner.ts';
import { parseMore } from '../src/engine/more.ts';
import { compute, DAY, dueItems, type Fact } from '../src/engine/progress.ts';
import { hardest, minutes, parseReasons, podcast, spoken } from '../src/engine/podcast.ts';
import { cardScript, lessonScript, sayable, talkScript } from '../src/engine/speech.ts';
import { merge, read } from '../src/engine/store.ts';
import { lineAt, parseTalk, type Recording, talkChapters, shown } from '../src/engine/talk.ts';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';

const file = (n: string) => readFileSync(new URL(`../content/${n}.md`, import.meta.url), 'utf8');
const lib = library([1, 2, 3, 4, 5, 6, 7, 8].map((n) => file(String(n))));
const more = parseMore([1, 2, 3, 4, 5, 6, 7, 8].map((n) => file(`more/${n}`)).join('\n'));
const T = new Date('2027-01-05T09:00').getTime();

test('every lesson can be read aloud, without marks or signs', () => {
  for (const l of lib.lessons) {
    const lines = lessonScript(l, more.get(l.id)!);
    assert.ok(lines.length > 10 && lines.every((x) => x.text && x.text.length < 700), l.id);
    assert.ok(lines.every((x) => !/\*\*|\[[a-z0-9-]+\]/.test(x.text)), l.id);
  }
  assert.equal(sayable('**SLE** = AV x EF [sp800-30].'), 'SLE equals AV times EF.');
  assert.equal(sayable('TCP/IP and SP 800-53'), 'TCP IP and SP 800-53');
});
test('a question leaves time before its answer', () => {
  const [q, a] = cardScript([lib.lessons[0]!.cards[0]!], (id) => lib.lesson.get(id)!.title);
  assert.ok(q!.text.startsWith('Professional ethics. '));
  assert.ok(q!.pause! >= 5 && !q!.second && a!.second);
});
test('a conversation is read with two voices, and anything else is ignored', () => {
  assert.deepEqual(talkScript('Here it is\nA: Why?\n**B:** Because [sp800-53].\n\nB: End').map((l) => [l.text, l.second]), [['Why?', false], ['Because.', true], ['End', true]]);
  assert.ok(readMade({ what: 'talk', title: 'T', text: 'A: x' }));
});
test("the learner's notes: the latest counts, the file keeps them, and they raise no level", () => {
  const note = (id: string, t: number, text: string): Fact => ({ id, t, k: 'note', lesson: '1.1', text });
  const facts = [note('b', T + 5, 'second'), note('a', T, 'first')];
  assert.equal(notesOn(facts, '1.1'), 'second');
  assert.equal(notesOn(facts, '1.2'), '');
  const saved = read(JSON.stringify({ app: 'athena', version: 1, settings: {}, facts: [...facts, note('c', T, 'x'.repeat(9000)), { id: 'd', t: T, k: 'note', lesson: '1.1' }] }));
  assert.equal(saved.facts.length, 3);
  assert.equal(saved.facts[2]!.text!.length, 8000);
  assert.equal(merge(saved, saved).facts.length, 3);
  const p = compute(facts, lib);
  assert.equal(p.days.size, 0);
  assert.equal(p.level.get('1.1') ?? 0, 0);
});
test('a short review takes what needs it most: test questions of weak lessons, long overdue', () => {
  const [weak, other] = [lib.lessons[0]!, lib.lessons[1]!];
  const at = (id: string, d: number, l: typeof weak, item: string, k: 'answer' | 'card'): Fact => ({ id, t: T + d * DAY, k, lesson: l.id, item, ok: true });
  const facts = [at('1', 0, weak, weak.quiz[0]!.id, 'answer'), at('2', 7, other, other.cards[0]!.id, 'card')];
  assert.equal(dueItems(compute(facts, lib), lib, T + 10 * DAY, 1)[0]!.id, weak.quiz[0]!.id);
});
const reasons = parseReasons(file('podcast'));
test('a podcast for each domain: every lesson has its chapter, its expert and time to choose', () => {
  assert.deepEqual([...reasons.keys()], lib.lessons.map((l) => l.id));
  for (const [id, text] of reasons) { const n = text.split(/\s+/).length; assert.ok(n >= 40 && n <= 85, `${id}: ${n} words`); }
  const all = [1, 2, 3, 4, 5, 6, 7, 8].map((d) => podcast(d, 'Name', lib, more, reasons));
  assert.deepEqual(all.flat().map((c) => c.lesson), lib.lessons.map((l) => l.id));
  for (const c of all.flat()) {
    assert.ok(c.lines.every((l) => l.text.trim() && l.text.length < 700 && !/\*\*|\[[a-z0-9-]+\]|undefined/.test(l.text)), c.lesson);
    const at = c.lines.findIndex((l) => l.text === 'Choose before the expert speaks.');
    assert.ok(c.lines[at]!.pause! >= 6 && c.lines[at + 1]!.second, c.lesson);
  }
  for (const p of all) assert.ok(minutes(p) >= 10 && minutes(p) <= 60, String(minutes(p)));
});
test('the spoken options are those of the question, the right one not always at the same place', () => {
  const places = lib.lessons.map((l) => { const q = hardest(l); const s = spoken(q); assert.equal(new Set(s).size, 4); return s.indexOf(sayable(q.options.find((o) => o.ok)!.text)); });
  for (const n of [0, 1, 2, 3]) assert.ok(places.filter((p) => p === n).length >= 8, `place ${n}: ${places.filter((p) => p === n).length}`);
});

const EMOTIONS = 'amused, angry, anxious, apologetic, assertive, bored, calm, confident, confused, curious, determined, disappointed, disgusted, excited, frustrated, happy, playful, proud, reflective, resigned, sad, sarcastic, skeptical, somber, surprised, tense, tired, urgent, wistful'.split(', ');
for (const f of readdirSync(new URL('../content/talk/', import.meta.url))) test(`the conversation of domain ${f}: every lesson, two people, time to answer, and the recording says these words`, () => {
  const domain = Number(f[0]);
  const talk = parseTalk(file(`talk/${domain}`));
  const own = lib.lessons.filter((l) => l.domain === domain);
  assert.deepEqual([...talk.keys()], own.map((l) => l.id));
  for (const [id, lines] of talk) {
    assert.ok(lines.some((l) => l.pause! >= 8), `${id}: time to choose`);
    const share = lines.filter((l) => l.who === 'Sam').length / lines.length;
    assert.ok(share > 0.35 && share < 0.65, `${id}: Sam says ${share}`);
    for (const l of lines) {
      assert.ok(l.text && l.text.length < 260 && !/[[\]{}*_|]|\b[A-Z] [A-Z]\b/.test(l.text), `${id}: ${l.text}`);
      for (const [, tag] of l.raw.matchAll(/\[([^\]]*)\]/g)) assert.ok(tag!.startsWith('emotion=') && EMOTIONS.includes(tag!.slice(8)), `${id}: ${tag}`);
    }
  }
  const recorded = JSON.parse(readFileSync(new URL(`../content/audio/${domain}.json`, import.meta.url), 'utf8')) as Record<string, Recording>;
  for (const [id, lines] of talk) {
    const r = recorded[id]!;
    assert.equal(r.said, createHash('sha256').update(lines.map((l) => l.raw).join('\n')).digest('hex').slice(0, 16), `${id} was changed after its recording: scripts/record.py`);
    assert.equal(r.starts.length, lines.length);
    assert.ok(r.starts.every((s, i) => i === 0 || s > r.starts[i - 1]!) && r.starts.at(-1)! < r.seconds);
    assert.ok(existsSync(new URL(`../content/audio/${id}.ogg`, import.meta.url)), id);
  }
  const all = talkChapters(domain, lib, talk, recorded)!;
  assert.equal(all.length, own.length);
  assert.ok(minutes(all) >= 10 && minutes(all) <= 60);
  assert.equal(talkChapters(domain, lib, talk, {}), undefined);
});
test('letters spelled to the voice are shown as one word', () => {
  assert.equal(shown('[emotion=calm]A T P M belongs to one U S B stick.'), 'A TPM belongs to one USB stick.');
  assert.equal(shown('The first one is A S L R. A H, and E S P, in I P sec.'), 'The first one is ASLR. AH, and ESP, in IPsec.');
  assert.equal(shown('{SIEM|sim}, and {WPA2|W P A two}.'), 'SIEM, and WPA2.');
});
test('the line shown follows the recording', () => {
  assert.deepEqual([0, 1.1, 3, 99].map((s) => lineAt([1, 3, 5], s)), [0, 0, 1, 2]);
  assert.throws(() => parseTalk('# 1.1\nX hello'));
});
