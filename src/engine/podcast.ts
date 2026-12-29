/** One podcast for each domain, one chapter for each lesson: the explanation, an expert who thinks aloud on a question, then questions to answer. */
import type { Choice, Lesson, Library } from './content.ts';
import type { More } from './more.ts';
import type { Recording } from './talk.ts';
import { asked, type Line, sayable, sentences } from './speech.ts';

export interface Chapter { lesson: string; title: string; lines: Line[]; /** Present when real voices recorded it. */ recording?: Recording }

/** What the expert says for each lesson, before the answer to its hardest question. */
export function parseReasons(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let id = '';
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('# ')) id = line.slice(2).trim();
    else if (line.trim()) { if (!id || out.has(id)) throw new Error(`one paragraph for each lesson: ${line}`); out.set(id, line.trim()); }
  }
  return out;
}
export const hardest = (l: Lesson): Choice => [...l.quiz].sort((a, b) => b.level - a.level)[0]!;
/** The right option is written first in the lessons. Here it moves to a place that never changes, as the voice needs no surprise. */
export function spoken(q: Choice): string[] {
  const [good, bad] = [q.options.filter((o) => o.ok), q.options.filter((o) => !o.ok)];
  bad.splice([...q.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % q.options.length, 0, ...good);
  return bad.map((o) => sayable(o.text));
}
const THINK = 8;
const stop = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);

function expert(l: Lesson, reason: string): Line[] {
  const q = hardest(l);
  return [
    { text: 'Now, listen to an expert think. First, the question.', pause: 0.5 }, ...sentences(q.text),
    ...spoken(q).map((o, i): Line => ({ text: `${['One', 'Two', 'Three', 'Four'][i]}. ${stop(o)}`, pause: 0.5 })), { text: 'Choose before the expert speaks.', pause: THINK },
    ...sentences(reason).map((s) => ({ ...s, second: true, pause: 0.3 })),
    { text: `So, the answer. ${stop(sayable(q.options.find((o) => o.ok)!.text))}`, pause: 1.5 },
  ];
}
export function podcast(domain: number, name: string, lib: Library, more: Map<string, More>, reasons: Map<string, string>): Chapter[] {
  const own = lib.lessons.filter((l) => l.domain === domain);
  return own.map((l, i): Chapter => {
    // The questions concern the chapter before: a little forgetting makes the answer worth more.
    const recall = [own[i - 1], i === own.length - 1 ? l : undefined].filter((x) => x !== undefined);
    return {
      lesson: l.id, title: l.title,
      lines: [
        ...(i === 0 ? [{ text: `Athena, domain ${domain}. ${name}. ${own.length} chapters.`, pause: 1 }] : []),
        { text: `Chapter ${i + 1}. ${sayable(l.title)}.`, pause: 0.7 }, { text: sayable(l.essence), pause: 1 },
        ...more.get(l.id)!.explain.flatMap((p, n) => sentences(p).map((s) => (n % 2 ? { ...s, second: true } : s))),
        ...l.notes.filter((n) => n.kind !== 'fact').map((n): Line => ({ text: `${{ fact: '', new: 'New in 2027. ', trap: 'A trap. ', mindset: 'Think like a manager. ' }[n.kind]}${sayable(n.text)}`, pause: 0.7 })),
        ...expert(l, reasons.get(l.id) ?? hardest(l).explain),
        ...recall.flatMap((r): Line[] => [{ text: r === l ? 'And on this chapter.' : `One step back: ${sayable(r.title)}. Answer aloud.`, pause: 0.7 }, ...r.cards.flatMap((c) => asked(c))]),
        ...(i === own.length - 1 ? [{ text: `This is the end of domain ${domain}. Now test yourself in the app.` }] : []),
      ],
    };
  });
}
/** At the pace of an ordinary voice, silences included. */
export const minutes = (chapters: Chapter[]): number => Math.round(chapters.reduce((sum, c) => sum + (c.recording ? c.recording.seconds / 60 : c.lines.reduce((n, l) => n + l.text.split(' ').length / 150 + (l.pause ?? 0) / 60, 0)), 0));
