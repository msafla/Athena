import { useState } from 'react';
import { make, train } from '../engine/ai.ts';
import { askedId, flagged, focus } from '../engine/learner.ts';
import { type Fact, PICKED, SAID } from '../engine/progress.ts';
import { TRAPS } from '../engine/method.ts';
import type { Item, Lesson } from '../engine/content.ts';
import type { Asked, Made, MadeKind } from '../engine/made.ts';
import { By, ChoiceQuestion, Icon, Mindset, Row, Wait } from './parts.tsx';
import { Illustration } from './Play.tsx';
import { Listen } from './Listen.tsx';
import { talkScript } from '../engine/speech.ts';
import { type Kept, keptFor, lib, useApp, useRequest } from './state.ts';
import { Prose, Rich } from './text.tsx';

const NAMES: Record<MadeKind, string> = { explain: 'Explanation', schema: 'Schema', hook: 'Memory hooks', analogy: 'Analogy', compare: 'Look-alikes', quiz: 'Questions', term: 'Term', miss: 'A mistake', note: 'From the tutor', brief: 'Note', talk: 'Conversation', notes: 'Your notes, checked', debrief: 'Exam debrief', week: 'Weekly review', crisis: 'Crisis review' };
const ASKS: ['explain' | 'schema' | 'hook' | 'analogy' | 'compare' | 'quiz' | 'talk', string][] = [['explain', 'Explain it to me'], ['schema', 'Draw a schema'], ['hook', 'Memory hooks'], ['analogy', 'An analogy'], ['compare', 'What gets confused'], ['quiz', '4 more questions'], ['talk', 'A conversation to hear']];

type Placed = Asked & { lesson?: string };
/** The tutor's questions, without those that the learner found wrong. */
export function toAsk(facts: Fact[]): Placed[] {
  const wrong = flagged(facts);
  return keptFor(facts).flatMap((k) => (k.made.questions ?? []).map((q) => ({ ...q, ...(k.lesson ? { lesson: k.lesson } : {}) }))).filter((q) => !wrong.has(askedId(q)));
}
/** Tells the tutor that a question is wrong, and why. */
function Flag({ q, onDone }: { q: Placed; onDone: () => void }) {
  const { record, say } = useApp();
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  if (!open) return <button type="button" className="quiet" onClick={() => setOpen(true)}>This question is wrong</button>;
  return (
    <form className="flag" onSubmit={(e) => { e.preventDefault(); record({ k: 'flag', item: askedId(q), ...(q.lesson ? { lesson: q.lesson } : {}), ...(why.trim() ? { said: why.trim().slice(0, SAID) } : {}) }); say('Removed. The tutor will know why.'); onDone(); }}>
      <label className="stack"><span>What is wrong with it? You may leave this empty.</span><input value={why} maxLength={SAID} onChange={(e) => setWhy(e.target.value)} /></label>
      <button type="submit" className="button second">Remove it</button>
    </form>
  );
}
export function Extra({ questions: all }: { questions: Placed[] }) {
  const { saved, record } = useApp();
  const [questions] = useState(() => { const wrong = flagged(saved.facts); return all.filter((q) => !wrong.has(askedId(q))); });
  const [at, setAt] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  // A missed question returns at the end, until it is right. Only the first answer counts.
  const [list, setList] = useState(questions);
  const q = list[at];
  if (!questions.length) return <p className="note">You found these questions wrong: they are no longer asked.</p>;
  if (!q) return <div className="bar"><strong>{right} of {questions.length} right</strong><button type="button" className="quiet" onClick={() => { setList(questions); setAt(0); setRight(0); }}>Again</button></div>;
  const item = { type: 'choice' as const, id: '', lesson: '', level: 1, mindset: '', ...q };
  return (
    <div key={at}>
      <p className="tag-line">{at < questions.length ? `${at + 1} of ${questions.length}` : `Again, ${list.length - at} left`}</p>
      <ChoiceQuestion item={item} shown={answer !== null} onAnswer={(ok, picked) => { setAnswer(picked ?? ''); if (at < questions.length) record({ k: 'asked', item: askedId(q), ok, ...(q.lesson ? { lesson: q.lesson } : {}), ...(picked ? { picked: picked.slice(0, PICKED) } : {}) }); if (!ok) setList([...list, q]); else if (at < questions.length) setRight(right + 1); }} />
      {answer !== null && <><div className={`verdict ${answer ? 'no' : 'yes'}`} role="status"><strong>{answer ? 'Not this time' : 'Right'}</strong>{q.explain && <p><Rich text={q.explain} /></p>}</div>
        <Mindset text={q.mindset ?? ''} />
        <div className="bar"><button type="button" className="button" onClick={() => { setAnswer(null); setAt(at + 1); }}>Continue</button><Flag q={q} onDone={() => { const id = askedId(q); setList(list.filter((x, i) => i <= at || askedId(x) !== id)); setAnswer(null); setAt(at + 1); }} /></div></>}
    </div>
  );
}
function Talk({ text }: { text: string }) {
  const lines = talkScript(text);
  return <><Listen lines={lines} /><details className="fold"><summary>Read it</summary><ol className="script">{lines.map((l, i) => <li key={i} className={l.second ? 'second' : ''}>{l.text}</li>)}</ol></details></>;
}
export const MadeView = ({ made, lesson, fresh = false }: { made: Made; lesson?: string | undefined; /** Written just now. */ fresh?: boolean }) => <>{made.what === 'talk' ? <Talk text={made.text} /> : made.text && <Prose text={made.text} />}{made.diagram && <Illustration diagram={made.diagram} lesson={lesson ? lib.lesson.get(lesson) : undefined} auto={fresh && (made.what === 'schema' || made.what === 'term')} />}{made.questions && <Extra questions={made.questions.map((q) => ({ ...q, ...(lesson ? { lesson } : {}) }))} />}{made.lessons && <ToLessons ids={made.lessons} />}<By by={made.by} /></>;
function ToLessons({ ids }: { ids: string[] }) {
  const { go } = useApp();
  return <ul className="rows">{ids.flatMap((id) => lib.lesson.get(id) ?? []).map((l) => <Row key={l.id} onClick={() => go(`lesson/${l.id}`)}>{l.id} {l.title}</Row>)}</ul>;
}

function KeptItem({ kept, open }: { kept: Kept; open: boolean }) {
  const { record } = useApp();
  return (
    <details className="fold made" open={open}>
      <summary><span><small>{NAMES[kept.made.what]}</small>{kept.made.title}</span></summary>
      <MadeView made={kept.made} lesson={kept.lesson} fresh={open} />
      <button type="button" className="quiet" onClick={() => record({ k: 'drop', item: kept.id })}>Remove</button>
    </details>
  );
}
/** What the tutor writes for one lesson, from its content and from what the learner did in it. */
export function Studio({ lesson }: { lesson: Lesson }) {
  const { saved, record, send, desk, connected, go } = useApp();
  const request = useRequest();
  const { busy, start } = request;
  const [latest, setLatest] = useState(0);
  const kept = keptFor(saved.facts, lesson.id);
  return (
    <section className="card studio">
      <h2>Made for you</h2>
      {connected ? (<>
        <p className="note">The tutor writes from this lesson and from your answers in it. What it makes stays here. It can be wrong: the sources above decide.</p>
        <div className="chips">{ASKS.map(([what, name]) => <button type="button" key={what} disabled={busy !== ''} onClick={() => start(name, (live) => make(send, desk, what, lesson, '', live), (made) => { setLatest(Date.now()); record({ k: 'made', lesson: lesson.id, made }); })}>{name}</button>)}</div>
        <Wait of={request}>{busy}…</Wait>
      </>) : (<>
        <p className="note">Connect Vibe to get explanations, schemas and questions written from your own mistakes.</p>
        <div className="bar"><button type="button" className="button second" onClick={() => go('settings')}>Connect Vibe</button></div>
      </>)}
      {kept.map((k, i) => <KeptItem key={k.id} kept={k} open={i === 0 && k.t >= latest && latest > 0} />)}
    </section>
  );
}

/** New decisions on the trap that catches the learner most. They stay in the lesson where it did. */
export function TrapTraining() {
  const { connected, send, desk, record } = useApp();
  const request = useRequest();
  const [made, setMade] = useState<Made | null>(null);
  const [home, setHome] = useState('');
  const at = focus(desk);
  if (!connected || (!at && !made)) return null;
  return (
    <div className="from-tutor">
      {at && !request.busy && <><p className="note">Your most frequent trap: <strong>{TRAPS[at.trap].name}</strong>.</p><div className="bar"><button type="button" className="button second" onClick={() => { setMade(null); void request.start('train', (live) => train(send, desk, live), (t) => { setHome(t.lesson); setMade(t.made); record({ k: 'made', lesson: t.lesson, made: t.made }); }); }}>{made ? 'Write 3 others' : 'Train on it: 3 new decisions'}</button></div></>}
      <Wait of={request}>Writing decisions for you…</Wait>
      {made && <MadeView key={made.questions?.[0]?.text} made={made} lesson={home} />}
    </div>
  );
}

/** The memory hook written for this lesson, at the moment when memory has just failed or been tested. */
export function Hook({ lesson }: { lesson: string }) {
  const { saved } = useApp();
  const hook = keptFor(saved.facts, lesson).find((k) => k.made.what === 'hook');
  return hook ? <details className="fold hook"><summary>{hook.made.title}</summary><Prose text={hook.made.text} /></details> : null;
}

/** After a wrong answer: why this option was tempting, for this learner. */
export function Miss({ item, picked }: { item: Item; picked: string | undefined }) {
  const { connected, send, desk, record } = useApp();
  const request = useRequest();
  const { busy, start } = request;
  const [made, setMade] = useState<Made | null>(null);
  if (!connected || item.type === 'card') return null;
  const lesson = lib.lesson.get(item.lesson)!;
  const right = item.type === 'order' ? item.items.join(', then ') : item.type === 'match' ? item.pairs.map(([a, b]) => `${a}: ${b}`).join('; ') : item.options.find((o) => o.ok)!.text;
  if (made) return <div className="from-tutor"><p className="tag-line"><Icon name="tutor" size={18} />Kept in lesson {lesson.id}</p><MadeView made={made} lesson={lesson.id} /></div>;
  return (
    <div className="from-tutor">
      {!busy && <button type="button" className="quiet" onClick={() => start('miss', (live) => make(send, desk, 'miss', lesson, `${item.text}\nChosen: ${picked ?? 'nothing'}\nRight: ${right}`, live), (m) => { setMade(m); record({ k: 'made', lesson: lesson.id, made: m }); })}>Why did I choose this?</button>}
      <Wait of={request}>Reading your answer…</Wait>
    </div>
  );
}
