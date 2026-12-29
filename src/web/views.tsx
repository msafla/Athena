import { type ChangeEvent, useEffect, useMemo, useState } from 'react';
import { BackupReminder, useSave } from './Backup.tsx';
import { LICENCES } from './licences.ts';
import { BadgeCard, NewBadges } from './Badges.tsx';
import { UpdateNews, VersionCard } from './Update.tsx';
import { isCall, type Item, testable } from '../engine/content.ts';
import { drill, readNumber } from '../engine/drills.ts';
import { placement, series } from '../engine/exam.ts';
import { CHANGE } from '../engine/outline.ts';
import { CALLS, callsToday, dayOf, domainLevel, dueItems, interleave, isExam, LEVELS, isWork, nextLesson, overall, pace, pausedYesterday, SESSION, streak, TARGET } from '../engine/progress.ts';
import { read } from '../engine/store.ts';
import { brief } from '../engine/ai.ts';
import type { Place } from '../engine/method.ts';
import { ON_PHONE, save } from './bridge.ts';
import { allPlays, joinPlays } from './plays.ts';
import { WeekCard } from './Week.tsx';
import { Connect } from './Connect.tsx';
import { MemoryCard } from './Memory.tsx';
import { ExamReport, newExam } from './Exam.tsx';
import { longDay, Bar, By, Icon, Level, Row, Tip, useKeys, Wait } from './parts.tsx';
import { Runner } from './Runner.tsx';
import { Shield } from './Shield.tsx';
import { Listen } from './Listen.tsx';
import { Extra, MadeView, toAsk, TrapTraining } from './Studio.tsx';
import { cardScript } from '../engine/speech.ts';
import { ServerCard } from './Gate.tsx';
import { SERVED } from './shelf.ts';
import { keptFor, levelIn, lib, loadCrisis, loadExam, shuffled, useApp, useRequest } from './state.ts';
import { Out, Prose } from './text.tsx';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What Android writes in a date field changes with its version, blank or a pattern. The phone shows our own text, and the field above it, unseen, opens the calendar. */
const ExamDate = ({ value, min, onChange }: { value: string; min?: string; onChange: (day: string) => void }) => {
  const field = <input type="date" value={value} min={min} onChange={(e) => onChange(e.target.value)} />;
  return ON_PHONE ? <span className="date"><span aria-hidden="true">{value ? longDay(value) : 'Choose'}</span>{field}</span> : field;
};

/** Asked once a day, even if it fails: the learner can ask again. */
let askedOn = '';
function DayNote() {
  const { saved, record, send, desk, connected, now, askTutor } = useApp();
  const request = useRequest();
  const { trouble, start } = request;
  const today = dayOf(now);
  const note = saved.facts.findLast((f) => f.made?.what === 'brief' && dayOf(f.t) === today)?.made;
  const ready = connected && saved.facts.some((f) => f.ok === false);
  const write = () => { askedOn = today; void start('brief', (live) => brief(send, desk, live), (made) => record({ k: 'made', made })); };
  useEffect(() => { if (ready && !note && askedOn !== today) write(); }, [ready, note, today]);
  if (!ready) return null;
  return (
    <section className="day-note">
      <p className="tag-line"><Icon name="tutor" size={18} />From your tutor, today</p>
      {note && <><h2>{note.title}</h2><Prose text={note.text} /><By by={note.by} /><div className="bar"><button type="button" className="quiet" onClick={() => askTutor(`About your note of today, "${note.title}": question me on it.`)}>Work on it together</button></div></>}
      <Wait of={request}>Looking at your latest answers…</Wait>
      {trouble && <button type="button" className="quiet" onClick={write}>Try again</button>}
    </section>
  );
}
function Plan() {
  const { saved, change } = useApp();
  const [words, setWords] = useState(saved.settings.plan);
  const [open, setOpen] = useState(false);
  if (saved.settings.plan && !open) return <p className="plan"><Icon name="today" size={20} /><span>{saved.settings.plan}</span><button type="button" className="quiet" onClick={() => setOpen(true)}>Change</button></p>;
  return (
    <form className="plan" onSubmit={(e) => { e.preventDefault(); change({ plan: words.trim().slice(0, 160) }); setOpen(false); }}>
      <label className="stack"><span>When and where will you study?</span><input value={words} maxLength={160} placeholder="After coffee, at my desk" onChange={(e) => setWords(e.target.value)} /></label>
      <button type="submit" className="button second" disabled={!words.trim() && !saved.settings.plan}>Keep</button>
    </form>
  );
}

export function Today() {
  const { progress, saved, now, go, change, weights, connected } = useApp();
  const due = dueItems(progress, lib, now);
  const lesson = nextLesson(progress, lib);
  const rhythm = pace(progress, lib, saved.settings.examDay, now);
  const today = dayOf(now);
  const doneToday = [...progress.doneAt.values()].filter((t) => dayOf(t) === today).length;
  const run = streak(progress.days, now);
  const fresh = progress.days.size === 0;
  const calls = callsToday(saved.facts, lib, now);
  const exam = loadExam();
  const percent = Math.round(overall(progress, lib, weights) * 100);
  const ready = lib.lessons.filter((l) => levelIn(progress, l.id) >= TARGET).length;
  return (
    <>
    <section className="hero band">
      <div>
        <h1>{fresh ? 'Learn by answering' : rhythm ? `${plural(rhythm.daysLeft, 'day')} to your exam` : 'Today'}</h1>
        <p className="lead">{fresh ? 'Athena asks before it explains. You reason, it pushes back, and what you miss returns until you know it.'
          : <>{ready} of {lib.lessons.length} lessons ready for the exam{run > 1 && <>, <span className="whole">{run}-day</span> streak</>}.{run > 1 && pausedYesterday(progress.days, now) && ' Yesterday is forgiven: a little work today keeps the streak.'}</>}</p>
      </div>
      <button type="button" className="to-map" aria-label={`Open your progress: ${percent}%`} onClick={() => go('progress')}><Shield percent={percent} /></button>
    </section>
    <div className="split">
      <div>
        <UpdateNews />
        <NewBadges />
        <BackupReminder />
        <ol className="agenda">
          {exam && <li className="now"><h2>An exam is in progress</h2><p>{exam.answers.length} answered. Its clock is running.</p><div className="bar"><button type="button" className="button" onClick={() => go('exam')}>Resume</button></div></li>}
          {fresh && <li className="now"><h2>Find out where you stand</h2><p>16 questions, about 12 minutes, corrected as you go. It decides which domain comes first.</p><div className="bar"><button type="button" className="button" onClick={() => go('placement')}>Start the placement test</button></div></li>}
          {!fresh && (
            <li className={due.length ? 'now' : 'done'}><h2>Review</h2>
              <p>{due.length ? `${due.length > SESSION ? `The ${SESSION} that need it most. The others can wait.` : `${plural(due.length, 'question')} due.`} Recall comes before anything new.` : 'Nothing is due now.'}</p>
              {due.length > 0 && <div className="bar"><button type="button" className="button" onClick={() => go('review')}>Review {Math.min(due.length, SESSION)}</button></div>}
            </li>
          )}
          {lesson && (
            <li className={!fresh && !due.length ? 'now' : ''}><h2>{fresh ? 'Or start with a lesson' : 'Learn'}</h2>
              <p><strong>{lesson.id} {lesson.title}</strong><br />{lesson.essence}</p>
              <div className="bar"><button type="button" className={due.length || fresh ? 'button second' : 'button'} onClick={() => go(`lesson/${lesson.id}`)}>Open the lesson</button>
                {rhythm && rhythm.lessonsLeft > 0 && <span className="muted">{doneToday} of {rhythm.perDay} today</span>}</div>
              {rhythm?.late && <p className="note">At this date you'd need {rhythm.perDay} lessons a day. Start with your weakest domains, or move the exam.</p>}
            </li>
          )}
          {!fresh && (
            <li className={calls >= CALLS ? 'done' : ''}><h2>Think like a manager</h2>
              <p>{calls >= CALLS ? 'Done for today.' : `${plural(CALLS - calls, 'decision')} where several options are reasonable. You learn why the others fail.`}</p>
              {calls < CALLS && <div className="bar"><button type="button" className="button second" onClick={() => go(`drill/calls-${CALLS - calls}`)}>Decide</button></div>}
            </li>
          )}
        </ol>
        <Tip place={fresh ? 'lesson' : 'today'} />
      </div>
      <div>
        <WeekCard />
        <DayNote />
        {!connected && !fresh && <section className="card"><h2>Add a tutor</h2><p className="note">Connect Vibe: it reads your results, explains your mistakes and draws schemas for you.</p><div className="bar"><button type="button" className="button second" onClick={() => go('tutor')}>Connect Vibe</button></div></section>}
        {!saved.settings.examDay && (
          <section className="card"><h2>When is your exam?</h2>
            <p className="note">Sets your pace, your last reviews and the outline: a new one applies from {longDay(CHANGE)}.</p>
            <label className="field"><span>Exam date</span><ExamDate value="" min={today} onChange={(day) => { if (day >= today) change({ examDay: day, examDaySetAt: Date.now() }); }} /></label>
          </section>
        )}
        <Plan />
      </div>
    </div>
    </>
  );
}

/** Two steps, because nothing brings the answers back but a saved file. */
function StartOver({ domain }: { domain?: number }) {
  const { startOver, saved } = useApp();
  const [asking, setAsking] = useState(false);
  const none = !saved.facts.some((f) => isWork(f) && (!domain || f.lesson?.startsWith(`${domain}.`)));
  if (none) return domain ? null : <p className="note">Nothing to start over: you have not answered yet.</p>;
  if (!asking) return <button type="button" className="link danger" onClick={() => setAsking(true)}>{domain ? 'Start this domain over' : 'Start all domains over'}</button>;
  return (<div className="start-over">
    <p>{domain ? `Your answers, levels and reviews of domain ${domain} are erased, with the badges they earned. Exams already taken stay.` : 'All your answers, levels, reviews, badges and exams are erased, with what the tutor remembers of you.'} Your notes{domain ? '' : ', your exam date'} and what the tutor wrote stay.</p>
    <div className="bar"><button type="button" className="button danger-button" onClick={() => { startOver(domain); setAsking(false); }}>{domain ? `Start domain ${domain} over` : 'Start over from zero'}</button><button type="button" className="quiet" onClick={() => setAsking(false)}>Cancel</button></div>
  </div>);
}

export function Learn() {
  const { progress, outline, go } = useApp();
  const [words, setWords] = useState('');
  const query = words.trim().toLowerCase();
  const found = useMemo(() => {
    if (query.length < 2) return [];
    return lib.lessons.map((l) => {
      const head = `${l.id} ${l.title}`.toLowerCase().includes(query);
      const line = l.notes.find((n) => n.text.toLowerCase().includes(query))?.text ?? l.cards.map((c) => `${c.front}: ${c.back}`).find((t) => t.toLowerCase().includes(query));
      return { l, head, line: line?.replaceAll('**', '') };
    }).filter((x) => x.head || x.line).sort((a, b) => Number(b.head) - Number(a.head));
  }, [query]);
  const around = (line: string) => { const i = Math.max(0, line.toLowerCase().indexOf(query) - 40); return `${i ? '…' : ''}${line.slice(i, i + 130)}${line.length > i + 130 ? '…' : ''}`; };
  return (<>
    <h1>Learn</h1>
    <p className="lead">{lib.lessons.length} lessons for the 62 objectives of the {outline.label}.</p>
    <div className="finder"><Icon name="search" size={20} /><input type="search" aria-label="Search lessons" placeholder="Search: Kerberos, RPO, Biba…" value={words} onChange={(e) => setWords(e.target.value)} /></div>
    {query.length < 2 && <button type="button" className="card to-podcasts" onClick={() => go('podcasts')}><Icon name="podcast" size={28} /><span><strong>Podcasts</strong><small>One for each domain, for a walk or a commute</small></span><Icon name="next" size={18} /></button>}
    {query.length >= 2 ? (
      <section className="card"><h2>{plural(found.length, 'lesson')}</h2><ul className="rows">{found.map(({ l, line }) => <Row key={l.id} onClick={() => go(`lesson/${l.id}`)}>{l.id} {l.title}{line && <small>{around(line)}</small>}</Row>)}</ul></section>
    ) : <div className="columns">{outline.domains.map((d, i) => {
      const own = lib.lessons.filter((l) => l.domain === i + 1);
      return (
        <details className="card fold" key={d.name}>
          <summary><span className="domain-name"><span>{i + 1}. {d.name}</span><small>{own.filter((l) => progress.doneAt.has(l.id)).length} of {own.length} lessons, {d.weight}% of the exam</small></span></summary>
          <ul className="rows">{own.map((l) => <Row key={l.id} onClick={() => go(`lesson/${l.id}`)} end={<Level value={levelIn(progress, l.id)} />}>{l.id} {l.title}</Row>)}</ul>
          <StartOver domain={i + 1} />
        </details>
      );
    })}</div>}
  </>);
}

export function Practice({ onExam }: { onExam: () => void }) {
  const { go, outline, progress, saved, connected } = useApp();
  const written = toAsk(saved.facts).length;
  const [count, setCount] = useState(25);
  const [domain, setDomain] = useState(0);
  const size = Math.min(count, domain ? lib.lessons.filter((l) => l.domain === domain).flatMap(testable).length : count);
  const running = loadExam();
  const weak = [...progress.schedule].filter(([id, s]) => s.streak === 0 && lib.item.has(id) && isExam(lib.item.get(id)!)).length;
  return (<>
    <h1>Practice</h1>
    <p className="lead">{lib.lessons.reduce((n, l) => n + testable(l).length, 0)} test questions, written for this app. None comes from the real exam.</p>
    <div className="split"><div>
    <section className="card"><h2>Short test</h2><p className="note">Each answer is corrected at once, with its explanation and the way to think. No clock.</p>
      <div className="choice" role="group" aria-label="Number of questions">{[10, 25, 50].map((n) => <button type="button" key={n} aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>)}</div>
      <label className="field"><span>Domain</span><select value={domain} onChange={(e) => setDomain(Number(e.target.value))}><option value={0}>All, weighted</option>{outline.domains.map((d, i) => <option key={d.name} value={i + 1}>{i + 1}. {d.name}</option>)}</select></label>
      <div className="bar"><button type="button" className="button" onClick={() => go(`drill/test-${size}-${domain}`)}>Start</button></div>
    </section>
    <section className="card"><h2>Manager's calls</h2><p className="note">Decisions where every option is reasonable. The exam wants what a manager would do, not what a technician would type. The correction says why each other option fails, and the mindset page counts the traps that catch you.</p><div className="bar"><button type="button" className="button" onClick={() => go('drill/calls-10')}>Decide 10 times</button><button type="button" className="button second" onClick={() => go('mindset')}>The mindset</button></div><TrapTraining /></section>
    {connected && <section className="card"><h2>Crisis room</h2><p className="note">Six decisions in your own words, under pressure. What you decide changes what follows.</p><div className="bar"><button type="button" className="button" onClick={() => go('crisis')}>{loadCrisis() ? 'Resume the crisis' : 'Enter'}</button></div></section>}
    <section className="card"><h2>Full mock exam</h2>
      <p className="note">100 to 150 questions in 3 hours, adaptive, no way back, and corrected at the end only, like the real one. It stops once the result is clear. The scoring imitates the real one, whose details ISC2 keeps secret. Best kept for the last weeks: each one uses a good part of the questions.</p>
      <div className="bar">{running ? <button type="button" className="button" onClick={() => go('exam')}>Resume the exam in progress</button> : <button type="button" className="button second" onClick={() => onExam()}>Start the mock exam</button>}</div>
    </section>
    <Tip place="exam" />
    </div><div>
    <section className="card"><h2>Drills</h2><ul className="rows">
      <Row onClick={() => go('drill/numbers')}>Calculations<small>SLE, ALE, value of a safeguard, number of keys, RTO</small></Row>
      <Row onClick={() => go('drill/order')}>Orders and matches<small>Phases, layers, models: the exam's drag and drop items</small></Row>
      <Row onClick={() => go('drill/cards')}>Cards<small>Definitions to recall, outside the exam format. 20 at a time, the least known first</small></Row>
      <Row onClick={() => go('drill/listen')}>Listen and answer<small>The 20 least known cards read aloud, with time to answer. For a walk or a commute</small></Row>
      {written > 0 && <Row onClick={() => go('drill/tutor')}>Your tutor's questions<small>{plural(written, 'question')} written from your mistakes. They don't change your levels</small></Row>}
      <Row onClick={() => go('drill/missed')}>What I missed<small>{weak ? plural(weak, 'item') : 'Nothing for now'}</small></Row>
      <Row onClick={() => go('placement')}>Placement test<small>16 questions, two for each domain</small></Row>
    </ul></section>
    <Tip place="practice" />
    </div></div>
  </>);
}

function Numbers({ onEnd }: { onEnd: () => void }) {
  const [asked, setAsked] = useState(() => drill());
  const [words, setWords] = useState('');
  const [shown, setShown] = useState(false);
  const [score, setScore] = useState([0, 0]);
  const value = readNumber(words);
  const ok = Math.abs(value - asked.answer) < 0.01;
  const check = () => { if (!Number.isNaN(value) && !shown) { setShown(true); setScore(([a, b]) => [a! + 1, b! + (ok ? 1 : 0)]); } };
  const next = () => { setAsked(drill()); setWords(''); setShown(false); };
  useKeys((key) => { if (key !== 'Enter' || !shown) return false; next(); return true; });
  return (
    <section className="narrow"><div className="run-head"><h2>Calculations</h2><span className="muted">{score[1]} of {score[0]} right</span></div>
      <form className="card" onSubmit={(e) => { e.preventDefault(); if (shown) next(); else check(); }}>
        <p className="tag-line">{asked.name}</p><p className="question">{asked.text}</p>
        <label className="field"><span>Your answer</span><input inputMode="text" autoComplete="off" value={words} readOnly={shown} onChange={(e) => setWords(e.target.value)} /></label>
        {shown && <div className={`verdict ${ok ? 'yes' : 'no'}`} role="status"><strong>{ok ? 'Right' : `The answer is ${asked.unit === '$' ? '$' : ''}${asked.answer.toLocaleString('en-US')}`}</strong><p>{asked.how}</p></div>}
        <div className="bar"><button type="submit" className="button" disabled={!shown && Number.isNaN(value)}>{shown ? 'Another one' : 'Check'}</button><button type="button" className="quiet" onClick={onEnd}>Stop</button></div>
      </form></section>
  );
}

export function Session({ kind }: { kind: string }) {
  const { progress, now, back, saved, weights } = useApp();
  const [written] = useState(() => (kind === 'tutor' ? shuffled(toAsk(saved.facts)).slice(0, 10) : []));
  const [items] = useState((): Item[] => {
    const known = (i: Item) => progress.schedule.get(i.id);
    const [, count, domain] = /^test-(\d+)-(\d)$/.exec(kind) ?? [];
    if (count) return series(newExam('fixed', Math.min(Number(count), 50), Number(domain) ? [Number(domain)] : [1, 2, 3, 4, 5, 6, 7, 8], weights), lib, progress).map((id) => lib.item.get(id)!);
    const [, calls] = /^calls-(\d+)$/.exec(kind) ?? [];
    // The least seen first, then those of finished lessons.
    if (calls) return interleave(shuffled(lib.lessons.flatMap((l) => l.quiz.filter(isCall))).sort((a, b) => (known(a)?.seen ?? 0) - (known(b)?.seen ?? 0) || Number(progress.doneAt.has(b.lesson)) - Number(progress.doneAt.has(a.lesson))).slice(0, Math.min(Number(calls), SESSION)));
    switch (kind) {
      case 'review': return dueItems(progress, lib, now, SESSION);
      case 'placement': return placement(lib).map((id) => lib.item.get(id)!);
      case 'order': return interleave(shuffled(lib.lessons.flatMap((l) => l.exercises))).sort((a, b) => (known(a)?.seen ?? 0) - (known(b)?.seen ?? 0)).slice(0, 10);
      case 'listen': case 'cards': return interleave(shuffled((progress.doneAt.size ? lib.lessons.filter((l) => progress.doneAt.has(l.id)) : lib.lessons).flatMap((l) => l.cards)).sort((a, b) => Number((known(b)?.due ?? 0) <= now) - Number((known(a)?.due ?? 0) <= now) || (known(a)?.streak ?? -1) - (known(b)?.streak ?? -1)).slice(0, SESSION));
      default: return interleave([...progress.schedule].filter(([, s]) => s.streak === 0).sort((a, b) => b[1].missed - a[1].missed).map(([id]) => lib.item.get(id)).filter((i) => i !== undefined).filter(isExam)).slice(0, SESSION);
    }
  });
  if (kind === 'tutor') return <div className="narrow"><h1>Your tutor's questions</h1><section className="card"><Extra questions={written} /></section></div>;
  if (kind === 'listen') return <div className="narrow"><h1>Listen and answer</h1><section className="card"><p className="note">You hear a question, then six seconds of silence. Answer aloud before the second voice does. Nothing is recorded: this doesn't change your levels.</p><Listen lines={cardScript(items.filter((i) => i.type === 'card'), (id) => lib.lesson.get(id)!.title)} /></section></div>;
  if (kind === 'numbers') return <Numbers onEnd={back} />;
  const title = { review: 'Review', placement: 'Placement test', order: 'Orders and matches', cards: 'Cards' }[kind] ?? (kind.startsWith('test-') ? 'Short test' : kind.startsWith('calls-') ? "Manager's calls" : 'What I missed');
  const tip = ({ review: 'review', order: 'mix', cards: 'cards' } as Record<string, Place>)[kind] ?? (kind === 'placement' ? undefined : kind.startsWith('test-') ? 'practice' : kind.startsWith('calls-') ? 'calls' : 'miss');
  return <div className="narrow"><Runner title={title} items={items} onEnd={back} placing={kind === 'placement'} {...(tip ? { tip } : {})} defending={kind.startsWith('calls-')} /></div>;
}

export function ProgressView() {
  const { progress, outline, weights, go, saved } = useApp();
  const levels = lib.lessons.map((l) => levelIn(progress, l.id));
  const ready = levels.filter((n) => n >= TARGET).length;
  const reviews = keptFor(saved.facts).filter((k) => k.made.what === 'week' || k.made.what === 'crisis').slice(0, 12);
  const debriefed = keptFor(saved.facts).find((k) => k.made.what === 'debrief');
  return (<>
    <h1>Progress</h1>
    <p className="lead">{ready} of {levels.length} lessons at level {TARGET} or more, the target before the exam.</p>
    <div className="split even"><div className="map-side">
      <Shield percent={Math.round(overall(progress, lib, weights) * 100)} live />
      <p className="note">One plate for each lesson, one sector for each domain, clockwise from the top. Tap a plate to open its lesson. The percentage is weighted like the exam.</p>
    </div><div>
    <section className="card"><h2>Skill map</h2>
      {outline.domains.map((d, i) => (
        <div className="map" key={d.name}>
          <div className="map-head"><span>{i + 1}. {d.name}</span><strong>{domainLevel(progress, lib, i + 1).toFixed(1)}</strong></div>
          <div className="map-cells">{lib.lessons.filter((l) => l.domain === i + 1).map((l) => { const n = levelIn(progress, l.id); return <button type="button" key={l.id} className={`l${n}`} title={`${l.id} ${l.title}: ${LEVELS[n]}`} aria-label={`${l.id} ${l.title}, level ${n}`} onClick={() => go(`lesson/${l.id}`)}>{l.id.slice(2)}</button>; })}</div>
        </div>
      ))}
      <ul className="legend">{LEVELS.map((name, n) => <li key={name}><i className={`l${n}`} />{n} {name}</li>)}</ul>
      <details className="fold"><summary>How levels are earned</summary><ul className="notes">
        <li>2: you finished the dialogue, or got one test question right.</li><li>3: two different questions right.</li><li>4: three, at least one of them without having just read the lesson.</li>
        <li>5: four, two of them recalled later, one hard, and you taught the lesson back.</li><li>A miss from level 3 up lowers the level. Self-graded cards never raise it, nor do the tutor's own questions.</li></ul></details>
    </section></div></div>
    <section className="card"><h2>Test answers by domain</h2>
      {progress.accuracy.size ? <ul className="domains">{outline.domains.map((d, i) => { const [asked, right] = progress.accuracy.get(i + 1) ?? [0, 0]; return asked > 0 && <li key={d.name}><span>{d.name}</span><strong>{Math.round((right / asked) * 100)}% <small>of {asked}</small></strong><Bar value={right / asked} label={d.name} /></li>; })}</ul>
        : <p className="note">Answer a few test questions to see this.</p>}
    </section>
    <BadgeCard />
    {reviews.length > 0 && <section className="card"><h2>Reviews</h2>{reviews.map((k) => <details className="fold made" key={k.id}><summary><span><small>{k.made.what === 'week' ? 'Your week' : 'Crisis'}, {longDay(dayOf(k.t))}</small>{k.made.title}</span></summary><MadeView made={k.made} /></details>)}</section>}
    {progress.exams.length > 0 && <section className="card"><h2>Tests and exams</h2>{debriefed && <details className="fold made"><summary><span><small>Latest exam debrief, {longDay(dayOf(debriefed.t))}</small>{debriefed.made.title}</span></summary><MadeView made={debriefed.made} /></details>}{[...progress.exams].reverse().slice(0, 12).map((e) => <details className="fold" key={e.t}><summary><span className="domain-name"><span>{e.result.kind === 'cat' ? 'Mock exam' : 'Short test'}, {Math.round((e.result.right / e.result.asked) * 100)}%</span><small>{longDay(dayOf(e.t))}</small></span></summary><ExamReport r={e.result} /></details>)}</section>}
    <p className="note">{plural(saved.facts.filter(isWork).length, 'action')} recorded on {plural(progress.days.size, 'day')}.</p>
  </>);
}

export function SettingsView() {
  const { saved, change, join, erase, say, outline, now, go, connected } = useApp();
  const write = useSave();
  const [asking, setAsking] = useState(false);
  const today = dayOf(now);
  const open = async (e: ChangeEvent<HTMLInputElement>) => {
    const field = e.target;
    const file = field.files?.[0];
    if (!file) return;
    try { const text = await file.text(); const added = join(read(text)); await joinPlays((JSON.parse(text) as { plays?: unknown }).plays); say(added ? `${plural(added, 'action')} added from the other device.` : 'Already up to date.'); } catch (error) { say(error instanceof Error ? error.message : 'This file could not be read.'); }
    field.value = '';
  };
  return (<>
    <h1>Settings</h1>
    <div className="split even"><div>
    <section className="card"><h2>Tutor</h2><Connect /></section>
    {connected && <MemoryCard />}
    <section className="card"><h2>Exam</h2>
      <label className="field"><span>Exam date</span><ExamDate value={saved.settings.examDay} onChange={(day) => change({ examDay: day, examDaySetAt: Date.now() })} /></label>
      {saved.settings.examDay !== '' && saved.settings.examDay < today && <p className="note">This date is in the past.</p>}
      <p className="note">In use: {outline.label}. Exams from {longDay(CHANGE)} follow the new one. The 62 objectives stay; weights and some topics change, marked "New in 2027" in the lessons.</p>
    </section>
    <section className="card"><h2>PC and phone</h2>
      <p className="note">Progress stays on each device. To bring both level: save the file here, send it to the other device, open it there. Then the same the other way. Nothing is lost or counted twice. The file holds your answers, what you wrote in the lessons, what the tutor made for you and what it remembers, never your Mistral key.</p>
      <div className="bar"><button type="button" className="button" onClick={write}>Save my progress</button>
        <label className="button second file">Open a progress file<input type="file" accept="application/json,.json" onChange={open} /></label></div>
      <p className="note">It is also your backup: {SERVED ? 'without your passphrase, nobody can open what this server keeps, not even you.' : <>clearing the {ON_PHONE ? "app's data" : 'browser data'} erases your progress.</>}</p>
    </section>
    </div><div>
    <section className="card"><h2>How to revise</h2><p className="note">What research supports, what it doesn't, and what this app does with it.</p><div className="bar"><button type="button" className="button second" onClick={() => go('method')}>Read it</button></div></section>
    <section className="card"><h2>Appearance</h2><div className="choice" role="group" aria-label="Appearance">{(['auto', 'light', 'dark'] as const).map((t) => <button type="button" key={t} aria-pressed={saved.settings.theme === t} onClick={() => change({ theme: t })}>{{ auto: 'Automatic', light: 'Light', dark: 'Dark' }[t]}</button>)}</div></section>
    {!ON_PHONE && <section className="card"><h2>Keyboard</h2><p className="note">1 to 4 or A to D: choose. Enter: go on. On a card, Enter shows it, 1 means missed, 2 means known.</p></section>}
    {SERVED && <ServerCard />}
    <VersionCard />
    <section className="card"><h2>Start over</h2>
      <p className="note">Save your progress first if you may want it back. To start one domain over, open it in Learn.</p>
      <StartOver />
      <p className="note">Erasing also removes your notes, what the tutor made for you and your settings.</p>
      {asking ? <div className="bar"><button type="button" className="button danger-button" onClick={() => { erase(); setAsking(false); }}>Erase everything on this device</button><button type="button" className="quiet" onClick={() => setAsking(false)}>Keep it</button></div>
        : <button type="button" className="link danger" onClick={() => setAsking(true)}>Erase everything</button>}
    </section>
    <section className="card"><h2>About</h2>
      <p className="note">The dialogue follows the rules of the "socratic-tutor" skill by Jane Street (MIT licence). Objectives and weights come from the ISC2 exam outlines. Lessons and questions were written for this app with the help of AI; each explanation names its sources and quotes them word for word. They were not reviewed by a certified professional: when in doubt, the quoted source decides. Typeface: Poppins (OFL 1.1).</p>
      <p className="note">CISSP and ISC2 are marks of ISC2, Inc. This app is independent and not endorsed by ISC2. It works offline. The network serves the tutor, once you connect it, and the daily look for a new version, which you can turn off.</p>
      <p className="note">Athena is open source, under the MIT licence, and comes without warranty: <Out url="https://github.com/msafla/Athena">github.com/msafla/Athena</Out></p>
      {LICENCES.map(([name, text]) => <details className="fold licence" key={name}><summary>{name}</summary><pre>{text}</pre></details>)}
    </section>
    </div></div>
  </>);
}
