import { useEffect } from 'react';
import { TRAP_KINDS, type TrapKind } from '../engine/content.ts';
import { trapsMet } from '../engine/learner.ts';
import { METHODS, MINDSET, STEPS, TRAPS, WORDS } from '../engine/method.ts';
import { Icon } from './parts.tsx';
import { lib, useApp } from './state.ts';
import { Out } from './text.tsx';

/** What research says about revising, study by study. */
export function MethodView({ open }: { open: string }) {
  useEffect(() => { if (open) document.getElementById(`m-${open}`)?.scrollIntoView({ block: 'start' }); }, [open]);
  return (<>
    <h1>How to revise</h1>
    <p className="lead">Most study habits feel useful and are not. These points were checked against the published research, and the app is built on them.</p>
    <div className="methods">{METHODS.map((m) => (
      <article key={m.id} id={`m-${m.id}`} className={open === m.id ? 'pointed' : ''}>
        <h2>{m.title}</h2>
        <p className={`strength s-${m.strength.split(' ')[0]!.toLowerCase()}`}>{m.strength}</p>
        <p>{m.found}</p>
        <dl><div><dt>You</dt><dd>{m.you}</dd></div><div><dt>Athena</dt><dd>{m.app}</dd></div></dl>
        <p className="studies">{m.studies.map((s) => <Out key={s.url} url={s.url}>{s.name}<Icon name="out" size={15} /></Out>)}</p>
      </article>
    ))}</div>
    <p className="note">Averages over many learners, mostly students and mostly over days or weeks. None of these studies was about the CISSP.</p>
  </>);
}

/** The way of thinking that the exam rewards, and the traps that this learner falls into. */
export function MindsetView() {
  const { saved, go } = useApp();
  const met = trapsMet(saved.facts, lib);
  const times = (kind: TrapKind) => met.find((m) => m.kind === kind)?.times ?? 0;
  const kinds = [...TRAP_KINDS].sort((a, b) => times(b) - times(a));
  return (<>
    <h1>The CISSP mindset</h1>
    <p className="lead">Many questions have several correct options. The exam wants the one that a security manager would choose: the best balance of risk, cost and, above all, human life.</p>
    <div className="bar"><button type="button" className="button" onClick={() => go('drill/calls-10')}>Practice 10 manager's calls</button></div>
    <h2 className="section-head">In front of a question</h2>
    <ol className="reflexes">{STEPS.map((m) => <li key={m.title} className="card"><h3>{m.title}</h3><p>{m.text}</p></li>)}</ol>
    <h2 className="section-head">The word that decides</h2>
    <dl className="card words">{WORDS.map((w) => <div key={w.word}><dt>{w.word}</dt><dd>{w.text}</dd></div>)}</dl>
    <h2 className="section-head">Nine ways to be reasonable and wrong</h2>
    <p className="note">{met.length ? 'In the order of your own latest mistakes.' : 'Your own mistakes will be counted here.'}</p>
    <dl className="card words">{kinds.map((k) => <div key={k}><dt>{TRAPS[k].name}{times(k) > 0 && <small>{times(k)} {times(k) === 1 ? 'time' : 'times'}</small>}</dt><dd>{TRAPS[k].text}</dd></div>)}</dl>
    <h2 className="section-head">Twelve reflexes</h2>
    <ul className="reflexes plain">{MINDSET.map((m) => <li key={m.title} className="card"><h3>{m.title}</h3><p>{m.text}</p></li>)}</ul>
    <p className="note">Advice for studying, written for this app. ISC2 does not publish such a list, and a question can always have an exception.</p>
  </>);
}
