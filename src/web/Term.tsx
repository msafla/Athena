import { useEffect, useRef, useState } from 'react';
import { findLessons } from '../engine/learner.ts';
import { make } from '../engine/ai.ts';
import { Icon, Wait } from './parts.tsx';
import { keptFor, lib, lookUp, useApp, useRequest } from './state.ts';
import { MadeView } from './Studio.tsx';
import { Rich } from './text.tsx';

/** A technical term, wherever it was tapped: its definition offline, and the tutor for the rest. */
export function TermSheet({ term, onClose }: { term: string; onClose: () => void }) {
  const { desk, send, record, connected, saved, go } = useApp();
  const request = useRequest();
  const { busy, start } = request;
  const sheet = useRef<HTMLDialogElement>(null);
  const [fresh, setFresh] = useState(false);
  useEffect(() => { sheet.current?.showModal(); }, []);
  const { cards, lines } = lookUp(term);
  const home = cards[0]?.lesson ?? lines[0]?.lesson ?? lib.lesson.get(findLessons(desk, term)[0]?.id ?? '1.2')!;
  const own = keptFor(saved.facts, home.id).find((k) => k.made.what === 'term' && k.made.title.toLowerCase() === term.toLowerCase());
  const ask = () => start('term', (live) => make(send, desk, 'term', home, term, live), (made) => { setFresh(true); record({ k: 'made', lesson: home.id, made: { ...made, title: term } }); });
  return (
    <dialog ref={sheet} className="sheet" aria-labelledby="term" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === sheet.current) onClose(); }}>
      <div>
        <header><h2 id="term">{term}</h2><button type="button" className="round" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        {cards.length > 0 && <dl>{cards.map((c) => <div key={c.front + c.lesson.id}><dt>{c.front}</dt><dd>{c.back}</dd></div>)}</dl>}
        {own ? <div className="from-tutor"><p className="tag-line"><Icon name="tutor" size={18} />{fresh ? `Kept in lesson ${home.id}` : 'From the tutor'}</p><MadeView made={own.made} lesson={home.id} fresh={fresh} /></div>
          : connected && !busy && <div className="bar"><button type="button" className="button" onClick={ask}>Explain it with a schema</button></div>}
        <Wait of={request}>Drawing and writing…</Wait>
        {lines.length > 0 && <><h3>In the lessons</h3><ul className="rows">{lines.map((l) => <li key={l.text}><button type="button" onClick={() => go(`lesson/${l.lesson.id}`)}><span><small>{l.lesson.id} {l.lesson.title}</small><Rich text={l.text} /></span></button></li>)}</ul></>}
      </div>
    </dialog>
  );
}
