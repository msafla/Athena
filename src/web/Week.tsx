import { useState } from 'react';
import type { DayWork, Made } from '../engine/made.ts';
import { DAY, dayOf } from '../engine/progress.ts';
import { planOf, review, type Plan, weekReady } from '../engine/week.ts';
import { Icon, Wait } from './parts.tsx';
import { lib, useApp, useRequest } from './state.ts';
import { MadeView } from './Studio.tsx';

const TO: Record<Exclude<DayWork['do'], 'rest' | 'lesson'>, string> = { review: 'review', calls: 'drill/calls-3', test: 'drill/test-10-0', cards: 'drill/cards', podcast: 'podcasts', crisis: 'crisis' };
const dayName = (date: string) => new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday: 'long' });
/** One line a day. What the app can see is ticked by itself; the learner ticks the rest. */
export function PlanList({ plan }: { plan: Plan }) {
  const { go, record, now } = useApp();
  const today = dayOf(now);
  return (
    <ol className="week">{plan.days.map((d) => (
      <li key={d.day} className={`${d.done ? 'kept' : ''} ${d.date === today ? 'today' : ''}`}>
        <button type="button" role="checkbox" aria-checked={d.done} aria-label={`${dayName(d.date)}: done`} disabled={d.done} onClick={() => record({ k: 'tick', item: `${plan.id}/${d.day}` })}>{d.done && <Icon name="right" size={16} />}</button>
        <span><strong>{d.date === today ? 'Today' : dayName(d.date)}</strong>{d.work}</span>
        {d.date === today && !d.done && d.do !== 'rest' && <button type="button" className="quiet" onClick={() => go(d.do === 'lesson' ? `lesson/${d.lesson}` : TO[d.do as keyof typeof TO])}>Open</button>}
      </li>
    ))}</ol>
  );
}
/** On Today: the review when it is due, then the plan while it lasts. */
export function WeekCard() {
  const { saved, now, connected, send, desk, record } = useApp();
  const request = useRequest();
  const [fresh, setFresh] = useState<Made | null>(null);
  const plan = planOf(saved.facts, lib);
  const running = plan && dayOf(now) <= dayOf(plan.t + 7.5 * DAY) ? plan : undefined;
  const due = connected && weekReady(saved.facts, lib, now);
  if (!due && !running && !fresh) return null;
  return (
    <section className="card">
      {due && !fresh && <><h2>Your week in review</h2><p className="note">What progresses, what holds you back, and seven days of work.</p>
        {!request.busy && <div className="bar"><button type="button" className="button second" onClick={() => request.start('week', (live) => review(send, desk, live), (made) => { setFresh(made); record({ k: 'made', made }); })}>Review my week</button></div>}
        <Wait of={request}>Reading your week…</Wait></>}
      {fresh && <><h2>{fresh.title}</h2><MadeView made={fresh} /></>}
      {running && <><h2>{fresh ? 'The next seven days' : 'Your plan'}</h2><PlanList plan={running} /></>}
    </section>
  );
}
