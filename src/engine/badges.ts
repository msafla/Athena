import { isCall, type Library } from './content.ts';
import { DAY, dayOf, type Fact, isExam, isWork, levelOf, TARGET } from './progress.ts';

/**
 * Badges reward what is known, never the number of clicks: no points, no ranking. All are computed from the facts,
 * so past work counts, two devices agree, and one that was earned stays earned when a level goes down later.
 */
export interface Badge {
  id: string; name: string; /** What it takes, in one sentence. */ how: string;
  have: number; of: number; /** When it was earned. */ at?: number;
  /** For the seal of a domain: 0 to 3, bronze, silver, gold. */ tier?: number; domain?: number;
  /** Its way is hidden until it is earned. */ secret?: boolean;
}
export const TIERS = ['', 'Bronze', 'Silver', 'Gold'] as const;
const WEEK = 7 * DAY;
/** Three weeks are a try, four begin a habit. A week counts from three days of work. */
const [WEEKS, DAYS_A_WEEK] = [4, 3];
const LONG = 15 * DAY;

/** The moment when a count reaches its goal, or nothing. */
const reach = (times: number[], of: number) => { const at = times.sort((a, b) => a - b)[of - 1]; return { have: Math.min(times.length, of), of, ...(at === undefined ? {} : { at }) }; };

function seals(work: Fact[], lib: Library): Badge[] {
  const byLesson = new Map<string, Fact[]>();
  for (const f of work) if (f.lesson) byLesson.set(f.lesson, [...(byLesson.get(f.lesson) ?? []), f]);
  /** For each lesson, when it was first finished, first at level 3, first at the target. */
  const first = new Map<string, number[]>();
  for (const [id, own] of byLesson) {
    const at = [Infinity, Infinity, Infinity];
    own.forEach((f, i) => {
      if (f.k === 'done') at[0] = Math.min(at[0]!, f.t);
      if (at[2] !== Infinity || (f.k !== 'answer' && f.k !== 'teach' && f.k !== 'done')) return;
      const level = levelOf(own.slice(0, i + 1), lib);
      if (level >= 3) at[1] = Math.min(at[1]!, f.t);
      if (level >= TARGET) at[2] = f.t;
    });
    first.set(id, at);
  }
  return [1, 2, 3, 4, 5, 6, 7, 8].flatMap((domain): Badge[] => {
    const own = lib.lessons.filter((l) => l.domain === domain);
    if (!own.length) return [];
    // Gold holds silver, and silver holds bronze: a lesson known by its tests still has to be finished.
    const steps = [0, 1, 2].map((n) => own.map((l) => Math.max(...(first.get(l.id) ?? [Infinity, Infinity, Infinity]).slice(0, n + 1))));
    const tier = steps.findIndex((times) => times.some((t) => t === Infinity));
    const won = tier < 0 ? 3 : tier;
    const next = steps[Math.min(won, 2)]!;
    return [{
      id: `seal-${domain}`, domain, tier: won, name: `Domain ${domain}`,
      how: won === 0 ? 'Bronze: finish every lesson.' : won === 1 ? 'Silver: every lesson at level 3.' : won === 2 ? `Gold: every lesson at level ${TARGET}.` : 'Every lesson is ready for the exam.',
      have: next.filter((t) => t !== Infinity).length, of: own.length, ...(won ? { at: Math.max(...steps[won - 1]!) } : {}),
    }];
  });
}

/** The end of the fourth week in a row with enough days of work. */
function habit(work: Fact[]): { have: number; of: number; at?: number } {
  const days = new Map<string, number>();
  for (const f of work) if (!days.has(dayOf(f.t))) days.set(dayOf(f.t), f.t);
  // Noon of the day, counted from a Monday, so that a clock change never moves a day.
  const weeks = new Map<number, number[]>();
  for (const [day, t] of days) { const w = Math.floor((Date.parse(`${day}T12:00Z`) - 4 * DAY) / WEEK); weeks.set(w, [...(weeks.get(w) ?? []), t]); }
  const good = [...weeks].filter(([, t]) => t.length >= DAYS_A_WEEK).sort((a, b) => a[0] - b[0]);
  let [run, best, before] = [0, 0, NaN];
  for (const [week, times] of good) {
    run = week === before + 1 ? run + 1 : 1; before = week; best = Math.max(best, run);
    if (run === WEEKS) return { have: WEEKS, of: WEEKS, at: times.sort((a, b) => a - b)[DAYS_A_WEEK - 1]! };
  }
  return { have: best, of: WEEKS };
}

export function badges(facts: Fact[], lib: Library): Badge[] {
  const work = facts.filter(isWork).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  const [finished, taught, calls, kept, back, old, stubborn] = [new Map<string, number>(), new Map<string, number>(), new Map<string, number>(), new Map<string, number>(), new Map<string, number>(), [] as number[], [] as number[]];
  const once = (m: Map<string, number>, id: string, t: number) => { if (!m.has(id)) m.set(id, t); };
  const seen = new Map<string, { last: number; missedOn: string; misses: number }>();
  let [run, best, clean] = [0, 0, undefined as number | undefined];
  for (const f of work) {
    if (f.k === 'done' && f.lesson && lib.lesson.has(f.lesson)) once(finished, f.lesson, f.t);
    if (f.k === 'teach' && f.ok && f.lesson) once(taught, f.lesson, f.t);
    const item = f.k === 'answer' && f.item ? lib.item.get(f.item) : undefined;
    if (!item || !isExam(item) || f.ok === undefined) continue;
    const before = seen.get(item.id);
    if (f.ok) {
      if (isCall(item)) once(calls, item.id, f.t);
      if (before && f.t - before.last >= LONG) once(kept, item.id, f.t);
      if (before && f.t - before.last >= 4 * LONG) old.push(f.t);
      if (before?.missedOn && before.missedOn !== dayOf(f.t)) { once(back, item.id, f.t); if (before.misses >= 3) stubborn.push(f.t); }
      best = Math.max(best, ++run);
      if (run === 20) clean ??= f.t;
    } else run = 0;
    // Found again on another day, a miss is settled; the same day, it is still to be proven.
    const settled = f.ok && before?.missedOn !== dayOf(f.t);
    seen.set(item.id, { last: f.t, missedOn: f.ok ? (settled ? '' : before?.missedOn ?? '') : dayOf(f.t), misses: f.ok ? (settled ? 0 : before?.misses ?? 0) : (before?.misses ?? 0) + 1 });
  }
  const exams = work.filter((f) => f.k === 'exam' && f.exam?.kind === 'cat');
  const of = (m: Map<string, number>, n: number) => reach([...m.values()], n);
  return [
    ...seals(work, lib),
    { id: 'first', name: 'First step', how: 'Finish a first lesson.', ...of(finished, 1) },
    { id: 'shield', name: 'Full shield', how: `Finish the ${lib.lessons.length} lessons.`, ...of(finished, Math.max(1, lib.lessons.length)) },
    { id: 'memory', name: 'Long memory', how: 'Get 50 questions right, 15 days or more after you last saw them.', ...of(kept, 50) },
    { id: 'comeback', name: 'Comeback', how: 'Get 25 questions right on another day, after a miss.', ...of(back, 25) },
    { id: 'manager', name: 'Manager', how: "Get 30 of the manager's calls right.", ...of(calls, 30) },
    { id: 'teacher', name: 'Teacher', how: 'Teach 10 lessons back.', ...of(taught, 10) },
    { id: 'habit', name: 'Steady hand', how: `Work ${DAYS_A_WEEK} days a week, ${WEEKS} weeks in a row.`, ...habit(work) },
    { id: 'exam', name: 'Dress rehearsal', how: 'Finish a full mock exam.', ...reach(exams.map((f) => f.t), 1) },
    { id: 'above', name: 'Above the line', how: 'Finish a mock exam above the simulated passing line.', ...reach(exams.filter((f) => f.exam!.above).map((f) => f.t), 1) },
    { id: 'clean', secret: true, name: 'Clean run', how: '20 test answers right in a row.', have: Math.min(best, 20), of: 20, ...(clean === undefined ? {} : { at: clean }) },
    { id: 'stubborn', secret: true, name: 'Stubborn', how: 'A question missed three times, right on another day.', ...reach(stubborn, 1) },
    { id: 'friend', secret: true, name: 'Old friend', how: 'A question right after two months without seeing it.', ...reach(old, 1) },
  ];
}
/** Names a badge as earned. Each metal of a seal is one. */
export const earned = (all: Badge[]): string[] => all.flatMap((b) => (b.tier === undefined ? (b.at === undefined ? [] : [b.id]) : Array.from({ length: b.tier }, (_, i) => `${b.id}-${i + 1}`)));
