/** What the tutor keeps in mind about how this learner learns: a few lines the learner can read, correct and delete. */
export const MEMORY_KINDS = ['confuses', 'helps', 'knows'] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];
export interface MemoryLine { kind: MemoryKind; text: string }
export interface Memory { lines: MemoryLine[]; /** What the learner deleted: it never comes back. */ gone: string[] }
export const LINES = 12;
export const LINE = 160;
const GONE = 40;

const clean = (v: unknown) => (typeof v === 'string' ? v.replaceAll('**', '').replace(/\s+/g, ' ').trim() : '');
const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3));
/** The same idea, said a little differently. */
export function alike(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  if (!x.size || !y.size) return a.toLowerCase() === b.toLowerCase();
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size) >= 0.7;
}
export function readMemory(value: unknown): Memory | undefined {
  const v = value as { lines?: unknown; gone?: unknown } | null;
  if (!v || typeof v !== 'object' || !Array.isArray(v.lines)) return undefined;
  const lines: MemoryLine[] = [];
  for (const one of v.lines as ({ kind?: unknown; text?: unknown } | null)[]) {
    const text = clean(one?.text).slice(0, LINE);
    if (text && MEMORY_KINDS.includes(one!.kind as MemoryKind) && !lines.some((l) => l.text === text)) lines.push({ kind: one!.kind as MemoryKind, text });
  }
  const gone = Array.isArray(v.gone) ? v.gone.map((g) => clean(g).slice(0, LINE)).filter(Boolean).slice(-GONE) : [];
  return { lines: lines.slice(0, LINES), gone };
}
/** What the model proposes, without what the learner deleted. */
export const learned = (old: Memory, proposed: unknown): Memory | undefined => {
  const next = readMemory({ lines: proposed });
  return next && { lines: next.lines.filter((l) => !old.gone.some((g) => alike(g, l.text))), gone: old.gone };
};
export const without = (m: Memory, text: string): Memory => ({ lines: m.lines.filter((l) => l.text !== text), gone: [...m.gone, text].slice(-GONE) });
