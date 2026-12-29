import { useEffect, useState } from 'react';
import { FILE, newer, PAGE, type Update } from '../engine/update.ts';
import { dayOf } from '../engine/progress.ts';
import { askLatest, installLatest, ON_PHONE } from './bridge.ts';
import { useApp } from './state.ts';
import { SERVED, shelf } from './shelf.ts';
import { Out } from './text.tsx';

declare const __VERSION__: string;
const KEY = 'athena.update';
interface Kept { off?: boolean; /** The last day GitHub answered. */ day?: string; tried?: number; answer?: string }
const AGAIN = 10 * 60_000;
const kept = (): Kept => { try { return JSON.parse(shelf.getItem(KEY) ?? '{}') as Kept; } catch { return {}; } };
const keep = (k: Kept) => { try { shelf.setItem(KEY, JSON.stringify(k)); } catch { /* it will be asked again */ } };

const WHY: Record<string, string> = {
  ALLOW: 'Allow Athena to install apps in the screen that just opened, come back, then touch Install again.',
  NETWORK: 'The download did not finish. Check the connection and try again.',
  DAMAGED: 'The file received is not the one that was published. Nothing was installed.',
  INSTALL: 'Android refused the installation. Nothing has changed.',
};

function Offer({ update }: { update: Update }) {
  const [step, setStep] = useState('');
  const [busy, setBusy] = useState(false);
  const install = async () => {
    setBusy(true); setStep('Downloading…');
    try { setStep(await installLatest((n) => setStep(n < 100 ? `Downloading, ${n}%` : 'Installing. Athena closes at the end: open it again.')) ? 'Installed.' : ''); }
    catch (e) { setStep(WHY[e instanceof Error ? e.message : ''] ?? 'The update could not be installed.'); }
    setBusy(false);
  };
  return (<>
    {update.notes.length > 0 && <ul className="notes">{update.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    <div className="bar">{ON_PHONE ? <button type="button" className="button" disabled={busy} onClick={install}>Install version {update.version}</button> : SERVED ? null : <Out className="button" url={FILE}>Download version {update.version}</Out>}
      <Out className="quiet" url={PAGE}>See it on GitHub</Out></div>
    {SERVED && <><p className="note">In the folder of your compose.yaml, run these two lines. Your progress stays.</p><pre className="lines">{`curl -fsSLO ${PAGE}/download/compose.yaml\ndocker compose up -d`}</pre></>}
    <p className="note" role="status">{step || (SERVED ? '' : ON_PHONE ? 'Your progress stays.' : 'Save your progress first, then put the new file in place of the old one.')}</p>
  </>);
}

/** On Today, only when there is something new. */
export function UpdateNews() {
  const { now } = useApp();
  const [found, setFound] = useState<Update | undefined>(() => { const k = kept(); return k.off ? undefined : newer(k.answer ?? '', __VERSION__); });
  const today = dayOf(now);
  const turn = Math.floor(now / AGAIN);
  useEffect(() => {
    const k = kept();
    // Once a day. Without an answer, because there was no network or Athena was closed, again a little later.
    if (k.off || k.day === today || Math.abs(Date.now() - (k.tried ?? 0)) < AGAIN) return;
    keep({ ...k, tried: Date.now() });
    void askLatest().then((answer) => { if (!answer) return; keep({ ...kept(), day: today, answer }); setFound(newer(answer, __VERSION__)); });
  }, [today, turn]);
  return found ? <section className="card"><h2>Athena {found.version} is out</h2><Offer update={found} /></section> : null;
}

/** In Settings. */
export function VersionCard() {
  const [state, setState] = useState(kept);
  const [told, setTold] = useState('');
  const found = newer(state.answer ?? '', __VERSION__);
  const change = (k: Kept) => { keep(k); setState(k); };
  const look = async () => {
    setTold('Looking…');
    const answer = await askLatest();
    if (answer) change({ ...kept(), answer });
    setTold(!answer ? 'GitHub did not answer. Try again later.' : newer(answer, __VERSION__) ? '' : 'You have the latest version.');
  };
  return (
    <section className="card"><h2>Version {__VERSION__}</h2>
      {found ? <><p className="note">Version {found.version} is out:</p><Offer update={found} /></> : <><div className="bar"><button type="button" className="button second" onClick={look}>Look for a new version</button></div><p className="note" role="status">{told}</p></>}
      <label className="tick"><input type="checkbox" checked={!state.off} onChange={(e) => change({ ...kept(), off: !e.target.checked })} /><span>Look once a day. GitHub is asked for the latest version number; nothing about you or your progress is sent.</span></label>
    </section>
  );
}
