import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { save } from './bridge.ts';
import { Owl } from './Shield.tsx';
import { begin, call, fill, lock, onServer, type Told, unsaved } from './shelf.ts';
import { longDay } from './parts.tsx';
import { useApp } from './state.ts';

const SHORTEST = 12;
const why = ({ status, data }: Told): string => {
  if (data.error === 'WRONG') return 'This is not the passphrase.';
  if (data.error === 'WAIT') return `Too many tries. Wait ${String(data.seconds)} seconds.`;
  if (data.error === 'SHORT') return `At least ${SHORTEST} characters.`;
  if (data.error === 'READY') return 'A passphrase was already chosen in another window. Reload this page.';
  return status === 0 ? 'The Athena server does not answer. Is it running?' : 'The server could not do it. Its journal says why.';
};
/** The name is for password managers, which keep nothing without one. */
const Passphrase = ({ label, value, onChange, fresh, focus }: { label: string; value: string; onChange: (v: string) => void; fresh?: boolean; focus?: boolean }) => (
  <label className="stack"><span>{label}</span><input type="password" autoComplete={fresh ? 'new-password' : 'current-password'} autoFocus={focus} spellCheck={false} maxLength={256} value={value} onChange={(e) => onChange(e.target.value)} /></label>
);
const Name = () => <input type="text" name="username" autoComplete="username" value="athena" readOnly hidden />;

/** In front of the app when a server keeps it: nothing is shown, or even fetched, before the passphrase. */
export function Gate({ children }: { children: ReactNode }) {
  const [at, setAt] = useState<'asking' | 'new' | 'closed' | 'open' | 'away'>('asking');
  const [silent, setSilent] = useState(false);
  const [told, setTold] = useState('');
  const [busy, setBusy] = useState(false);
  const [[first, second], setBoth] = useState(['', '']);
  const enter = async () => {
    const damaged = await fill();
    if (!damaged) { setAt('away'); return; }
    if (damaged.length) alert(`Could not be read on the server, and set aside: ${damaged.join(', ')}. Settings, Athena server, holds a copy of your progress for each day.`);
    setAt('open');
  };
  const look = async () => {
    const { status, data } = await call('GET', 'state');
    if (status !== 200) setAt('away'); else if (data.open) await enter(); else setAt(data.ready ? 'closed' : 'new');
  };
  useEffect(() => { onServer(() => setAt('closed'), setSilent); void look(); }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (at === 'new' && first !== second) { setTold('The two are different.'); return; }
    setBusy(true); setTold('');
    const answer = await call('POST', at === 'new' ? 'setup' : 'unlock', { passphrase: first });
    if (answer.status === 200) {
      begin(String(answer.data.token));
      setBoth(['', '']);
      await enter();
      const refused = Number(answer.data.refused);
      if (refused > 0) setTold(`${refused} wrong ${refused === 1 ? 'passphrase was' : 'passphrases were'} tried since the last opening.`);
    } else setTold(why(answer));
    setBusy(false);
  };
  if (at === 'open') return (<>{told && <div className="alert silent" role="alert">{told} <button type="button" className="link" onClick={() => setTold('')}>Close</button></div>}
    {silent && <p className="alert silent" role="alert">The Athena server does not answer. Leave this page open: what you do is not saved yet, and will be as soon as it is back.</p>}{children}</>);
  if (at === 'asking') return null;
  return (
    <main className="gate"><Owl size={64} />
      {at === 'away' ? <><h1>Athena does not answer</h1><p className="lead">Its server is stopped, or still starting.</p><div className="bar"><button type="button" className="button" onClick={() => void look()}>Try again</button></div></>
        : <form onSubmit={submit}><h1>{at === 'new' ? 'Choose a passphrase' : 'Athena is locked'}</h1>
          <p className="lead">{at === 'new' ? 'It encrypts your progress and your Mistral key on this server. Four or five words that you will remember are better than a short riddle.' : unsaved() ? 'Your last actions are still in this page. Unlock it to save them.' : 'Your progress is encrypted on this server.'}</p>
          <Name />
          <Passphrase label="Passphrase" value={first} onChange={(v) => setBoth([v, second])} fresh={at === 'new'} focus />
          {at === 'new' && <><Passphrase label="The same again" value={second} onChange={(v) => setBoth([first, v])} fresh />
            <p className="note">At least {SHORTEST} characters. Nobody can recover it: without it, what this server keeps is lost. Keep it in a password manager.</p></>}
          {told && <p className="alert" role="alert">{told}</p>}
          <div className="bar"><button type="submit" className="button" disabled={busy || !first}>{busy ? 'One moment…' : at === 'new' ? 'Start' : 'Unlock'}</button></div>
        </form>}
    </main>
  );
}

/** In Settings, when a server keeps the app. */
export function ServerCard() {
  const { say } = useApp();
  const [days, setDays] = useState<string[]>([]);
  const [[before, after], setBoth] = useState(['', '']);
  const [told, setTold] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void call('GET', 'copies').then(({ data }) => setDays((data.days as string[] | undefined) ?? [])); }, []);
  const change = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setTold('');
    const answer = await call('POST', 'passphrase', { before, after });
    if (answer.status === 200) { setBoth(['', '']); say('Passphrase changed. The other windows are locked.'); } else setTold(why(answer));
    setBusy(false);
  };
  const take = async (day: string) => {
    const { status, data } = await call('GET', `copies/${day}`);
    say(status === 200 ? (await save(`athena-${day}.json`, String(data.text))).told : 'This copy could not be read.');
  };
  return (
    <section className="card"><h2>Athena server</h2>
      <p className="note">Your progress and your Mistral key are encrypted on it. It locks after 8 hours without use, and when it restarts.</p>
      <div className="bar"><button type="button" className="button second" onClick={() => void lock()}>Lock now</button></div>
      <details className="fold"><summary>Change the passphrase</summary><form onSubmit={change}><Name />
        <Passphrase label="Current passphrase" value={before} onChange={(v) => setBoth([v, after])} /><Passphrase label="New passphrase" value={after} onChange={(v) => setBoth([before, v])} fresh />
        {told && <p className="alert" role="alert">{told}</p>}
        <div className="bar"><button type="submit" className="button" disabled={busy || !before || [...after].length < SHORTEST}>{busy ? 'One moment…' : 'Change it'}</button></div></form></details>
      <details className="fold"><summary>Copies of the last days</summary>
        {days.length ? <><p className="note">Your progress as it was until that day. Save one, then open it under "PC and phone": it is joined to what you have.</p><ul className="notes">{days.map((d) => <li key={d}><button type="button" className="link" onClick={() => void take(d)}>Save the copy of {longDay(d)}</button></li>)}</ul></> : <p className="note">The first one is made tomorrow.</p>}</details>
    </section>
  );
}
