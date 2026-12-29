/** What the tutor writes for the learner and the learner keeps. It comes from a model: everything is checked before it is shown or stored. */
import { type Diagram, readDiagram } from './diagram.ts';

export const MADE = ['explain', 'schema', 'hook', 'analogy', 'compare', 'quiz', 'term', 'miss', 'note', 'brief', 'talk', 'notes', 'debrief', 'week', 'crisis'] as const;
export type MadeKind = (typeof MADE)[number];
export interface Asked { text: string; options: { text: string; ok: boolean; say: string }[]; explain: string; mindset?: string }
/** What a day of a plan asks for, so that the app can see that it was done. */
export const WORK = ['lesson', 'review', 'calls', 'test', 'cards', 'podcast', 'crisis', 'rest'] as const;
export interface DayWork { /** 1 is the day after the plan was made. */ day: number; do: (typeof WORK)[number]; work: string; lesson?: string }
export interface Made { what: MadeKind; title: string; text: string; diagram?: Diagram; questions?: Asked[]; /** Lessons to open from it. */ lessons?: string[]; plan?: DayWork[]; /** The model that wrote it. */ by?: string }

const words = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function readQuestion(v: unknown): Asked | undefined {
  const q = v as Partial<Asked> | null;
  if (!q || typeof q !== 'object' || !Array.isArray(q.options)) return undefined;
  const options = (q.options as unknown[]).map((o) => { const x = o as { text?: unknown; ok?: unknown; say?: unknown } | null; return { text: words(x?.text, 300), ok: x?.ok === true, say: words(x?.say, 400) }; });
  const text = words(q.text, 900);
  if (!text || options.length < 3 || options.length > 5 || options.some((o) => !o.text) || options.filter((o) => o.ok).length !== 1 || new Set(options.map((o) => o.text)).size !== options.length) return undefined;
  const mindset = words(q.mindset, 300);
  return { text, options, explain: words(q.explain, 900), ...(mindset ? { mindset } : {}) };
}
/** Seven days at most, one thing a day. */
export function readPlan(value: unknown): DayWork[] {
  if (!Array.isArray(value)) return [];
  const days = (value as (Partial<DayWork> | null)[]).flatMap((d, i): DayWork[] => {
    const work = words(d?.work, 300).replace(/\s+/g, ' ');
    // A model sometimes writes a date: the order then tells the day.
    const day = Number.isInteger(d?.day) ? d!.day! : i + 1;
    if (!d || day < 1 || day > 7 || !work) return [];
    const lesson = typeof d.lesson === 'string' ? /^\d(\.\d+){1,3}(?=\s|$)/.exec(d.lesson.trim())?.[0] : undefined;
    const kind = WORK.includes(d.do!) ? d.do! : lesson ? 'lesson' : 'rest';
    return [{ day, do: kind === 'lesson' && !lesson ? 'review' : kind, work, ...(lesson ? { lesson } : {}) }];
  });
  return days.filter((d, i) => days.findIndex((x) => x.day === d.day) === i).sort((a, b) => a.day - b.day);
}
export function readMade(value: unknown): Made | undefined {
  const v = value as Partial<Made> | null;
  if (!v || typeof v !== 'object' || !MADE.includes(v.what as MadeKind)) return undefined;
  const diagram = readDiagram(v.diagram);
  const questions = Array.isArray(v.questions) ? v.questions.map(readQuestion).filter((q) => q !== undefined).slice(0, 6) : [];
  const lessons = Array.isArray(v.lessons) ? v.lessons.filter((x): x is string => typeof x === 'string' && /^\d(\.\d+){1,3}$/.test(x)).slice(0, 6) : [];
  const plan = readPlan(v.plan);
  const by = words(v.by, 80);
  const [title, text] = [words(v.title, 120), words(v.text, 5000)];
  if (!title || (!text && !diagram && !questions.length)) return undefined;
  return { what: v.what as MadeKind, title, text, ...(diagram ? { diagram } : {}), ...(questions.length ? { questions } : {}), ...(lessons.length ? { lessons } : {}), ...(plan.length ? { plan } : {}), ...(by ? { by } : {}) };
}
