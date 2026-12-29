import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { make } from '../engine/ai.ts';
import type { Lesson } from '../engine/content.ts';
import { notesOn } from '../engine/learner.ts';
import { NOTES } from '../engine/progress.ts';
import { Wait } from './parts.tsx';
import { useApp, useRequest } from './state.ts';

/** The learner's own notes, or a course handout. The tutor reads them with the lesson. */
export function MyNotes({ lesson }: { lesson: Lesson }) {
  const { saved, record, connected, send, desk, say } = useApp();
  const request = useRequest();
  const { busy, start } = request;
  const [words, setWords] = useState(() => notesOn(saved.facts, lesson.id));
  const [open] = useState(words !== '');
  const written = useRef(words);
  const latest = useRef({ words, record });
  latest.current = { words, record };
  const store = () => { const now = latest.current; if (now.words === written.current) return; written.current = now.words; now.record({ k: 'note', lesson: lesson.id, text: now.words }); };
  // Written after a short silence, and when the screen or the app is left.
  useEffect(() => { const t = setTimeout(store, 1200); return () => clearTimeout(t); }, [words]);
  useEffect(() => { addEventListener('pagehide', store); return () => { removeEventListener('pagehide', store); store(); }; }, []);
  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const field = e.target;
    const text = await field.files?.[0]?.text();
    field.value = '';
    if (!text) return;
    if (text.includes('\0')) { say('Only plain text files can be read.'); return; }
    const joined = [words.trim(), text.trim()].filter(Boolean).join('\n\n');
    if (joined.length > NOTES) say(`Notes hold ${NOTES.toLocaleString('en-US')} characters: the end was left out.`);
    setWords(joined.slice(0, NOTES));
  };
  return (
    <details className="card fold my-notes" open={open}><summary>My notes</summary>
      <textarea aria-label="My notes on this lesson" rows={5} maxLength={NOTES} value={words} placeholder="In your own words, or pasted from your course" onChange={(e) => setWords(e.target.value)} onBlur={store} />
      <div className="bar">
        <label className="button second file">Add a text file<input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={add} /></label>
        {connected && words.trim().length > 40 && !busy && <button type="button" className="quiet" onClick={() => { store(); void start('notes', (live) => make(send, { ...desk, facts: [...desk.facts, { id: 'now', t: Date.now(), k: 'note', lesson: lesson.id, text: words }] }, 'notes', lesson, '', live), (made) => { record({ k: 'made', lesson: lesson.id, made }); say('Checked. See "Made for you".'); }); }}>Let the tutor check them</button>}
      </div>
      <Wait of={request}>Reading your notes…</Wait>
      <p className="note">{connected ? 'The tutor reads them with the lesson, so they are sent to Mistral. ' : ''}Leave out anything confidential.</p>
    </details>
  );
}
