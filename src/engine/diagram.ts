/** One small language for every schema, whether written by hand in content/more or drawn by the tutor. */
export const KINDS = ['flow', 'layers', 'compare', 'cycle', 'chat', 'tree', 'timeline'] as const;
export type DiagramKind = (typeof KINDS)[number];
export interface Row { label: string; /** One note, or one cell for each column of a comparison. */ notes: string[]; /** Tree only: 0 is the root. */ depth: number; /** Chat only: who receives the message. */ to?: string }
export interface Diagram { kind: DiagramKind; title: string; /** Comparison only: the headings after the first column. */ columns: string[]; rows: Row[] }

const clean = (v: unknown, max: number): string => (typeof v === 'string' || typeof v === 'number' ? String(v).replaceAll('**', '').replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Reads a schema that comes from outside. Undefined when it cannot be drawn. */
export function readDiagram(value: unknown): Diagram | undefined {
  const v = value as { kind?: unknown; title?: unknown; columns?: unknown; rows?: unknown } | null;
  if (!v || typeof v !== 'object' || !KINDS.includes(v.kind as DiagramKind) || !Array.isArray(v.rows)) return undefined;
  const kind = v.kind as DiagramKind;
  const columns = kind === 'compare' && Array.isArray(v.columns) ? v.columns.map((c) => clean(c, 40)).filter(Boolean).slice(0, 4) : [];
  const rows: Row[] = [];
  for (const one of (v.rows as unknown[]).slice(0, 14)) {
    const r = one as { label?: unknown; notes?: unknown; note?: unknown; depth?: unknown; to?: unknown } | null;
    if (!r || typeof r !== 'object') continue;
    const label = clean(r.label, 60);
    if (!label) continue;
    const given = Array.isArray(r.notes) ? r.notes : [r.notes ?? r.note];
    const notes = given.map((n) => clean(n, 160)).slice(0, kind === 'compare' ? columns.length : 1);
    while (kind === 'compare' && notes.length < columns.length) notes.push('');
    const to = clean(r.to, 60);
    if (kind === 'chat' && !to) continue;
    // A branch cannot skip a level: it hangs from the row above.
    const deep = kind === 'tree' && typeof r.depth === 'number' ? Math.max(0, Math.min(Math.floor(r.depth) || 0, (rows.at(-1)?.depth ?? -1) + 1, 4)) : 0;
    rows.push({ label, notes: kind === 'compare' ? notes : notes.filter(Boolean), depth: deep, ...(kind === 'chat' ? { to } : {}) });
  }
  const title = clean(v.title, 90);
  if (!title || rows.length < 2 || (kind === 'compare' && !columns.length)) return undefined;
  return { kind, title, columns, rows };
}
/** The schema in words, for the tutor and for a screen reader. */
export const inWords = (d: Diagram): string =>
  `${d.title}: ${d.rows.map((r) => `${r.label}${r.to ? ` to ${r.to}` : ''}${r.notes.length ? ` (${r.notes.map((n, i) => (d.columns[i] ? `${d.columns[i]}: ${n}` : n)).join('; ')})` : ''}`).join(' | ')}`;
