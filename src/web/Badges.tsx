import { useEffect, useMemo, useState } from 'react';
import { type Badge, badges, earned, TIERS } from '../engine/badges.ts';
import { dayOf } from '../engine/progress.ts';
import { lib, useApp } from './state.ts';
import { Bar, longDay } from './parts.tsx';
import { shelf } from './shelf.ts';

/* Drawn on a grid of 24, inside the shield. */
const SIGNS: Record<string, string> = {
  first: 'M7 18V6l10 3.500L7 13', shield: 'M12 5l6 2.500V12c0 4-3 6-6 7-3-1-6-3-6-7V7.500z', memory: 'M7 5h10M7 19h10M8 5c0 5 8 9 8 14M16 5c0 5-8 9-8 14', comeback: 'M7 9h7a4 4 0 0 1 0 8H9M10 5.500L6.500 9l3.500 3.500',
  manager: 'M12 5v14M8 19h8M6 8h12M6 8l-2.500 5.500h5zM18 8l-2.500 5.500h5z', teacher: 'M12 7C10 5.500 7 5.500 5 6v11c2-.500 5-.500 7 1 2-1.500 5-1.500 7-1V6c-2-.500-5-.500-7 1zM12 7v11', habit: 'M5 17l4-4 3 3 7-8M14.500 8H19v4.500',
  exam: 'M8 5h8v14H8zM10.500 9h3M10.500 12h3', above: 'M5 14h14M12 11V5M9 8l3-3 3 3', clean: 'M6 12.500l4 4 8-9', stubborn: 'M12 5v6M12 11l-5 3v5M12 11l5 3v5', friend: 'M12 18.500S5.500 14.500 5.500 10A3.500 3.500 0 0 1 12 8a3.500 3.500 0 0 1 6.500 2c0 4.500-6.500 8.500-6.500 8.500z',
};
const metal = (b: Badge) => (b.at === undefined ? 'none' : b.tier === undefined ? 'won' : (TIERS[b.tier] || 'none').toLowerCase());
const Medal = ({ badge: b }: { badge: Badge }) => (
  <svg className={`medal ${metal(b)}`} width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
    <path className="plate" d="M32 3l24 9v18c0 16-11 26-24 31C19 56 8 46 8 30V12z" /><path className="inset" d="M32 9l18.500 7v14.500c0 12.500-8.500 20-18.500 24.500-10-4.500-18.500-12-18.500-24.500V16z" />
    {b.domain ? <text x="32" y="40">{b.domain}</text> : b.secret && b.at === undefined ? <text x="32" y="40">?</text> : <path className="sign" transform="translate(15.500 13.500) scale(1.375)" d={SIGNS[b.id]} />}
  </svg>
);
const title = (b: Badge) => (b.domain ? `${b.name}${b.tier ? `, ${TIERS[b.tier]!.toLowerCase()}` : ''}` : b.secret && b.at === undefined ? 'Secret' : b.name);

function Tile({ badge: b }: { badge: Badge }) {
  const hidden = b.secret && b.at === undefined;
  const complete = b.at !== undefined && (b.tier ?? 3) === 3;
  return (
    <li className={b.at === undefined ? 'locked' : ''}><Medal badge={b} />
      <div><strong>{title(b)}</strong><small>{hidden ? 'It shows itself when you earn it.' : b.how}</small>
        {!hidden && !complete && <div className="towards"><Bar value={b.have / b.of} label={`${title(b)}: ${b.have} of ${b.of}`} /><small>{b.have}/{b.of}</small></div>}
        {complete && <small className="when">{longDay(dayOf(b.at!))}</small>}</div>
    </li>
  );
}

const useBadges = (): Badge[] => { const { saved } = useApp(); return useMemo(() => badges(saved.facts, lib), [saved.facts]); };

/** In Progress. */
export function BadgeCard() {
  const all = useBadges();
  const others = all.filter((b) => !b.domain);
  return (
    <section className="card badges"><h2>Badges</h2>
      <p className="note">{earned(all).length ? `${earned(all).length} earned. ` : ''}They reward what you know, not the time you spend. One that is earned stays, unless you start over. Your streak forgives one missed day a week.</p>
      <h3>Seals of the domains</h3><ul className="tiles">{all.filter((b) => b.domain).map((b) => <Tile key={b.id} badge={b} />)}</ul>
      <h3>Habits and feats</h3><ul className="tiles">{[...others.filter((b) => b.at !== undefined), ...others.filter((b) => b.at === undefined)].map((b) => <Tile key={b.id} badge={b} />)}</ul>
    </section>
  );
}

const KEY = 'athena.badges';
const seen = (): string[] => { try { const s = JSON.parse(shelf.getItem(KEY) ?? '[]') as unknown; return Array.isArray(s) ? s.filter((x) => typeof x === 'string') : []; } catch { return []; } };
/** At the end of a session, never during a question: what has just been earned, told once. */
export function NewBadges() {
  const { go } = useApp();
  const all = useBadges();
  const [before] = useState(seen);
  const now = earned(all);
  const fresh = all.filter((b) => now.some((id) => !before.includes(id) && (id === b.id || (b.domain && id.startsWith(`${b.id}-`)))));
  const list = now.join(' ');
  // Only what is earned is kept: after starting over, a badge can be told again.
  useEffect(() => { try { shelf.setItem(KEY, JSON.stringify(list ? list.split(' ') : [])); } catch { /* told once more next time */ } }, [list]);
  if (!fresh.length) return null;
  return (
    <section className="card new-badges" role="status"><div className="medals">{fresh.slice(0, 5).map((b) => <Medal key={b.id} badge={b} />)}</div>
      <div><h2>{fresh.length === 1 ? 'Badge earned' : `${fresh.length} badges earned`}</h2><p>{fresh.slice(0, 5).map(title).join(' · ')}{fresh.length > 5 ? ` and ${fresh.length - 5} more` : ''}</p>
        <button type="button" className="link" onClick={() => go('progress')}>See my badges</button></div>
    </section>
  );
}
