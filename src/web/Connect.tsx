import { useEffect, useRef, useState } from 'react';
import { UsageTable } from './Memory.tsx';
import { LIGHT, MODEL } from '../engine/mistral.ts';
import { forget, hasAccess, keepKey, ON_PHONE, signIn } from './bridge.ts';
import { SERVED } from './shelf.ts';
import { useApp } from './state.ts';
import { Out } from './text.tsx';

const REFUSED: Record<string, string> = {
  DENIED: 'The sign-in was refused at Mistral.', EXPIRED: 'The sign-in expired. Start again.', NETWORK: 'No answer from Mistral. Check your connection.', NO_BROWSER: 'No browser was found on this phone.',
  WORKSPACE: 'This Mistral workspace does not let you create a key. Start again and choose another one.', REPLACED: '',
};
/** The access to Mistral: the Vibe sign-in on the phone and through Athena's server, a key in the file opened on a computer, where Mistral accepts no sign-in from a page. */
export function Connect() {
  const { connected, setConnected, say } = useApp();
  const [waiting, setWaiting] = useState(false);
  const [trouble, setTrouble] = useState('');
  const [key, setKey] = useState('');
  const [byKey, setByKey] = useState(!ON_PHONE && !SERVED);
  const [link, setLink] = useState('');
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const vibe = async () => {
    setWaiting(true); setTrouble('');
    try { await signIn((url) => { if (here.current) setLink(url); }, () => here.current); setConnected(await hasAccess()); say('Connected. Your tutor is ready.'); } catch (e) { if (here.current) setTrouble(REFUSED[e instanceof Error ? e.message : ''] ?? 'The sign-in did not work. Try again.'); }
    if (here.current) { setWaiting(false); setLink(''); }
  };
  if (connected) {
    return (<>
      <p>Connected to Mistral. The tutor uses your own account and its limits.</p>
      <dl className="facts"><div><dt>Model called</dt><dd>{MODEL.name} <code>{MODEL.id}</code></dd></div><div><dt>For cards, its memory and the note of the day</dt><dd>{LIGHT.name} <code>{LIGHT.id}</code>, half the price</dd></div><div><dt>Reasoning</dt><dd>{MODEL.effort}, the longest: answers can take a minute or more</dd></div></dl>
      <UsageTable />
      <Sent />
      <div className="bar"><button type="button" className="button second" onClick={async () => { await forget(); setConnected(false); say('Disconnected. The key was removed.'); }}>Disconnect</button></div>
    </>);
  }
  return (<>
    <p>Vibe is Mistral's assistant. Once connected, it becomes your tutor here: it reads your results, explains your mistakes, draws schemas, writes questions and conversations to listen to.</p>
    <Sent />
    {(ON_PHONE || SERVED) && <div className="bar">{link ? <Out className="button" url={link}>Open Mistral's sign-in page</Out> : <button type="button" className="button" disabled={waiting} onClick={vibe}>{waiting ? (ON_PHONE ? 'Waiting for your browser…' : 'One moment…') : 'Sign in with Vibe'}</button>}{!byKey && <button type="button" className="quiet" onClick={() => setByKey(true)}>Use a key instead</button>}</div>}
    {link && <p className="note" role="status">Sign in there, then come back to this page: it continues by itself.</p>}
    {trouble && <p className="alert" role="alert">{trouble}</p>}
    {byKey && (
      <form onSubmit={async (e) => { e.preventDefault(); await keepKey(key.trim()); setKey(''); setConnected(await hasAccess()); say('Key kept. Your tutor is ready.'); }}>
        <label className="stack"><span>Mistral API key</span><input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} /></label>
        <p className="note">Create one at <Out url="https://console.mistral.ai/api-keys">console.mistral.ai</Out>, then paste it here.</p>
        {!ON_PHONE && !SERVED && <p className="note">It is forgotten when you close the tab, and never written on this computer. To keep it, encrypted, run Athena with its server: <Out url="https://github.com/msafla/Athena/blob/main/docs/SERVER.md">how to</Out>.</p>}
        <div className="bar"><button type="submit" className="button" disabled={key.trim().length < 16}>Connect</button></div>
      </form>
    )}
  </>);
}
const Sent = () => (
  <details className="fold"><summary>What is sent</summary><ul className="notes">
    <li>To Mistral, and only when the tutor works: when you ask it something, once a day for the note on Today, and after a conversation or a crisis exercise to update its memory. That update waits at Mistral for up to a day, at half the price, and is deleted there once read.</li>
    <li>The lesson concerned, your levels, your exam date, your recent mistakes, and what you wrote: in the lesson, in your notes on it, or to the tutor. In a conversation, also the text of the whole course.</li>
    <li>What the tutor remembers of how you learn. You read and correct it in Settings.</li>
    <li>Mistral may use these exchanges to train its models, unless you turn it off in your Mistral account. The settings for Vibe and for the API are separate. <Out url="https://help.mistral.ai/en/articles/455207-can-i-opt-out-of-my-input-or-output-data-being-used-for-training">How to turn it off</Out></li>
    <li>Never your name: the app does not know it. Do not write confidential facts from your work.</li>
    <li>The key {ON_PHONE ? 'is encrypted by the phone\'s secure hardware' : SERVED ? 'is encrypted by your Athena server, never given back to this page' : 'stays in this tab, is forgotten when it closes'} and is never part of your progress file.</li></ul></details>
);
