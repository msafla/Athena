import { useEffect, useState } from 'react';
import { NewBadges } from './Badges.tsx';
import { mindsetOf } from '../engine/content.ts';
import { debrief } from '../engine/ai.ts';
import { TRAPS } from '../engine/method.ts';
import { type Exam, finished, minutesLeft, pick, result } from '../engine/exam.ts';
import { type ExamResult, PICKED } from '../engine/progress.ts';
import type { Made } from '../engine/made.ts';
import { Bar, explanation, Mindset, Question, Tip, Wait } from './parts.tsx';
import { keepExam, lib, loadExam, useApp, useRequest } from './state.ts';
import { MadeView } from './Studio.tsx';
import { planOf } from '../engine/week.ts';
import { PlanList } from './Week.tsx';
import { Rich } from './text.tsx';

export const newExam = (kind: Exam['kind'], count: number, domains: number[], weights: number[]): Exam => ({
  kind, domains, weights, startedAt: Date.now(), answers: [], current: '',
  ...(kind === 'cat' ? { min: 100, max: 150, minutes: 180 } : { min: count, max: count, minutes: Math.ceil(count * 1.3) }),
});

const clock = (minutes: number) => { const s = Math.max(0, Math.round(minutes * 60)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export function ExamReport({ r }: { r: ExamResult }) {
  const { outline } = useApp();
  return (<>
    <p className="big">{r.right} <small>of {r.asked} right, {r.minutes} min</small></p>
    {r.kind === 'cat' && <p className="lead">{r.above ? 'Above the simulated passing line.' : 'Below the simulated passing line.'} ISC2 does not publish its scoring: read this as a trend, not a forecast.</p>}
    <ul className="domains">{r.domains.map(([asked, right], i) => asked > 0 && <li key={outline.domains[i]!.name}><span>{outline.domains[i]!.name}</span><strong>{right}/{asked}</strong><Bar value={right / asked} label={outline.domains[i]!.name} /></li>)}</ul>
  </>);
}

/** The causes behind the misses of one exam, and a week of work. Also kept in Progress. */
function Debrief({ r, missed }: { r: ExamResult; missed: string[] }) {
  const { send, desk, record, askTutor, saved } = useApp();
  const plan = planOf(saved.facts, lib);
  const request = useRequest();
  const [made, setMade] = useState<Made | null>(null);
  return (
    <section className="card"><h2>{made ? made.title : 'Debrief with your tutor'}</h2>
      {made ? <><MadeView made={made} />{plan && <><h3>Your week</h3><PlanList plan={plan} /></>}<div className="bar"><button type="button" className="button second" onClick={() => askTutor(`My exam debrief says:\n${made.text}\nQuestion me on the first cause.`)}>Work on it together</button></div></>
        : <><p className="note">It reads all {missed.length} misses together, names what they share, and plans your week. You find it again in Progress, and the plan in Today.</p>
          {!request.busy && <div className="bar"><button type="button" className="button second" onClick={() => request.start('debrief', (live) => debrief(send, desk, r, missed, live), (m) => { setMade(m); record({ k: 'made', made: m }); })}>Find what my mistakes share</button></div>}
          <Wait of={request}>Reading your {missed.length} misses…</Wait></>}
    </section>
  );
}

/** The exam in progress survives closing the app. Its clock keeps running, as in the real one. */
export function ExamView({ first, onEnd }: { first: Exam | undefined; onEnd: () => void }) {
  const { record, progress, go, connected } = useApp();
  const [exam, setExam] = useState<Exam | undefined>(() => {
    const e = first ?? loadExam();
    return e && !e.current ? { ...e, current: pick(e, lib, progress) } : e;
  });
  const [report, setReport] = useState<{ r: ExamResult; missed: string[] } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!report) keepExam(exam); }, [exam, report]);
  useEffect(() => { scrollTo({ top: 0 }); }, [exam?.answers.length, report]);

  const close = (e: Exam) => {
    if (report) return;
    const r = result(e, Date.now());
    if (r.asked) record({ k: 'exam', exam: r });
    keepExam(undefined);
    setReport({ r, missed: e.answers.filter((a) => !a.ok).map((a) => a.item) });
  };
  const late = exam !== undefined && !report && minutesLeft(exam, now) <= 0;
  useEffect(() => { if (late && exam) close(exam); }, [late]);

  if (report) {
    return (<>
      <h1>Exam finished</h1>
      <section className="card">{report.r.asked ? <ExamReport r={report.r} /> : <p className="lead">No question was answered, so there is no result and nothing is recorded.</p>}</section>
      <NewBadges />
      {connected && report.missed.length > 0 && <Debrief r={report.r} missed={report.missed} />}
      {report.missed.length > 0 && <Tip place="miss" />}
      {report.missed.length > 0 && <h2 className="section-head">Your {report.missed.length} mistakes</h2>}
      {report.missed.map((id) => {
        const item = lib.item.get(id)!;
        if (item.type === 'card' || item.type === 'step') return null;
        return (
          <details className="card fold" key={id}><summary>{item.text}</summary>
            {item.type === 'choice' && <p className="answer">{item.options.find((o) => o.ok)!.text}</p>}
            {item.type === 'match' && <ul className="notes">{item.pairs.map(([l, r]) => <li key={l}><strong>{l}</strong>: {r}</li>)}</ul>}
            <p><Rich text={explanation(item)} /></p>
            {item.type === 'choice' && item.options.some((o) => !o.ok && o.say) && <ul className="notes fails">{item.options.filter((o) => !o.ok && o.say).map((o) => <li key={o.text}><strong>{o.text}</strong><span>{o.trap && <b>{TRAPS[o.trap].name}. </b>}{o.say}</span></li>)}</ul>}
            <Mindset text={mindsetOf(item, lib.lesson.get(item.lesson)!)} />
            <button type="button" className="link" onClick={() => go(`lesson/${item.lesson}`)}>Go to {item.lesson} {lib.lesson.get(item.lesson)!.title}</button>
          </details>
        );
      })}
      <div className="bar"><button type="button" className="button" onClick={onEnd}>Finish</button></div>
    </>);
  }
  const item = exam && lib.item.get(exam.current);
  if (!exam || !item || item.type === 'card' || item.type === 'step') {
    return <section className="card"><h1>No exam in progress</h1><div className="bar"><button type="button" className="button" onClick={onEnd}>Back to practice</button></div></section>;
  }
  const answer = (ok: boolean, picked?: string) => {
    record({ k: 'answer', lesson: item.lesson, item: item.id, ok, ...(picked ? { picked: picked.slice(0, PICKED) } : {}) });
    const next: Exam = { ...exam, answers: [...exam.answers, { item: item.id, domain: lib.lesson.get(item.lesson)!.domain, level: item.level, ok }] };
    next.current = finished(next, Date.now()) ? '' : pick(next, lib, progress);
    if (next.current) setExam(next); else close(next);
  };
  return (<>
    <div className="run-head"><h1>Question {exam.answers.length + 1}<small> {exam.kind === 'cat' ? 'of 100 to 150' : `of ${exam.max}`}</small></h1><span className="clock" role="timer">{clock(minutesLeft(exam, now))}</span></div>
    <section className="card" key={item.id}><Question item={item} shown={false} silent onAnswer={answer} /></section>
    <p className="note">The tutor is silent during a test. As in the real exam, you can't come back to an earlier question. The clock runs even if you close the app.</p>
    {leaving
      ? <div className="bar"><button type="button" className="button second" onClick={() => close(exam)}>Yes, end the exam</button><button type="button" className="quiet" onClick={() => setLeaving(false)}>Keep going</button></div>
      : <button type="button" className="quiet" onClick={() => setLeaving(true)}>End now</button>}
  </>);
}
