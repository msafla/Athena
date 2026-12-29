import { useEffect, useRef, useState } from 'react';
import { NewBadges } from './Badges.tsx';
import { type Item, mindsetOf } from '../engine/content.ts';
import type { Place } from '../engine/method.ts';
import { nextLesson, PICKED } from '../engine/progress.ts';
import { Bar, CardQuestion, explanation, Mindset, Question, Tip, useKeys } from './parts.tsx';
import { lib, useApp } from './state.ts';
import { Hook, Miss } from './Studio.tsx';
import { AskAbout, CardCheckView, DefenceView } from './Think.tsx';
import { Rich } from './text.tsx';

/** Asks a list of items one by one, with the correction after each. What was missed returns at the end until it is right: that second answer is practice, so it is not recorded. The placement test ends with a result for each domain. */
export function Runner({ title, items, onEnd, placing = false, tip, defending = false }: { title: string; items: Item[]; onEnd: () => void; placing?: boolean; tip?: Place; /** Invites the learner to say why the other options fail, before the correction. */ defending?: boolean }) {
  const { record, go, outline, progress, connected } = useApp();
  const [right, setRight] = useState<number[]>([]);
  // The list is fixed at the start: answering changes what is due.
  const [list, setList] = useState(items);
  const again = (n: number) => !placing && n >= items.length;
  const [at, setAt] = useState(0);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [picked, setPicked] = useState<string | undefined>();
  const [turned, setTurned] = useState(false);
  const [missed, setMissed] = useState<string[]>([]);
  const [arguing, setArguing] = useState(defending);
  const [words, setWords] = useState('');
  const top = useRef<HTMLHeadingElement>(null);
  const shown = useRef<HTMLDivElement>(null);
  const item = list[at];
  useEffect(() => { scrollTo({ top: 0 }); if (at) top.current?.focus({ preventScroll: true }); }, [at]);

  // On a phone the correction would start under the tabs.
  useEffect(() => { if (answer !== null) shown.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [answer]);

  const write = (ok: boolean, chosen?: string) => {
    if (item) record({ k: item.type === 'card' ? 'card' : item.type === 'step' ? 'step' : 'answer', lesson: item.lesson, item: item.id, ok, ...(!ok && chosen ? { picked: chosen.slice(0, PICKED) } : {}) });
  };
  const next = (ok: boolean, chosen?: string) => {
    if (!item) return;
    // A miss was written at once.
    if (answer !== false && !again(at)) write(ok, chosen);
    if (!ok && !placing) setList((l) => [...l, item]);
    if (ok) setRight((r) => [...r, lib.lesson.get(item.lesson)!.domain]);
    else setMissed((m) => (m.includes(item.lesson) ? m : [...m, item.lesson]));
    setAnswer(null); setPicked(undefined); setTurned(false); setWords(''); setAt(at + 1);
  };
  useKeys((key) => {
    if (key === 'Enter' && answer !== null) { next(answer); return true; }
    if (turned && key === '1') { next(false); return true; }
    if (turned && key === '2') { next(true); return true; }
    return false;
  });

  const [asked] = useState(items.length);

  if (!item && placing) {
    const first = nextLesson(progress, lib);
    return (<><NewBadges />
      <section className="card end-card">
        <h2>{right.length} of {list.length} right</h2>
        <p className="lead">Two questions a domain only give a direction: your lessons start with the weakest one.</p>
        <ul className="domains">{outline.domains.map((d, i) => { const n = right.filter((x) => x === i + 1).length; return <li key={d.name}><span>{d.name}</span><strong>{n}/2</strong><Bar value={n / 2} label={d.name} /></li>; })}</ul>
        <div className="bar">{first && <button type="button" className="button" onClick={() => go(`lesson/${first.id}`)}>Start with {first.id} {first.title}</button>}<button type="button" className="quiet" onClick={onEnd}>Later</button></div>
      </section></>
    );
  }
  if (!item) {
    return (<><NewBadges />
      <section className="card end-card">
        <h2>{list.length ? `Done: ${asked} ${asked === 1 ? 'item' : 'items'}` : 'Nothing to review here'}</h2>
        {missed.length > 0 && (<>
          <p className="lead">You found every answer in the end. What you missed comes back tomorrow, to make it last. To go deeper now:</p>
          <ul className="rows">{missed.slice(0, 5).map((id) => <li key={id}><button type="button" onClick={() => go(`lesson/${id}`)}><span>{id} {lib.lesson.get(id)?.title}</span></button></li>)}</ul>
        </>)}
        {list.length > 0 && missed.length === 0 && <p className="lead">No mistake. These items come back later each time.</p>}
        <div className="bar"><button type="button" className="button" onClick={onEnd}>Finish</button></div>
      </section></>
    );
  }
  const lesson = lib.lesson.get(item.lesson)!;
  const why = explanation(item);
  const canArgue = connected && !placing && !again(at) && item.type === 'choice';
  const field = connected && !again(at) ? <label className="stack own"><span>Write it from memory, if you like: the tutor compares</span><textarea rows={2} value={words} onChange={(e) => setWords(e.target.value)} /></label> : undefined;
  const hold = canArgue && arguing ? <label className="stack own"><span>Why do the three others fail? You may leave this empty.</span><textarea rows={3} value={words} placeholder="One reason for each, in your own words" onChange={(e) => setWords(e.target.value)} /></label> : undefined;
  return (
    <section>
      <div className="run-head"><h2 ref={top} tabIndex={-1}>{title}</h2><span className="muted">{again(at) ? `Again, ${list.length - at} left` : `${at + 1} of ${asked}`}</span></div>
      <div className="meter thin"><div style={{ width: `${(at / list.length) * 100}%` }} /></div>
      <div className="card" key={item.id + at}>
        <p className="tag-line">{again(at) ? 'Missed a moment ago. ' : ''}{answer !== null || turned ? `${lesson.id} ${lesson.title}` : `Domain ${lesson.domain}`}</p>
        {item.type === 'card'
          ? <CardQuestion item={item} shown={turned} onShow={() => setTurned(true)} {...(field ? { field } : {})} />
          : <Question item={item} shown={answer !== null} {...(hold ? { hold } : {})} onAnswer={(ok, chosen) => { setAnswer(ok); setPicked(chosen); if (!ok && !again(at)) write(false, chosen); }} />}
        {canArgue && answer === null && <button type="button" className="quiet" aria-pressed={arguing} onClick={() => setArguing(!arguing)}>{arguing ? 'Answer without defending' : 'Defend my answer before the correction'}</button>}
        {answer !== null && (<div className="correction" ref={shown}>
          <div className={`verdict ${answer ? 'yes' : 'no'}`} role="status">
            <strong>{answer ? 'Right' : 'Not this time'}</strong>
            {why && <p><Rich text={why} terms /></p>}
          </div>
          <Mindset text={mindsetOf(item, lesson)} />
        </div>)}
        {canArgue && arguing && answer !== null && words.trim().length > 14 && item.type === 'choice' && <DefenceView item={item} picked={picked ?? item.options.find((o) => o.ok)!.text} words={words.trim()} />}
        {turned && item.type === 'card' && connected && words.trim().length > 7 && <CardCheckView card={item} words={words.trim()} />}
        {(answer === false || turned) && <Hook lesson={item.lesson} />}
        {answer === false && <Miss item={item} picked={picked} />}
        {answer !== null && !placing && <AskAbout item={item} picked={picked} />}
        {answer !== null && (
          <div className="bar">
            <button type="button" className="button" onClick={() => next(answer)}>Continue</button>
            {answer && <button type="button" className="quiet" onClick={() => next(false)}>I was guessing</button>}
          </div>
        )}
        {turned && (
          <div className="bar">
            <button type="button" className="button second" onClick={() => next(false)}>I missed it</button>
            <button type="button" className="button" onClick={() => next(true)}>I had it</button>
          </div>
        )}
      </div>
      {tip && at === 0 && <Tip place={tip} />}
    </section>
  );
}
