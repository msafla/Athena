/** Reads the explanations, the quotations and the schemas. The format is described in content/README.md. */
import { type Diagram, type DiagramKind, KINDS } from './diagram.ts';

export interface Source { id: string; title: string; by: string; url: string }
export interface More { /** Paragraphs. A source is named by its identifier in square brackets. */ explain: string[]; quotes: { source: string; text: string }[]; diagram: Diagram }

export const parseSources = (text: string): Map<string, Source> =>
  new Map(text.split(/\r?\n/).filter((l) => l.trim()).map((line) => {
    const [id = '', title = '', by = '', url = ''] = line.split(' | ').map((p) => p.trim());
    if (!url.startsWith('https://')) throw new Error(`source without address: ${line}`);
    return [id, { id, title, by, url }];
  }));

export function parseMore(text: string): Map<string, More> {
  const out = new Map<string, More>();
  let more: More | undefined;
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const fail = (why: string): never => { throw new Error(`line ${index + 1}: ${why}: ${line}`); };
    const space = line.indexOf(' ');
    const [sign, rest] = [line.slice(0, space), line.slice(space + 1).trim()];
    if (sign === '#') { out.set(rest, more = { explain: [], quotes: [], diagram: { kind: 'flow', title: '', columns: [], rows: [] } }); return; }
    if (!more) return fail('text before the first lesson');
    const parts = rest.split(' | ').map((p) => p.trim());
    if (sign === 'D') more.explain.push(rest);
    else if (sign === 'S') more.quotes.push({ source: parts[0]!, text: parts.slice(1).join(' | ') });
    else if (sign === 'G') {
      const [head = '', ...others] = parts;
      const kind = head as DiagramKind;
      if (!KINDS.includes(kind)) fail('unknown kind of schema');
      more.diagram = { kind, title: others[0] ?? '', columns: others.slice(1), rows: [] };
    } else if (/^\.+$/.test(sign)) {
      const [label = '', ...notes] = parts;
      const [from = '', to] = label.split(' > ');
      const chat = more.diagram.kind === 'chat';
      more.diagram.rows.push({ label: chat ? from : label, notes, depth: sign.length - 1, ...(chat && to ? { to } : {}) });
    } else fail('unknown line');
  });
  return out;
}
/** Splits a text at its source marks: "claim [sp800-53]" gives "claim " and the source. Unknown marks stay as text. */
export function cited(text: string, sources: Map<string, Source>): (string | Source)[] {
  const out: (string | Source)[] = [];
  let from = 0;
  for (const m of text.matchAll(/\s?\[([a-z0-9-]+(?:, ?[a-z0-9-]+)*)\]/g)) {
    const found = m[1]!.split(/, ?/).map((id) => sources.get(id));
    if (found.some((s) => !s)) continue;
    out.push(text.slice(from, m.index), ...(found as Source[]));
    from = m.index + m[0].length;
  }
  out.push(text.slice(from));
  return out.filter((p) => p !== '');
}
