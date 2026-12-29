import { type FormEvent, useEffect, useRef, useState } from 'react';
import { converse, type Said } from '../engine/ai.ts';
import { mistakes } from '../engine/learner.ts';
import type { Made } from '../engine/made.ts';
import { domainLevel, nextLesson } from '../engine/progress.ts';
import { Connect } from './Connect.tsx';
import { By, Icon, Tip, Wait } from './parts.tsx';
import { Illustration } from './Play.tsx';
import { wantsDrawing } from './Think.tsx';
import { keepTalk, lib, loadTalk, useApp, useRequest } from './state.ts';
import { Prose } from './text.tsx';

/** What the learner may ask, taken from what they did. */
function ideas(app: ReturnType<typeof useApp>, open: string | undefined): string[] {
  const lesson = open ? lib.lesson.get(open) : undefined;
  if (lesson) return [`Question me on ${lesson.title.toLowerCase()}, starting easy.`, 'Draw what I should remember from this lesson.', 'What does the exam like to ask here?', 'Which part of this lesson have I not understood yet?'];
  const missed = mistakes(app.desk, undefined, 1)[0];
  const next = nextLesson(app.progress, lib);
  // The weakest of the domains already begun.
  const begun = app.outline.domains.map((d, i) => ({ name: d.name, level: domainLevel(app.progress, lib, i + 1) })).filter((d) => d.level > 0).sort((a, b) => a.level - b.level)[0];
  return [
    ...(missed ? [`I missed a question in lesson ${missed.lesson}. Help me see why, without giving me the answer.`] : []),
    ...(next ? [`Prepare me for the next lesson, ${next.title.toLowerCase()}: what do I already know that will help?`] : []),
    ...(begun ? [`Draw how the lessons of ${begun.name} hold together, and mark what I know least.`] : []),
    'Draw how Kerberos works, message by message.', 'Give me a scenario where due care and due diligence are both missing.',
  ].slice(0, 4);
}

export function Tutor({ open, first, onAsked }: { open: string | undefined; first: string; onAsked: () => void }) {
  const app = useApp();
  const { connected, send, desk, go, record, say, learnFromTalk } = app;
  const [talk, setTalk] = useState<Said[]>(loadTalk);
  const [words, setWords] = useState('');
  // The message that has just arrived: its schema is brought to life without another tap.
  const [answered, setAnswered] = useState(-1);
  const request = useRequest();
  const { busy, trouble, start, step } = request;
  const [kept, setKept] = useState<ReadonlySet<number>>(new Set());
  const end = useRef<HTMLDivElement>(null);
  const lesson = open ? lib.lesson.get(open) : undefined;
  useEffect(() => { keepTalk(talk); }, [talk]);
  const learn = useRef(learnFromTalk);
  learn.current = learnFromTalk;
  useEffect(() => () => learn.current(), []);
  useEffect(() => { if (talk.length) end.current?.scrollIntoView({ block: 'end' }); }, [talk.length, busy]);

  // Kept at once: the learner may have left this screen meanwhile.
  const answerTo = (history: Said[]) => { void start('talk', (live) => converse(send, desk, history, lesson, live), (answer) => { keepTalk([...history, answer]); setAnswered(history.length); setTalk([...history, answer]); }); };
  const ask = (question: string) => {
    if (busy || !question.trim()) return;
    const history: Said[] = [...talk, { who: 'learner', text: question.trim().slice(0, 4000) }];
    setTalk(history); setWords('');
    answerTo(history);
  };
  const asked = useRef(false);
  useEffect(() => { if (first && connected && !asked.current) { asked.current = true; onAsked(); ask(first); } }, [first, connected]);
  const retry = () => { const last = talk.at(-1); if (last?.who === 'learner') answerTo(talk); };
  const homeOf = (m: Said) => m.lesson ?? m.shown?.find((s) => s.type === 'lesson')?.id;
  const keep = (m: Said, i: number) => {
    const home = homeOf(m);
    if (!home) return;
    const diagram = m.shown?.find((s) => s.type === 'schema')?.diagram;
    const question = talk.slice(0, i).findLast((x) => x.who === 'learner')?.text ?? 'From the tutor';
    const made: Made = { what: 'note', title: diagram?.title ?? (question.length > 70 ? `${question.slice(0, 67)}…` : question), text: m.text, ...(diagram ? { diagram } : {}) };
    record({ k: 'made', lesson: home, made });
    setKept(new Set([...kept, i]));
    say(`Kept in lesson ${home}.`);
  };
  if (!connected) return (<><h1>Your tutor</h1><section className="card narrow"><Connect /></section></>);
  return (
    <div className="tutor-page">
      <div className="run-head"><h1>{lesson ? `Tutor: ${lesson.title}` : 'Your tutor'}</h1>{talk.length > 0 && !busy && <button type="button" className="quiet" onClick={() => { learnFromTalk(); setTalk([]); setKept(new Set()); }}>New conversation</button>}</div>
      {talk.length === 0 && (<>
        <p className="lead">It knows your levels, your mistakes and every lesson. It answers questions with sources, and would rather make you find the answer.</p>
        <ul className="ideas">{ideas(app, open).map((q) => <li key={q}><button type="button" onClick={() => ask(q)}>{q}</button></li>)}</ul>
        <Tip place="tutor" />
      </>)}
      <div className="talk-list" role="log" aria-label="Conversation">
        {talk.map((m, i) => (m.who === 'learner' ? <p className="said" key={i}>{m.text}</p> : (
          <div className="answer-of" key={i}>
            <Prose text={m.text} />
            {m.shown?.map((s, j) => (s.type === 'schema' ? <Illustration key={j} diagram={s.diagram} lesson={lib.lesson.get(homeOf(m) ?? '')} auto={i === answered && j === m.shown!.findIndex((x) => x.type === 'schema') && wantsDrawing(talk[i - 1]?.text)} /> : lib.lesson.has(s.id) && <button type="button" key={j} className="button second" onClick={() => go(`lesson/${s.id}`)}>Open {s.id} {lib.lesson.get(s.id)!.title}</button>))}
            <By by={m.by} />
            {homeOf(m) && <button type="button" className="quiet" disabled={kept.has(i)} onClick={() => keep(m, i)}>{kept.has(i) ? 'Kept' : `Keep in lesson ${homeOf(m)}`}</button>}
          </div>
        )))}
        {busy && step.phase === 'writing' && step.text && <div className="answer-of" aria-hidden="true"><Prose text={step.text} /></div>}
        <Wait of={request}>{step.phase === 'writing' ? 'Writing…' : 'Thinking…'}</Wait>
        {!busy && (trouble || talk.at(-1)?.who === 'learner') && <button type="button" className="quiet" onClick={retry}>Try again</button>}
      </div>
      <form className="writer" onSubmit={(e: FormEvent) => { e.preventDefault(); ask(words); }}>
        <label className="unseen" htmlFor="ask">Your message</label>
        <textarea id="ask" rows={1} value={words} placeholder="Ask, or answer the tutor" onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(words); } }} />
        <button type="submit" className="round" aria-label="Send" disabled={busy !== '' || !words.trim()}><Icon name="send" /></button>
      </form>
      <div ref={end} />
    </div>
  );
}
