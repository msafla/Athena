/** Reads the lessons. The format is described in content/README.md. */
export type NoteKind = 'fact' | 'new' | 'trap' | 'mindset';
export type StepKind = 'predict' | 'why' | 'flaw' | 'apply' | 'connect';
/** The ways in which a reasonable option is still not the best one. Their names are in method.ts. */
export const TRAP_KINDS = ['life', 'soon', 'tech', 'part', 'owner', 'much', 'bypass', 'aside', 'idle'] as const;
export type TrapKind = (typeof TRAP_KINDS)[number];
export interface Option { text: string; ok: boolean; /** What the tutor says when it is chosen. In a test: why it fails. */ say: string; trap?: TrapKind }
export interface Choice { type: 'choice'; id: string; lesson: string; level: number; text: string; options: Option[]; explain: string; /** How a candidate should think to find it. Empty for a recall question. */ mindset: string }
export interface Step extends Omit<Choice, 'type' | 'mindset'> { type: 'step'; kind: StepKind }
export interface Card { type: 'card'; id: string; lesson: string; front: string; back: string }
export interface Order { type: 'order'; id: string; lesson: string; level: number; text: string; items: string[] }
export interface Match { type: 'match'; id: string; lesson: string; level: number; text: string; pairs: [string, string][] }
export type Item = Choice | Step | Card | Order | Match;
export interface Lesson {
  id: string; objective: string; domain: number; title: string; essence: string; teach: string;
  notes: { kind: NoteKind; text: string }[]; steps: Step[]; cards: Card[]; quiz: Choice[]; exercises: (Order | Match)[];
}

/** An item keeps its history as long as its question keeps its wording. */
export function mark(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
const STEPS: readonly string[] = ['predict', 'why', 'flaw', 'apply', 'connect'];
const NOTES: Record<string, NoteKind> = { '-': 'fact', '+': 'new', '!': 'trap', '>': 'mindset' };
const half = (s: string, by: string): [string, string] => {
  const at = s.indexOf(by);
  return at < 0 ? [s.trim(), ''] : [s.slice(0, at).trim(), s.slice(at + by.length).trim()];
};

export function parse(source: string): Lesson[] {
  const lessons: Lesson[] = [];
  let lesson: Lesson | undefined;
  let asked: Choice | Step | undefined;
  let exercise: Order | Match | undefined;
  source.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const fail = (why: string): never => { throw new Error(`line ${index + 1}: ${why}: ${line}`); };
    if (line.startsWith('# ')) {
      const [head, essence] = half(line.slice(2), '|');
      const [, id, title] = /^(\d\.\d+(?:\.\d)?) (.+)$/.exec(head) ?? fail('lesson title');
      lesson = { id: id!, objective: id!.split('.').slice(0, 2).join('.'), domain: Number(id![0]), title: title!, essence, teach: '', notes: [], steps: [], cards: [], quiz: [], exercises: [] };
      lessons.push(lesson);
      asked = exercise = undefined;
      return;
    }
    if (!lesson) return fail('text before the first lesson');
    const key = (kind: string, text: string) => `${lesson!.id}/${kind}${mark(text)}`;
    const space = line.indexOf(' ');
    const [sign, rest] = [line.slice(0, space), line.slice(space + 1).trim()];
    const level = Number(sign[1]);
    if (NOTES[sign]) lesson.notes.push({ kind: NOTES[sign], text: rest });
    else if (sign[0] === '?' && STEPS.includes(sign.slice(1))) {
      asked = { type: 'step', kind: sign.slice(1) as StepKind, id: key('s', rest), lesson: lesson.id, level: 1, text: rest, options: [], explain: '' };
      lesson.steps.push(asked);
    } else if (/^Q[123]$/.test(sign)) {
      asked = { type: 'choice', id: key('q', rest), lesson: lesson.id, level, text: rest, options: [], explain: '', mindset: '' };
      lesson.quiz.push(asked);
    } else if (sign === '=' || sign === 'x') {
      const [text, why] = half(rest, ' | ');
      if (!asked) return fail('option without a question');
      const [, trap, say] = /^\[(\w+)\] (.+)$/.exec(why) ?? [, undefined, why];
      if (trap && !(TRAP_KINDS as readonly string[]).includes(trap)) fail('unknown trap');
      asked.options.push({ text, ok: sign === '=', say: say!, ...(trap ? { trap: trap as TrapKind } : {}) });
    } else if (sign === 'E') { if (asked) asked.explain = rest; else fail('explanation without a question'); }
    else if (sign === 'W') { if (asked?.type === 'choice') asked.mindset = rest; else fail('mindset without a test question'); }
    else if (sign === 'T') lesson.teach = rest;
    else if (sign === 'K') {
      const [front, back] = half(rest, ' :: ');
      lesson.cards.push({ type: 'card', id: key('k', front), lesson: lesson.id, front, back });
    } else if (/^O[123]$/.test(sign)) lesson.exercises.push(exercise = { type: 'order', id: key('o', rest), lesson: lesson.id, level, text: rest, items: [] });
    else if (/^M[123]$/.test(sign)) lesson.exercises.push(exercise = { type: 'match', id: key('m', rest), lesson: lesson.id, level, text: rest, pairs: [] });
    else if (exercise?.type === 'order' && /^\d+$/.test(sign)) exercise.items.push(rest);
    else if (exercise?.type === 'match' && line.includes(' :: ')) exercise.pairs.push(half(line, ' :: '));
    else fail('unknown line');
  });
  return lessons;
}

export interface Library { lessons: Lesson[]; lesson: Map<string, Lesson>; item: Map<string, Item> }
export function library(sources: string[]): Library {
  const lessons = sources.flatMap(parse);
  const all: Item[] = lessons.flatMap((l) => [...l.steps, ...l.cards, ...l.quiz, ...l.exercises]);
  return { lessons, lesson: new Map(lessons.map((l) => [l.id, l])), item: new Map(all.map((i) => [i.id, i])) };
}
/** The way of thinking behind an answer: that of the question, or else that of its lesson. */
export const mindsetOf = (item: Item, lesson: Lesson): string => (item.type === 'choice' && item.mindset) || (lesson.notes.find((n) => n.kind === 'mindset')?.text ?? '');
/** A decision where every wrong option is reasonable: what separates them is judgment, not knowledge. */
export const isCall = (item: Item): item is Choice => item.type === 'choice' && item.options.every((o) => o.ok || o.trap);
/** What can be asked in a test: everything with one right answer that is not part of a lesson's dialogue. */
export const testable = (l: Lesson): (Choice | Order | Match)[] => [...l.quiz, ...l.exercises];
