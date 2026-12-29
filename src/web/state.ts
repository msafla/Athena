import { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { Said } from '../engine/ai.ts';
import { type Live, MODEL, onUsage, type Reason, type Send, type Step, Trouble } from '../engine/mistral.ts';
import { type Lesson, library, mark } from '../engine/content.ts';
import type { Exam } from '../engine/exam.ts';
import type { Desk } from '../engine/learner.ts';
import type { Made } from '../engine/made.ts';
import { parseMore, parseSources } from '../engine/more.ts';
import type { Outline } from '../engine/outline.ts';
import { type Crisis, readCrisis } from '../engine/crisis.ts';
import { type Later, NOTHING, readLater } from '../engine/later.ts';
import { dayOf, type Fact, type Progress } from '../engine/progress.ts';
import { EMPTY, merge, read, type Saved, type Settings } from '../engine/store.ts';
import { keepCopy, keptCopy, ON_PHONE } from './bridge.ts';
import sourceList from '../../content/sources.md?raw';

const inOrder = (files: Record<string, string>) => Object.keys(files).sort().map((k) => files[k]!);
export const lib = library(inOrder(import.meta.glob<string>('../../content/[1-8].md', { query: '?raw', import: 'default', eager: true })));
export const more = parseMore(inOrder(import.meta.glob<string>('../../content/more/[1-8].md', { query: '?raw', import: 'default', eager: true })).join('\n'));
export const sources = parseSources(sourceList);

const KEY = 'athena.progress';
const EXAM = 'athena.exam';
const TALK = 'athena.talk';
const none = (): Saved => ({ app: 'athena', version: 1, settings: EMPTY, facts: [] });
export function load(): Saved {
  // Version 1 kept its progress under the app's former name.
  const kept = localStorage.getItem(KEY) ?? localStorage.getItem('elencho.progress');
  if (!kept) return none();
  try { return read(kept); } catch {
    // Never write over what could not be read.
    localStorage.setItem(`${KEY}.unread.${Date.now()}`, kept);
    return none();
  }
}
/** Until the phone's copy has been read, it is not written: a page that lost its storage would erase it. */
let copying = false;
export function keep(saved: Saved): boolean {
  const text = JSON.stringify(saved);
  if (copying) keepCopy(text);
  try { localStorage.setItem(KEY, text); return true; } catch { return false; }
}
/** At the start, joins what the phone's own copy knows and the page does not. */
export async function recover(update: (how: (s: Saved) => Saved) => void): Promise<void> {
  if (!ON_PHONE) return;
  try {
    const kept = await keptCopy();
    const other = kept ? read(kept) : undefined;
    copying = true;
    update((s) => (other ? merge(s, other) : s));
  } catch { /* a copy that cannot be read is left as it is */ }
}
export function loadExam(): Exam | undefined {
  try {
    const e = JSON.parse(localStorage.getItem(EXAM) ?? 'null') as Exam | null;
    return e && Array.isArray(e.answers) && lib.item.has(e.current) ? e : undefined;
  } catch { return undefined; }
}
export const keepExam = (e: Exam | undefined): void => { try { if (e) localStorage.setItem(EXAM, JSON.stringify(e)); else localStorage.removeItem(EXAM); } catch { /* a full device: the exam goes on, but will not resume after closing */ } };
export function loadTalk(): Said[] {
  try { const t = JSON.parse(localStorage.getItem(TALK) ?? '[]') as Said[]; return Array.isArray(t) ? t.filter((m) => typeof m?.text === 'string') : []; } catch { return []; }
}
export const keepTalk = (t: Said[]): void => { try { localStorage.setItem(TALK, JSON.stringify(t.slice(-40))); } catch { /* the conversation is not worth an alert */ } };

/* What waits to be learned, on this device only. */
const LATER = 'athena.later';
export const loadLater = (): Later => { try { return readLater(JSON.parse(localStorage.getItem(LATER) ?? 'null')); } catch { return NOTHING; } };
export const keepLater = (l: Later): void => { try { if (l.job || l.queue) localStorage.setItem(LATER, JSON.stringify(l)); else localStorage.removeItem(LATER); } catch { /* the next conversation will do */ } };

const CRISIS = 'athena.crisis';
export function loadCrisis(): Crisis | undefined { try { return readCrisis(JSON.parse(localStorage.getItem(CRISIS) ?? 'null')); } catch { return undefined; } }
export const keepCrisis = (c: Crisis | undefined): void => { try { if (c) localStorage.setItem(CRISIS, JSON.stringify(c)); else localStorage.removeItem(CRISIS); } catch { /* it will not resume after closing */ } };

/* Tokens by day, on this device only. */
const USAGE = 'athena.usage';
type Days = Record<string, [sent: number, reused: number, written: number]>;
const usage = (): Days => { try { const u = JSON.parse(localStorage.getItem(USAGE) ?? '{}') as Days | null; return u && typeof u === 'object' ? u : {}; } catch { return {}; } };
onUsage((u) => {
  const days = usage();
  const today = dayOf(Date.now());
  const [a, b, c] = days[today] ?? [0, 0, 0];
  days[today] = [a + u.sent, b + u.reused, c + u.written];
  try { localStorage.setItem(USAGE, JSON.stringify(Object.fromEntries(Object.entries(days).sort().slice(-62)))); } catch { /* a counter is not worth an alert */ }
});
export function usageNow(): { name: string; sent: number; reused: number; written: number }[] {
  const today = dayOf(Date.now());
  const sum = (from: string) => Object.entries(usage()).filter(([d]) => d.startsWith(from)).reduce((n, [, u]) => ({ sent: n.sent + u[0], reused: n.reused + u[1], written: n.written + u[2] }), { sent: 0, reused: 0, written: 0 });
  return [{ name: 'Today', ...sum(today) }, { name: 'This month', ...sum(today.slice(0, 7)) }];
}
/* The last message the tutor has already learned from. */
const READ = 'athena.talk.read';
export function unreadTalk(): Said[] { const talk = loadTalk(); const last = localStorage.getItem(READ); return talk.slice(last ? talk.findLastIndex((m) => mark(m.text) === last) + 1 : 0); }
export const markTalkRead = (): void => { const last = loadTalk().at(-1); try { if (last) localStorage.setItem(READ, mark(last.text)); } catch { /* it will be read again */ } };

export type NewFact = Omit<Fact, 'id' | 't'>;
export interface App {
  saved: Saved; progress: Progress; outline: Outline; weights: number[]; now: number; desk: Desk;
  record: (fact: NewFact) => void; change: (s: Partial<Settings>) => void; join: (other: Saved) => number; erase: () => void; /** Starts the learning over, for one domain or all of them. */ startOver: (domain?: number) => void;
  go: (hash: string) => void; back: () => void; say: (text: string) => void;
  /** Whether the tutor can be called, and the way to call it. */ connected: boolean; send: Send; setConnected: (yes: boolean) => void;
  openTerm: (term: string) => void; /** Lets the tutor update what it remembers, in the background. */ learnFrom: (happened: string) => void; /** The same, from the messages of the conversation that it has not read yet. */ learnFromTalk: () => void; /** Brings a question to the tutor's screen. */ askTutor: (question: string, lesson?: string) => void;
}
export const AppContext = createContext<App | null>(null);
export const useApp = (): App => useContext(AppContext)!;
export const levelIn = (p: Progress, lesson: string): number => p.level.get(lesson) ?? 0;
export interface Kept { id: string; t: number; made: Made; lesson?: string }
/** What the tutor wrote, for one lesson or all, and the learner did not remove. Newest first. */
export function keptFor(facts: Fact[], lesson?: string): Kept[] {
  const gone = new Set(facts.filter((f) => f.k === 'drop').map((f) => f.item));
  return facts.filter((f) => f.k === 'made' && (!lesson || f.lesson === lesson) && f.made && !gone.has(f.id)).map((f) => ({ id: f.id, t: f.t, made: f.made!, ...(f.lesson ? { lesson: f.lesson } : {}) })).sort((a, b) => b.t - a.t);
}

export const REASONS: Record<Reason, string> = {
  KEY: 'Mistral refused the access. Connect again in Settings.', MODEL: `Mistral refused the model ${MODEL.name} for your account.`, QUOTA: 'Your Mistral usage limit is reached. Try again later.', NETWORK: 'No answer from Mistral. Check your connection.',
  FAILED: 'Mistral could not answer this time.', TIME: 'The tutor searched for too long. Ask a narrower question.', CUT: 'The answer was cut before its end, so it is not shown. Try again.', UNREADABLE: 'The answer came back damaged. Try again.',
  DOUBT: 'The tutor doubted all the questions it had written, so none is shown. Try again.', BROKEN: 'The illustration did not work, even after a repair. The simple schema stays.', STOPPED: '',
};
export interface Request { busy: string; trouble: string; step: Step; /** When it began. */ since: number; stop: () => void; start: <T>(name: string, work: (live: Live) => Promise<T>, then: (value: T) => void) => Promise<void> }
/** One request to the tutor at a time, with what to show meanwhile. What was asked is kept even if the screen is left. */
export function useRequest(): Request {
  const [busy, setBusy] = useState('');
  const [trouble, setTrouble] = useState('');
  const [step, setStep] = useState<Step>({ phase: 'thinking' });
  const [since, setSince] = useState(0);
  const running = useRef<AbortController | null>(null);
  const start = useCallback(async <T,>(name: string, work: (live: Live) => Promise<T>, then: (value: T) => void) => {
    if (running.current) return;
    const own = running.current = new AbortController();
    setBusy(name); setTrouble(''); setStep({ phase: 'thinking' }); setSince(Date.now());
    // Many pieces arrive in one second: the screen follows a few times only.
    let [shown, next]: [number, Step | undefined] = [0, undefined];
    const show = () => { if (next && running.current === own) setStep(next); next = undefined; shown = Date.now(); };
    const live: Live = { signal: own.signal, step: (s) => { const waiting = next !== undefined; next = s; if (Date.now() - shown > 120) show(); else if (!waiting) setTimeout(show, 130); } };
    try { const value = await work(live); if (!own.signal.aborted) then(value); } catch (error) {
      if (!own.signal.aborted) setTrouble(error instanceof Trouble ? `${REASONS[error.reason]}${error.detail && error.reason !== 'BROKEN' ? ` Mistral says: "${error.detail}"` : ''}` : REASONS.FAILED);
    }
    if (running.current === own) { running.current = null; setBusy(''); }
  }, []);
  const stop = useCallback(() => { running.current?.abort(); running.current = null; setBusy(''); }, []);
  return { busy, trouble, step, since, stop, start };
}

/** A fixed order for one display of a question, different the next time. */
export function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

/* The glossary is made of what the lessons already define: their cards and their key points. */
const plain = (s: string) => s.replaceAll('**', '');
export interface Entry { front: string; back: string; lesson: Lesson }
const cards: Entry[] = lib.lessons.flatMap((l) => l.cards.map((c) => ({ front: c.front, back: c.back, lesson: l })));
const holds = (text: string, term: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text);
const kept = new Map<string, { cards: Entry[]; lines: { text: string; lesson: Lesson }[] }>();
export function lookUp(term: string) {
  const name = term.toLowerCase();
  let found = kept.get(name);
  if (!found) {
    const inFront = cards.filter((c) => holds(c.front, term));
    const lines = lib.lessons.flatMap((l) => l.notes.filter((n) => holds(plain(n.text), term)).map((n) => ({ text: n.text, lesson: l })));
    kept.set(name, found = { cards: (inFront.length ? inFront : cards.filter((c) => holds(c.back, term))).slice(0, 4), lines: lines.slice(0, 5) });
  }
  return found;
}
/** Bold words that are terms, not mere emphasis. */
export const isTerm = (words: string): boolean => { const n = words.split(/\s+/).length; return n <= 4 && !/^(\d|(and|or|the|in|to|not|no|by|of|a) )/i.test(words) && (lookUp(words).cards.length > 0 || (n <= 3 && lookUp(words).lines.length > 1)); };
