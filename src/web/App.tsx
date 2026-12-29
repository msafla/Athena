import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Exam } from '../engine/exam.ts';
import { outlineFor } from '../engine/outline.ts';
import { compute, dayOf, dueItems, forget, SESSION } from '../engine/progress.ts';
import { EMPTY, merge, type Saved } from '../engine/store.ts';
import { abandon, addTo, advance, NOTHING } from '../engine/later.ts';
import type { Desk } from '../engine/learner.ts';
import { batch, hasAccess, send, tellTheme } from './bridge.ts';
import { ExamView, newExam } from './Exam.tsx';
import { LessonView } from './Lesson.tsx';
import { Icon, type IconName } from './parts.tsx';
import { MiniPlayer, Podcasts, PodcastView } from './Podcast.tsx';
import { MethodView, MindsetView } from './MethodView.tsx';
import { Owl } from './Shield.tsx';
import { type App as AppState, AppContext, keep, keepExam, keepTalk, keepCrisis, keepLater, lib, loadLater, load, recover, markTalkRead, more, type NewFact, sources, unreadTalk } from './state.ts';
import { CrisisView } from './Crisis.tsx';
import { clearPlays } from './plays.ts';
import { TermSheet } from './Term.tsx';
import { Tutor } from './Tutor.tsx';
import { Learn, Practice, ProgressView, Session, SettingsView, Today } from './views.tsx';

const VIEWS = ['today', 'learn', 'practice', 'tutor', 'progress', 'settings', 'method', 'podcasts', 'podcast', 'crisis', 'mindset', 'lesson', 'review', 'placement', 'exam', 'drill'];
/** An address that means nothing, or that was cut, opens Today. */
const place = () => {
  let address = '';
  try { address = decodeURIComponent(location.hash.replace(/^#\/?/, '')); } catch { /* a broken % sign */ }
  const [view = '', part = ''] = address.split('/');
  const known = VIEWS.includes(view) && (view !== 'lesson' || lib.lesson.has(part)) && (view !== 'podcast' || /^[1-8]$/.test(part));
  return known ? { view, part } : { view: 'today', part: '' };
};
const TABS: [string, IconName, string][] = [['today', 'today', 'Today'], ['learn', 'learn', 'Learn'], ['practice', 'practice', 'Practice'], ['tutor', 'tutor', 'Tutor'], ['progress', 'progress', 'Progress']];

export function App() {
  const [saved, setSaved] = useState<Saved>(load);
  const [at, setAt] = useState(place);
  const [now, setNow] = useState(Date.now);
  const [message, setMessage] = useState('');
  const [full, setFull] = useState(false);
  const [exam, setExam] = useState<Exam | undefined>();
  const [connected, setConnected] = useState(false);
  const [term, setTerm] = useState('');
  const [question, setQuestion] = useState('');
  const latest = useRef(saved);
  useEffect(() => { void hasAccess().then(setConnected); }, []);

  /** Two windows may be open: what the other one wrote is joined, never replaced. */
  const update = useCallback((how: (s: Saved) => Saved, fresh = false) => {
    const told = how(fresh ? latest.current : merge(latest.current, load()));
    const next = { ...told, facts: forget(told.facts) };
    latest.current = next;
    setSaved(next);
    setNow(Date.now());
    setFull(!keep(next, fresh));
  }, []);
  useEffect(() => { void recover(update); }, [update]);
  useEffect(() => {
    const follow = () => { setTerm(''); setAt(place()); setNow(Date.now()); };
    const wake = () => { if (document.visibilityState === 'visible') setNow(Date.now()); };
    addEventListener('popstate', follow);
    document.addEventListener('visibilitychange', wake);
    const minute = setInterval(wake, 60_000);
    void navigator.storage?.persist?.().catch(() => false);
    return () => { removeEventListener('popstate', follow); document.removeEventListener('visibilitychange', wake); clearInterval(minute); };
  }, []);
  const theme = saved.settings.theme;
  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const paint = () => { const dark = theme === 'dark' || (theme === 'auto' && system.matches); document.documentElement.dataset.theme = dark ? 'dark' : 'light'; tellTheme(dark); };
    paint();
    system.addEventListener('change', paint);
    return () => system.removeEventListener('change', paint);
  }, [theme]);
  useEffect(() => { if (!message) return; const t = setTimeout(() => setMessage(''), 6000); return () => clearTimeout(t); }, [message]);

  const go = useCallback((hash: string) => {
    // An open definition gives its place in the history to the next screen.
    if (history.state?.sheet) history.replaceState({ inside: true }, '', `#/${hash}`);
    // A second tap on the same tab only goes to the top: Back still leaves it at once.
    else if ((location.hash || '#/today') !== `#/${hash}`) history.pushState({ inside: true }, '', `#/${hash}`);
    setTerm(''); setAt(place()); setMessage(''); scrollTo({ top: 0 });
  }, []);
  const back = useCallback(() => { if (history.state?.inside) history.back(); else go('today'); }, [go]);
  const progress = useMemo(() => compute(saved.facts, lib, saved.settings.examDay), [saved.facts, saved.settings.examDay]);
  const outline = outlineFor(saved.settings.examDay, dayOf(now));
  const desk = useMemo((): Desk => ({ lib, more, sources, facts: saved.facts, progress, settings: saved.settings, outline, now }), [saved, progress, outline, now]);
  const latestDesk = useRef(desk);
  latestDesk.current = desk;
  const learning = useRef(false);
  /** Reads what the batches brought back and leaves the next one. Nobody waits for it, and a failure is silent. */
  const learn = async () => {
    const start = loadLater();
    if (!connected || learning.current || (!start.job && !start.queue)) return;
    learning.current = true;
    try {
      const { state, memory } = await advance(start, { batch, send, desk: () => latestDesk.current, now: Date.now() });
      const now = loadLater();
      // Erased or forgotten meanwhile: nothing comes back.
      if (!now.job && !now.queue) { if (state.job) void abandon(batch, state.job.id); return; }
      // What was added during the call comes after what it started from.
      keepLater(now.queue === start.queue ? state : addTo(state, now.queue.startsWith(start.queue) ? now.queue.slice(start.queue.length).trim() : now.queue));
      if (memory) app.record({ k: 'memory', memory });
    } finally { learning.current = false; }
  };
  const learnFrom = (happened: string) => { if (connected) { keepLater(addTo(loadLater(), happened)); void learn(); } };
  const dropLater = () => { const { job } = loadLater(); keepLater(NOTHING); if (job) void abandon(batch, job.id); };
  const latestLearn = useRef(learn);
  latestLearn.current = learn;
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') void latestLearn.current(); };
    look();
    document.addEventListener('visibilitychange', look);
    const often = setInterval(look, 5 * 60_000);
    return () => { document.removeEventListener('visibilitychange', look); clearInterval(often); };
  }, [connected]);
  const app: AppState = {
    learnFrom,
    learnFromTalk: () => {
      const fresh = unreadTalk();
      if (fresh.length < 4) return;
      markTalkRead();
      learnFrom(fresh.map((m) => `${m.who === 'learner' ? 'Learner' : 'Tutor'}: ${m.text}`).join('\n\n'));
    },
    desk, connected, send, setConnected,
    openTerm: (words) => { if (!history.state?.sheet) history.pushState({ inside: true, sheet: true }, ''); setTerm(words); },
    askTutor: (text, lesson) => { setQuestion(text); go(lesson ? `tutor/${lesson}` : 'tutor'); },
    saved, progress, outline, weights: outline.domains.map((d) => d.weight), now, go, back, say: setMessage,
    record: (fact: NewFact) => { const t = Date.now(); if (fact.k === 'memory' && !fact.memory?.lines.length) dropLater(); update((s) => ({ ...s, facts: [...(fact.k === 'note' || fact.k === 'memory' ? s.facts.filter((f) => f.k !== fact.k || f.lesson !== fact.lesson) : s.facts), { id: `${t.toString(36)}${Math.random().toString(36).slice(2, 8)}`, t, ...fact }] })); },
    change: (settings) => update((s) => ({ ...s, settings: { ...s.settings, ...settings } })),
    join: (other) => { const before = latest.current.facts.length; update((s) => merge(s, other)); return Math.max(0, latest.current.facts.length - before); },
    startOver: (domain) => {
      if (!domain) { keepExam(undefined); keepCrisis(undefined); dropLater(); keepTalk([]); }
      app.record({ k: 'reset', item: domain ? String(domain) : 'all', ...(domain ? { days: [...progress.days] } : {}) });
      if (!domain) go('today');
      setMessage(domain ? `Domain ${domain} starts over.` : 'You start over, from zero.');
    },
    erase: () => { keepExam(undefined); keepCrisis(undefined); dropLater(); keepTalk([]); void clearPlays(); update(() => ({ app: 'athena', version: 1, settings: { ...EMPTY, theme }, facts: [] }), true); go('today'); setMessage('Progress erased on this device.'); },
  };
  const { view, part } = at;
  const due = dueItems(progress, lib, now).length;
  const tab = view === 'lesson' || view === 'podcasts' || view === 'podcast' ? 'learn' : view === 'drill' || view === 'crisis' || view === 'mindset' || view === 'exam' || view === 'placement' ? 'practice' : view === 'review' || view === 'method' ? 'today' : view;
  const deep = !TABS.some(([id]) => id === view);
  const screen = () => {
    if (view === 'lesson') return <LessonView key={part} id={part} />;
    if (view === 'learn') return <Learn />;
    if (view === 'practice') return <Practice onExam={() => { setExam(newExam('cat', 0, [1, 2, 3, 4, 5, 6, 7, 8], app.weights)); go('exam'); }} />;
    if (view === 'exam') return <ExamView key={exam?.startedAt ?? 0} first={exam} onEnd={() => { setExam(undefined); go('practice'); }} />;
    if (view === 'tutor') return <Tutor key={part} open={lib.lesson.has(part) ? part : undefined} first={question} onAsked={() => setQuestion('')} />;
    if (view === 'method') return <MethodView open={part} />;
    if (view === 'podcasts') return <Podcasts />;
    if (view === 'podcast') return <PodcastView key={part} domain={Number(part)} />;
    if (view === 'crisis') return <CrisisView />;
    if (view === 'mindset') return <MindsetView />;
    if (view === 'progress') return <ProgressView />;
    if (view === 'settings') return <SettingsView />;
    if (view === 'review' || view === 'placement') return <><h1 className="unseen">{view === 'review' ? 'Review' : 'Placement test'}</h1><Session key={view} kind={view} /></>;
    if (view === 'drill') return <><h1 className="unseen">Practice</h1><Session key={part} kind={part} /></>;
    return <Today />;
  };
  return (
    <AppContext value={app}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <header className="top">
        {deep && <button type="button" className="round" aria-label="Back" onClick={back}><Icon name="back" /></button>}
        <button type="button" className={`brand ${deep ? 'deep' : ''}`} aria-label="Athena, home" onClick={() => go('today')}><Owl /><span>Athena</span></button>
        <nav aria-label="Main">
          {TABS.map(([id, icon, name]) => <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}><Icon name={icon} /><span>{name}</span>{id === 'today' && due > 0 && <b className="count" aria-label={`${due} to review`}>{Math.min(due, SESSION)}</b>}</button>)}
        </nav>
        <button type="button" className="round end-of-top" aria-label="Settings" aria-current={view === 'settings' ? 'page' : undefined} onClick={() => go('settings')}><Icon name="settings" /></button>
      </header>
      <main id="main" tabIndex={-1}>
        {full && <p className="alert" role="alert">This device refuses to store more. Save your progress in Settings before closing.</p>}
        {screen()}
      </main>
      {view !== 'podcast' && <MiniPlayer />}
      {term && <TermSheet key={term} term={term} onClose={() => history.back()} />}
      <div className="toast" role="status">{message && <p>{message}</p>}</div>
    </AppContext>
  );
}
