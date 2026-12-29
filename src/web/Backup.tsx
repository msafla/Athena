import { useState } from 'react';
import { dayOf, isWork } from '../engine/progress.ts';
import { due } from '../engine/backup.ts';
import { ON_PHONE, save } from './bridge.ts';
import { allPlays } from './plays.ts';
import { SERVED, shelf } from './shelf.ts';
import { useApp } from './state.ts';

/* When this device was last saved to a file, and how much was done then. Of this device only: it does not travel. */
const KEY = 'athena.backup';
interface Kept { t?: number; count?: number; later?: number }
const kept = (): Kept => { try { const k = JSON.parse(shelf.getItem(KEY) ?? '{}') as Kept | null; return k && typeof k === 'object' ? k : {}; } catch { return {}; } };
const keep = (k: Kept) => { try { shelf.setItem(KEY, JSON.stringify(k)); } catch { /* it will be asked again */ } };

/** Saves the progress to a file. True when it was written. */
export function useSave(): () => Promise<boolean> {
  const { saved, now, say } = useApp();
  return async () => {
    const { done, told } = await save(`athena-${dayOf(now)}.json`, JSON.stringify({ ...saved, plays: await allPlays() }));
    if (told) say(told);
    if (done) keep({ t: Date.now(), count: saved.facts.filter(isWork).length });
    return done;
  };
}

/** On Today, once there is much to lose. */
export function BackupReminder() {
  const { saved, now } = useApp();
  const write = useSave();
  const [state, setState] = useState(kept);
  const missing = due(saved.facts, state, now);
  if (!missing) return null;
  return (
    <section className="card"><h2>Keep a copy of your progress</h2>
      <p className="note">{missing} answers exist only {ON_PHONE ? 'on this phone. Losing it, or uninstalling Athena, would erase them.' : SERVED ? 'on this Athena server. Losing its disk, or your passphrase, would erase them.' : 'in this browser. Clearing its data would erase them.'} A file kept elsewhere brings everything back.</p>
      <div className="bar"><button type="button" className="button second" onClick={async () => { if (await write()) setState(kept()); }}>Save my progress</button>
        <button type="button" className="quiet" onClick={() => { const k = { ...kept(), later: Date.now() }; keep(k); setState(k); }}>Later</button></div>
    </section>
  );
}
