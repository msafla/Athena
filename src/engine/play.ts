/** Interactive illustrations: HTML, CSS and JavaScript written by the model, for one schema, at one of three levels of detail. */
import type { Lesson } from './content.ts';
import { type Diagram, inWords } from './diagram.ts';
import { type Desk, lessonFor } from './learner.ts';
import { type Live, type Send, Trouble } from './mistral.ts';
import { shape, structured, TEXT, VOICE } from './ask.ts';

export interface Play { title: string; /** What to look at, in one or two sentences. */ say: string; html: string; css: string; js: string; by?: string }
export const DETAIL = ['Overview', 'Normal', 'Detailed'] as const;
export type Detail = 0 | 1 | 2;
/** All that was made for one schema. The schema itself gives the key: the same drawing finds its illustration everywhere. */
export interface PlaySet { id: string; t: number; title: string; levels: Partial<Record<Detail, Play>> }
export const ROOM = 40_000;
export const SETS = 40;

const words = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export function readPlay(value: unknown): Play | undefined {
  const v = value as Partial<Record<keyof Play, unknown>> | null;
  if (!v || typeof v !== 'object') return undefined;
  const [title, say, by] = [words(v.title, 120), words(v.say, 400), words(v.by, 80)];
  const [html, css, js] = [v.html, v.css, v.js].map((x) => (typeof x === 'string' ? x : ''));
  if (!title || !html!.trim() || !js!.trim() || html!.length + css!.length + js!.length > ROOM) return undefined;
  return { title, say, html: html!, css: css!, js: js!, ...(by ? { by } : {}) };
}
export function readPlaySets(value: unknown): PlaySet[] {
  if (!Array.isArray(value)) return [];
  return (value as (Partial<PlaySet> | null)[]).flatMap((v) => {
    if (!v || typeof v.id !== 'string' || !/^p\/[a-z0-9]{1,12}$/.test(v.id) || typeof v.t !== 'number' || !Number.isFinite(v.t) || !v.levels || typeof v.levels !== 'object') return [];
    const levels = Object.fromEntries(([0, 1, 2] as const).flatMap((n) => { const p = readPlay(v.levels![n]); return p ? [[n, p]] : []; }));
    return Object.keys(levels).length ? [{ id: v.id, t: v.t, title: words(v.title, 120), levels }] : [];
  }).slice(0, SETS);
}
/** What can be seen to be wrong without running it. */
export function flaw(p: Play): string {
  if (/<\s*(script|iframe|object|embed|link|meta|base|form)\b/i.test(p.html)) return 'The html holds an element that is not allowed: script, iframe, object, embed, link, meta, base or form.';
  if (/\son[a-z]+\s*=/i.test(p.html)) return 'The html holds an inline handler such as onclick: use addEventListener in the js.';
  if (/(https?:)?\/\/(?!www\.w3\.org)[a-z0-9-]+\.[a-z]{2,}/i.test(p.html + p.css)) return 'It asks for a file on the network: draw everything yourself.';
  return '';
}

const LEVEL: Record<Detail, string> = {
  0: 'Overview: the idea a manager must keep, in 3 to 5 big elements. No protocol field, no exception. It must be understood in 20 seconds.',
  1: 'Normal: the steps or parts that the exam expects, each with one short explanation when it is reached or touched.',
  2: 'Detailed: what happens inside each step: fields, keys, who knows what, what fails and what an attacker would try. Reveal it little by little: the first screen stays simple.',
};
const RULES = `Write one small interactive illustration that makes the idea understood by acting on it, not by decoration.
- At least one control that shows something: next and previous step, a slider, a switch between two cases, elements to touch. Every control visibly changes the picture. Movement only shows a cause, an order or a flow.
- Everything is written by you in "html" (the content of body), "css" and "js" (runs once, after the html). Inline SVG or HTML shapes. No library, no network, no image file, no storage, no alert, no inline handler, no script tag, no endless loop.
- It is shown 320 to 700 px wide, height free, at most about 620 px. Nothing may be wider than the screen: use relative widths, viewBox, and text that wraps. Text at least 14 px.
- Use only these colors, which follow the light and dark themes: var(--ground), var(--card), var(--well), var(--ink), var(--muted), var(--line), var(--edge), var(--action), var(--on-action), var(--tint), var(--good), var(--good-well), var(--bad), var(--bad-well). In SVG, set them with style or css, not with attributes. Never tell things apart by color alone.
- Buttons and inputs already have the style of the app. Controls are real button, input or select elements with a clear name, usable with the keyboard, 44 px high.
- Give data-part="its name" to each important element: the learner touches it to ask for more about it.
- Respect @media (prefers-reduced-motion: reduce). Announce the current step in an element with aria-live="polite".
- Labels inside an SVG never overlap, even at 320 px: few words, on several lines or levels, or put the text in HTML under the drawing.
- No source marks such as [sp800-34].
- Facts come from the lesson and the schema given. Invent no figure. Plain English, short labels.
- Under 14,000 characters in all.`;

export interface Order { diagram: Diagram; lesson: Lesson | undefined; detail: Detail; /** The version to start from. */ from?: Play | undefined; /** What the learner wants changed. */ wish?: string }
/** Writes an illustration, tries it, and has it repaired once. `tryOut` gives what went wrong, or nothing. */
export async function illustrate(send: Send, desk: Desk, order: Order, tryOut: (p: Play) => Promise<string>, live: Live = {}): Promise<Play> {
  const { diagram, lesson, detail, from, wish } = order;
  const code = (p: Play) => JSON.stringify({ title: p.title, say: p.say, html: p.html, css: p.css, js: p.js });
  const request = `${RULES}\n\nLevel of detail. ${LEVEL[detail]}\n\nThe schema to bring to life, already checked: ${inWords(diagram)}${lesson ? `\n\nThe lesson and what the learner did in it:\n${JSON.stringify(lessonFor(desk, lesson))}` : ''}${from ? `\n\nThe version on the learner's screen. Keep its idea and its look, so that they find their way:\n${code(from)}` : ''}${wish ? `\n\nWhat the learner asks to change, between the marks:\n<<<\n${wish.slice(0, 400)}\n>>>` : ''}`;
  let repair = '';
  for (let attempt = 0; ; attempt++) {
    const play = await structured(send, live, shape({ title: TEXT, say: TEXT, html: TEXT, css: TEXT, js: TEXT }),
      `${VOICE}\n\nAnswer with one JSON object and nothing around it: {"title": under 60 characters, "say": one or two sentences on what to do and to notice, "html": string, "css": string, "js": string}. The rules on formatting above are for "say" only.`,
      `${request}${repair}`, readPlay);
    live.step?.({ phase: 'trying' });
    const problem = flaw(play) || await tryOut(play);
    if (live.signal?.aborted) throw new Trouble('STOPPED');
    if (!problem) return play;
    if (attempt) throw new Trouble('BROKEN', problem);
    repair = `\n\nYour first version failed when it was tried on a screen 340 px wide: ${problem}\nCorrect it and give the whole object again. The version that failed:\n${code(play)}`;
  }
}
