import { LEVELS } from '../engine/progress.ts';
import { levelIn, lib, useApp } from './state.ts';

const [INNER, OUTER] = [31, 93];
const RINGS = 3;
const point = (r: number, a: number) => `${(100 + r * Math.sin(a)).toFixed(2)} ${(100 - r * Math.cos(a)).toFixed(2)}`;
function cell(r1: number, r2: number, from: number, to: number): string {
  // The same gap in width near the centre and near the rim.
  const [g1, g2] = [0.9 / r1, 0.9 / r2];
  return `M${point(r1, from + g1)}L${point(r2, from + g2)}A${r2} ${r2} 0 0 1 ${point(r2, to - g2)}L${point(r1, to - g1)}A${r1} ${r1} 0 0 0 ${point(r1, from + g1)}Z`;
}
/** Eight sectors for the domains, one plate for each lesson. Built once: the lessons do not change. */
const PLATES = (() => {
  const plates: { id: string; title: string; path: string }[] = [];
  let angle = 0;
  for (let d = 1; d <= 8; d++) {
    const own = lib.lessons.filter((l) => l.domain === d);
    const wide = (own.length / lib.lessons.length) * 2 * Math.PI;
    const first = Math.max(1, Math.round(own.length * 0.2));
    const second = Math.round(own.length * 0.34);
    const sizes = [first, second, own.length - first - second];
    let n = 0;
    sizes.forEach((size, ring) => {
      const [r1, r2] = [INNER + ((OUTER - INNER) / RINGS) * ring + 0.9, INNER + ((OUTER - INNER) / RINGS) * (ring + 1) - 0.9];
      for (let i = 0; i < size; i++) { const l = own[n++]!; plates.push({ id: l.id, title: l.title, path: cell(r1, r2, angle + 0.012 + ((wide - 0.024) * i) / size, angle + 0.012 + ((wide - 0.024) * (i + 1)) / size) }); }
    });
    angle += wide;
  }
  return plates;
})();

/** Athena's round shield. Its plates fill with violet as lessons are learned. */
export function Shield({ percent, live = false }: { percent: number; live?: boolean }) {
  const { progress, go } = useApp();
  return (
    <svg className="shield" viewBox="0 0 200 200" role={live ? 'group' : 'img'} aria-label={`Shield of the ${PLATES.length} lessons: ${percent}% of full mastery`}>
      <circle className="rim" cx="100" cy="100" r="97" />
      {PLATES.map((p) => {
        const n = levelIn(progress, p.id);
        const name = `${p.id} ${p.title}: ${LEVELS[n]}`;
        return live
          ? <path key={p.id} d={p.path} className={`l${n}`} role="link" tabIndex={-1} aria-label={name} onClick={() => go(`lesson/${p.id}`)}><title>{name}</title></path>
          : <path key={p.id} d={p.path} className={`l${n}`} />;
      })}
      <circle className="boss" cx="100" cy="100" r="27" />
      <text x="100" y="107">{percent}%</text>
    </svg>
  );
}
/** The mark: the shield with the owl's eyes. */
export const Owl = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" style={{ fill: 'var(--mark)' }} /><circle cx="21.500" cy="29" r="10" fill="#ffffff" /><circle cx="42.500" cy="29" r="10" fill="#ffffff" /><circle cx="23" cy="29.500" r="4.500" fill="#360058" /><circle cx="41" cy="29.500" r="4.500" fill="#360058" /><path d="M32 34l4.500 6.500L32 48l-4.500-7.500z" fill="#04f06a" /></svg>
);
