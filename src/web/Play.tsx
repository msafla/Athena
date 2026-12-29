import { useEffect, useMemo, useRef, useState } from 'react';
import type { Diagram } from '../engine/diagram.ts';
import type { Lesson } from '../engine/content.ts';
import { roomFor } from '../engine/frame.ts';
import { DETAIL, type Detail, illustrate, type Play, type PlaySet } from '../engine/play.ts';
import { By, Icon, Wait } from './parts.tsx';
import { dropPlays, getPlays, isFrozen, keyOf, opening, putPlays, thaw } from './plays.ts';
import { Schema } from './Schema.tsx';
import { useApp, useRequest } from './state.ts';

declare const __BOOT_FINGERPRINT__: string;
const ROOM = roomFor(__BOOT_FINGERPRINT__);
const COLORS = ['ground', 'card', 'well', 'ink', 'muted', 'line', 'edge', 'action', 'on-action', 'tint', 'good', 'good-well', 'bad', 'bad-well'];
/** The colors, the typeface and the controls of the app, given to the frame with each illustration. */
function dress(): string {
  const now = getComputedStyle(document.documentElement);
  const fonts = [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r instanceof CSSFontFaceRule).map((r) => r.cssText).join('');
  return `${fonts}:root{${COLORS.map((c) => `--${c}:${now.getPropertyValue(`--${c}`)}`).join(';')};color-scheme:${document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'}}*{box-sizing:border-box}html{overflow-x:hidden}body{margin:0;padding:4px;font:400 16px/1.5 Poppins,system-ui,sans-serif;color:var(--ink);background:var(--card);overflow-wrap:anywhere}svg{max-width:100%;height:auto}button{font:500 15px/1.3 Poppins,system-ui,sans-serif;min-height:44px;padding:6px 16px;border-radius:22px;border:1px solid var(--edge);background:var(--card);color:var(--action);cursor:pointer}button:disabled{opacity:.45}button[aria-pressed=true]{background:var(--action);color:var(--on-action)}input[type=range]{width:100%;min-height:44px;accent-color:var(--action)}select{font:inherit;min-height:44px;max-width:100%;border-radius:8px;border:1px solid var(--edge);background:var(--card);color:var(--ink)}:focus-visible{outline:3px solid var(--action);outline-offset:2px}[data-part]{cursor:pointer}@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
}
interface Told { ready?: true; started?: true; error?: string; height?: number; part?: string; checked?: string }
function frame(play: Play, test: boolean, hear: (m: Told) => void): { box: HTMLIFrameElement; close: () => void } {
  const box = document.createElement('iframe');
  box.setAttribute('sandbox', 'allow-scripts');
  box.title = play.title;
  box.srcdoc = ROOM;
  const listen = (e: MessageEvent) => {
    if (e.source !== box.contentWindow || !e.data || typeof e.data !== 'object') return;
    const m = e.data as Told;
    if (m.ready) box.contentWindow!.postMessage({ html: play.html, css: play.css, js: play.js, base: dress(), test }, '*');
    hear(m);
  };
  addEventListener('message', listen);
  return { box, close: () => { removeEventListener('message', listen); box.remove(); } };
}
/** Runs an illustration out of sight, on the width of a small phone, and acts on its controls. Gives what went wrong. */
const tryOut = (play: Play): Promise<string> => new Promise((done) => {
  const opened = opening('try');
  const end = (problem: string) => { clearTimeout(late); opened(); close(); done(problem.slice(0, 300)); };
  const { box, close } = frame(play, true, (m) => { if (typeof m.checked === 'string') end(m.checked); });
  const late = setTimeout(() => end('It did not finish starting within 9 seconds.'), 9000);
  box.className = 'trial';
  box.setAttribute('aria-hidden', 'true');
  box.tabIndex = -1;
  document.body.append(box);
});

function Room({ id, play, onPart }: { id: string; play: Play; onPart: (name: string) => void }) {
  const { saved } = useApp();
  const place = useRef<HTMLDivElement>(null);
  const [broken, setBroken] = useState(false);
  const part = useRef(onPart);
  part.current = onPart;
  const theme = saved.settings.theme;
  useEffect(() => {
    setBroken(false);
    const opened = opening(id);
    const { box, close } = frame(play, false, (m) => {
      if (typeof m.height === 'number') box.style.height = `${Math.min(1600, Math.max(120, m.height + 10))}px`;
      if (m.started) setTimeout(opened, 1500);
      if (m.error) setBroken(true);
      if (typeof m.part === 'string') part.current(m.part.slice(0, 80));
    });
    place.current!.append(box);
    return () => { opened(); close(); };
  }, [id, play, theme]);
  return <><div ref={place} className="room" />{broken && <p className="note">Something failed in this illustration. The simple version is still right.</p>}</>;
}

/** A schema, and its interactive illustration as soon as there is one. The illustration then takes its place. */
export function Illustration({ diagram, lesson, auto = false }: { diagram: Diagram; lesson?: Lesson | undefined; /** Asked for just now: written at once. */ auto?: boolean }) {
  const { connected, send, desk, say } = useApp();
  const request = useRequest();
  const id = useMemo(() => keyOf(diagram), [diagram]);
  const [set, setSet] = useState<PlaySet | undefined>();
  const [detail, setDetail] = useState<Detail>(1);
  const [simple, setSimple] = useState(false);
  const [wide, setWide] = useState(false);
  const [part, setPart] = useState('');
  const [wish, setWish] = useState<string | null>(null);
  const [frozen, setFrozen] = useState(() => isFrozen(id));
  const latest = useRef(set);
  latest.current = set;
  const play = set?.levels[detail];
  const write = (to: Detail, words = '') => {
    const from = latest.current?.levels[to] && words ? latest.current.levels[to] : latest.current?.levels[detail];
    void request.start('play', (live) => illustrate(send, desk, { diagram, lesson, detail: to, from, ...(words ? { wish: words } : {}) }, tryOut, live), async (made) => {
      const next: PlaySet = { id, t: Date.now(), title: diagram.title, levels: { ...latest.current?.levels, [to]: made } };
      setSet(next); setDetail(to); setSimple(false); setPart(''); setWish(null);
      try { await putPlays(next); } catch { say('This illustration could not be stored on this device.'); }
    });
  };
  const asked = useRef(false);
  useEffect(() => {
    let here = true;
    void getPlays(id).then((found) => {
      if (!here) return;
      if (found) { setSet(found); setDetail(found.levels[1] ? 1 : found.levels[0] ? 0 : 2); }
      else if (auto && connected && !asked.current) { asked.current = true; write(1); }
    });
    return () => { here = false; };
  }, [id]);
  useEffect(() => {
    if (!wide) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setWide(false); };
    addEventListener('keydown', close);
    document.documentElement.classList.add('held');
    return () => { removeEventListener('keydown', close); document.documentElement.classList.remove('held'); };
  }, [wide]);
  const to = (n: Detail) => { setPart(''); if (set?.levels[n]) setDetail(n); else write(n); };
  const busy = request.busy !== '';
  if (!play || simple || frozen) {
    return (<>
      <Schema diagram={diagram} />
      <Wait of={request}>Bringing it to life. It takes two to five minutes…</Wait>
      {!busy && (play ? <><button type="button" className="quiet" onClick={() => { thaw(id); setFrozen(false); setSimple(false); }}>Interactive version</button>{frozen && <p className="note">It stayed closed because the app stopped while it was opening.</p>}</>
        : connected && <button type="button" className="quiet" onClick={() => write(1)}>Make it interactive</button>)}
    </>);
  }
  return (
    <figure className={`play ${wide ? 'wide' : ''}`}>
      <figcaption><strong>{play.title}</strong><small>{DETAIL[detail]}</small>{wide && <button type="button" className="round" aria-label="Close full screen" onClick={() => setWide(false)}><Icon name="close" /></button>}</figcaption>
      {play.say && <p className="note">{play.say}</p>}
      <Room id={id} play={play} onPart={setPart} />
      <Wait of={request}>Working on the illustration. It takes two to five minutes…</Wait>
      {!busy && <>
        {connected && <div className="bar">
          <button type="button" className="button second" disabled={detail === 0} onClick={() => to((detail - 1) as Detail)}>Higher level</button>
          <button type="button" className="button second" disabled={detail === 2} onClick={() => to((detail + 1) as Detail)}>More detail</button>
          {part && <button type="button" className="button second" onClick={() => write(detail, `More detail on "${part}" only. The rest stays as it is.`)}>More on “{part}”</button>}
        </div>}
        {wish !== null && <form className="ask-line" onSubmit={(e) => { e.preventDefault(); if (wish.trim()) write(detail, wish.trim()); }}><input autoFocus aria-label="What should change?" placeholder="What should change?" maxLength={400} value={wish} onChange={(e) => setWish(e.target.value)} /><button type="submit" className="round" aria-label="Send" disabled={!wish.trim()}><Icon name="send" /></button></form>}
        <div className="bar tight">
          {connected && wish === null && <button type="button" className="quiet" onClick={() => setWish('')}>Change it</button>}
          {!wide && <button type="button" className="quiet" onClick={() => setWide(true)}>Full screen</button>}
          <button type="button" className="quiet" onClick={() => { setWide(false); setSimple(true); }}>Simple version</button>
          <button type="button" className="quiet" onClick={() => { setWide(false); setSet(undefined); void dropPlays(id).catch(() => undefined); }}>Remove</button>
        </div>
      </>}
      <By by={play.by} />
    </figure>
  );
}
