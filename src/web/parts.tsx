import { type ReactNode, useEffect, useMemo, useState } from 'react';
import type { Card, Choice, Item, Match, Order, Step } from '../engine/content.ts';
import { type Place, tipFor, TRAPS } from '../engine/method.ts';
import { dayOf, LEVELS } from '../engine/progress.ts';
import { MODEL } from '../engine/mistral.ts';
import { type Request, shuffled, useApp } from './state.ts';
import { Rich } from './text.tsx';

const PATHS = {
  today: 'M4 11.500 12 5l8 6.500V20h-5.500v-5h-5v5H4z', learn: 'M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zm0 0V20',
  practice: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zm0 4V12l3 2', progress: 'M5 20v-6m7 6V5m7 15v-10', settings: 'M4 7h9m5 0h2M4 17h3m5 0h8M15.500 4.500v5M9.500 14.500v5',
  back: 'M14.500 5.500 8 12l6.500 6.500', right: 'M5 12.500 10 17.500 19.500 7', wrong: 'M6.500 6.500l11 11m0-11-11 11', next: 'M9.500 5.500 16 12l-6.500 6.500', tutor: 'M4.500 5.500h15v10.500h-8L7 20v-4H4.500z', tip: 'M9 17.500h6M10 20.500h4M12 3.500a5.800 5.800 0 0 0-3.400 10.500c.6.5.9 1.200.9 2h5c0-.8.3-1.500.9-2A5.800 5.800 0 0 0 12 3.500z', close: 'M6.500 6.500l11 11m0-11-11 11', send: 'M4.500 12h14m-5.500-6 6 6-6 6', out: 'M9 5H5v14h14v-4M13 5h6v6m0-6-9 9',
  listen: 'M4.500 9.500v5H8l4.500 4v-13L8 9.500zM15.500 9.200a4 4 0 0 1 0 5.600M18 6.800a7.500 7.500 0 0 1 0 10.400', pause: 'M8.500 6v12M15.500 6v12',
  mind: 'M12 4.500a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15zm0 4.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22',
  play: 'M8 5.500v13l10.500-6.500z', before: 'M18 6v12l-8.500-6zM6.500 6v12', after: 'M6 6v12l8.500-6zM17.500 6v12', podcast: 'M4.500 14v-2a7.500 7.500 0 0 1 15 0v2M4.500 14h3v5.500h-3zM16.500 14h3v5.500h-3z',
  search: 'M10.500 4.500a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm4.500 10.500 5 5',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

/** One piece of advice from research, where it can be used at once. */
export function Tip({ place }: { place: Place }) {
  const { now, go } = useApp();
  const tip = tipFor(place, dayOf(now));
  return <p className="tip"><Icon name="tip" size={20} /><span>{tip.text} <button type="button" onClick={() => go(`method/${tip.method}`)}>Why?</button></span></p>;
}
/** While the tutor thinks, and when it could not answer. */
export function Wait({ of, children }: { of: Request; children: ReactNode }) {
  return <><div aria-live="polite">{of.busy && <p className="wait"><i /><i /><i />{children}</p>}{of.trouble && <p className="alert">{of.trouble}</p>}</div>{of.busy && <Call of={of} />}</>;
}
const PHASES = { thinking: 'thinking', looking: 'looking in the lessons', writing: 'writing', checking: 'solving its own questions, to check them', trying: 'trying it out' };
/** Which model is at work, on what and for how long. Outside the spoken region: the seconds would be read aloud. */
function Call({ of }: { of: Request }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((now - of.since) / 1000));
  const { name, effort } = of.step.model ?? MODEL;
  return <p className="model"><span>{name}, {effort}: {PHASES[of.step.phase]}, {s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`}</span><button type="button" onClick={of.stop}>Stop</button></p>;
}
/** The model that wrote something, as its answer named it. */
export const By = ({ by }: { by: string | undefined }) => (by ? <p className="model">{by}</p> : null);

export const Level = ({ value, named = false }: { value: number; named?: boolean }) => (
  <span className="level" role="img" aria-label={`Level ${value} of 5: ${LEVELS[value]}`}>
    <span className="cells">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= value ? 'on' : ''} />)}</span>
    {named && <span className="level-name">{LEVELS[value]}</span>}
  </span>
);
export const longDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
export const Bar = ({ value, label }: { value: number; label: string }) => (
  <div className="meter" role="img" aria-label={`${label}: ${Math.round(value * 100)}%`}><div style={{ width: `${value * 100}%` }} /></div>
);
export const Row = ({ onClick, children, end, current }: { onClick: () => void; children: ReactNode; end?: ReactNode; current?: boolean }) => (
  <li><button type="button" onClick={onClick} aria-current={current || undefined}><span>{children}</span><span className="end">{end}<Icon name="next" size={18} /></span></button></li>
);

/** Letters and digits choose, Enter goes on. Typing in a field is left alone. */
export function useKeys(act: (key: string) => boolean): void {
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement;
      // A definition is open above the question.
      if (document.querySelector('dialog[open]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || /^(INPUT|TEXTAREA|SELECT)$/.test(on.tagName)) return;
      // Enter on a focused button already presses it.
      if ((e.key === 'Enter' || e.key === ' ') && on.tagName === 'BUTTON') return;
      if (act(e.key)) e.preventDefault();
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  });
}

interface Asked<T> { item: T; /** The answer was given: shows right and wrong. */ shown: boolean; onAnswer: (ok: boolean, /** What was chosen instead of the right answer. */ picked?: string) => void; /** In an exam nothing is revealed. */ silent?: boolean; /** Shown once an option is chosen: the correction waits for the learner. */ hold?: ReactNode }

export function ChoiceQuestion({ item, shown, onAnswer, silent, hold }: Asked<Choice | Step>) {
  const options = useMemo(() => shuffled(item.options), [item]);
  const [picked, setPicked] = useState(-1);
  const answer = (i: number) => { if (!shown && options[i]) { setPicked(i); if (!silent && !hold) onAnswer(options[i].ok, options[i].ok ? undefined : options[i].text); } };
  useKeys((key) => {
    const i = /^[1-4]$/.test(key) ? Number(key) - 1 : 'abcd'.indexOf(key.toLowerCase());
    if (i < 0 || shown) return false;
    answer(i);
    return true;
  });
  return (
    <>
      <p className="question"><Rich text={item.text} /></p>
      <ul className="options">
        {options.map((o, i) => (
          <li key={o.text}>
            <button type="button" disabled={shown} aria-pressed={picked === i} className={shown ? (o.ok ? 'good' : picked === i ? 'bad' : 'dim') : ''} onClick={() => answer(i)}>
              <span className="letter">{shown && (o.ok || picked === i) ? <Icon name={o.ok ? 'right' : 'wrong'} size={18} /> : 'ABCD'[i]}</span><span className="option-text">{o.text}
                {shown && o.ok && <span className="unseen">, right answer</span>}
                {shown && item.type === 'choice' && o.say && <small>{o.trap && <b>{TRAPS[o.trap].name}. </b>}<Rich text={o.say} /></small>}</span>
            </button>
          </li>
        ))}
      </ul>
      {!silent && hold && !shown && picked >= 0 && hold}
      {(silent || (hold && !shown)) && <div className="bar"><button type="button" className="button" disabled={picked < 0} onClick={() => onAnswer(options[picked]!.ok, options[picked]!.ok ? undefined : options[picked]!.text)}>{silent ? 'Confirm and continue' : 'Show the correction'}</button></div>}
    </>
  );
}

export function OrderQuestion({ item, shown, onAnswer, silent }: Asked<Order>) {
  const items = useMemo(() => { let s = shuffled(item.items); while (s.every((x, i) => x === item.items[i])) s = shuffled(item.items); return s; }, [item]);
  const [order, setOrder] = useState<string[]>([]);
  const toggle = (x: string) => setOrder((o) => (o.includes(x) ? o.filter((y) => y !== x) : [...o, x]));
  return (
    <>
      <p className="question"><Rich text={item.text} /></p>
      <p className="note">Tap the items in the right order. Tap again to remove one.</p>
      <ul className="options">
        {items.map((x) => {
          const [mine, true_] = [order.indexOf(x), item.items.indexOf(x)];
          return (
            <li key={x}><button type="button" disabled={shown} aria-pressed={mine >= 0} className={shown ? (mine === true_ ? 'good' : 'bad') : ''} onClick={() => toggle(x)}>
              <span className="letter">{mine >= 0 ? mine + 1 : ''}</span>{x}{shown && mine !== true_ && <em>should be {true_ + 1}</em>}
            </button></li>
          );
        })}
      </ul>
      {!shown && <div className="bar"><button type="button" className="button" disabled={order.length < items.length} onClick={() => { const ok = order.every((x, i) => x === item.items[i]); onAnswer(ok, ok ? undefined : order.join(', then ')); }}>{silent ? 'Confirm and continue' : 'Check'}</button></div>}
    </>
  );
}

export function MatchQuestion({ item, shown, onAnswer, silent }: Asked<Match>) {
  const right = useMemo(() => shuffled(item.pairs.map((p) => p[1])), [item]);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  return (
    <>
      <p className="question"><Rich text={item.text} /></p>
      <ul className="pairs">
        {item.pairs.map(([left, true_]) => (
          <li key={left} className={shown ? (chosen[left] === true_ ? 'good' : 'bad') : ''}>
            <label><span>{left}</span>
              <select value={chosen[left] ?? ''} disabled={shown} onChange={(e) => setChosen((c) => ({ ...c, [left]: e.target.value }))}>
                <option value="" disabled>Choose…</option>
                {right.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
            {shown && chosen[left] !== true_ && <em>{true_}</em>}
          </li>
        ))}
      </ul>
      {!shown && <div className="bar"><button type="button" className="button" disabled={Object.keys(chosen).length < item.pairs.length} onClick={() => { const missed = item.pairs.filter(([l, r]) => chosen[l] !== r); onAnswer(!missed.length, missed.length ? missed.map(([l]) => `${l}: ${chosen[l]}`).join('; ') : undefined); }}>{silent ? 'Confirm and continue' : 'Check'}</button></div>}
    </>
  );
}

export function CardQuestion({ item, shown, onShow, field }: { item: Card; shown: boolean; onShow: () => void; /** Where the learner may write first. */ field?: ReactNode }) {
  useKeys((key) => { if (shown || (key !== 'Enter' && key !== ' ')) return false; onShow(); return true; });
  return (
    <>
      <p className="question"><Rich text={item.front} /></p>
      {shown ? <p className="answer"><Rich text={item.back} /></p> : <>{field}<div className="bar"><button type="button" className="button" onClick={onShow}>I have my answer: show it</button></div></>}
    </>
  );
}
export function Question(props: Asked<Exclude<Item, Card>>) {
  const { item } = props;
  if (item.type === 'order') return <OrderQuestion {...props} item={item} />;
  if (item.type === 'match') return <MatchQuestion {...props} item={item} />;
  return <ChoiceQuestion {...props} item={item} />;
}
export const explanation = (item: Item): string => (item.type === 'choice' || item.type === 'step' ? item.explain : item.type === 'order' ? item.items.map((x, i) => `${i + 1}.\u00a0${x}`).join('  ') : '');
/** The reflex to keep from a question, under its correction. */
export function Mindset({ text }: { text: string }) {
  const { go } = useApp();
  return text ? <div className="mindset"><p className="mindset-head"><Icon name="mind" size={18} /><strong>CISSP mindset</strong><button type="button" onClick={() => go('mindset')}>What is it?</button></p><p><Rich text={text} /></p></div> : null;
}
