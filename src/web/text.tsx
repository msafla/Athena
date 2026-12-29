import type { ReactNode } from 'react';
import { cited, type Source } from '../engine/more.ts';
import { ON_PHONE, openOutside } from './bridge.ts';
import { isTerm, sources, useApp } from './state.ts';

/** A link that leaves the app: the phone's browser, or a new tab. */
export const Out = ({ url, children, className }: { url: string; children: ReactNode; className?: string }) => (
  <a className={className} href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (ON_PHONE) { e.preventDefault(); openOutside(url); } }}>{children}</a>
);
export const shortName = (s: Source) => { const head = s.title.split(/, (?=[A-Z])/)[0]!; return head.length > 34 ? s.by.split(',')[0]! : head; };
export const Mark = ({ source }: { source: Source }) => <Out className="mark" url={source.url}><span className="unseen">Source: </span>{shortName(source)}</Out>;

function Term({ words }: { words: string }) {
  const { openTerm } = useApp();
  // Not a button element: it must break across lines and stick to the comma that follows, like the text around it.
  return <span role="button" tabIndex={0} className="term" onClick={() => openTerm(words)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openTerm(words); } }}>{words}</span>;
}
/** Bold and source marks. With terms, a bold word that the lessons define opens its definition. */
export const Rich = ({ text, terms = false }: { text: string; terms?: boolean }) => (
  <>{cited(text, sources).map((part, n) => (typeof part !== 'string' ? <Mark key={n} source={part} />
    : part.split('**').map((s, i) => (i % 2 ? (terms && isTerm(s) ? <Term key={`${n}.${i}`} words={s} /> : <strong key={`${n}.${i}`}>{s}</strong>) : s))))}</>
);

/** The few marks the tutor may use: paragraphs, two kinds of lists, bold, sources. Anything else stays plain text. */
export function Prose({ text }: { text: string }) {
  const blocks: { kind: 'p' | 'ul' | 'ol'; lines: string[] }[] = [];
  let open = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim().replace(/^#{1,6}\s+/, '');
    if (!line) { open = false; continue; }
    const item = /^(?:([-*•])|\d+[.)])\s+(.*)$/.exec(line);
    const kind = item ? (item[1] ? 'ul' : 'ol') : 'p';
    const last = blocks.at(-1);
    if (last && last.kind === kind && (kind !== 'p' || open)) { if (kind === 'p') last.lines[0] += ` ${line}`; else last.lines.push(item![2]!); }
    else blocks.push({ kind, lines: [item ? item[2]! : line] });
    open = true;
  }
  return <div className="prose">{blocks.map((b, i) => {
    if (b.kind === 'p') return <p key={i}><Rich text={b.lines[0]!} terms /></p>;
    const List = b.kind;
    return <List key={i}>{b.lines.map((l, j) => <li key={j}><Rich text={l} terms /></li>)}</List>;
  })}</div>;
}
