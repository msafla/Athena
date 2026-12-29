/**
 * Signs in at Mistral in the browser and brings back a key of the learner's own account. The same exchange as MistralSignIn.kt
 * on the phone, written after the open source Vibe command line (Apache-2.0). A page cannot do it alone: Mistral answers no other site.
 */
import { createHash, randomBytes } from 'node:crypto';

export const CONSOLE = 'https://console.mistral.ai';
export type State = 'pending' | 'DENIED' | 'EXPIRED' | 'WORKSPACE' | 'FAILED' | { key: string };
class Refusal extends Error { reason: State; constructor(reason: State = 'FAILED') { super(String(reason)); this.reason = reason; } }

const text = (from: Record<string, unknown>, name: string): string => { const v = from[name]; if (typeof v !== 'string' || !v) throw new Refusal(); return v; };
/** Only addresses on Mistral's own console are followed. */
function own(address: string, start: string): string {
  let url: URL;
  try { url = new URL(address); } catch { throw new Refusal(); }
  if (url.origin !== CONSOLE || url.username || url.password || !url.pathname.startsWith(start)) throw new Refusal();
  return url.href;
}

export class SignIn {
  url = '';
  private readonly verifier = randomBytes(64).toString('base64url');
  private readonly ask: typeof fetch;
  private process = '';
  private poll = '';
  private end = 0;
  private lost = 0;
  constructor(ask: typeof fetch) { this.ask = ask; }

  private async request(url: string, body?: object): Promise<{ status: number; data: Record<string, unknown> }> {
    const answer = await this.ask(url, { ...(body ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}), redirect: 'error', signal: AbortSignal.timeout(20_000) });
    const data = await answer.json().catch(() => null) as Record<string, unknown> | null;
    return { status: answer.status, data: data && typeof data === 'object' ? data : {} };
  }
  async start(): Promise<void> {
    const { status, data } = await this.request(`${CONSOLE}/api/vibe/sign-in`, { code_challenge: createHash('sha256').update(this.verifier).digest('base64url'), code_challenge_method: 'S256' });
    if (status < 200 || status > 299) throw new Refusal();
    this.process = text(data, 'process_id');
    if (!/^[A-Za-z0-9-]+$/.test(this.process)) throw new Refusal();
    this.poll = own(text(data, 'poll_url'), '/api/');
    this.url = own(text(data, 'sign_in_url'), '/');
    this.end = Date.parse(text(data, 'expires_at'));
    if (!Number.isFinite(this.end)) throw new Refusal();
  }
  /** Asked again by the page every two seconds, until it is no longer pending. */
  async look(): Promise<State> {
    try {
      if (Date.now() > this.end) return 'EXPIRED';
      const { status, data } = await this.request(this.poll);
      if (status === 410) return 'EXPIRED';
      if (status >= 500) return ++this.lost < 5 ? 'pending' : 'FAILED';
      if (status < 200 || status > 299) return 'FAILED';
      this.lost = 0;
      if (data.status === 'pending') return 'pending';
      if (data.status === 'denied') return 'DENIED';
      if (data.status === 'expired') return 'EXPIRED';
      if (data.status !== 'completed') return 'FAILED';
      const given = await this.request(`${CONSOLE}/api/vibe/sign-in/${this.process}/exchange`, { exchange_token: text(data, 'exchange_token'), code_verifier: this.verifier });
      // Some organisations do not let their members create keys.
      if (given.status === 403) return 'WORKSPACE';
      if (given.status < 200 || given.status > 299) return 'FAILED';
      return { key: text(given.data, 'api_key') };
    } catch (error) { return error instanceof Refusal ? error.reason : ++this.lost < 5 ? 'pending' : 'FAILED'; }
  }
}
