/** Turns lessons into lines to be read aloud, for the moments when the eyes are busy. */
import type { Card, Lesson } from './content.ts';
import type { More } from './more.ts';

export interface Line { text: string; /** The other voice of a conversation, or the answer to a question. */ second?: boolean; /** Seconds of silence after it, to answer aloud. */ pause?: number; /** The name of the person who speaks. */ who?: string }

/** What a voice should say: no source marks, no signs of emphasis, and signs read as words. */
export const sayable = (text: string): string => text
  .replace(/\s?\[[a-z0-9-]+(?:, ?[a-z0-9-]+)*\]/g, '').replaceAll('**', '').replace(/["“”]/g, '')
  .replace(/\s=\s/g, ' equals ').replace(/\s[x×]\s/g, ' times ').replace(/(\w)\/(?=\w)/g, '$1 ').replace(/\s+/g, ' ').trim();

/** Long paragraphs are cut into sentences: pausing then resumes close to where it stopped. */
export const sentences = (text: string): Line[] => sayable(text).split(/(?<=[.?!])\s+(?=[A-Z])/).map((s) => ({ text: s }));
const ANSWER = 6;
export const asked = (c: Card, before = ''): Line[] => [{ text: `${before}${sayable(c.front)}${/[.?!]$/.test(c.front) ? '' : '?'}`, pause: ANSWER }, { text: sayable(c.back), second: true, pause: 1.5 }];

/** A lesson: the idea, the explanation, the key points, then its cards as questions with time to answer. */
export const lessonScript = (lesson: Lesson, more: More): Line[] => [
  { text: `${sayable(lesson.title)}.` }, { text: sayable(lesson.essence), pause: 1 },
  ...more.explain.flatMap(sentences),
  { text: 'The key points.', pause: 0.5 }, ...lesson.notes.map((n): Line => ({ text: `${{ fact: '', new: 'New in 2027. ', trap: 'A trap. ', mindset: 'Think like a manager. ' }[n.kind]}${sayable(n.text)}`, pause: 0.7 })),
  { text: 'Now you. Answer aloud before you hear the answer.', pause: 1 }, ...lesson.cards.flatMap((c) => asked(c)),
];
/** Cards from several lessons: each one says where it comes from, since the ear has no other context. */
export const cardScript = (cards: Card[], titleOf: (lesson: string) => string): Line[] => cards.flatMap((c) => asked(c, `${sayable(titleOf(c.lesson))}. `));

/** A conversation written by the tutor, one line for each reply: "A: …" then "B: …". */
export const talkScript = (text: string): Line[] => text.split('\n').flatMap((l): Line[] => { const m = /^\s*\**([AB])\**\s*:\**\s*(.+)$/.exec(l); return m ? [{ text: sayable(m[2]!), second: m[1] === 'B', pause: 0.3 }] : []; });
