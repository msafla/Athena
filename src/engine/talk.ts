/** The podcasts written as a conversation between Maya, who does the job, and Sam, who studies for the exam, then recorded. */
import type { Lesson, Library } from './content.ts';
import type { Chapter } from './podcast.ts';
import type { Line } from './speech.ts';

/** What scripts/record.py says of a chapter. `said` is the fingerprint of the text that was recorded. */
export interface Recording { seconds: number; said: string; starts: number[] }
export interface Reply extends Line { /** As sent to the voice, with its tags of emotion. */ raw: string; who: 'Maya' | 'Sam' }

/** Letters spelled to the voice are read as one word: "U S B" is shown as USB. "{SIEM|sim}" shows the first and says the second. */
export const shown = (said: string): string => said
  .replace(/\[[^\]]*\]/g, '').replace(/\{([^|}]*)\|[^}]*\}/g, '$1')
  .replace(/\b[A-Z](?: [A-Z])+\b/g, (letters) => (/^A [A-Z] [A-Z] [A-Z]$/.test(letters) && !WHOLE.has(letters) ? `A ${letters.slice(2).replaceAll(' ', '')}` : letters.replaceAll(' ', '')))
  .replace('IP sec', 'IPsec').trim();
/** Four letters that begin with A, and are not "a" before three letters. */
const WHOLE = new Set(['A S L R']);
/** content/talk: "# lesson", then "M text" or "S text", with an optional gap before it ("M+0.4"). "_ 8" leaves eight seconds to answer. */
export function parseTalk(text: string): Map<string, Reply[]> {
  const out = new Map<string, Reply[]>();
  let now: Reply[] | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (line.startsWith('# ')) { now = []; out.set(line.slice(2).trim(), now); continue; }
    const last = now?.at(-1);
    const wait = /^_ (\d+)$/.exec(line);
    if (wait && last) { last.pause = Number(wait[1]); continue; }
    const m = /^([MS])(?:[+-][\d.]+)? (.+)$/.exec(line);
    if (!m || !now) throw new Error(`not a line of conversation: ${line}`);
    now.push({ raw: `${m[1]} ${m[2]}`, text: shown(m[2]!), who: m[1] === 'M' ? 'Maya' : 'Sam', second: m[1] === 'S', pause: 0.2 });
  }
  return out;
}
/** The chapters of a domain, or nothing when one of its lessons is not recorded: a podcast is not half a conversation. */
export function talkChapters(domain: number, lib: Library, talk: Map<string, Reply[]>, recorded: Record<string, Recording>): Chapter[] | undefined {
  const own = lib.lessons.filter((l) => l.domain === domain);
  if (!own.every((l) => talk.has(l.id) && recorded[l.id])) return undefined;
  return own.map((l: Lesson): Chapter => ({ lesson: l.id, title: l.title, lines: talk.get(l.id)!, recording: recorded[l.id]! }));
}
/** The line being said at this second. */
export function lineAt(starts: number[], second: number): number {
  let n = 0;
  while (n + 1 < starts.length && starts[n + 1]! <= second + 0.05) n++;
  return n;
}
