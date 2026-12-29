import { type Lesson, type Library, mark, type TrapKind } from './content.ts';
import type { Asked } from './made.ts';
import type { Memory } from './memory.ts';
import { TRAPS } from './method.ts';
import { inWords } from './diagram.ts';
import type { More, Source } from './more.ts';
import type { Outline } from './outline.ts';
import { DAY, dayOf, domainLevel, dueItems, type Fact, LEVELS, nextLesson, overall, pace, PICKED, type Progress, streak } from './progress.ts';
import type { Settings } from './store.ts';

/** Everything the tutor may look at. */
export interface Desk { lib: Library; more: Map<string, More>; sources: Map<string, Source>; facts: Fact[]; progress: Progress; settings: Settings; outline: Outline; now: number }

const plain = (s: string) => s.replaceAll('**', '');
const questionOf = (desk: Desk, id: string) => { const i = desk.lib.item.get(id); return i ? plain(i.type === 'card' ? i.front : i.text) : ''; };
const answerOf = (desk: Desk, id: string) => {
  const i = desk.lib.item.get(id);
  if (!i) return '';
  if (i.type === 'card') return i.back;
  if (i.type === 'order') return i.items.join(', then ');
  if (i.type === 'match') return i.pairs.map(([a, b]) => `${a}: ${b}`).join('; ');
  return i.options.find((o) => o.ok)!.text;
};
/** Latest misses first, with what was chosen and why it matters. One line for each question. */
export function mistakes(desk: Desk, lesson?: string, max = 12) {
  const seen = new Set<string>();
  const out: { lesson: string; question: string; chose?: string; right: string; times: number; day: string; fixedSince: boolean }[] = [];
  for (const f of [...desk.facts].sort((a, b) => b.t - a.t)) {
    if (f.ok !== false || !f.item || !f.lesson || (lesson && f.lesson !== lesson) || seen.has(f.item) || !desk.lib.item.has(f.item)) continue;
    seen.add(f.item);
    const s = desk.progress.schedule.get(f.item);
    out.push({ lesson: f.lesson, question: questionOf(desk, f.item), ...(f.picked ? { chose: f.picked } : {}), right: answerOf(desk, f.item), times: s?.missed ?? 1, day: dayOf(f.t), fixedSince: (s?.streak ?? 0) > 0 });
    if (out.length >= max) break;
  }
  return out;
}
const trapOf = (lib: Library, f: Fact): TrapKind | undefined => {
  if (f.ok !== false || !f.picked || !f.item) return undefined;
  const item = lib.item.get(f.item);
  return item?.type === 'choice' ? item.options.find((o) => o.text.slice(0, PICKED) === f.picked)?.trap : undefined;
};
/** The latest wrong choices that were traps, the newest first. */
const caught = (facts: Fact[], lib: Library, latest: number) => [...facts].sort((a, b) => b.t - a.t).flatMap((f) => { const kind = trapOf(lib, f); return kind ? [{ kind, lesson: f.lesson ?? '' }] : []; }).slice(0, latest);
/** The traps behind the latest wrong choices, the most frequent first. */
export function trapsMet(facts: Fact[], lib: Library, latest = 40): { kind: TrapKind; times: number }[] {
  const met = caught(facts, lib, latest).map((c) => c.kind);
  return [...new Set(met)].map((kind) => ({ kind, times: met.filter((k) => k === kind).length })).sort((a, b) => b.times - a.times);
}
/** What to train: the trap met most, at least twice, and up to three lessons where it caught the learner, the weakest first. */
export function focus(desk: Desk): { trap: TrapKind; lessons: Lesson[] } | undefined {
  const top = trapsMet(desk.facts, desk.lib)[0];
  if (!top || top.times < 2) return undefined;
  const level = (id: string) => desk.progress.level.get(id) ?? 0;
  const lessons = [...new Set(caught(desk.facts, desk.lib, 40).filter((c) => c.kind === top.kind).map((c) => c.lesson))].flatMap((id) => desk.lib.lesson.get(id) ?? []).sort((a, b) => level(a.id) - level(b.id)).slice(0, 3);
  return lessons.length ? { trap: top.kind, lessons } : undefined;
}
/** The questions of one exam that were missed, with the latest wrong choice. */
export const missesOf = (desk: Desk, items: string[]) => items.filter((id) => desk.lib.item.has(id)).map((id) => {
  const fact = desk.facts.reduce<Fact | undefined>((a, f) => (f.item === id && f.ok === false && (!a || f.t >= a.t) ? f : a), undefined);
  const trap = fact && trapOf(desk.lib, fact);
  return { lesson: desk.lib.item.get(id)!.lesson, question: questionOf(desk, id), ...(fact?.picked ? { chose: fact.picked } : {}), right: answerOf(desk, id), ...(trap ? { trap: TRAPS[trap].name } : {}) };
});
/** What the learner wrote: the best view of how they think. */
export const saidIn = (desk: Desk, lesson: string, max = 4) =>
  desk.facts.filter((f) => f.lesson === lesson && f.said && f.k !== 'flag').slice(-max).map((f) => ({ about: f.k === 'teach' ? 'teaching the lesson back' : `${f.k === 'defend' ? 'why the other options fail: ' : ''}${questionOf(desk, f.item ?? '')}`, words: f.said! }));

/** What the learner wrote or pasted about a lesson, in its latest state. */
export const notesOn = (facts: Fact[], lesson: string): string => facts.filter((f) => f.k === 'note' && f.lesson === lesson).reduce<Fact | undefined>((a, b) => (a && a.t > b.t ? a : b), undefined)?.text ?? '';

/** The latest memory. Joining two devices keeps both facts: the later one wins. */
export const memoryOf = (facts: Fact[]): Memory => facts.filter((f) => f.k === 'memory').reduce<Fact | undefined>((a, b) => (a && a.t > b.t ? a : b), undefined)?.memory ?? { lines: [], gone: [] };
const remembered = (facts: Fact[]) => { const { lines } = memoryOf(facts); return lines.length ? { remembered: lines.map((l) => `${l.kind}: ${l.text}`) } : {}; };

/** A question of the tutor is known by its words. */
export const askedId = (q: Asked): string => `t/${mark(q.text)}`;
export const flagged = (facts: Fact[]): Set<string> => new Set(facts.filter((f) => f.k === 'flag' && f.item).map((f) => f.item!));
/** The questions the tutor wrote for a lesson, and what became of them. */
export function askedIn(facts: Fact[], lesson: string) {
  const own = facts.filter((f) => f.k === 'made' && f.lesson === lesson).flatMap((f) => f.made?.questions ?? []).slice(-24);
  return own.map((q) => {
    const id = askedId(q);
    const last = facts.reduce<Fact | undefined>((a, f) => ((f.k === 'asked' || f.k === 'flag') && f.item === id && (!a || f.k === 'flag' || (a.k !== 'flag' && f.t >= a.t)) ? f : a), undefined);
    return { question: q.text, result: !last ? 'not answered' : last.k === 'flag' ? `the learner says it is wrong${last.said ? `: ${last.said}` : ''}` : last.ok ? 'right' : `missed, chose: ${last.picked ?? '?'}` };
  });
}
/** Every lesson, the same words in the same order each time: Mistral reads again at a lower price what it has already read. */
export const course = (desk: Desk): string => desk.lib.lessons.map((l) => JSON.stringify(taught(desk, l))).join('\n');
export const taught = (desk: Desk, lesson: Lesson) => {
  const more = desk.more.get(lesson.id);
  return {
    id: lesson.id, title: lesson.title, idea: lesson.essence, keyPoints: lesson.notes.map((n) => `${n.kind === 'fact' ? '' : `(${n.kind}) `}${plain(n.text)}`),
    explanation: more?.explain ?? [], quotations: more?.quotes.map((q) => `"${q.text}" [${q.source}]`) ?? [], schema: more ? inWords(more.diagram) : '',
    terms: lesson.cards.map((c) => `${c.front}: ${c.back}`),
  };
};
/** What the learner did in one lesson. */
export function workIn(desk: Desk, lesson: Lesson) {
  const level = desk.progress.level.get(lesson.id) ?? 0;
  const notes = notesOn(desk.facts, lesson.id);
  return { level: `${level}/5, ${LEVELS[level]}`, mistakes: mistakes(desk, lesson.id, 6), ownWords: saidIn(desk, lesson.id), ...(notes ? { ownNotes: notes } : {}) };
}

/** The picture of the learner, rebuilt from the facts before every request. Nothing in it names anyone. */
export function portrait(desk: Desk) {
  const { lib, progress: p, settings, outline, now, facts } = desk;
  const weights = outline.domains.map((d) => d.weight);
  const rhythm = pace(p, lib, settings.examDay, now);
  const week = facts.filter((f) => f.t > now - 7 * DAY && f.ok !== undefined);
  const next = nextLesson(p, lib);
  return {
    today: dayOf(now), exam: rhythm ? { day: settings.examDay, daysLeft: rhythm.daysLeft, lessonsLeft: rhythm.lessonsLeft, lessonsNeededPerDay: rhythm.perDay } : 'no date set',
    outline: outline.label, mastery: `${Math.round(overall(p, lib, weights) * 100)}%`, daysInARow: streak(p.days, now),
    thisWeek: { answers: week.length, right: week.filter((f) => f.ok).length, lessonsFinished: [...p.doneAt.values()].filter((t) => t > now - 7 * DAY).length },
    dueForReview: dueItems(p, lib, now).length, nextLesson: next && `${next.id} ${next.title}`,
    domains: outline.domains.map((d, i) => { const a = p.accuracy.get(i + 1); return { domain: i + 1, name: d.name, examWeight: d.weight, level: Number(domainLevel(p, lib, i + 1).toFixed(1)), ...(a ? { testAnswers: a[0], right: a[1] } : {}) }; }),
    latestMistakes: mistakes(desk, undefined, 8),
    trapsFallenInto: trapsMet(facts, lib).slice(0, 4).map((t) => `${TRAPS[t.kind].name}: ${t.times}`),
    ...remembered(facts),
    lessonsWithOwnNotes: [...new Set(facts.filter((f) => f.k === 'note' && f.lesson).map((f) => f.lesson!))].filter((id) => notesOn(facts, id)),
  };
}
export const lessonFor = (desk: Desk, lesson: Lesson) => ({ ...taught(desk, lesson), learner: { ...workIn(desk, lesson), ...remembered(desk.facts) } });
/** Simple search over everything the lessons say. All words must be there; titles count most. */
export function findLessons(desk: Desk, query: string) {
  const terms = query.toLowerCase().split(/[^\p{L}\p{N}.+-]+/u).filter((w) => w.length > 1);
  if (!terms.length) return [];
  return desk.lib.lessons.map((l) => {
    const lines = [...l.notes.map((n) => plain(n.text)), ...l.cards.map((c) => `${c.front}: ${c.back}`), ...(desk.more.get(l.id)?.explain ?? []), ...notesOn(desk.facts, l.id).split('\n').filter(Boolean).map((x) => `In the learner's notes: ${x.slice(0, 300)}`)];
    const [head, body] = [`${l.id} ${l.title} ${l.essence}`.toLowerCase(), lines.join('\n').toLowerCase()];
    const score = terms.reduce((n, w) => n + (head.includes(w) ? 3 : body.includes(w) ? 1 : 0), 0);
    const hits = lines.filter((x) => terms.some((w) => x.toLowerCase().includes(w))).slice(0, 3);
    return { id: l.id, title: l.title, score, hits };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
}
