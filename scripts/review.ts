/**
 * Has the test questions solved again without the key, in one batch of Mistral at half the price.
 * MISTRAL_API_KEY=... node scripts/review.ts send     leaves the batch, and keeps its number in build/review.json
 * MISTRAL_API_KEY=... node scripts/review.ts read     compares the answers with the key, once they are there
 * node scripts/review.ts show                         prints the first request, without sending anything
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { library } from '../src/engine/content.ts';
import { BATCH, MODEL, ROOM, wholeAnswer } from '../src/engine/mistral.ts';

const ROOT = new URL('../', import.meta.url);
const FILE = new URL('build/review.json', ROOT);
const SIZE = 17;
const LETTERS = 'ABCDEFGHIJKL';
const SYSTEM = `You are a strict reviewer of practice questions for the CISSP exam (ISC2 outline of April 2024). You did not write them and nobody tells you the expected answers. Solve each one as a security manager who knows the official references.
Look for defects: a second option a competent expert could defend as equally good, a wrong or outdated fact, a missing piece of information, an ambiguous word.
Answer with one JSON array and nothing around it, one object for each question, in order: {"n": number, "best": "letter or letters", "also": ["letters of options equally defensible, usually none"], "sure": "high" or "medium" or "low", "defect": "empty string, or the defect in one or two sentences"}.
Report only real defects. An option that is true but less good is not a defect.`;

interface Key { n: number; id: string; right: string; text: string }
/** The same order each time, so that the answers of a batch can be read later. */
let seed = 7;
const mix = <T>(list: readonly T[]): T[] => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; const j = Math.floor((seed / 0x80000000) * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
const lib = library([1, 2, 3, 4, 5, 6, 7, 8].map((n) => readFileSync(new URL(`content/${n}.md`, ROOT), 'utf8')));
const keys: Key[] = [];
const texts = mix(lib.lessons.flatMap((l) => [...l.quiz, ...l.exercises])).map((q, i) => {
  const n = i + 1;
  const put = (right: string, head: string, options: string[]) => { keys.push({ n, id: q.id, right, text: q.text }); return `Question ${n}${head}\n${options.map((o, k) => `${LETTERS[k]}) ${o}`).join('\n')}`; };
  if (q.type === 'choice') { const o = mix(q.options); return put(LETTERS[o.findIndex((x) => x.ok)]!, `. ${q.text}`, o.map((x) => x.text)); }
  if (q.type === 'order') { const o = mix(q.items); return put(q.items.map((x) => LETTERS[o.indexOf(x)]).join(''), ` (put in order: "best" is all the letters in the right order). ${q.text}`, o); }
  const o = mix(q.pairs.map((p) => p[1]));
  return put(q.pairs.map((p) => LETTERS[o.indexOf(p[1])]).join(''), ` (match: "best" is one letter for each numbered item, in the order of the items). ${q.text}\n${q.pairs.map((p, k) => `${k + 1}. ${p[0]}`).join('\n')}\nChoices:`, o);
});
const requests = Array.from({ length: Math.ceil(texts.length / SIZE) }, (_, i) => ({
  custom_id: String(i), body: { reasoning_effort: MODEL.effort, max_tokens: ROOM, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Solve these questions.\n\n${texts.slice(i * SIZE, (i + 1) * SIZE).join('\n\n')}` }] },
}));

const call = async (path: string, body?: object) => {
  const key = process.env.MISTRAL_API_KEY;
  if (!key) throw new Error('Set MISTRAL_API_KEY first.');
  const answer = await fetch(`${BATCH}${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!answer.ok) throw new Error(`Mistral refused: ${answer.status} ${(await answer.text()).slice(0, 300)}`);
  return await answer.json() as Record<string, unknown>;
};
const what = process.argv[2];
if (what === 'show') console.log(`${requests.length} requests, ${texts.length} questions\n\n${requests[0]!.body.messages[1]!.content}`);
else if (what === 'send') {
  const { id } = await call('', { endpoint: '/v1/chat/completions', model: MODEL.id, timeout_hours: 24, requests });
  mkdirSync(new URL('build/', ROOT), { recursive: true });
  // The key is kept too: the questions may change before the answers come.
  writeFileSync(FILE, JSON.stringify({ id, keys }));
  console.log(`${texts.length} questions left in batch ${String(id)}. Read it later with: node scripts/review.ts read`);
} else if (what === 'read') {
  const { id, keys: kept } = JSON.parse(readFileSync(FILE, 'utf8')) as { id: string; keys: Key[] };
  const job = await call(`/${id}?inline=true`);
  if (job.status !== 'SUCCESS') { console.log(`Batch ${id}: ${String(job.status)}, ${String(job.completed_requests ?? 0)} of ${String(job.total_requests ?? '?')} done.`); process.exit(); }
  interface Row { n: number; best: string; also?: string[]; sure?: string; defect?: string }
  const rows = new Map<number, Row>();
  for (const o of (job.outputs ?? []) as { response?: { body?: unknown } }[]) {
    try { const body = o.response?.body; const { text } = wholeAnswer(typeof body === 'string' ? JSON.parse(body) : body, MODEL); for (const r of JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1)) as Row[]) rows.set(r.n, r); } catch { /* counted as missing below */ }
  }
  const letters = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '');
  const missing = kept.filter((k) => !rows.has(k.n));
  const differ = kept.filter((k) => rows.has(k.n) && letters(rows.get(k.n)!.best) !== k.right);
  const doubt = kept.filter((k) => rows.has(k.n) && !differ.includes(k) && (rows.get(k.n)!.also?.length || rows.get(k.n)!.defect || rows.get(k.n)!.sure !== 'high'));
  console.log(`${kept.length} questions, ${differ.length} answered differently, ${doubt.length} with a remark, ${missing.length} without an answer.`);
  for (const k of [...differ, ...doubt]) console.log(`\n${k.id} key ${k.right}: ${k.text}\n  ${JSON.stringify(rows.get(k.n))}`);
} else console.log('Use: node scripts/review.ts show, send or read');
