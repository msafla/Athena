import { type FormEvent, useEffect, useRef, useState } from 'react';
import { type CardCheck, checkCard, converse, type Defence, defend, inFull, type Said, type Weight } from '../engine/ai.ts';
import type { Card, Choice, Item } from '../engine/content.ts';
import { SAID } from '../engine/progress.ts';
import { By, Icon, Wait } from './parts.tsx';
import { Illustration } from './Play.tsx';
import { keepTalk, lib, loadTalk, useApp, useRequest } from './state.ts';
import { Prose, Rich } from './text.tsx';

/** A drawing asked for in so many words, in English or in French. */
export const wantsDrawing = (words: string | undefined): boolean => /\b(draw|sch[eé]mas?|diagrams?|illustrat\w*|sketch|dessin\w*)\b/i.test(words ?? '');
/** Asks once, as soon as it is shown. Leaving the question stops the request: its answer would come too late. */
function useAtOnce(ask: () => void, stop: () => void) {
  const asked = useRef(false);
  useEffect(() => { if (!asked.current) { asked.current = true; ask(); } }, []);
  const latest = useRef(stop);
  latest.current = stop;
  useEffect(() => () => latest.current(), []);
}
const WEIGHTS: Record<Weight, string> = { solid: 'Solid reason', weak: 'Weak reason', missing: 'Nothing said' };
/** What the reasons against the other options are worth. The written correction is already on screen. */
export function DefenceView({ item, picked, words }: { item: Choice; picked: string; words: string }) {
  const { send, desk, record } = useApp();
  const request = useRequest();
  const [found, setFound] = useState<Defence | null>(null);
  const ask = () => { void request.start('defend', (live) => defend(send, desk, item, picked, words, live), setFound); };
  useAtOnce(() => { record({ k: 'defend', lesson: item.lesson, item: item.id, said: words.slice(0, SAID) }); ask(); }, request.stop);
  return (
    <div className="from-tutor">
      <p className="tag-line"><Icon name="tutor" size={18} />Your reasons</p>
      <p className="said">{words}</p>
      <Wait of={request}>Weighing your reasons…</Wait>
      {request.trouble && <button type="button" className="quiet" onClick={ask}>Try again</button>}
      {found && <>
        {found.lucky && <p className="alert"><strong>Right answer, wrong reason.</strong> A close question would catch you.</p>}
        <ul className="notes weights">{found.options.map((o) => <li key={o.text} className={o.weight}><b>{WEIGHTS[o.weight]}</b><strong>{o.text}</strong>{o.say && <span><Rich text={o.say} /></span>}</li>)}</ul>
        <Prose text={found.say} /><By by={found.by} />
      </>}
    </div>
  );
}
/** The tutor's opinion on a definition from memory. The two buttons under it stay the learner's. */
export function CardCheckView({ card, words }: { card: Card; words: string }) {
  const { send, desk } = useApp();
  const request = useRequest();
  const [found, setFound] = useState<CardCheck | null>(null);
  const ask = () => { void request.start('card', (live) => checkCard(send, desk, card, words, live), setFound); };
  useAtOnce(ask, request.stop);
  return (
    <div className="from-tutor">
      <p className="said">{words}</p>
      <Wait of={request}>Comparing with the card…</Wait>
      {request.trouble && <button type="button" className="quiet" onClick={ask}>Try again</button>}
      {found && <><p><strong>{found.had ? 'I would say you had it.' : 'I would say you missed it.'}</strong></p><Prose text={found.say} /><By by={found.by} /></>}
    </div>
  );
}

const inWordsOf = (item: Item, picked?: string): string => (item.type === 'choice' ? inFull(item, picked)
  : item.type === 'order' ? `${item.text}\nRight order: ${item.items.join(', then ')}${picked ? `\nThe learner's order: ${picked}` : ''}`
  : item.type === 'match' ? `${item.text}\nRight pairs: ${item.pairs.map(([a, b]) => `${a}: ${b}`).join('; ')}${picked ? `\nThe learner's wrong pairs: ${picked}` : ''}` : '');
/** A short conversation under a corrected question, which can go on in the tutor's screen. */
export function AskAbout({ item, picked }: { item: Item; picked: string | undefined }) {
  const { connected, send, desk, go } = useApp();
  const request = useRequest();
  const { busy, step, start } = request;
  const [open, setOpen] = useState(false);
  const [talk, setTalk] = useState<Said[]>([]);
  const [words, setWords] = useState('');
  if (!connected || item.type === 'card' || item.type === 'step') return null;
  const lesson = lib.lesson.get(item.lesson)!;
  const answerTo = (history: Said[]) => { void start('about', (live) => converse(send, desk, history, lesson, live), (answer) => setTalk([...history, answer])); };
  const ask = (text: string) => {
    if (busy || !text.trim()) return;
    const history: Said[] = [...talk, { who: 'learner', text: text.trim().slice(0, 4000), ...(talk.length ? {} : { about: inWordsOf(item, picked) }) }];
    setTalk(history); setWords(''); answerTo(history);
  };
  if (!open) return <div className="from-tutor"><button type="button" className="quiet" onClick={() => setOpen(true)}>Ask about this</button></div>;
  const rival = item.type === 'choice' ? picked ?? item.options.find((o) => !o.ok)!.text : '';
  const ideas = [rival ? `Why not "${rival}"?` : 'Why this order and no other?', ...(rival ? ['Change one fact so that another option wins.'] : []), 'Give me a real case.'];
  return (
    <div className="from-tutor about">
      <p className="tag-line"><Icon name="tutor" size={18} />About this question</p>
      {talk.length === 0 && <div className="chips">{ideas.map((i) => <button type="button" key={i} onClick={() => ask(i)}>{i}</button>)}</div>}
      <div className="talk-list" role="log" aria-label="About this question">
        {talk.map((m, i) => (m.who === 'learner' ? <p className="said" key={i}>{m.text}</p> : <div className="answer-of" key={i}><Prose text={m.text} />{m.shown?.map((s, j) => s.type === 'schema' && <Illustration key={j} diagram={s.diagram} lesson={lesson} auto={i === talk.length - 1 && wantsDrawing(talk[i - 1]?.text)} />)}<By by={m.by} /></div>))}
        {busy && step.phase === 'writing' && step.text && <div className="answer-of" aria-hidden="true"><Prose text={step.text} /></div>}
        <Wait of={request}>{step.phase === 'writing' ? 'Writing…' : 'Thinking…'}</Wait>
        {!busy && talk.at(-1)?.who === 'learner' && <button type="button" className="quiet" onClick={() => answerTo(talk)}>Try again</button>}
      </div>
      <form className="ask-line" onSubmit={(e: FormEvent) => { e.preventDefault(); ask(words); }}>
        <input aria-label="Your question about this" value={words} placeholder="Your question" onChange={(e) => setWords(e.target.value)} />
        <button type="submit" className="round" aria-label="Send" disabled={busy !== '' || !words.trim()}><Icon name="send" /></button>
      </form>
      {!busy && talk.at(-1)?.who === 'tutor' && <button type="button" className="quiet" onClick={() => { keepTalk([...loadTalk(), ...talk]); go(`tutor/${item.lesson}`); }}>Go on in Tutor</button>}
    </div>
  );
}
