/** The weekly review: figures counted here, words and plan from the model, and what was done of the plan. */
import { type DayWork, type Made, readMade, readPlan } from './made.ts';
import { type Desk, portrait, trapsMet } from './learner.ts';
import type { Live, Send } from './mistral.ts';
import { listOf, shape, structured, TEXT, VOICE } from './ask.ts';
import { CALLS, callsToday, DAY, dayOf, type Fact, isWork } from './progress.ts';
import type { Library } from './content.ts';
import { TRAPS } from './method.ts';

const noon = (day: string) => new Date(`${day}T12:00`).getTime();
/** The day of a plan, in the calendar. Day 1 is the day after it was made. */
export const dateOf = (made: number, day: number): string => { const d = new Date(noon(dayOf(made))); d.setDate(d.getDate() + day); return dayOf(d.getTime()); };
export interface Planned extends DayWork { date: string; done: boolean }
export interface Plan { id: string; t: number; title: string; days: Planned[] }
const ENOUGH = 10;
function wasDone(d: DayWork, date: string, id: string, facts: Fact[], lib: Library): boolean {
  if (facts.some((f) => f.k === 'tick' && f.item === `${id}/${d.day}`)) return true;
  if (d.do === 'lesson') return facts.some((f) => isWork(f) && f.lesson === d.lesson && (f.k === 'done' || f.k === 'teach' || f.k === 'answer') && dayOf(f.t) >= date);
  const that = facts.filter((f) => dayOf(f.t) === date);
  if (d.do === 'calls') return callsToday(facts, lib, noon(date)) >= CALLS;
  if (d.do === 'cards') return that.filter((f) => f.k === 'card').length >= ENOUGH;
  if (d.do === 'crisis') return that.some((f) => f.made?.what === 'crisis');
  return (d.do === 'review' || d.do === 'test') && that.filter((f) => f.k === 'answer').length >= ENOUGH;
}
/** The latest plan, from a weekly review or an exam debrief. */
export function planOf(facts: Fact[], lib: Library): Plan | undefined {
  const gone = new Set(facts.filter((f) => f.k === 'drop').map((f) => f.item));
  const last = facts.reduce<Fact | undefined>((a, f) => (f.k === 'made' && f.made?.plan && !gone.has(f.id) && (!a || f.t >= a.t) ? f : a), undefined);
  return last && { id: last.id, t: last.t, title: last.made!.title, days: last.made!.plan!.map((d) => { const date = dateOf(last.t, d.day); return { ...d, date, done: wasDone(d, date, last.id, facts, lib) }; }) };
}

export interface Week { days: number; answered: number; right: number; before: { answered: number; right: number }; domains: { domain: number; asked: number; right: number }[]; lessonsFinished: string[] }
const between = (facts: Fact[], from: number, to: number) => facts.filter((f) => isWork(f) && f.t > from && f.t <= to);
export function weekOf(facts: Fact[], lib: Library, now: number): Week {
  const own = between(facts, now - 7 * DAY, now);
  const tests = own.filter((f) => f.k === 'answer' && f.ok !== undefined && f.lesson && lib.lesson.has(f.lesson));
  const old = between(facts, now - 14 * DAY, now - 7 * DAY).filter((f) => f.k === 'answer' && f.ok !== undefined);
  const domains = [1, 2, 3, 4, 5, 6, 7, 8].map((domain) => { const d = tests.filter((f) => lib.lesson.get(f.lesson!)!.domain === domain); return { domain, asked: d.length, right: d.filter((f) => f.ok).length }; }).filter((d) => d.asked);
  return { days: new Set(own.map((f) => dayOf(f.t))).size, answered: tests.length, right: tests.filter((f) => f.ok).length, before: { answered: old.length, right: old.filter((f) => f.ok).length }, domains, lessonsFinished: [...new Set(own.filter((f) => f.k === 'done' && f.lesson).map((f) => f.lesson!))] };
}
/** Every seven days, and only when there is enough to say something true. */
export function weekReady(facts: Fact[], lib: Library, now: number): boolean {
  const last = Math.max(0, ...facts.filter((f) => f.made?.what === 'week').map((f) => f.t));
  if (now - last < 7 * DAY - DAY / 4) return false;
  const w = weekOf(facts, lib, now);
  return w.days >= 3 && w.answered >= 20;
}
/** The same words for the learner and for the model. */
export const weekInFigures = (w: Week): string => `${w.answered} test questions on ${w.days} days, ${Math.round((w.right / w.answered) * 100)}% right${w.before.answered >= 10 ? ` (${Math.round((w.before.right / w.before.answered) * 100)}% the week before)` : ''}. ${w.lessonsFinished.length} ${w.lessonsFinished.length === 1 ? 'lesson' : 'lessons'} finished.`;

export const PLAN_FORM = listOf(shape({ day: { type: 'integer' }, do: { type: 'string', enum: ['lesson', 'review', 'calls', 'test', 'cards', 'podcast', 'crisis', 'rest'] }, work: TEXT, lesson: TEXT }));
export const PLAN_RULES = 'seven entries. "day": a number from 1 to 7, never a date; 1 is tomorrow. "do": what the app offers: "lesson" (redo or learn the lesson named), "review" (the questions due), "calls" (manager\'s calls), "test" (a short test), "cards", "podcast", "crisis" (a crisis to manage), "rest". "work": under 30 words, 15 to 40 minutes, addressed to the learner. "lesson": one identifier from the list, or an empty string; required when "do" is "lesson". One day of rest or podcast. What weighs most comes first and returns later in the week.';
/** A plan whose lessons all exist. */
export const checkedPlan = (value: unknown, lib: Library): DayWork[] => readPlan(readPlan(value).map(({ lesson, ...d }) => ({ ...d, ...(lesson && lib.lesson.has(lesson) ? { lesson } : {}) })));

export const review = (send: Send, desk: Desk, live: Live = {}): Promise<Made> => {
  const w = weekOf(desk.facts, desk.lib, desk.now);
  const old = planOf(desk.facts, desk.lib);
  return structured(send, live, shape({ title: TEXT, better: TEXT, stuck: TEXT, trap: TEXT, week: PLAN_FORM }),
    `${VOICE}\n\nAnswer with one JSON object and nothing around it: {"title": under 60 characters, "better": string, "stuck": string, "trap": string, "week": [{"day", "do", "work", "lesson"}]}.`,
    `Write the learner's weekly review. The screen shows the figures: write none yourself.\n\n"better": 20 to 45 words, what progresses, with an example from their answers. "stuck": 20 to 45 words, the confusion or habit that holds them back most, with an example. "trap": 15 to 35 words, the trap that caught them most this week and the question to ask oneself against it. If none stands out, the reflex to train. "week": ${PLAN_RULES} Fit it to the number of days they really work and to the date of their exam.${old ? ' Say in "better" what they did of the plan of last week, without reproach for the rest.' : ''}\n\nThis week, counted by the app: ${weekInFigures(w)} By domain: ${JSON.stringify(w.domains)}. Traps met lately: ${JSON.stringify(trapsMet(desk.facts, desk.lib).map((t) => ({ trap: TRAPS[t.kind].name, times: t.times })))}${old ? `\n\nThe plan of last week: ${JSON.stringify(old.days.map((d) => ({ work: d.work, done: d.done })))}` : ''}\n\nLessons: ${JSON.stringify(desk.lib.lessons.map((l) => `${l.id} ${l.title}`))}\n\nState: ${JSON.stringify(portrait(desk))}`,
    (v) => {
      const r = v as Record<'title' | 'better' | 'stuck' | 'trap' | 'week', unknown> | undefined;
      const say = (x: unknown) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 700) : '');
      const plan = checkedPlan(r?.week, desk.lib);
      if (!r || plan.length < 5 || !say(r.better) || !say(r.stuck) || !say(r.trap)) return undefined;
      return readMade({ what: 'week', title: r.title, plan, text: `${weekInFigures(w)}\n\n**What progresses.** ${say(r.better)}\n\n**What holds you back.** ${say(r.stuck)}\n\n**The trap of the week.** ${say(r.trap)}` });
    });
};
