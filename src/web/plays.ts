import { mark } from '../engine/content.ts';
import type { Diagram } from '../engine/diagram.ts';
import { type PlaySet, readPlaySets, SETS } from '../engine/play.ts';
import { SERVED, shelf, shelved } from './shelf.ts';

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
/* Served, they go where the rest goes, one by one: nothing stays in the browser. */
const PLAY = 'athena.play.';
const nameOf = (id: string) => PLAY + id.slice(2);
const onShelf = (): PlaySet[] => readPlaySets(shelved(PLAY).map((n) => { try { return JSON.parse(shelf.getItem(n) ?? 'null') as unknown; } catch { return undefined; } })).sort((a, b) => b.t - a.t);
export const getPlays = async (id: string): Promise<PlaySet | undefined> => (SERVED ? onShelf().find((s) => s.id === id) : readPlaySets([await run('readonly', (s) => s.get(id)).catch(() => undefined)])[0]);
export const allPlays = async (): Promise<PlaySet[]> => (SERVED ? onShelf() : readPlaySets((await run<PlaySet[]>('readonly', (s) => s.getAll()).catch((): PlaySet[] => [])).sort((a, b) => b.t - a.t)));
/** Keeps the latest ones only. */
export async function putPlays(set: PlaySet): Promise<void> {
  if (SERVED) { shelf.setItem(nameOf(set.id), JSON.stringify(set)); for (const old of onShelf().slice(SETS)) shelf.removeItem(nameOf(old.id)); return; }
  await run('readwrite', (s) => s.put(set));
  for (const old of (await run<PlaySet[]>('readonly', (s) => s.getAll())).sort((a, b) => b.t - a.t).slice(SETS)) await run('readwrite', (s) => s.delete(old.id));
}
export const dropPlays = async (id: string): Promise<unknown> => (SERVED ? shelf.removeItem(nameOf(id)) : run('readwrite', (s) => s.delete(id)));
export const clearPlays = async (): Promise<unknown> => (SERVED ? shelved(PLAY).forEach((n) => shelf.removeItem(n)) : run('readwrite', (s) => s.clear()).catch(() => undefined));
/** From the file of another device: what is missing here, or later there. */
export async function joinPlays(value: unknown): Promise<void> {
  for (const set of readPlaySets(value)) { const mine = await getPlays(set.id); if (!mine || mine.t < set.t) await putPlays(set); }
}

/* On Android, a script that never ends would freeze the whole app. What was opening then is not opened again by itself. */
const [OPENING, FROZEN] = ['athena.opening', 'athena.frozen'];
const list = (): string[] => { try { return JSON.parse(shelf.getItem(FROZEN) ?? '[]') as string[]; } catch { return []; } };
let settled = false;
function settle(): void {
  if (settled) return;
  settled = true;
  const last = shelf.getItem(OPENING);
  if (last) { shelf.removeItem(OPENING); shelf.setItem(FROZEN, JSON.stringify([...list(), last].slice(-40))); }
}
export const isFrozen = (id: string): boolean => { settle(); return list().includes(id); };
export const thaw = (id: string): void => { try { shelf.setItem(FROZEN, JSON.stringify(list().filter((x) => x !== id))); } catch { /* it stays set aside */ } };
export function opening(id: string): () => void { settle(); try { shelf.setItem(OPENING, id); } catch { /* the guard is lost, not the illustration */ } return () => shelf.removeItem(OPENING); }
