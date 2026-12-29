import { useEffect, useRef, useState } from 'react';
import type { Line } from '../engine/speech.ts';
import { hush, ON_PHONE, readAloud } from './bridge.ts';
import { Icon } from './parts.tsx';

/** Reads lines aloud with the device's own voices, and shows the one being read. */
export function Listen({ lines }: { lines: Line[] }) {
  const [at, setAt] = useState(-1);
  const [on, setOn] = useState(false);
  const [trouble, setTrouble] = useState('');
  const run = useRef(0);
  useEffect(() => () => { if (run.current) hush(); run.current = -1; }, []);
  const play = async (from: number) => {
    const mine = ++run.current;
    setOn(true); setTrouble(''); setAt(from);
    try {
      const ended = await readAloud(lines.slice(from), (n) => { if (mine === run.current) setAt(from + n); });
      if (mine !== run.current) return;
      if (ended) setAt(-1);
    } catch { if (mine === run.current) { setTrouble(`No English voice was found on this ${ON_PHONE ? 'phone. Add one in Android settings, Text-to-speech' : 'computer. Add one in its language settings, or use another browser'}.`); setAt(-1); } }
    if (mine === run.current) setOn(false);
  };
  const pause = () => { run.current++; hush(); setOn(false); };
  const line = lines[at];
  return (
    <div className="listen">
      <div className="bar">
        <button type="button" className="button second" onClick={() => (on ? pause() : void play(Math.max(at, 0)))}><Icon name={on ? 'pause' : 'listen'} size={20} />{on ? 'Pause' : line ? 'Continue' : 'Listen'}</button>
        {line && <><span className="muted">{at + 1} of {lines.length}</span><button type="button" className="quiet" onClick={() => void play(0)}>From the start</button></>}
      </div>
      {line && <p className={line.second ? 'line second' : 'line'}>{line.text}</p>}
      {trouble && <p className="alert" role="alert">{trouble}</p>}
    </div>
  );
}
