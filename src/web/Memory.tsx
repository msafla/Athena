import { useState } from 'react';
import { LINE, MEMORY_KINDS, type MemoryKind, without } from '../engine/memory.ts';
import { memoryOf } from '../engine/learner.ts';
import { Icon } from './parts.tsx';
import { loadLater, usageNow, useApp } from './state.ts';

const NAMES: Record<MemoryKind, string> = { confuses: 'You confuse', helps: 'It helps you', knows: 'You know' };
/** Everything the tutor keeps in mind, open to correction. */
export function MemoryCard() {
  const { saved, record } = useApp();
  const memory = memoryOf(saved.facts);
  const waiting = loadLater();
  const [editing, setEditing] = useState(-1);
  const [words, setWords] = useState('');
  const keep = (i: number) => {
    const text = words.replace(/\s+/g, ' ').trim().slice(0, LINE);
    setEditing(-1);
    if (text) record({ k: 'memory', memory: { ...memory, lines: memory.lines.map((l, n) => (n === i ? { ...l, text } : l)) } });
  };
  return (
    <section className="card"><h2>What your tutor remembers</h2>
      <p className="note">{memory.lines.length ? 'It notes how you learn after a conversation. Correct or delete what is wrong: a deleted line does not come back.' : 'Nothing yet. After a conversation, it notes what you confuse, what helps you and what you know. Nothing about your life or your work.'}</p>
      {(waiting.job || waiting.queue) && <p className="note">An update is on its way. It can take up to a day.</p>}
      {MEMORY_KINDS.map((kind) => memory.lines.some((l) => l.kind === kind) && <div key={kind}><h3>{NAMES[kind]}</h3><ul className="memory">{memory.lines.map((l, i) => l.kind === kind && (
        <li key={l.text}>{editing === i
          ? <form onSubmit={(e) => { e.preventDefault(); keep(i); }}><input aria-label="Correct this line" autoFocus maxLength={LINE} value={words} onChange={(e) => setWords(e.target.value)} /><button type="submit" className="quiet">Keep</button></form>
          : <><span>{l.text}</span><button type="button" className="quiet" onClick={() => { setWords(l.text); setEditing(i); }}>Correct</button><button type="button" className="round" aria-label={`Delete: ${l.text}`} onClick={() => record({ k: 'memory', memory: without(memory, l.text) })}><Icon name="close" size={18} /></button></>}</li>))}</ul></div>)}
      {memory.lines.length > 0 && <button type="button" className="link danger" onClick={() => record({ k: 'memory', memory: memory.lines.reduce((m, l) => without(m, l.text), memory) })}>Forget everything</button>}
    </section>
  );
}
const short = (n: number) => (n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}k` : `${(n / 1e6).toFixed(1)}M`);
export function UsageTable() {
  const [rows] = useState(usageNow);
  return (<>
    <table className="usage"><caption>Tokens used from this device</caption><thead><tr><th scope="col"><span className="unseen">Period</span></th><th scope="col">Sent</th><th scope="col">of which reused</th><th scope="col">Written</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td>{short(r.sent)}</td><td>{short(r.reused)}</td><td>{short(r.written)}</td></tr>)}</tbody></table>
    <p className="note">Counted by Mistral. A page is about 500 tokens. What is reused weighs less on your limits. "Written" includes the thinking.</p>
  </>);
}
