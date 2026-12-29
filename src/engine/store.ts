import type { Exam } from './exam.ts';
import { readMade } from './made.ts';
import { readMemory } from './memory.ts';
import { type ExamResult, type Fact, NOTES, PICKED, SAID } from './progress.ts';

export interface Settings { examDay: string; theme: 'auto' | 'light' | 'dark'; /** When the exam date was last set, so that the latest choice wins. */ examDaySetAt: number; /** When and where the learner decided to study. */ plan: string }
export interface Saved { app: 'athena'; version: 1; settings: Settings; facts: Fact[] }
export const EMPTY: Settings = { examDay: '', theme: 'auto', examDaySetAt: 0, plan: '' };

const KINDS: readonly unknown[] = ['step', 'answer', 'card', 'done', 'teach', 'exam', 'made', 'drop', 'note', 'asked', 'flag', 'defend', 'memory', 'tick', 'reset'];
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const text = (v: unknown, max = 60) => (typeof v === 'string' && v && v.length <= max ? v : undefined);
function readExam(v: unknown): ExamResult | undefined {
  const e = v as ExamResult | null;
  if (!e || typeof e !== 'object' || !isCount(e.asked) || !isCount(e.right) || !isCount(e.minutes) || !Array.isArray(e.domains) || e.domains.length !== 8) return undefined;
  if (!e.domains.every((d) => Array.isArray(d) && d.length === 2 && d.every(isCount))) return undefined;
  return { asked: e.asked, right: e.right, minutes: e.minutes, above: e.above === true, kind: e.kind === 'cat' ? 'cat' : 'fixed', domains: e.domains.map(([a, b]) => [a, b]) };
}
/** Keeps only what is understood: the file comes from outside. */
function readFact(v: unknown): Fact | undefined {
  const f = v as Fact | null;
  if (!f || typeof f !== 'object' || !text(f.id) || !isCount(f.t) || f.t > 8.64e15 || !KINDS.includes(f.k)) return undefined;
  const exam = f.k === 'exam' ? readExam(f.exam) : undefined;
  if (f.k === 'exam' && !exam) return undefined;
  const made = f.k === 'made' ? readMade(f.made) : undefined;
  if (f.k === 'made' && !made) return undefined;
  const notes = f.k === 'note' ? (typeof f.text === 'string' ? f.text.slice(0, NOTES) : undefined) : undefined;
  if (f.k === 'note' && notes === undefined) return undefined;
  const memory = f.k === 'memory' ? readMemory(f.memory) : undefined;
  if (f.k === 'memory' && !memory) return undefined;
  const days = f.k === 'reset' && Array.isArray(f.days) ? f.days.filter((d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)).slice(0, 4000) : [];
  const [lesson, item, said, picked] = [text(f.lesson), text(f.item), text(f.said, SAID), text(f.picked, PICKED)];
  return { id: f.id, t: f.t, k: f.k, ...(lesson ? { lesson } : {}), ...(item ? { item } : {}), ...(typeof f.ok === 'boolean' ? { ok: f.ok } : {}), ...(exam ? { exam } : {}),
    ...(said ? { said } : {}), ...(picked ? { picked } : {}), ...(made ? { made } : {}), ...(notes !== undefined ? { text: notes } : {}), ...(memory ? { memory } : {}), ...(days.length ? { days } : {}) };
}
/** The app was called Elencho until version 1. */
const NAMES = ['athena', 'elencho'];
export function read(json: string): Saved {
  interface Raw { app?: string; version?: number; settings?: unknown; facts?: unknown }
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { /* reported below */ }
  const v = raw as Raw | null | undefined;
  if (!v || typeof v !== 'object' || !NAMES.includes(v.app ?? '') || !Array.isArray(v.facts)) throw new Error('This is not an Athena progress file.');
  if (v.version !== 1) throw new Error('This file comes from a newer version of Athena. Update the app first.');
  const s = (v.settings ?? {}) as Partial<Settings>;
  return {
    app: 'athena', version: 1, facts: v.facts.map(readFact).filter((f) => f !== undefined),
    settings: {
      examDay: typeof s.examDay === 'string' && /^\d{4}-\d\d-\d\d$/.test(s.examDay) ? s.examDay : '',
      theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'auto', examDaySetAt: isCount(s.examDaySetAt) ? s.examDaySetAt : 0,
      plan: text(s.plan, 160) ?? '',
    },
  };
}
/** Joins the progress of two devices. Nothing is lost, and doing it twice changes nothing. */
export function merge(mine: Saved, other: Saved): Saved {
  const facts = new Map([...mine.facts, ...other.facts].map((f) => [f.id, f]));
  const later = other.settings.examDaySetAt > mine.settings.examDaySetAt ? other.settings : mine.settings;
  return { ...mine, settings: { ...mine.settings, examDay: later.examDay, examDaySetAt: later.examDaySetAt, plan: mine.settings.plan || other.settings.plan }, facts: [...facts.values()].sort((a, b) => a.t - b.t) };
}
export type SavedExam = Exam;
