import { type Choice, type Library, type Match, type Order, testable } from './content.ts';
import type { ExamResult, Progress } from './progress.ts';

export type Question = Choice | Order | Match;
export interface Answered { item: string; domain: number; level: number; ok: boolean }
/**
 * A simulation of the adaptive exam. ISC2 does not publish its algorithm or item difficulties: here a one-parameter
 * model estimates ability from three levels of difficulty, and domains follow the outline's weights.
 */
export interface Exam { kind: 'cat' | 'fixed'; min: number; max: number; minutes: number; domains: number[]; weights: number[]; startedAt: number; answers: Answered[]; current: string }

const HARDNESS = [0, -1, 0, 1];
/** Ability and its uncertainty, with a mild prior so that the first answers do not swing it to infinity. */
export function ability(answers: Answered[]): { theta: number; error: number } {
  let theta = 0;
  let info = 1;
  for (let i = 0; i < 12; i++) {
    let slope = -theta / 4;
    info = 1 / 4;
    for (const a of answers) {
      const p = 1 / (1 + Math.exp(HARDNESS[a.level]! - theta));
      slope += (a.ok ? 1 : 0) - p;
      info += p * (1 - p);
    }
    theta += slope / info;
  }
  return { theta, error: 1 / Math.sqrt(info) };
}
/** Set where a candidate gets 70% of medium questions right. An assumption, not the ISC2 standard. */
export const PASS = Math.log(0.7 / 0.3);

export const minutesLeft = (e: Exam, now: number) => e.minutes - (now - e.startedAt) / 60_000;
export function finished(e: Exam, now: number): boolean {
  if (e.answers.length >= e.max || minutesLeft(e, now) <= 0) return true;
  if (e.kind === 'fixed' || e.answers.length < e.min) return false;
  const { theta, error } = ability(e.answers);
  return Math.abs(theta - PASS) > 1.96 * error;
}

export function pick(e: Exam, lib: Library, p: Progress, random: () => number = Math.random): string {
  const used = new Set(e.answers.map((a) => a.item));
  const pool = lib.lessons.filter((l) => e.domains.includes(l.domain)).flatMap((l) => testable(l).map((q) => ({ q, domain: l.domain }))).filter(({ q }) => !used.has(q.id));
  if (!pool.length) return '';
  const total = e.domains.reduce((sum, d) => sum + e.weights[d - 1]!, 0);
  const lack = (d: number) => (e.weights[d - 1]! / total) * (e.answers.length + 1) - e.answers.filter((a) => a.domain === d).length;
  const domain = [...new Set(pool.map((x) => x.domain))].map((d) => ({ d, need: lack(d) + random() * 0.6 })).sort((a, b) => b.need - a.need)[0]!.d;
  const { theta } = ability(e.answers);
  const target = e.kind === 'cat' ? theta : 0.3;
  return pool.filter((x) => x.domain === domain)
    .map(({ q }) => ({ id: q.id, cost: Math.abs(HARDNESS[q.level]! - target) + 0.5 * Math.min(p.schedule.get(q.id)?.seen ?? 0, 4) + random() * 0.9 }))
    .sort((a, b) => a.cost - b.cost)[0]!.id;
}

/** The questions of a short test, chosen all at once, for a test corrected question by question. */
export function series(e: Exam, lib: Library, p: Progress, random: () => number = Math.random): string[] {
  const answers = [...e.answers];
  while (answers.length < e.max) {
    const item = pick({ ...e, answers }, lib, p, random);
    if (!item) break;
    const { lesson, level } = lib.item.get(item)! as Question;
    answers.push({ item, domain: lib.lesson.get(lesson)!.domain, level, ok: true });
  }
  return answers.map((a) => a.item);
}

export function result(e: Exam, now: number): ExamResult {
  const domains: [number, number][] = Array.from({ length: 8 }, () => [0, 0]);
  for (const a of e.answers) { domains[a.domain - 1]![0]++; if (a.ok) domains[a.domain - 1]![1]++; }
  return {
    kind: e.kind, asked: e.answers.length, right: e.answers.filter((a) => a.ok).length, domains,
    minutes: Math.round(Math.min(e.minutes, (now - e.startedAt) / 60_000)), above: ability(e.answers).theta >= PASS && e.answers.length >= Math.min(e.min, e.max),
  };
}

/** Two questions per domain, one easy and one harder, from different lessons. */
export function placement(lib: Library, random: () => number = Math.random): string[] {
  const out: string[] = [];
  for (const level of [1, 2]) for (let d = 1; d <= 8; d++) {
    const pool = lib.lessons.filter((l) => l.domain === d && !out.some((id) => id.startsWith(`${l.id}/`))).flatMap((l) => l.quiz.filter((q) => q.level === level));
    out.push(pool[Math.floor(random() * pool.length)]!.id);
  }
  return out;
}
