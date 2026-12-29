/** One request to Mistral: what is sent, how the answer is read while it arrives, and why it may fail. */

/** The model the learner chose, and how long it may think. Its identifier is the one of Mistral's catalogue. */
export interface Model { id: string; name: string; effort: string }
export const MODEL: Model = { id: 'mistral-5-0-flash', name: 'Mistral 5 Flash', effort: 'max' };
/** Half the price, for the small tasks: a card, the memory, the note of the day. If it is refused, the first one answers. */
export const LIGHT: Model = { id: 'mistral-5-0-nano', name: 'Mistral 5 Nano', effort: 'max' };
export const ADDRESS = 'https://api.mistral.ai/v1/chat/completions';
/** Work that can wait, at half the price. */
export const BATCH = 'https://api.mistral.ai/v1/batch/jobs';
/** The thinking counts as output: a low limit would cut the answer after it. */
export const ROOM = 48_000;

export type Reason = 'KEY' | 'MODEL' | 'QUOTA' | 'NETWORK' | 'FAILED' | 'TIME' | 'CUT' | 'UNREADABLE' | 'DOUBT' | 'BROKEN' | 'STOPPED';
/** Why there is no answer. The detail is what Mistral itself said, or what broke. */
export class Trouble extends Error { reason: Reason; detail: string; constructor(reason: Reason, detail = '') { super(reason); this.reason = reason; this.detail = detail; } }
/** What the learner sees meanwhile. */
export interface Step { phase: 'thinking' | 'looking' | 'writing' | 'checking' | 'trying'; text?: string; /** The model at work. */ model?: Model }
export interface Live { signal?: AbortSignal; step?: (s: Step) => void }
/** Sends one request body. A streamed answer goes to `heard`, piece by piece, and any other comes back as `body`. Status 0 means that nothing came back. */
export type Send = (body: string, how?: { heard?: (piece: string) => void; signal?: AbortSignal }) => Promise<{ status: number; body: string }>;

export interface Call { id: string; function: { name: string; arguments: unknown } }
export interface Message { role: 'system' | 'user' | 'assistant' | 'tool'; content: unknown; tool_calls?: Call[]; tool_call_id?: string; name?: string }
/** Tokens of one answer, as Mistral counts them. */
export interface Usage { sent: number; reused: number; written: number }
let tell: (u: Usage) => void = () => undefined;
export const onUsage = (f: (u: Usage) => void): void => { tell = f; };
function count(v: unknown): void {
  const u = v as { prompt_tokens?: unknown; completion_tokens?: unknown; prompt_tokens_details?: { cached_tokens?: unknown } | null } | null | undefined;
  const n = (x: unknown) => (typeof x === 'number' && x > 0 ? x : 0);
  if (u) tell({ sent: n(u.prompt_tokens), reused: n(u.prompt_tokens_details?.cached_tokens), written: n(u.completion_tokens) });
}
export interface Answer { message: Message; text: string; /** The model that answered, in the words of the answer itself. */ by: string }

type Part = { type?: string; text?: unknown; thinking?: unknown };
/** Reasoning models answer with a list of parts: only the text is for the learner. */
export const textOf = (content: unknown): string => (typeof content === 'string' ? content : Array.isArray(content) ? content.map((c: Part) => (c?.type === 'text' && typeof c.text === 'string' ? c.text : '')).join('') : '');
const thoughtOf = (content: unknown): string => (Array.isArray(content) ? content.map((c: Part) => (c?.type === 'thinking' ? (typeof c.thinking === 'string' ? c.thinking : textOf(c.thinking)) : '')).join('') : '');
const named = (id: unknown, asked: Model): string => {
  const own = typeof id === 'string' && id ? id.slice(0, 60) : asked.id;
  const known = [MODEL, LIGHT].find((m) => own === m.id || own === m.id.replace('-5-0-', '-5-'));
  return `${known?.name ?? own}, ${asked.effort}`;
};

/** Puts a streamed answer back together. Events may be cut anywhere between two pieces. */
export class Stream {
  private rest = '';
  private text = '';
  private thought = '';
  private calls: Call[] = [];
  private model: unknown;
  private end = '';
  private fault = '';
  private seen = false;
  private usage: unknown;
  private step: Live['step'];
  private asked: Model;
  constructor(step?: Live['step'], asked: Model = MODEL) { this.step = step; this.asked = asked; }
  hear(piece: string): void {
    this.rest += piece;
    const lines = this.rest.split(/\r?\n/);
    this.rest = lines.pop()!;
    for (const line of lines) this.line(line);
  }
  private line(line: string): void {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let event: { model?: unknown; message?: unknown; error?: unknown; object?: unknown; usage?: unknown; choices?: { delta?: { content?: unknown; tool_calls?: (Partial<Call> & { index?: number })[] | null }; finish_reason?: string | null }[] };
    try { event = JSON.parse(data); } catch { return; }
    this.seen = true;
    if (!event.choices) { if (event.error || event.object === 'error') this.fault = said(data) || 'error'; return; }
    this.model ??= event.model;
    if (event.usage) this.usage = event.usage;
    const choice = event.choices[0];
    if (!choice) return;
    const { content, tool_calls } = choice.delta ?? {};
    const more = textOf(content);
    this.thought += thoughtOf(content);
    this.text += more;
    for (const c of tool_calls ?? []) {
      const at = typeof c.index === 'number' ? c.index : this.calls.findIndex((x) => x.id === c.id);
      const known = at >= 0 ? this.calls[at] : undefined;
      const given = c.function?.arguments;
      const words = given === undefined || given === null ? '' : typeof given === 'string' ? given : JSON.stringify(given);
      if (known) { known.function.arguments = `${known.function.arguments as string}${words}`; if (!known.function.name && c.function?.name) known.function.name = c.function.name; }
      else this.calls.push({ id: c.id ?? '', function: { name: c.function?.name ?? '', arguments: words } });
    }
    if (choice.finish_reason) this.end = choice.finish_reason;
    this.step?.(this.text ? { phase: 'writing', text: this.text } : { phase: 'thinking' });
  }
  /** Undefined when no event came: the answer was not a stream. */
  answer(): Answer | undefined {
    this.hear('\n');
    if (!this.seen) return undefined;
    count(this.usage);
    if (this.fault || this.end === 'error') throw new Trouble('FAILED', this.fault);
    // Without an end, the connection was lost on the way.
    if (this.end === 'length' || !this.end) throw new Trouble('CUT');
    // The thinking goes back to the model during a search: without it, Mistral says that the answers get worse.
    const content = this.thought ? [{ type: 'thinking', thinking: [{ type: 'text', text: this.thought }] }, ...(this.text ? [{ type: 'text', text: this.text }] : [])] : this.text;
    return { message: { role: 'assistant', content, ...(this.calls.length ? { tool_calls: this.calls } : {}) }, text: this.text, by: named(this.model, this.asked) };
  }
}

/** The sentence of Mistral about a refusal. */
function said(body: string): string {
  try {
    const v = JSON.parse(body) as { message?: unknown; detail?: unknown; error?: { message?: unknown } | string };
    const found = [typeof v.error === 'object' ? v.error?.message : v.error, v.message, v.detail].find((x) => x);
    return (typeof found === 'string' ? found : found ? JSON.stringify(found) : '').slice(0, 200);
  } catch { return ''; }
}
function refusal(status: number, body: string): Trouble {
  const detail = said(body);
  if (status === 401) return new Trouble('KEY', detail);
  if (status === 402 || status === 429) return new Trouble('QUOTA', detail);
  // Mistral refuses in this way a model that is unknown, withdrawn or outside the plan.
  if (status === 403 || status === 404 || (status === 400 && /model/i.test(detail))) return new Trouble('MODEL', detail);
  return new Trouble(status === 0 ? 'NETWORK' : 'FAILED', detail);
}

/** An answer that came in one piece. */
export function wholeAnswer(body: unknown, asked: Model): Answer {
  const whole = body as { model?: unknown; usage?: unknown; choices?: { message?: Message; finish_reason?: string }[] } | null;
  count(whole?.usage);
  const choice = whole?.choices?.[0];
  if (choice?.finish_reason === 'length') throw new Trouble('CUT');
  if (!choice?.message) throw new Trouble('FAILED');
  return { message: choice.message, text: textOf(choice.message.content), by: named(whole!.model, asked) };
}
export async function once(send: Send, messages: Message[], more: { response_format?: object; tools?: object[]; prompt_cache_key?: string }, given: Live = {}, model: Model = MODEL): Promise<Answer> {
  const live: Live = { ...given, ...(given.step ? { step: (s: Step) => given.step!({ ...s, model }) } : {}) };
  live.step?.({ phase: 'thinking' });
  const ask = async (extra: object) => {
    const stream = new Stream(live.step, model);
    const answer = await send(JSON.stringify({ model: model.id, reasoning_effort: model.effort, stream: true, max_tokens: ROOM, messages, ...extra }), { heard: (piece) => stream.hear(piece), ...(live.signal ? { signal: live.signal } : {}) });
    if (live.signal?.aborted) throw new Trouble('STOPPED');
    return { answer, stream };
  };
  let { answer, stream } = await ask(more);
  // The documentation does not say whether a schema may be asked of a model that thinks. Without it, the answer is still checked by the app.
  if ((answer.status === 400 || answer.status === 422) && more.response_format) { const { response_format: _, ...rest } = more; ({ answer, stream } = await ask(rest)); }
  if (model !== MODEL && [400, 403, 404, 422].includes(answer.status)) return once(send, messages, more, given);
  if (answer.status !== 200) throw refusal(answer.status, answer.body);
  if (answer.body && !answer.body.trimStart().startsWith('{')) stream.hear(answer.body);
  const streamed = stream.answer();
  if (streamed) return streamed;
  let whole: unknown;
  try { whole = JSON.parse(answer.body); } catch { throw new Trouble('FAILED'); }
  return wholeAnswer(whole, model);
}
