import { mark } from '../engine/content.ts';
import type { Diagram } from '../engine/diagram.ts';
import { type PlaySet, readPlaySets, SETS } from '../engine/play.ts';

/* Illustrations are too big for the storage of the progress: they have their own, and join the progress file when it is saved. */
export const keyOf = (d: Diagram): string => `p/${mark(JSON.stringify(d))}`;
let base: Promise<IDBDatabase> | undefined;
const open = () => (base ??= new Promise((done, fail) => {
  const r = indexedDB.open('athena', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('plays', { keyPath: 'id' });
  r.onsuccess = () => done(r.result);
  r.onerror = () => { base = undefined; fail(r.error); };
}));
async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((done, fail) => { const t = db.transaction('plays', mode); const r = work(t.objectStore('plays')); t.oncomplete = () => done(r.result); t.onerror = t.onabort = () => fail(t.error); });
}
export const getPlays = async (id: string): Promise<PlaySet | undefined> => readPlaySets([await run('readonly', (s) => s.get(id)).catch(() => undefined)])[0];
export const allPlays = async (): Promise<PlaySet[]> => readPlaySets((await run<PlaySet[]>('readonly', (s) => s.getAll()).catch((): PlaySet[] => [])).sort((a, b) => b.t - a.t));
/** Keeps the latest ones only. */
export async function putPlays(set: PlaySet): Promise<void> {
  await run('readwrite', (s) => s.put(set));
  for (const old of (await run<PlaySet[]>('readonly', (s) => s.getAll())).sort((a, b) => b.t - a.t).slice(SETS)) await run('readwrite', (s) => s.delete(old.id));
}
export const dropPlays = (id: string): Promise<unknown> => run('readwrite', (s) => s.delete(id));
export const clearPlays = (): Promise<unknown> => run('readwrite', (s) => s.clear()).catch(() => undefined);
/** From the file of another device: what is missing here, or later there. */
export async function joinPlays(value: unknown): Promise<void> {
  for (const set of readPlaySets(value)) { const mine = await getPlays(set.id); if (!mine || mine.t < set.t) await putPlays(set); }
}

/* On Android, a script that never ends would freeze the whole app. What was opening then is not opened again by itself. */
const [OPENING, FROZEN] = ['athena.opening', 'athena.frozen'];
const list = (): string[] => { try { return JSON.parse(localStorage.getItem(FROZEN) ?? '[]') as string[]; } catch { return []; } };
{ const last = localStorage.getItem(OPENING); if (last) { localStorage.removeItem(OPENING); localStorage.setItem(FROZEN, JSON.stringify([...list(), last].slice(-40))); } }
export const isFrozen = (id: string): boolean => list().includes(id);
export const thaw = (id: string): void => { try { localStorage.setItem(FROZEN, JSON.stringify(list().filter((x) => x !== id))); } catch { /* it stays set aside */ } };
export function opening(id: string): () => void { try { localStorage.setItem(OPENING, id); } catch { /* the guard is lost, not the illustration */ } return () => localStorage.removeItem(OPENING); }
