import type { Memory } from './memory.ts';
import { isCall, type Item, type Lesson, type Library, testable } from './content.ts';
import type { Made } from './made.ts';

/** One thing the learner did. Everything shown in the app is computed from the list of these. */
export interface Fact {
  id: string; /** Time, in milliseconds. */ t: number;
  /**
   * step, answer: a question. card: self-graded. done: dialogue finished. teach: taught back. exam: a mock exam ended.
   * made: the tutor wrote something for the learner. drop: that thing, named by item, was removed.
   * note: the learner's own notes on a lesson; the latest one counts.
   * asked: a question of the tutor was answered. flag: the learner says that such a question is wrong. defend: why the other options fail, in the learner's words.
   * tick: a day of a plan, named by item, that the learner says is done.
   * memory: what the tutor keeps in mind; the latest one counts.
   * reset: the learner starts one domain over, named by item, or everything: 'all'.
   */
  k: 'step' | 'answer' | 'card' | 'done' | 'teach' | 'exam' | 'made' | 'drop' | 'note' | 'asked' | 'flag' | 'defend' | 'memory' | 'tick' | 'reset';
  lesson?: string; item?: string; ok?: boolean; exam?: ExamResult;
  /** The learner's own words. */ said?: string; /** The wrong option that was chosen. */ picked?: string; made?: Made; /** The learner's notes. */ text?: string; memory?: Memory;
  /** With the reset of one domain: the days already worked. They were lived, so the days in a row stay. */ days?: string[];
}
export const SAID = 700;
export const PICKED = 240;
export const NOTES = 8000;
/** Decisions to take each day, to keep the point of view of a manager. */
export const CALLS = 3;
/** Items in one review: more in a row tires without teaching. */
export const SESSION = 20;
const PROOFS: readonly string[] = ['step', 'answer', 'card', 'done', 'teach', 'exam'];
/** What the tutor wrote or asked and what the learner pasted prove nothing about what is known. */
export const isWork = (f: Fact): boolean => PROOFS.includes(f.k);
const TRIED: readonly string[] = [...PROOFS, 'asked', 'defend'];
/**
 * Takes out what a reset covers, and keeps the reset itself: joined with another device, it also clears the older answers there.
 * Notes, and what the tutor wrote, are not learning to be done again: they stay.
 */
export function forget(facts: Fact[]): Fact[] {
  const at = new Map<string, number>();
  for (const f of facts) if (f.k === 'reset' && f.item) at.set(f.item, Math.max(at.get(f.item) ?? 0, f.t));
  if (!at.size) return facts;
  const all = at.get('all') ?? 0;
  return facts.filter((f) => {
    if (f.k === 'reset') return f.t === at.get(f.item ?? '') && (f.item === 'all' || f.t > all);
    if (f.t <= all && (TRIED.includes(f.k) || f.k === 'memory' || f.k === 'tick')) return false;
    // An exam covers every domain: only a full reset removes it.
    return !(f.lesson && f.k !== 'exam' && TRIED.includes(f.k) && f.t <= (at.get(f.lesson.split('.')[0]!) ?? 0));
  });
}
export interface ExamResult { asked: number; right: number; minutes: number; above: boolean; kind: 'cat' | 'fixed'; domains: [asked: number, right: number][] }

export const DAY = 86_400_000;
/** Later than this after a lesson, a right answer counts as recall, not as an echo of the explanation. */
const FRESH = 10 * 3_600_000;
export const TARGET = 4;
export const LEVELS = ['Unaware', 'Heard of it', 'Can follow', 'With help', 'Independent', 'Can teach it'] as const;

interface Proof { t: number; recall: boolean; hard: boolean }
function earned(started: boolean, done: boolean, taught: boolean, proofs: Map<string, Proof>): number {
  const all = [...proofs.values()];
  const recalls = all.filter((p) => p.recall).length;
  if (all.length >= 4 && recalls >= 2 && taught && all.some((p) => p.hard)) return 5;
  if (all.length >= 3 && recalls >= 1) return 4;
  if (all.length >= 2) return 3;
  if (done || all.length === 1) return 2;
  return started ? 1 : 0;
}

/**
 * The level of one lesson, from its facts in order of time. The rules are those of the Socratic tutor skill:
 * two independent checks at least, one of them unprompted, and a failed review lowers the level.
 */
export function levelOf(facts: Fact[], lib: Library): number {
  let [started, done, taught, lastDone] = [false, false, false, -Infinity];
  const proofs = new Map<string, Proof>();
  for (const f of facts) {
    if (f.k === 'exam') continue;
    started = true;
    if (f.k === 'done') { done = true; lastDone = f.t; }
    else if (f.k === 'teach') taught = f.ok === true;
    else if (f.k === 'answer' && f.item) {
      const item = lib.item.get(f.item);
      // A dialogue question seen again tells about scheduling. Only test questions prove a level.
      if (!item || item.type === 'step' || item.type === 'card') continue;
      if (f.ok) {
        const before = proofs.get(f.item);
        proofs.set(f.item, { t: f.t, recall: (before?.recall ?? false) || f.t - lastDone > FRESH, hard: item.level === 3 });
      } else {
        const level = earned(started, done, taught, proofs);
        proofs.delete(f.item);
        const latest = [...proofs.entries()].sort((a, b) => b[1].t - a[1].t);
        while (level >= 3 && latest.length && earned(started, done, taught, proofs) >= level) proofs.delete(latest.shift()![0]);
      }
    }
  }
  return earned(started, done, taught, proofs);
}

/**
 * Days before an item comes back, by number of successes in a row. For an exam some months away, research puts the best
 * pause at 5 to 20% of the delay: shorter ones only fill the day with what is still known.
 */
export const WAIT = [2, 6, 15, 35, 80];
const STEP = 2 * DAY;
export interface Schedule { due: number; streak: number; seen: number; missed: number; last: number }

export interface Progress {
  level: Map<string, number>; schedule: Map<string, Schedule>; doneAt: Map<string, number>;
  exams: { t: number; result: ExamResult }[]; days: Set<string>; accuracy: Map<number, [asked: number, right: number]>;
}
export const dayOf = (t: number): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** What would come back after the exam comes back once in the last two weeks instead, spread out, and never on the last day. */
const [LAST_REVIEW, SPREAD] = [2, 12];
const spot = (id: string) => { let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n % SPREAD; };
export function dueAfter(t: number, days: number, exam: number, id: string): number {
  const due = t + days * DAY;
  if (t >= exam || due <= exam - LAST_REVIEW * DAY) return due;
  const last = exam - (LAST_REVIEW + spot(id)) * DAY;
  // Seen in those last days already: it will hold until the exam.
  return last > t + WAIT[0]! * DAY ? last : due;
}
export function compute(facts: Fact[], lib: Library, examDay = ''): Progress {
  const exam = examDay ? new Date(`${examDay}T08:00`).getTime() : Infinity;
  const sorted = facts.filter(isWork).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  const byLesson = new Map<string, Fact[]>();
  const p: Progress = { level: new Map(), schedule: new Map(), doneAt: new Map(), exams: [], days: new Set(), accuracy: new Map() };
  for (const f of facts) for (const day of f.days ?? []) p.days.add(day);
  for (const f of sorted) {
    p.days.add(dayOf(f.t));
    if (f.k === 'exam' && f.exam) p.exams.push({ t: f.t, result: f.exam });
    if (!f.lesson) continue;
    let own = byLesson.get(f.lesson);
    if (!own) byLesson.set(f.lesson, own = []);
    own.push(f);
    if (f.k === 'done' && !p.doneAt.has(f.lesson)) p.doneAt.set(f.lesson, f.t);
    const item = f.item ? lib.item.get(f.item) : undefined;
    if (!item || f.ok === undefined) continue;
    const old = p.schedule.get(item.id);
    // A dialogue question answered without help needs no review of its own.
    if (item.type === 'step' && f.ok && !old) continue;
    const streak = f.ok ? (old?.streak ?? 0) + 1 : 0;
    // Answering again before the due date repeats, it does not prove longer memory.
    const early = f.ok && old !== undefined && f.t < old.due && old.streak > 0;
    p.schedule.set(item.id, {
      streak: early ? old.streak : streak, last: f.t, seen: (old?.seen ?? 0) + 1, missed: (old?.missed ?? 0) + (f.ok ? 0 : 1),
      due: early ? old.due : f.ok ? dueAfter(f.t, WAIT[Math.min(streak - 1, WAIT.length - 1)]!, exam, item.id) : f.t + FRESH,
    });
    if (f.k === 'answer' && item.type !== 'step') {
      const d = lib.lesson.get(f.lesson)?.domain ?? 0;
      const [asked, right] = p.accuracy.get(d) ?? [0, 0];
      p.accuracy.set(d, [asked + 1, right + (f.ok ? 1 : 0)]);
    }
  }
  for (const [id, own] of byLesson) if (lib.lesson.has(id)) p.level.set(id, levelOf(own, lib));
  return p;
}

/** The formats of the exam. Dialogue questions stay in their lesson, and cards in their own drill. */
export const isExam = (item: Item): boolean => item.type !== 'card' && item.type !== 'step';

/**
 * Questions to review now, the most useful first: the learner rarely has time for all of them. What counts is how late an item is
 * for its own rhythm, then whether its lesson is still below the target. Lessons are mixed on purpose.
 */
export function dueItems(p: Progress, lib: Library, now: number, max = Infinity): Item[] {
  const due: { item: Item; need: number }[] = [];
  const push = (item: Item, last: number, planned: number) => {
    const late = (now - last) / Math.max(planned - last, DAY / 4);
    due.push({ item, need: late * ((p.level.get(item.lesson) ?? 0) < TARGET ? 1.5 : 1) });
  };
  for (const [id, s] of p.schedule) {
    const item = lib.item.get(id);
    if (item && isExam(item) && s.due <= now) push(item, s.last, s.due);
  }
  for (const [id, t] of p.doneAt) {
    // The test questions of a finished lesson arrive one by one, two days apart: each is a new occasion to recall it.
    const lesson = lib.lesson.get(id);
    (lesson ? testable(lesson) : []).forEach((q, i) => { if (!p.schedule.has(q.id) && now - t > FRESH + i * STEP) push(q, t, t + DAY + i * STEP); });
  }
  return interleave(due.sort((a, b) => b.need - a.need).slice(0, max).map((d) => d.item));
}

/** Avoids two items of the same lesson in a row whenever another one is available. */
export function interleave(items: Item[]): Item[] {
  const left = [...items];
  const out: Item[] = [];
  while (left.length) {
    const next = left.findIndex((i) => i.lesson !== out.at(-1)?.lesson);
    out.push(...left.splice(Math.max(next, 0), 1));
  }
  return out;
}

export function domainLevel(p: Progress, lib: Library, domain: number): number {
  const own = lib.lessons.filter((l) => l.domain === domain);
  return own.reduce((sum, l) => sum + (p.level.get(l.id) ?? 0), 0) / own.length;
}
/** Share of full mastery, weighted like the exam. */
export const overall = (p: Progress, lib: Library, weights: number[]): number =>
  weights.reduce((sum, w, i) => sum + (w * domainLevel(p, lib, i + 1)) / 5, 0) / weights.reduce((a, b) => a + b, 0);

/** The lesson to do next: the domain in progress first, then the weakest one. */
export function nextLesson(p: Progress, lib: Library): Lesson | undefined {
  const open = lib.lessons.filter((l) => !p.doneAt.has(l.id));
  if (!open.length) return lib.lessons.filter((l) => (p.level.get(l.id) ?? 0) < TARGET).sort((a, b) => (p.level.get(a.id) ?? 0) - (p.level.get(b.id) ?? 0))[0];
  const last = [...p.doneAt.entries()].sort((a, b) => b[1] - a[1])[0];
  const current = last && lib.lesson.get(last[0])?.domain;
  const same = open.filter((l) => l.domain === current);
  if (same.length) return same[0];
  const share = (d: number) => { const [asked, right] = p.accuracy.get(d) ?? [0, 0]; return asked ? right / asked : 0; };
  return [...open].sort((a, b) => share(a.domain) - share(b.domain) || a.domain - b.domain)[0];
}

/** Days kept free of new lessons before the exam, for mock exams and review. */
const RESERVE = 14;
export interface Pace { daysLeft: number; lessonsLeft: number; perDay: number; late: boolean }
export function pace(p: Progress, lib: Library, examDay: string, now: number): Pace | undefined {
  if (!examDay) return undefined;
  const daysLeft = Math.round((new Date(`${examDay}T12:00`).getTime() - new Date(`${dayOf(now)}T12:00`).getTime()) / DAY);
  if (daysLeft < 0) return undefined;
  const lessonsLeft = lib.lessons.filter((l) => !p.doneAt.has(l.id)).length;
  const useful = Math.max(1, daysLeft > RESERVE * 2 ? daysLeft - RESERVE : Math.ceil(daysLeft * 0.6));
  const perDay = Math.ceil(lessonsLeft / useful);
  return { daysLeft, lessonsLeft, perDay, late: perDay > 6 };
}
/** Different manager's calls answered today, wherever they were asked. */
export const callsToday = (facts: Fact[], lib: Library, now: number): number =>
  new Set(facts.filter((f) => f.k === 'answer' && f.item && dayOf(f.t) === dayOf(now)).map((f) => lib.item.get(f.item!)).filter((i) => i !== undefined && isCall(i))).size;
export function streak(days: Set<string>, now: number): number {
  let [n, forgiven] = [0, Infinity];
  // Noon, so that a clock change never skips a day.
  const at = new Date(now); at.setHours(12, 0, 0, 0);
  const worked = () => days.has(dayOf(at.getTime()));
  // Today is not over: it is never missed.
  if (!worked()) at.setDate(at.getDate() - 1);
  for (let back = 1; ; back++) {
    if (worked()) n++;
    else {
      // One missed day a week is forgiven: a broken streak discourages more than it teaches. Two in a row end it.
      if (forgiven + 7 > back && forgiven !== Infinity) return n;
      forgiven = back;
      at.setDate(at.getDate() - 1);
      if (!worked()) return n;
      n++; back++;
    }
    at.setDate(at.getDate() - 1);
  }
}
/** Nothing yesterday and nothing yet today: the streak lives on the forgiven day. */
export function pausedYesterday(days: Set<string>, now: number): boolean {
  const at = new Date(now); at.setHours(12, 0, 0, 0);
  const today = dayOf(at.getTime()); at.setDate(at.getDate() - 1);
  return !days.has(today) && !days.has(dayOf(at.getTime()));
}
