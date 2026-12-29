import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { NewBadges } from './Badges.tsx';
import type { Choice, Lesson, NoteKind, Option, Step } from '../engine/content.ts';
import { check, react, type Verdict } from '../engine/ai.ts';
import { PICKED, SAID } from '../engine/progress.ts';
import { copy } from './bridge.ts';
import { By, ChoiceQuestion, Icon, Level, Tip, useKeys, Wait } from './parts.tsx';
import { Runner } from './Runner.tsx';
import { Illustration } from './Play.tsx';
import { levelIn, lib, more, shuffled, sources, useApp, useRequest } from './state.ts';
import { Listen } from './Listen.tsx';
import { MyNotes } from './MyNotes.tsx';
import { lessonScript } from '../engine/speech.ts';
import { Studio } from './Studio.tsx';
import { Out, Prose, Rich } from './text.tsx';
import { tutorPrompt } from './tutor.ts';

const KIND: Record<Step['kind'], string> = { predict: 'Predict', why: 'Explain why', flaw: 'Find the flaw', apply: 'Apply it', connect: 'Connect it' };
const NOTE: Record<NoteKind, string> = { fact: '', new: 'New in 2027', trap: 'Trap', mindset: 'Think like a manager' };

export const Notes = ({ lesson }: { lesson: Lesson }) => (
  <ul className="notes">{lesson.notes.map((n) => <li key={n.text} className={n.kind}>{NOTE[n.kind] && <b>{NOTE[n.kind]}</b>}<Rich text={n.text} terms /></li>)}</ul>
);

/**
 * One question of the dialogue. The learner commits to an answer before seeing options. A miss gets a narrower
 * question, never the answer; after the second miss comes a short explanation, and the idea is tested again.
 */
function Exchange({ step, last, retest, onEnd }: { step: Step; last: boolean; retest: Choice | undefined; onEnd: () => void }) {
  const { record, connected, send, desk } = useApp();
  const request = useRequest();
  const { busy, start } = request;
  const [reply, setReply] = useState('');
  const [by, setBy] = useState<string | undefined>();
  const options = useMemo(() => shuffled(step.options), [step]);
  const [words, setWords] = useState('');
  const [open, setOpen] = useState(false);
  const [misses, setMisses] = useState<Option[]>([]);
  const [found, setFound] = useState<Option | null>(null);
  const [again, setAgain] = useState<boolean | null>(null);
  const told = misses.length >= 2;
  const over = found !== null || (told && (!retest || again !== null));
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) end.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [open, misses.length, found, again]);

  const mine = (first: Option | undefined) => ({ ...(words.trim() ? { said: words.trim().slice(0, SAID) } : {}), ...(first ? { picked: first.text.slice(0, PICKED) } : {}) });
  const choose = (o: Option) => {
    if (found || told || misses.includes(o)) return;
    if (o.ok) { setFound(o); record({ k: 'step', lesson: step.lesson, item: step.id, ok: misses.length === 0, ...mine(misses[0]) }); }
    else { if (misses.length === 1) record({ k: 'step', lesson: step.lesson, item: step.id, ok: false, ...mine(misses[0]) }); setMisses([...misses, o]); }
  };
  useKeys((key) => {
    if (key === 'Enter') { if (!open) setOpen(true); else if (over) onEnd(); else return false; return true; }
    const o = open && !told && !found ? options['123'.indexOf(key)] : undefined;
    if (!o || !'123'.includes(key)) return false;
    choose(o);
    return true;
  });
  return (
    <div className="exchange">
      <p className="tag-line">{KIND[step.kind]}</p>
      <p className="question"><Rich text={step.text} /></p>
      {!open && (
        <div className="commit">
          <label htmlFor="words">Answer in your own words first</label>
          <textarea id="words" rows={2} value={words} onChange={(e) => setWords(e.target.value)} placeholder="Say it aloud, or type it" />
          <div className="bar"><button type="button" className="button" onClick={() => setOpen(true)}>{reply ? 'Show the options' : 'I have my answer'}</button>
            {connected && words.trim().length > 14 && !reply && !busy && <button type="button" className="quiet" onClick={() => start('react', (live) => react(send, desk, lib.lesson.get(step.lesson)!, step.text, words, live), (r) => { setReply(r.say); setBy(r.by); })}>Ask the tutor what it thinks</button>}</div>
          <Wait of={request}>Reading your answer…</Wait>
        </div>
      )}
      {open && words.trim() && <p className="said">{words}</p>}
      {reply && <div className="tutor"><Prose text={reply} /><By by={by} /></div>}
      {open && (
        <ul className="options">{options.map((o, i) => {
          const [missed, good] = [misses.includes(o), found === o || (told && o.ok)];
          return <li key={o.text}><button type="button" disabled={missed || told || found !== null} className={good ? 'good' : missed ? 'bad' : told || found ? 'dim' : ''} onClick={() => choose(o)}><span className="letter">{good || missed ? <Icon name={good ? 'right' : 'wrong'} size={18} /> : 'ABC'[i]}</span>{o.text}</button></li>;
        })}</ul>
      )}
      <div aria-live="polite">
        {misses.map((o) => <p key={o.text} className="tutor">{o.say}</p>)}
        {misses.length === 1 && !found && <p className="note">Think about that question, then choose again.</p>}
        {found && <p className="tutor yes">{found.say}</p>}
        {told && <div className="tutor told"><b>Explanation</b><p><Rich text={step.explain} /></p></div>}
      </div>
      {told && retest && (
        <div className="retest"><p className="tag-line">Same idea, another angle</p>
          <ChoiceQuestion item={retest} shown={again !== null} onAnswer={(ok, picked) => { setAgain(ok); record({ k: 'answer', lesson: retest.lesson, item: retest.id, ok, ...(picked ? { picked: picked.slice(0, PICKED) } : {}) }); }} />
          {again !== null && <p className={`tutor ${again ? 'yes' : ''}`}>{again ? 'Yes. ' : 'Not yet. '}<Rich text={retest.explain} /></p>}
        </div>
      )}
      {over && <div className="bar"><button type="button" className="button" onClick={onEnd}>{last ? 'Teach it back' : 'Next question'}</button></div>}
      <div ref={end} />
    </div>
  );
}

function TeachBack({ lesson, onEnd }: { lesson: Lesson; onEnd: () => void }) {
  const { record, connected, send, desk } = useApp();
  const request = useRequest();
  const { busy, start } = request;
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [words, setWords] = useState('');
  const [open, setOpen] = useState(false);
  const [covered, setCovered] = useState<ReadonlySet<string>>(new Set());
  const points = lesson.notes.filter((n) => n.kind === 'fact');
  const need = Math.ceil(points.length / 2);
  const toggle = (t: string) => { const next = new Set(covered); if (!next.delete(t)) next.add(t); setCovered(next); };
  return (
    <div className="exchange">
      <p className="tag-line">Teach it back</p>
      <p className="question">{lesson.teach}</p>
      {!open ? (
        <div className="commit">
          <label htmlFor="teach">Explain it as if to a colleague, without looking</label>
          <textarea id="teach" rows={5} value={words} onChange={(e) => setWords(e.target.value)} placeholder="Say it aloud, or type it" />
          <div className="bar"><button type="button" className="button" onClick={() => setOpen(true)}>Compare with the key points</button>
            {connected && words.trim().length > 40 && !busy && <button type="button" className="button second" onClick={() => start('check', (live) => check(send, desk, lesson, words, points.map((p) => p.text.replaceAll('**', '')), live), (v) => { setVerdict(v); setCovered(new Set(v.covered.map((n) => points[n - 1]!.text))); setOpen(true); })}>Let the tutor check it</button>}</div>
          <Wait of={request}>Comparing with the key points…</Wait>
          <Tip place="teach" />
        </div>
      ) : (<>
        {words.trim() && <p className="said">{words}</p>}
        {verdict && <div className="tutor"><Prose text={verdict.say} />{verdict.ask && <p><strong>{verdict.ask}</strong></p>}<By by={verdict.by} /></div>}
        <fieldset className="covered"><legend>{verdict ? 'The tutor ticked what it found. Correct it if it is wrong.' : 'Tick only what you really said. Be strict.'}</legend>
          {points.map((n) => <label key={n.text}><input type="checkbox" checked={covered.has(n.text)} onChange={() => toggle(n.text)} /><span><Rich text={n.text} /></span></label>)}
        </fieldset>
        <div className="bar"><button type="button" className="button" onClick={() => { record({ k: 'teach', lesson: lesson.id, ok: covered.size >= need, ...(words.trim() ? { said: words.trim().slice(0, SAID) } : {}) }); record({ k: 'done', lesson: lesson.id }); onEnd(); }}>Finish the lesson</button><span className="muted">{covered.size} of {points.length}, {need} needed</span></div>
      </>)}
    </div>
  );
}

type Mode = 'open' | 'dialogue' | 'check' | 'cards';
export function LessonView({ id }: { id: string }) {
  const { progress, go, say, outline, connected } = useApp();
  const lesson = lib.lesson.get(id)!;
  const [mode, setMode] = useState<Mode>('open');
  const [at, setAt] = useState(0);
  const [notes, setNotes] = useState(false);
  const level = levelIn(progress, id);
  const done = progress.doneAt.has(id);
  const following = lib.lessons[lib.lessons.indexOf(lesson) + 1];
  // Questions the learner has not met yet come first.
  const quiz = useMemo(() => [...lesson.quiz].sort((a, b) => (progress.schedule.get(a.id)?.seen ?? 0) - (progress.schedule.get(b.id)?.seen ?? 0) || a.level - b.level), [lesson, mode]);
  useEffect(() => { if (mode !== 'open') scrollTo({ top: 0 }); }, [mode, at]);

  const start = () => { setAt(0); setNotes(false); setMode('dialogue'); };
  const toTutor = async () => say(await copy(tutorPrompt(lesson, level, progress)) ? 'Copied. Paste it in the AI assistant of your choice.' : 'Copying was refused by this browser.');
  let body: ReactNode;
  if (mode === 'check' || mode === 'cards') {
    body = <Runner key={mode} title={mode === 'check' ? 'Test yourself' : 'Cards'} tip={mode === 'cards' ? 'cards' : 'practice'} items={mode === 'cards' ? shuffled(lesson.cards) : [...quiz, ...lesson.exercises]} onEnd={() => setMode('open')} />;
  } else if (mode === 'dialogue') {
    const step = lesson.steps[at];
    body = (<>
      <div className="meter thin"><div style={{ width: `${(at / (lesson.steps.length + 1)) * 100}%` }} /></div>
      <section className="card">
        {step ? <Exchange key={step.id} step={step} last={at === lesson.steps.length - 1} retest={lesson.quiz[at % lesson.quiz.length]} onEnd={() => setAt(at + 1)} />
          : <TeachBack lesson={lesson} onEnd={() => { setMode('open'); say('Lesson finished. It comes back in your review, from tomorrow on.'); scrollTo({ top: 0 }); }} />}
      </section>
      {step && <div className="bar center"><button type="button" className="quiet" onClick={() => setNotes(!notes)}>{notes ? 'Hide the key points' : 'Just tell me: show the key points'}</button></div>}
      {step && notes && <section className="card"><Notes lesson={lesson} /></section>}
    </>);
  } else {
    const extra = more.get(id)!;
    body = (
      <div className="split">
        <div>
          <NewBadges />
          <section className="card lead-card">
            <p className="essence">{lesson.essence}</p>
            <div className="bar">
              <button type="button" className={done ? 'button second' : 'button'} onClick={start}>{done ? 'Do the dialogue again' : 'Start the dialogue'}</button>
              <button type="button" className={done ? 'button' : 'button second'} onClick={() => setMode('check')}>Test yourself</button>
              <button type="button" className="button second" onClick={() => setMode('cards')}>{lesson.cards.length} cards</button>
            </div>
            {done && <Listen lines={lessonScript(lesson, more.get(id)!)} />}
            {!done && <Tip place="lesson" />}
          </section>
          <details className="card fold" open={done}><summary>Explanation</summary>
            <div className="reading">{extra.explain.map((p) => <p key={p}><Rich text={p} /></p>)}</div>
            <h3 aria-level={2}>In the original documents</h3>
            <ul className="quotes">{extra.quotes.map((q) => { const s = sources.get(q.source)!; return <li key={q.text}><blockquote>“{/^[a-z]/.test(q.text) && '… '}{q.text}”</blockquote><Out url={s.url}>{s.title}<Icon name="out" size={15} /></Out><small>{s.by}</small></li>; })}</ul>
          </details>
          <details className="card fold" open={done}><summary>Schema</summary><Illustration diagram={extra.diagram} lesson={lesson} /><Tip place="schema" /></details>
          <MyNotes lesson={lesson} />
        </div>
        <div>
          <details className="card fold" open={done}><summary>Key points</summary><Notes lesson={lesson} /></details>
          <Studio lesson={lesson} />
          <section className="card">
            <h2>Talk it over</h2>
            {connected ? <div className="bar"><button type="button" className="button second" onClick={() => go(`tutor/${id}`)}>Open the tutor on this lesson</button></div> : (<>
              <p className="note">Without Vibe, you can take this lesson to any AI assistant: the prompt holds the rules of a strict Socratic tutor, the key points and where you stand.</p>
              <div className="bar"><button type="button" className="button second" onClick={toTutor}>Copy the tutor prompt</button></div>
            </>)}
          </section>
          {following && <div className="bar"><button type="button" className="quiet" onClick={() => go(`lesson/${following.id}`)}>Next: {following.id} {following.title}</button></div>}
        </div>
      </div>
    );
  }
  return (<>
    <p className="crumb">Domain {lesson.domain}, {outline.domains[lesson.domain - 1]!.name}</p>
    <div className="lesson-head"><h1>{lesson.id} {lesson.title}</h1><Level value={level} named /></div>
    {mode === 'open' ? body : <div className="narrow">{body}</div>}
  </>);
}
