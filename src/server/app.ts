/** The server of the PC version: one learner, one passphrase. It serves the page, keeps the progress encrypted and speaks to Mistral, so that the key never enters the browser. */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ADDRESS, BATCH } from '../engine/mistral.ts';
import { LATEST } from '../engine/update.ts';
import { SignIn } from './signin.ts';
import { type Item, NAME, SHORTEST, Vault } from './vault.ts';

export interface Options {
  data: string;
  /** The page that Vite built, the very file of the other PC version. */ page: string;
  version: string;
  /** https address when a reverse proxy serves it to other machines. */ origin?: string | undefined;
  now?: () => number; ask?: typeof fetch; log?: (event: string, more?: object) => void;
}
const HOUR = 3_600_000;
/** Without a request for so long, the passphrase is asked again. */
export const IDLE = 8 * HOUR;
export const LONGEST = 7 * 24 * HOUR;
/** Wrong passphrases accepted before each new one has to wait. */
export const TRIES = 5;
const SECRET = 'athena.secret.mistral';
const PROGRESS = 'athena.progress';
const [ITEM, REQUEST, SMALL] = [20 * 2 ** 20, 8 * 2 ** 20, 4096];
const MOST = 100;

class Refused extends Error { status: number; more: object; constructor(status: number, error: string, more: object = {}) { super(error); this.status = status; this.more = more; } }
interface Session { mark: Buffer; key: Buffer; began: number; seen: number; signIn?: SignIn | undefined }

/** The page, told that a server keeps it: it may speak to this server only. */
export function served(page: string): { html: string; policy: string } {
  const found = /<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/.exec(page);
  if (!found) throw new Error('The page has no security policy: build it with npm run build.');
  const policy = found[1]!.replace(/connect-src [^;]+/, "connect-src 'self'");
  return { html: page.replace(found[0], () => `<meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <meta name="athena-served" />`), policy: `${policy}; frame-ancestors 'none'` };
}

async function read(req: IncomingMessage, most: number): Promise<string> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req as AsyncIterable<Buffer>) { size += part.length; if (size > most) throw new Refused(413, 'TOO_BIG'); parts.push(part); }
  return Buffer.concat(parts).toString();
}
async function fields(req: IncomingMessage): Promise<Record<string, unknown>> {
  try { const v = JSON.parse(await read(req, SMALL)) as unknown; if (v && typeof v === 'object') return v as Record<string, unknown>; } catch (e) { if (e instanceof Refused) throw e; }
  throw new Refused(400, 'UNREADABLE');
}
const passphraseIn = (v: unknown): string => { if (typeof v !== 'string' || v.length > 256) throw new Refused(400, 'UNREADABLE'); return v; };
const newPassphrase = (v: unknown): string => { const p = passphraseIn(v); if ([...p].length < SHORTEST) throw new Refused(400, 'SHORT'); return p; };

export function athena({ data, page, version, origin, now = Date.now, ask = fetch, log = () => undefined }: Options): Server {
  const vault = new Vault(data);
  const { html, policy } = served(page);
  const [body, tag] = [Buffer.from(html), `"${createHash('sha256').update(html).digest('base64url')}"`];
  const outside = origin ? new URL(origin) : undefined;
  let sessions: Session[] = [];
  let creating = false;
  let wrong = { count: 0, last: 0, until: 0 };

  const close = (s: Session) => { s.key.fill(0); sessions = sessions.filter((x) => x !== s); };
  const old = (s: Session) => now() - s.seen > IDLE || now() - s.began > LONGEST;
  // The keys leave the memory on time, even when nobody asks anything.
  const sweep = setInterval(() => { for (const s of sessions.filter(old)) { close(s); log('locked', { why: 'idle' }); } }, 60_000);
  sweep.unref();
  const mark = (token: string) => createHash('sha256').update(token).digest();
  const start = (key: Buffer): { token: string } => {
    const token = randomBytes(32).toString('base64url');
    sessions.push({ mark: mark(token), key, began: now(), seen: now() });
    // The oldest window gives way.
    if (sessions.length > 20) close(sessions[0]!);
    return { token };
  };
  const find = (req: IncomingMessage): Session | undefined => {
    const given = mark(/^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '');
    const s = sessions.find((x) => timingSafeEqual(x.mark, given));
    if (s && old(s)) { close(s); return undefined; }
    return s;
  };
  /** 423, because 401 is what Mistral answers to a key it refuses. */
  const session = (req: IncomingMessage): Session => { const s = find(req); if (!s) throw new Refused(423, 'LOCKED'); s.seen = now(); return s; };

  async function check(passphrase: string): Promise<Buffer> {
    if (now() < wrong.until) throw new Refused(429, 'WAIT', { seconds: Math.ceil((wrong.until - now()) / 1000) });
    // Counted before the answer is known: many guesses sent together do not pass together.
    const before = wrong;
    const count = wrong.count + 1;
    wrong = { count, last: now(), until: count >= TRIES ? now() + Math.min(15 * 60_000, 1000 * 2 ** (count - TRIES + 2)) : 0 };
    const key = await vault.open(passphrase);
    if (!key) { log('refused', { count }); throw new Refused(403, 'WRONG'); }
    wrong = { ...before, until: 0 };
    return key;
  }
  /** To be asked after each wait: a session closed meanwhile has lost its key, and would write what nobody can read. */
  const alive = (s: Session): void => { if (!sessions.includes(s)) throw new Refused(423, 'LOCKED'); };
  /** A file whose seal is broken is set aside, so that the rest goes on. A disk that fails to answer says nothing about the file: it stays. */
  const existing = (s: Session, name: string): Item | undefined => {
    alive(s);
    try { return vault.get(s.key, name); } catch (error) {
      if ((error as NodeJS.ErrnoException).syscall) throw error;
      vault.setAside(name); log('damaged', { name });
      return undefined;
    }
  };
  const mistralKey = (s: Session): string => {
    const kept = existing(s, SECRET);
    if (!kept) throw new Refused(401, 'NO_KEY');
    return kept.text;
  };
  const keep = (s: Session, name: string, text: string, given?: number): Item => {
    const before = existing(s, name);
    if (given !== undefined && given !== (before?.v ?? 0)) throw new Refused(409, 'CHANGED', { v: before?.v ?? 0, text: before?.text ?? null });
    if (!before && vault.names().length >= MOST) throw new Refused(507, 'FULL');
    if (name === PROGRESS) vault.copy(name, new Date(now()).toISOString().slice(0, 10));
    const item = { v: (before?.v ?? 0) + 1, text };
    vault.put(s.key, name, item);
    return item;
  };

  /** Passes a request on to Mistral, with the key, and its answer back as it comes. */
  async function forward(req: IncomingMessage, res: ServerResponse, url: string, s: Session, what?: string): Promise<void> {
    const line = new AbortController();
    res.once('close', () => line.abort());
    let answer: Response;
    try { answer = await ask(url, { method: req.method ?? 'GET', headers: { Authorization: `Bearer ${mistralKey(s)}`, 'Content-Type': 'application/json' }, ...(what === undefined ? {} : { body: what }), signal: line.signal, redirect: 'error' }); }
    catch (error) { if (error instanceof Refused) throw error; if (line.signal.aborted) return; throw new Refused(502, 'NETWORK'); }
    res.writeHead(answer.status, { 'Content-Type': answer.headers.get('content-type')?.includes('event-stream') ? 'text/event-stream' : 'application/json', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    if (!answer.body) { res.end(); return; }
    // Cut on either side: the page refuses an answer without its end.
    await pipeline(Readable.fromWeb(answer.body as Parameters<typeof Readable.fromWeb>[0]), res).catch(() => { line.abort(); });
  }

  type Route = (req: IncomingMessage, res: ServerResponse, part: string) => Promise<object | undefined> | object | undefined;
  const routes: Partial<Record<string, Route>> = {
    'GET /api/state': (req) => ({ ready: vault.exists, open: find(req) !== undefined, version }),
    'POST /api/setup': async (req) => {
      const passphrase = newPassphrase((await fields(req)).passphrase);
      if (vault.exists || creating) throw new Refused(409, 'READY');
      creating = true;
      try { const key = await vault.create(passphrase); log('created'); return start(key); } finally { creating = false; }
    },
    'POST /api/unlock': async (req) => {
      const passphrase = passphraseIn((await fields(req)).passphrase);
      if (!vault.exists) throw new Refused(409, 'NEW');
      const key = await check(passphrase);
      const refused = wrong.count;
      wrong = { count: 0, last: 0, until: 0 };
      log('unlocked');
      return { ...start(key), refused };
    },
    'POST /api/lock': (req) => { close(session(req)); log('locked', { why: 'asked' }); return {}; },
    'POST /api/passphrase': async (req) => {
      const s = session(req);
      const given = await fields(req);
      const [before, after] = [passphraseIn(given.before), newPassphrase(given.after)];
      const key = await check(before);
      wrong = { count: 0, last: 0, until: 0 };
      await vault.change(after, key);
      key.fill(0);
      for (const other of sessions.filter((x) => x !== s)) close(other);
      log('passphrase changed');
      return {};
    },
    'GET /api/items': (req) => {
      const s = session(req);
      const [items, damaged]: [Record<string, Item>, string[]] = [{}, []];
      for (const name of vault.names()) {
        if (name === SECRET) continue;
        const item = existing(s, name);
        if (item) items[name] = item; else damaged.push(name);
      }
      return { items, damaged };
    },
    'PUT /api/items/': async (req, _, name) => {
      const s = session(req);
      if (!NAME.test(name) || name === SECRET) throw new Refused(404, 'NOT_FOUND');
      const text = await read(req, ITEM);
      const given = req.headers['if-match'];
      return { v: keep(s, name, text, given === undefined ? undefined : Number(given)).v };
    },
    'DELETE /api/items/': (req, _, name) => {
      session(req);
      if (!NAME.test(name) || name === SECRET) throw new Refused(404, 'NOT_FOUND');
      vault.drop(name);
      return {};
    },
    'GET /api/copies': (req) => { session(req); return { days: vault.copies() }; },
    'GET /api/copies/': (req, _, day) => { const text = vault.readCopy(session(req).key, PROGRESS, day); if (text === undefined) throw new Refused(404, 'NOT_FOUND'); return { text }; },
    'GET /api/key': (req) => { session(req); return { has: vault.names().includes(SECRET) }; },
    'PUT /api/key': async (req) => {
      const s = session(req);
      const { key } = await fields(req);
      if (typeof key !== 'string' || !/^[\x21-\x7e]{16,512}$/.test(key)) throw new Refused(400, 'UNREADABLE');
      keep(s, SECRET, key); log('key stored');
      return {};
    },
    'DELETE /api/key': (req) => { session(req); vault.drop(SECRET); log('key removed'); return {}; },
    'POST /api/signin': async (req) => {
      const s = session(req);
      const attempt = new SignIn(ask);
      try { await attempt.start(); } catch { throw new Refused(502, 'NETWORK'); }
      s.signIn = attempt;
      return { url: attempt.url };
    },
    'GET /api/signin': async (req) => {
      const s = session(req);
      const attempt = s.signIn;
      if (!attempt) return { state: 'REPLACED' };
      const state = await attempt.look();
      if (s.signIn !== attempt) return { state: 'REPLACED' };
      if (state === 'pending') return { state };
      s.signIn = undefined;
      if (typeof state === 'string') return { state };
      keep(s, SECRET, state.key); log('key stored', { by: 'sign-in' });
      return { state: 'done' };
    },
    'DELETE /api/signin': (req) => { session(req).signIn = undefined; return {}; },
    'POST /api/mistral': async (req, res) => { const s = session(req); const what = await read(req, REQUEST); await forward(req, res, ADDRESS, s, what); return undefined; },
    'POST /api/batch': async (req, res) => { const s = session(req); const what = await read(req, REQUEST); await forward(req, res, BATCH, s, what); return undefined; },
    'GET /api/batch/': async (req, res, job) => { await forward(req, res, `${BATCH}/${jobIn(job)}?inline=true`, session(req)); return undefined; },
    'DELETE /api/batch/': async (req, res, job) => { await forward(req, res, `${BATCH}/${jobIn(job)}`, session(req)); return undefined; },
    'GET /api/latest': async (req, res) => {
      session(req);
      let answer: string;
      try { const a = await ask(LATEST, { headers: { 'User-Agent': 'Athena' }, signal: AbortSignal.timeout(15_000) }); if (!a.ok) throw new Error(); answer = await a.text(); } catch { throw new Refused(502, 'NETWORK'); }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(answer);
      return undefined;
    },
  };
  const jobIn = (job: string): string => { if (!/^[A-Za-z0-9-]{1,64}$/.test(job)) throw new Refused(404, 'NOT_FOUND'); return job; };

  /** Another site may send its requests here through the browser, under its own name or a borrowed one. */
  function fromHere(req: IncomingMessage): void {
    const host = req.headers.host ?? '';
    const name = host.replace(/:\d+$/, '');
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(name);
    if (!local && host !== outside?.host) throw new Refused(421, 'HOST');
    if (req.method === 'GET' || req.method === 'HEAD') return;
    if (req.headers.origin !== (local ? `http://${host}` : outside?.origin)) throw new Refused(403, 'ORIGIN');
  }

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    for (const [name, value] of Object.entries({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', ...(outside ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) })) res.setHeader(name, value);
    fromHere(req);
    const path = (req.url ?? '/').split('?')[0]!;
    if (path === '/healthz') { json(res, 200, { ok: true }); return; }
    if (path === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.setHeader('ETag', tag).setHeader('Cache-Control', 'no-cache');
      if (req.headers['if-none-match'] === tag) { res.writeHead(304).end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length, 'Content-Security-Policy': policy }).end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    const cut = path.lastIndexOf('/') + 1;
    const exact = routes[`${req.method} ${path}`];
    const route = exact ?? (cut > 5 ? routes[`${req.method} ${path.slice(0, cut)}`] : undefined);
    if (!route) throw new Refused(404, 'NOT_FOUND');
    const told = await route(req, res, exact ? '' : path.slice(cut));
    if (told) json(res, 200, told);
  }
  const json = (res: ServerResponse, status: number, value: object) => { const text = JSON.stringify(value); res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text) }).end(text); };

  const server = createServer({ requestTimeout: 60_000, headersTimeout: 10_000, maxHeaderSize: 16_384 }, (req, res) => {
    answer(req, res).catch((error: unknown) => {
      if (res.headersSent) { res.destroy(); return; }
      // The rest of a body that was refused is not read.
      if (!req.complete) res.setHeader('Connection', 'close');
      if (error instanceof Refused) json(res, error.status, { error: error.message, ...error.more });
      // The reason goes to the journal, never what was sent.
      else { log('failed', { what: `${req.method} ${(req.url ?? '').split('?')[0]!.slice(0, 80)}`, why: error instanceof Error ? (error as NodeJS.ErrnoException).code ?? error.name : 'unknown' }); json(res, 500, { error: 'FAILED' }); }
    });
  });
  server.maxConnections = 200;
  server.on('close', () => { clearInterval(sweep); for (const s of [...sessions]) close(s); });
  return server;
}
