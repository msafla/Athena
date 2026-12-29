import type { Diagram, Row } from '../engine/diagram.ts';

const Label = ({ row }: { row: Row }) => <><b>{row.label}</b>{row.notes[0] && <span>{row.notes[0]}</span>}</>;

/** Steps that start again: the ring shows the shape, the list next to it holds the words. */
function Ring({ rows }: { rows: Row[] }) {
  const n = rows.length;
  const at = (i: number, r: number) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)] as const; };
  const gap = 0.13;
  return (
    <div className="ring">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {rows.map((_, i) => {
          const angle = (k: number) => (k / n) * 2 * Math.PI - Math.PI / 2;
          const [from, to] = [angle(i) + gap * 1.7, angle(i + 1) - gap * 2.1];
          const [x1, y1, x2, y2] = [100 + 76 * Math.cos(from), 100 + 76 * Math.sin(from), 100 + 76 * Math.cos(to), 100 + 76 * Math.sin(to)];
          return <g key={i}><path d={`M${x1} ${y1}A76 76 0 0 1 ${x2} ${y2}`} /><path className="tip-of" d="M-5 -4L2 0L-5 4" transform={`translate(${x2} ${y2}) rotate(${(to * 180) / Math.PI + 90})`} /></g>;
        })}
        {rows.map((_, i) => { const [x, y] = at(i, 76); return <g key={i}><circle cx={x} cy={y} r="15" /><text x={x} y={y + 5}>{i + 1}</text></g>; })}
      </svg>
      <ol>{rows.map((r, i) => <li key={i}><Label row={r} /></li>)}</ol>
    </div>
  );
}
/** Messages between actors: one column each, time going down. */
function Talk({ rows }: { rows: Row[] }) {
  const actors = [...new Set(rows.flatMap((r) => [r.label, r.to!]))].slice(0, 5);
  const columns = { gridTemplateColumns: `repeat(${actors.length}, minmax(0, 1fr))` };
  return (
    <div className="talk">
      <div className="actors" style={columns} aria-hidden="true">{actors.map((a) => <b key={a}>{a.replace(/(\w{6,})(tion|ment|ity|tor|ter)\b/g, '$1\u00ad$2')}</b>)}</div>
      <ol>
        {rows.map((r, i) => {
          const [a, b] = [actors.indexOf(r.label), actors.indexOf(r.to!)];
          if (a < 0 || b < 0) return null;
          const [low, high] = [Math.min(a, b), Math.max(a, b)];
          const half = 50 / actors.length;
          return (
            <li key={i}>
              <span className="unseen">{r.label} to {r.to}: </span>
              <span className="message" style={{ marginLeft: `${Math.min((low * 100) / actors.length, 45)}%` }}><i>{i + 1}</i>{r.notes[0]}</span>
              <span className={`arrow ${a === b ? 'self' : a > b ? 'left' : ''}`} style={{ marginLeft: `${half + (low * 100) / actors.length}%`, width: `${Math.max(high - low, 0.4) * (100 / actors.length)}%` }} aria-hidden="true" />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function Schema({ diagram: d }: { diagram: Diagram }) {
  const body = () => {
    switch (d.kind) {
      case 'compare': return (
        <div className="scroll" tabIndex={d.columns.length > 2 ? 0 : undefined}><table><thead><tr><td />{d.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{d.rows.map((r, i) => <tr key={i}><th scope="row">{r.label}</th>{r.notes.map((n, j) => <td key={j}>{n}</td>)}</tr>)}</tbody></table></div>
      );
      case 'cycle': return <Ring rows={d.rows} />;
      case 'chat': return <Talk rows={d.rows} />;
      case 'layers': return <ol className="layers">{d.rows.map((r, i) => <li key={i} style={{ '--step': i, '--of': d.rows.length } as React.CSSProperties}><Label row={r} /></li>)}</ol>;
      case 'tree': return <ul className="tree">{d.rows.map((r, i) => <li key={i} style={{ '--depth': r.depth } as React.CSSProperties} className={r.depth ? 'child' : ''}><div><Label row={r} /></div></li>)}</ul>;
      default: return <ol className={d.kind}>{d.rows.map((r, i) => <li key={i}><Label row={r} /></li>)}</ol>;
    }
  };
  return <figure className={`schema is-${d.kind}`}><figcaption>{d.title}</figcaption>{body()}</figure>;
}
