/** The memory of the tutor is brought up to date in a batch of Mistral: half the price, within a day. Nobody waits for it. */
import { memoryTask, remember } from './ai.ts';
import { formatOf, jsonIn } from './ask.ts';
import { type Desk, memoryOf } from './learner.ts';
import type { Memory } from './memory.ts';
import { LIGHT, ROOM, type Send, wholeAnswer } from './mistral.ts';

/** One call to the address of the batches. The path is empty, the number of a job, or that number and /cancel. Status 0 means that nothing came back. */
export type Batch = (how: 'POST' | 'GET' | 'DELETE', job: string, body?: string) => Promise<{ status: number; body: string }>;
/** What waits: a job at Mistral, with what it was made from, and what has happened since. */
export interface Later { job?: { id: string; t: number; text: string; /** The memory it started from. */ base: string }; queue: string }
export const NOTHING: Later = { queue: '' };
const HOURS = 24;
const HOUR = 3_600_000;
/** What the model reads at most, so there is no use in keeping more. */
const TEXT = 16_000;
export const isJob = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(id);
export function readLater(value: unknown): Later {
  const v = value as Later | null;
  if (!v || typeof v !== 'object') return NOTHING;
  const j = v.job;
  const job = j && isJob(j.id) && Number.isFinite(j.t) && typeof j.text === 'string' && typeof j.base === 'string' ? { id: j.id, t: j.t, text: j.text.slice(-TEXT), base: j.base } : undefined;
  return { ...(job ? { job } : {}), queue: typeof v.queue === 'string' ? v.queue.slice(-TEXT) : '' };
}
export const addTo = (l: Later, happened: string): Later => ({ ...l, queue: `${l.queue}${l.queue ? '\n\n' : ''}${happened}`.slice(-TEXT) });
const parsed = (body: string): Record<string, unknown> => { try { return (JSON.parse(body) ?? {}) as Record<string, unknown>; } catch { return {}; } };
const good = (status: number) => status >= 200 && status < 300;

/** Removes a job and its texts from Mistral. A failure changes nothing here. */
export async function abandon(batch: Batch, id: string, running = true): Promise<void> {
  if (running) await batch('POST', `${id}/cancel`);
  await batch('DELETE', id);
}
/** Undefined while there is nothing to read yet, null when the job gave nothing usable. */
async function collect(batch: Batch, job: NonNullable<Later['job']>, now: number): Promise<string | null | undefined> {
  const old = now - job.t > (HOURS + 2) * HOUR;
  const { status, body } = await batch('GET', job.id);
  if (status === 404) return null;
  if (!good(status)) return old && status !== 0 && status !== 401 ? null : undefined;
  const v = parsed(body);
  if (v.status === 'QUEUED' || v.status === 'RUNNING' || v.status === undefined) return old ? null : undefined;
  if (v.status !== 'SUCCESS') return null;
  const first = Array.isArray(v.outputs) ? (v.outputs[0] as { response?: { status_code?: number; body?: unknown } } | undefined) : undefined;
  const answer = first?.response?.body;
  if (!answer || (first.response!.status_code ?? 200) !== 200) return null;
  try { return wholeAnswer(typeof answer === 'string' ? JSON.parse(answer) : answer, LIGHT).text; } catch { return null; }
}
/**
 * Reads the job that is ready, then leaves the next one. When batches are refused or give nothing, the update is asked for at once, at the
 * normal price. `memory` is what has to be recorded, if anything changed.
 */
export async function advance(state: Later, tools: { batch: Batch; send: Send; desk: () => Desk; now: number }): Promise<{ state: Later; memory?: Memory }> {
  const { batch, send, desk, now } = tools;
  let next = state;
  let memory: Memory | undefined;
  const atOnce = async (text: string) => { try { memory = await remember(send, desk(), text); } catch { /* the next conversation will do */ } };
  const { job } = state;
  if (job) {
    const text = await collect(batch, job, now);
    if (text === undefined) return { state };
    const old = memoryOf(desk().facts);
    next = { queue: state.queue };
    // The learner corrected the memory meanwhile: what they wrote must not be undone.
    if (JSON.stringify(old) !== job.base) next = addTo({ queue: job.text }, state.queue);
    else {
      const read = text === null ? undefined : memoryTask(old, '').read(jsonIn(text));
      if (!read) await atOnce(job.text);
      else if (JSON.stringify(read.lines) !== JSON.stringify(old.lines)) memory = read;
    }
    await abandon(batch, job.id, false);
    // The next job must start from the memory that is about to be recorded.
    if (memory) return { state: next, memory };
  }
  if (!next.queue.trim()) return { state: { queue: '' } };
  const old = memoryOf(desk().facts);
  const { form, system, user } = memoryTask(old, next.queue);
  const { status, body } = await batch('POST', '', JSON.stringify({
    endpoint: '/v1/chat/completions', model: LIGHT.id, timeout_hours: HOURS,
    requests: [{ custom_id: 'memory', body: { reasoning_effort: LIGHT.effort, max_tokens: ROOM, response_format: formatOf(form), messages: [{ role: 'system', content: system }, { role: 'user', content: user }] } }],
  }));
  if (status === 0 || status === 401) return { state: next };
  const { id } = parsed(body);
  if (good(status) && isJob(id)) return { state: { job: { id, t: now, text: next.queue, base: JSON.stringify(old) }, queue: '' } };
  await atOnce(next.queue);
  return { state: { queue: '' }, ...(memory ? { memory } : {}) };
}
