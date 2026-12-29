import { useEffect, useState } from 'react';
import { type Crisis, CRISES, type CrisisKind, nextRound, ROUNDS, verdict } from '../engine/crisis.ts';
import type { Made } from '../engine/made.ts';
import { By, Row, Wait } from './parts.tsx';
import { keepCrisis, loadCrisis, useApp, useRequest } from './state.ts';
import { MadeView } from './Studio.tsx';
import { Rich } from './text.tsx';

/** A crisis in six decisions. It can be left and taken up again. */
export function CrisisView() {
  const { connected, send, desk, record, go, learnFrom, askTutor } = useApp();
  const request = useRequest();
  const [crisis, setCrisis] = useState<Crisis | undefined>(loadCrisis);
  const [words, setWords] = useState('');
  const [helped, setHelped] = useState('');
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [kind, setKind] = useState<CrisisKind | undefined>();
  const [end, setEnd] = useState<Made | null>(null);
  useEffect(() => { if (!end) keepCrisis(crisis); }, [crisis, end]);
  useEffect(() => { scrollTo({ top: 0 }); }, [crisis?.rounds.length, end]);
  const goOn = (c: Crisis | undefined, what: CrisisKind) => {
    if (c && c.rounds.length >= ROUNDS) {
      void request.start('verdict', (live) => verdict(send, desk, c, live), (made) => {
        record({ k: 'made', made }); keepCrisis(undefined); setEnd(made);
        learnFrom(`A crisis exercise, "${CRISES[c.kind].name}". The learner's decisions:\n${c.rounds.map((r) => `${r.ask} ${r.said}`).join('\n')}\n\nThe review:\n${made.text}`);
      });
      return;
    }
    void request.start('crisis', (live) => nextRound(send, desk, what, c, live), ({ round, company }) => {
      setCrisis({ kind: what, company, startedAt: c?.startedAt ?? Date.now(), rounds: [...(c?.rounds ?? []), round] });
      setWords(''); setHelped(''); setOpen(false);
    });
  };
  if (!connected) return <section className="card"><h1>Crisis room</h1><p className="note">The tutor plays the crisis: connect Vibe first.</p><div className="bar"><button type="button" className="button" onClick={() => go('tutor')}>Connect Vibe</button></div></section>;
  if (end) {
    return (<div className="narrow"><h1>The crisis is over</h1><section className="card"><h2>{end.title}</h2><MadeView made={end} /><p className="note">Kept in Progress.</p>
      <div className="bar"><button type="button" className="button" onClick={() => go('practice')}>Finish</button><button type="button" className="button second" onClick={() => askTutor(`My crisis exercise is reviewed:\n${end.text}\nQuestion me on my weakest decision.`)}>Work on it together</button></div></section></div>);
  }
  if (!crisis) {
    return (<div className="narrow"><h1>Crisis room</h1>
      <p className="lead">You are the head of security. Six decisions, 10 to 15 minutes, in your own words. What you decide changes what follows. The review comes at the end.</p>
      <section className="card">{request.busy ? <Wait of={request}>Setting the scene…</Wait> : <><ul className="rows">{(Object.keys(CRISES) as CrisisKind[]).map((k) => <Row key={k} onClick={() => { setKind(k); goOn(undefined, k); }}>{CRISES[k].name}<small>{CRISES[k].about}</small></Row>)}</ul><Wait of={request}>Setting the scene…</Wait>{request.trouble && kind && <button type="button" className="quiet" onClick={() => goOn(undefined, kind)}>Try again</button>}</>}</section></div>);
  }
  const n = crisis.rounds.length;
  const now = crisis.rounds[n - 1]!;
  const decide = () => {
    const said = words.trim().slice(0, 1500);
    if (!said || request.busy) return;
    const next = { ...crisis, rounds: [...crisis.rounds.slice(0, -1), { ...now, said, ...(helped === words ? { helped: true } : {}) }] };
    setCrisis(next); goOn(next, crisis.kind);
  };
  return (
    <div className="narrow"><div className="run-head"><h1>{CRISES[crisis.kind].name}</h1><span className="muted">Decision {n} of {ROUNDS}</span></div>
      <section className="card crisis">
        {n === 1 && <p className="note">{crisis.company}</p>}
        {now.danger && <p className="alert" role="alert"><strong>People are in danger.</strong> {now.danger}</p>}
        {now.clock && <p className="tag-line">{now.clock}</p>}
        <p><Rich text={now.scene} /></p>
        <ul className="voices">{now.voices.map((v) => <li key={v.who}><strong>{v.who}</strong><span><Rich text={v.says} /></span></li>)}</ul>
        <p className="question">{now.ask}</p>
        {now.said ? <p className="said">{now.said}</p> : <>
          <label className="stack"><span>Your decision, and why</span><textarea rows={4} maxLength={1500} value={words} onChange={(e) => setWords(e.target.value)} /></label>
          {open && <div className="offers">{now.choices.map((c) => <button type="button" key={c} aria-pressed={words === c} onClick={() => { setWords(c); setHelped(c); }}>{c}</button>)}</div>}
          <div className="bar"><button type="button" className="button" disabled={!words.trim()} onClick={decide}>Decide</button>{!open && <button type="button" className="quiet" onClick={() => setOpen(true)}>I'm stuck: show three options</button>}</div></>}
        <Wait of={request}>{n >= ROUNDS ? 'Reviewing your decisions…' : 'The situation moves on…'}</Wait>
        {now.said && !request.busy && <button type="button" className="button second" onClick={() => goOn(crisis, crisis.kind)}>{request.trouble ? 'Try again' : 'Continue'}</button>}
        <By by={now.by} />
      </section>
      {n > 1 && <details className="card fold"><summary>So far</summary><ol className="notes">{crisis.rounds.slice(0, -1).map((r) => <li key={r.scene}><strong>{r.ask}</strong><span className="said">{r.said}</span></li>)}</ol></details>}
      {leaving ? <div className="bar"><button type="button" className="button second" onClick={() => { request.stop(); setCrisis(undefined); setLeaving(false); }}>Yes, give up this crisis</button><button type="button" className="quiet" onClick={() => setLeaving(false)}>Keep going</button></div>
        : <><p className="note">You can leave: the crisis waits for you here.</p><button type="button" className="quiet" onClick={() => setLeaving(true)}>Give up this crisis</button></>}
    </div>
  );
}
