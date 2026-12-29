import { merge, read } from '../engine/store.ts';

/**
 * Where the page keeps what lasts. In the file and in the app, it is the browser's own storage. Served by Athena's server, nothing is written in the
 * browser: the server keeps everything encrypted, this page holds it in memory while it is open, and each change leaves at once.
 */
export const SERVED = document.querySelector('meta[name="athena-served"]') !== null;
const PROGRESS = 'athena.progress';

/* The session of this window. Its storage belongs to this address and port alone, which is not true of a cookie. */
const TOKEN = 'athena.session';
let token = SERVED ? sessionStorage.getItem(TOKEN) ?? '' : '';
let locked: () => void = () => undefined;
let trouble: (yes: boolean) => void = () => undefined;
/** What the screen does when the server asks for the passphrase again, and when it stops answering. */
export const onServer = (lock: () => void, silent: (yes: boolean) => void): void => { locked = lock; trouble = silent; };

export const reach = (how: string, where: string, body?: string, more: RequestInit = {}): Promise<Response> => fetch(`/api/${where}`, { method: how, ...(body === undefined ? {} : { body }), ...more, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...more.headers } })
  .then((answer) => { if (answer.status === 423 && token) close(); return answer; });
export interface Told { status: number; data: Record<string, unknown> }
/** Status 0: no answer. */
export async function call(how: string, where: string, body?: object | string, headers: Record<string, string> = {}): Promise<Told> {
  try {
    const answer = await reach(how, where, typeof body === 'object' ? JSON.stringify(body) : body, { headers });
    return { status: answer.status, data: await answer.json() as Record<string, unknown> };
  } catch { return { status: 0, data: {} }; }
}

const held = new Map<string, { v: number; text: string }>();
/** Not on the server yet. Null: to be removed. */
const waiting = new Map<string, string | null>();
const over = new Set<string>();
const leaving = new Set<string>();
export const unsaved = (): boolean => waiting.size > 0;

function close(): void {
  token = '';
  sessionStorage.removeItem(TOKEN);
  held.clear();
  // Starting again clears the memory of the page, unless something in it exists nowhere else.
  if (waiting.size) locked(); else location.reload();
}
export async function lock(): Promise<void> { await call('POST', 'lock'); if (token) close(); }

async function send(name: string): Promise<void> {
  if (leaving.has(name)) return;
  leaving.add(name);
  try {
    while (waiting.has(name) && token) {
      const text = waiting.get(name)!;
      const { status, data } = text === null ? await call('DELETE', `items/${name}`) : await call('PUT', `items/${name}`, text, { 'If-Match': String(held.get(name)?.v ?? 0) });
      if (status === 200) {
        trouble(false);
        if (typeof data.v === 'number') held.set(name, { v: data.v, text: held.get(name)?.text ?? '' });
        if (waiting.get(name) === text) { waiting.delete(name); over.delete(name); }
      } else if (status === 409 && typeof data.v === 'number') {
        // Another window wrote first. Two progresses are joined; for the rest, the latest one stays.
        const mine = waiting.get(name)!;
        let joined = mine;
        if (name === PROGRESS && mine && typeof data.text === 'string' && !over.has(name)) try { joined = JSON.stringify(merge(read(mine), read(data.text))); } catch { /* theirs cannot be read: ours stays */ }
        held.set(name, { v: data.v, text: joined ?? '' });
        waiting.set(name, joined);
      } else if (status !== 423) { trouble(true); await new Promise((r) => setTimeout(r, 3000)); }
    }
  } finally { leaving.delete(name); }
}

/** Brings everything from the server. What this window has not saved yet wins, and progress is joined. Returns the names of what could not be read. */
export async function fill(): Promise<string[] | undefined> {
  const before = new Map([...held].map(([name, { v }]) => [name, v]));
  const { status, data } = await call('GET', 'items');
  if (status !== 200) return undefined;
  const items = data.items as Record<string, { v: number; text: string }>;
  for (const [name, item] of Object.entries(items)) if (!waiting.has(name) && (held.get(name)?.v ?? 0) <= item.v) held.set(name, item);
  // Removed elsewhere, not just added here while the answer was on its way.
  for (const [name, { v }] of [...held]) if (!items[name] && !waiting.has(name) && before.get(name) === v) held.delete(name);
  for (const [name, text] of waiting) { held.set(name, { v: -1, text: text ?? '' }); void send(name); }
  return data.damaged as string[];
}
export function begin(given: string): void { token = given; sessionStorage.setItem(TOKEN, given); }

interface Shelf { getItem(name: string): string | null; setItem(name: string, text: string): void; removeItem(name: string): void }
export const shelf: Shelf = SERVED ? {
  getItem: (name) => (waiting.get(name) === null ? null : held.get(name)?.text ?? null),
  setItem: (name, text) => { held.set(name, { v: held.get(name)?.v ?? 0, text }); waiting.set(name, text); void send(name); },
  removeItem: (name) => { if (!held.has(name)) return; held.delete(name); waiting.set(name, null); void send(name); },
} : localStorage;
/** The next writing replaces the progress, whatever another window wrote. */
export const replace = (): void => { if (SERVED) over.add(PROGRESS); };
export const shelved = (start: string): string[] => [...held.keys()].filter((n) => n.startsWith(start));

if (SERVED) {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && token && held.size) void fill(); });
  addEventListener('beforeunload', (e) => { if (waiting.size) e.preventDefault(); });
}
