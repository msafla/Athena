import { useState } from 'react';
import { ON_PHONE } from './bridge.ts';
import { Icon, Row, Tip } from './parts.tsx';
import { chaptersOf, close, keepSpeed, lengthOf, pause, placeOf, play, resume, skip, SPEEDS, speedOf, usePlayer } from './player.ts';
import { useApp } from './state.ts';

/** The eight podcasts. */
export function Podcasts() {
  const { outline, go } = useApp();
  return (<>
    <h1>Podcasts</h1>
    <p className="lead">One for each domain, one chapter for each lesson. Maya does the job, Sam studies for the exam and makes your mistakes. They work through a hard question, then ask you about the chapter before.</p>
    <section className="card"><ul className="rows">{outline.domains.map((d, i) => {
      const [n, all, at] = [i + 1, chaptersOf(i + 1, d.name), placeOf(i + 1, d.name)];
      return <Row key={d.name} onClick={() => go(`podcast/${n}`)}>{n}. {d.name}<small>{all.length} chapters, about {lengthOf(n, d.name)} min{at.chapter || at.line ? `. You stopped in chapter ${at.chapter + 1}` : ''}</small></Row>;
    })}</ul></section>
    <Tip place="listen" />
  </>);
}

export function PodcastView({ domain }: { domain: number }) {
  const { outline, go } = useApp();
  const player = usePlayer();
  const [speed, setSpeed] = useState(speedOf);
  const { name } = outline.domains[domain - 1]!;
  const all = chaptersOf(domain, name);
  const mine = player?.domain === domain ? player : undefined;
  const at = mine?.at ?? placeOf(domain, name);
  const chapter = all[at.chapter]!;
  const line = mine && chapter.lines[at.line];
  return (
    <div className="narrow">
      <p className="crumb">Podcast, domain {domain}</p>
      <h1>{name}</h1>
      <section className="band player">
        <p className="muted">Chapter {at.chapter + 1} of {all.length}</p>
        <h2>{chapter.title}</h2>
        <div className="meter thin" aria-hidden="true"><div style={{ width: `${(at.line / chapter.lines.length) * 100}%` }} /></div>
        <div className="controls">
          <button type="button" className="round" aria-label="Previous chapter" disabled={!mine} onClick={() => skip(-1)}><Icon name="before" /></button>
          <button type="button" className="round main" aria-label={mine?.on ? 'Pause' : 'Play'} onClick={() => (mine?.on ? pause() : void play(domain, name, at))}><Icon name={mine?.on ? 'pause' : 'play'} size={30} /></button>
          <button type="button" className="round" aria-label="Next chapter" disabled={!mine || at.chapter === all.length - 1} onClick={() => skip(1)}><Icon name="after" /></button>
        </div>
        {chapter.recording && <button type="button" className="speed" onClick={() => { const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!; keepSpeed(next); setSpeed(next); }}>Speed {speed}×</button>}
        {line && <p className="line">{(line.who ?? (line.second && 'Expert')) && <b>{line.who ?? 'Expert'}. </b>}{line.text}</p>}
      </section>
      {mine?.trouble && <p className="alert" role="alert">No English voice was found on this {ON_PHONE ? 'phone. Add one in Android settings, Text-to-speech' : 'computer. Add one in its language settings, or use another browser'}.</p>}
      <p className="note">{ON_PHONE ? 'It goes on when the screen is off, with controls on the lock screen. ' : ''}{chapter.recording ? 'Maya and Sam are invented, and their voices are made by AI (Mistral). The recording is in the app: nothing is sent.' : 'Read by the voices of this device: nothing is sent.'} Listening does not change your levels.</p>
      {chapter.recording && <details className="card fold"><summary>Read this chapter</summary><p className="muted">Touch a line to hear it.</p><ul className="talk">{chapter.lines.map((l, i) => (
        <li key={i}><button type="button" aria-current={mine && i === at.line ? 'true' : undefined} onClick={() => void play(domain, name, { chapter: at.chapter, line: i })}><b>{l.who}. </b>{l.text}</button></li>
      ))}</ul></details>}
      <section className="card"><h2>Chapters</h2><ul className="rows chapters">{all.map((c, i) => (
        <li key={c.lesson}><button type="button" aria-current={i === at.chapter ? 'true' : undefined} onClick={() => void play(domain, name, { chapter: i, line: 0 })}><span>{i + 1}. {c.title}</span><Icon name="play" size={18} /></button></li>
      ))}</ul></section>
      <div className="bar"><button type="button" className="button second" onClick={() => go(`lesson/${chapter.lesson}`)}>Open this lesson</button><button type="button" className="button second" onClick={() => go(`drill/test-10-${domain}`)}>Test yourself on this domain</button></div>
    </div>
  );
}

/** On the other screens, what is being heard stays at hand. */
export function MiniPlayer() {
  const { go } = useApp();
  const player = usePlayer();
  if (!player) return null;
  return (
    <div className="mini band" role="region" aria-label="Podcast">
      <button type="button" className="mini-title" onClick={() => go(`podcast/${player.domain}`)}><small>Domain {player.domain}, chapter {player.at.chapter + 1}</small>{chaptersOf(player.domain, player.name)[player.at.chapter]!.title}</button>
      <button type="button" className="round" aria-label={player.on ? 'Pause the podcast' : 'Play the podcast'} onClick={() => (player.on ? pause() : resume())}><Icon name={player.on ? 'pause' : 'play'} /></button>
      <button type="button" className="round" aria-label="Close the podcast" onClick={close}><Icon name="close" size={20} /></button>
    </div>
  );
}
