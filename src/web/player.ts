/** Plays a podcast chapter after chapter, whatever the screen. It lives outside React: leaving a page does not stop it. */
import { useSyncExternalStore } from 'react';
import { type Chapter, minutes, parseReasons, podcast } from '../engine/podcast.ts';
import { talkChapters, parseTalk, type Recording } from '../engine/talk.ts';
import { hush, onMedia, playRecording, readAloud, setSpeed, tellPlayer } from './bridge.ts';
import { lib, more } from './state.ts';
import text from '../../content/podcast.md?raw';
import { shelf } from './shelf.ts';

const reasons = parseReasons(text);
const talk = new Map(Object.values(import.meta.glob<string>('../../content/talk/*.md', { query: '?raw', import: 'default', eager: true })).flatMap((t) => [...parseTalk(t)]));
const recorded = Object.assign({}, ...Object.values(import.meta.glob<Record<string, Recording>>('../../content/audio/*.json', { import: 'default', eager: true }))) as Record<string, Recording>;
export interface Place { chapter: number; line: number }
export interface Playing { domain: number; name: string; at: Place; on: boolean; trouble: boolean }

const made = new Map<string, Chapter[]>();
export function chaptersOf(domain: number, name: string): Chapter[] {
  const key = `${domain} ${name}`;
  if (!made.has(key)) made.set(key, talkChapters(domain, lib, talk, recorded) ?? podcast(domain, name, lib, more, reasons));
  return made.get(key)!;
}
export const lengthOf = (domain: number, name: string): number => minutes(chaptersOf(domain, name));

const KEY = 'athena.podcast';
function places(): Record<string, Place> {
  try { const p = JSON.parse(shelf.getItem(KEY) ?? '{}') as Record<string, Place> | null; return p && typeof p === 'object' ? p : {}; } catch { return {}; }
}
/** Where the learner stopped. The lessons may have changed since: a place that no longer exists starts its chapter again. */
export function placeOf(domain: number, name: string): Place {
  const [p, all] = [places()[domain], chaptersOf(domain, name)];
  const chapter = all[p?.chapter ?? 0] ? p?.chapter ?? 0 : 0;
  return { chapter, line: all[chapter]!.lines[p?.line ?? 0] ? p?.line ?? 0 : 0 };
}
const keepPlace = (domain: number, at: Place) => { try { shelf.setItem(KEY, JSON.stringify({ ...places(), [domain]: at })); } catch { /* only the place is lost */ } };

export const SPEEDS = [1, 1.15, 1.3, 1.5, 0.85];
const SPEED = 'athena.podcast.speed';
export function speedOf(): number { try { const n = Number(shelf.getItem(SPEED)); return SPEEDS.includes(n) ? n : 1; } catch { return 1; } }
export function keepSpeed(n: number): void { setSpeed(n); try { shelf.setItem(SPEED, String(n)); } catch { /* it lasts until the page closes */ } }
setSpeed(speedOf());

let now: Playing | undefined;
let run = 0;
const watching = new Set<() => void>();
function set(next: Playing | undefined): void {
  const shown = (p: Playing | undefined) => p && `${p.domain} ${p.at.chapter} ${p.on}`;
  const changed = shown(now) !== shown(next);
  now = next;
  if (changed) tellPlayer(next && { title: chaptersOf(next.domain, next.name)[next.at.chapter]!.title, series: `${next.domain}. ${next.name}`, playing: next.on });
  for (const f of watching) f();
}
export const usePlayer = (): Playing | undefined => useSyncExternalStore((f) => { watching.add(f); return () => watching.delete(f); }, () => now);

export async function play(domain: number, name: string, from: Place = placeOf(domain, name)): Promise<void> {
  const mine = ++run;
  const all = chaptersOf(domain, name);
  let at = from;
  try {
    for (;;) {
      set({ domain, name, at, on: true, trouble: false });
      keepPlace(domain, at);
      const { chapter, line } = at;
      const { lesson, lines, recording } = all[chapter]!;
      const said = (n: number) => {
        if (mine !== run) return;
        at = { chapter, line: n };
        keepPlace(domain, at);
        set({ domain, name, at, on: true, trouble: false });
      };
      const heard = recording && await playRecording(lesson, recording.starts, line, said);
      if (mine !== run) return;
      // A recording that this device cannot play: its own voices read the same words.
      const ended = heard ?? await readAloud(lines.slice(at.line), ((from) => (n) => said(from + n))(at.line));
      if (mine !== run) return;
      // Another reading or a phone call took the voice.
      if (!ended) { set({ domain, name, at, on: false, trouble: false }); return; }
      if (!all[chapter + 1]) { keepPlace(domain, { chapter: 0, line: 0 }); set(undefined); return; }
      at = { chapter: chapter + 1, line: 0 };
    }
  } catch { if (mine === run) set({ domain, name, at, on: false, trouble: true }); }
}
export function pause(): void {
  if (!now?.on) return;
  run++;
  hush();
  set({ ...now, on: false });
}
export function close(): void { const on = now?.on; run++; if (on) hush(); set(undefined); }
export const resume = (): void => { if (now && !now.on) void play(now.domain, now.name, now.at); };
/** The previous chapter, or the start of this one once it is well begun. */
export function skip(by: 1 | -1): void {
  if (!now) return;
  const chapter = by === 1 ? now.at.chapter + 1 : now.at.line > 3 ? now.at.chapter : Math.max(0, now.at.chapter - 1);
  if (chaptersOf(now.domain, now.name)[chapter]) void play(now.domain, now.name, { chapter, line: 0 });
}
onMedia((what) => { if (what === 'play') resume(); else if (what === 'pause') pause(); else if (what === 'next') skip(1); else if (what === 'previous') skip(-1); else if (what === 'close') close(); });
