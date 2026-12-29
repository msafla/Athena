import { DAY, type Fact, isWork } from './progress.ts';

const [MUCH, OFTEN] = [150, 14 * DAY];
/** How many answers no file holds, when it is time to say so: much was done since the last copy, and two weeks have passed since it, since the first answer, or since "Later". */
export function due(facts: Fact[], last: { t?: number; count?: number; later?: number }, now: number): number {
  const work = facts.filter(isWork);
  // Starting over leaves fewer answers than the last copy held.
  const missing = work.length - Math.min(last.count ?? 0, work.length);
  const since = Math.max(last.t ?? Math.min(now, ...work.slice(0, 1).map((f) => f.t)), last.later ?? 0);
  return missing >= MUCH && now - since >= OFTEN ? missing : 0;
}
