import type { Batch } from '../engine/later.ts';
import { ADDRESS, BATCH, type Send } from '../engine/mistral.ts';
import type { Line } from '../engine/speech.ts';
import { lineAt } from '../engine/talk.ts';
import { LATEST } from '../engine/update.ts';
import { call as ask, reach, SERVED } from './shelf.ts';

/** What a browser does badly inside an Android app is handed to the app. In a browser, the page does it itself. */
interface Native { postMessage(message: string): void; onmessage: ((e: { data: string }) => void) | null }
const native = (window as unknown as { athenaNative?: Native }).athenaNative;
export const ON_PHONE = native !== undefined;

/** The buttons of the lock screen and of headphones. */
let pressed: (what: string) => void = () => undefined;
export const onMedia = (f: (what: string) => void): void => { pressed = f; };
/** Android shows what plays on the lock screen, and keeps the app awake for it. */
export const tellPlayer = (what: { title: string; series: string; playing: boolean } | undefined): void => { if (native) void call(what ? 'player' : 'player.end', what).catch(() => undefined); };

const waiting = new Map<number, { done: (v: unknown) => void; fail: (e: Error) => void; step?: ((n: number | string) => void) | undefined }>();
let count = 0;
if (native) native.onmessage = (e) => {
  const { id, ok, data, step, media } = JSON.parse(e.data) as { id: number; ok: boolean; data: unknown; step?: number | string; media?: string };
  if (media) { pressed(media); return; }
  const one = waiting.get(id);
  if (step !== undefined) { one?.step?.(step); return; }
  waiting.delete(id);
  if (ok) one?.done(data); else one?.fail(new Error(String(data)));
};
const call = <T>(method: string, args: object = {}, step?: (n: number | string) => void): Promise<T> => new Promise((done, fail) => {
  const id = ++count;
  waiting.set(id, { done: done as (v: unknown) => void, fail, step });
  native!.postMessage(JSON.stringify({ id, method, args }));
});

export async function copy(text: string): Promise<boolean> {
  if (native) return call('copy', { text }).then(() => true, () => false);
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the old way below */ }
  const area = document.createElement('textarea');
  area.value = text;
  document.body.append(area);
  area.select();
  const done = document.execCommand('copy');
  area.remove();
  return done;
}
/** Resolves with what happened, and what to tell the learner. */
export async function save(name: string, text: string): Promise<{ done: boolean; told: string }> {
  if (native) return call<boolean>('save', { name, text }).then((saved) => ({ done: saved, told: saved ? 'Progress saved.' : '' }), () => ({ done: false, told: 'The file could not be written.' }));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return { done: true, told: 'Saved in your downloads.' };
}
/** On the phone, a second copy of the progress, on the disk as soon as it is written: a browser's own storage waits a little. */
export const keepCopy = (text: string): void => { if (native) void call('progress.keep', { text }).catch(() => undefined); };
export const keptCopy = async (): Promise<string | null> => (native ? call<string | null>('progress.kept') : null);
/** Android colours its own bars like the page. */
export const tellTheme = (dark: boolean): void => { if (native) void call('theme', { dark }).catch(() => undefined); };
/** A web address opens in the phone's browser, never inside the app. */
export const openOutside = (url: string): void => { if (native) void call('open', { url }).catch(() => undefined); };

/** What GitHub says of the latest release, or nothing without a network. */
export async function askLatest(): Promise<string | undefined> {
  try {
    if (native) { const { status, body } = await call<{ status: number; body: string }>('update.latest'); return status === 200 ? body : undefined; }
    if (SERVED) { const own = await reach('GET', 'latest', undefined, { signal: AbortSignal.timeout(20_000) }); return own.ok ? await own.text() : undefined; }
    const answer = await fetch(LATEST, { signal: AbortSignal.timeout(15_000), referrerPolicy: 'no-referrer', credentials: 'omit' });
    return answer.ok ? await answer.text() : undefined;
  } catch { return undefined; }
}
/** On the phone: true once installed, false when the learner said no. */
export const installLatest = (percent: (n: number) => void): Promise<boolean> => call<boolean>('update.install', {}, (n) => percent(Number(n)));

/* Reading aloud, with the voices already on the device: nothing is sent to a voice service. */
let turn = 0;
let quiet: (() => void) | undefined;
export function hush(): void {
  turn++;
  quiet?.();
  if (native) void call('hush').catch(() => undefined); else window.speechSynthesis?.cancel();
}
async function voices(): Promise<SpeechSynthesisVoice[]> {
  const own = () => speechSynthesis.getVoices().filter((v) => v.localService && /^en/i.test(v.lang));
  // Browsers load the list after the first request.
  for (let i = 0; i < 10 && !own().length; i++) await new Promise((r) => setTimeout(r, 150));
  return own().sort((a, b) => Number(/en.US/i.test(b.lang)) - Number(/en.US/i.test(a.lang)));
}
/** Resolves with true at the end, with false when it was stopped. Fails with NO_VOICE when the device has no English voice. */
export async function readAloud(lines: Line[], onLine: (n: number) => void): Promise<boolean> {
  hush();
  const mine = turn;
  if (native) return call<boolean>('speak', { lines }, (n) => { if (mine === turn) onLine(Number(n)); });
  if (!window.speechSynthesis) throw new Error('NO_VOICE');
  const [first, second] = await voices();
  if (!first) throw new Error('NO_VOICE');
  for (const [n, line] of lines.entries()) {
    if (mine !== turn) return false;
    onLine(n);
    await new Promise<void>((done, fail) => {
      const u = new SpeechSynthesisUtterance(line.text);
      u.voice = line.second ? second ?? first : first;
      u.lang = u.voice.lang;
      if (line.second && !second) u.pitch = 0.75;
      u.onend = () => done();
      u.onerror = (e) => { if (e.error === 'canceled' || e.error === 'interrupted') done(); else fail(new Error('NO_VOICE')); };
      speechSynthesis.speak(u);
    });
    for (let left = (line.pause ?? 0) * 10; left > 0 && mine === turn; left--) await new Promise((r) => setTimeout(r, 100));
  }
  return mine === turn;
}

/* Recorded podcasts travel inside the page, as text that is decoded when it is needed. */
/** True at the end, false when it was stopped, undefined when this device cannot play it. */
let sound: HTMLAudioElement | undefined;
let speed = 1;
/** Recordings only: the voices of a device keep their own speed. */
export function setSpeed(n: number): void { speed = n; if (sound) sound.playbackRate = n; }
export async function playRecording(lesson: string, starts: number[], from: number, onLine: (n: number) => void): Promise<boolean | undefined> {
  hush();
  const packed = document.getElementById(`audio-${lesson}`)?.textContent;
  if (!packed) return undefined;
  const mine = new Audio();
  sound = mine;
  mine.defaultPlaybackRate = mine.playbackRate = speed;
  let stop: (() => void) | undefined;
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(packed), (c) => c.charCodeAt(0))], { type: 'audio/ogg' }));
  try {
    return await new Promise<boolean | undefined>((done) => {
      let line = -1;
      const tell = () => { const n = lineAt(starts, mine.currentTime); if (n !== line && n >= from) { line = n; onLine(n); } };
      quiet = stop = () => { mine.pause(); done(false); };
      mine.onloadedmetadata = () => { if (from) mine.currentTime = starts[from]!; };
      mine.ontimeupdate = tell;
      mine.onended = () => done(true);
      // A phone call, or another app that takes the sound.
      mine.onpause = () => { if (!mine.ended) done(false); };
      mine.onerror = () => done(undefined);
      mine.src = url;
      mine.play().catch((e: unknown) => done(e instanceof DOMException && e.name === 'NotSupportedError' ? undefined : false));
    });
  } finally {
    // Another recording may have started since.
    if (quiet === stop) quiet = undefined;
    if (sound === mine) sound = undefined;
    mine.onloadedmetadata = mine.ontimeupdate = mine.onended = mine.onpause = mine.onerror = null;
    URL.revokeObjectURL(url);
  }
}

/* The way to Mistral. The phone keeps the key in its secure hardware. Athena's server keeps it encrypted and never gives it back to the page.
   The page opened as a file has no such place: there, the key lasts until the tab closes, and is never written on the disk. */
const KEY = 'athena.mistral';
// Until version 2.17, a key could be kept in clear in the browser. It serves once more, then it is gone from the disk.
if (!native && !SERVED) try { const left = localStorage.getItem(KEY); if (left) { sessionStorage.setItem(KEY, left); localStorage.removeItem(KEY); } } catch { /* no storage: no key either */ }
const read = (): string => { try { return sessionStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const hasAccess = async (): Promise<boolean> => (native ? call<boolean>('mistral.has').catch(() => false) : SERVED ? (await ask('GET', 'key')).data.has === true : read() !== '');
/** Opens Mistral's sign-in page in the phone's browser and waits for the learner to come back. Served, the page shows the address and the server waits. */
export async function signIn(show: (url: string) => void, still: () => boolean): Promise<void> {
  if (native) { await call('mistral.signIn'); return; }
  const { status, data } = await ask('POST', 'signin');
  if (status !== 200) throw new Error('NETWORK');
  show(String(data.url));
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    if (!still()) { void ask('DELETE', 'signin'); throw new Error('REPLACED'); }
    const now = await ask('GET', 'signin');
    if (now.data.state === 'done') return;
    if (now.status !== 200 || now.data.state !== 'pending') throw new Error(now.status === 200 ? String(now.data.state) : 'NETWORK');
  }
}
export async function keepKey(key: string): Promise<void> {
  if (native) { await call('mistral.key', { key }); return; }
  if (SERVED) { await ask('PUT', 'key', { key }); return; }
  sessionStorage.setItem(KEY, key);
}
export async function forget(): Promise<void> {
  if (native) { await call('mistral.key', { key: '' }); return; }
  if (SERVED) { await ask('DELETE', 'key'); return; }
  sessionStorage.removeItem(KEY);
}
/** Longest silence accepted. A model that thinks sends its thoughts, so that silence means a lost connection. */
const SILENCE = 180_000;
export const send: Send = async (body, { heard, signal } = {}) => {
  if (signal?.aborted) return { status: 0, body: '' };
  if (native) {
    // The number of the call about to be made: the app closes its connection when the learner stops it.
    const mine = count + 1;
    const stop = () => { void call('mistral.stop', { call: mine }).catch(() => undefined); };
    signal?.addEventListener('abort', stop, { once: true });
    try { return await call<{ status: number; body: string }>('mistral.call', { body }, (piece) => heard?.(String(piece))); }
    catch (error) { return { status: error instanceof Error && error.message === 'KEY' ? 401 : 0, body: '' }; }
    finally { signal?.removeEventListener('abort', stop); }
  }
  const line = new AbortController();
  const cut = () => line.abort();
  signal?.addEventListener('abort', cut, { once: true });
  let quiet = setTimeout(cut, SILENCE);
  try {
    const answer = await (SERVED ? reach('POST', 'mistral', body, { signal: line.signal }) : fetch(ADDRESS, { method: 'POST', headers: { Authorization: `Bearer ${read()}`, 'Content-Type': 'application/json' }, body, signal: line.signal, referrerPolicy: 'no-referrer' }));
    // The server did not reach Mistral, or waits for the passphrase.
    if (SERVED && (answer.status === 502 || answer.status === 423)) return { status: 0, body: '' };
    if (!answer.ok || !heard || !answer.body) return { status: answer.status, body: await answer.text() };
    const [reader, words] = [answer.body.getReader(), new TextDecoder()];
    let whole = '';
    const streamed = answer.headers.get('content-type')?.includes('event-stream') ?? false;
    for (;;) {
      const { done, value } = await reader.read();
      clearTimeout(quiet);
      const piece = words.decode(value, { stream: !done });
      if (streamed) heard(piece); else whole += piece;
      if (done) return { status: answer.status, body: whole };
      quiet = setTimeout(cut, SILENCE);
    }
  } catch { return { status: 0, body: '' }; } finally { clearTimeout(quiet); signal?.removeEventListener('abort', cut); }
};
/** The batches of Mistral. The phone adds the key itself and builds the address. */
export const batch: Batch = async (how, job, body) => {
  if (native) return call<{ status: number; body: string }>('mistral.batch', { how, job, ...(body ? { body } : {}) }).catch((e: unknown) => ({ status: e instanceof Error && e.message === 'KEY' ? 401 : 0, body: '' }));
  try {
    const answer = await (SERVED ? reach(how, `batch${job ? `/${job}` : ''}`, body, { signal: AbortSignal.timeout(60_000) }) : fetch(`${BATCH}${job ? `/${job}` : ''}${how === 'GET' ? '?inline=true' : ''}`, { method: how, headers: { Authorization: `Bearer ${read()}`, 'Content-Type': 'application/json' }, ...(body ? { body } : {}), signal: AbortSignal.timeout(60_000), referrerPolicy: 'no-referrer' }));
    if (SERVED && (answer.status === 502 || answer.status === 423)) return { status: 0, body: '' };
    return { status: answer.status, body: await answer.text() };
  } catch { return { status: 0, body: '' }; }
};
