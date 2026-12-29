import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { athena, IDLE, served, TRIES } from '../src/server/app.ts';
import { COPIES, Vault } from '../src/server/vault.ts';

const PAGE = '<html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; connect-src https://api.mistral.ai https://api.github.com; base-uri \'none\'" /></html>';
const PASS = 'three owls at noon';
const KEY = 'not-a-real-key-'.repeat(2);
const open: Server[] = [];
after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } });

interface Seen { url: string; method: string; auth: string; body: string }
async function begin(more: { ask?: (seen: Seen) => Response | Promise<Response>; origin?: string; data?: string } = {}) {
  const data = more.data ?? mkdtempSync(path.join(tmpdir(), 'athena-server-'));
  const clock = { now: Date.parse('2026-12-29T10:00:00Z') };
  const [seen, logs]: [Seen[], string[]] = [[], []];
  const ask = (async (url: string | URL | Request, how: RequestInit = {}) => {
    const one = { url: String(url), method: how.method ?? 'GET', auth: new Headers(how.headers).get('authorization') ?? '', body: String(how.body ?? '') };
    seen.push(one);
    return more.ask?.(one) ?? new Response('{}');
  }) as typeof fetch;
  const server = athena({ data, page: PAGE, version: '9.9.9', origin: more.origin, now: () => clock.now, ask, log: (event, extra) => logs.push(JSON.stringify({ event, ...extra })) });
  open.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (method: string, where: string, body?: unknown, token = '', headers: Record<string, string> = {}) => {
    const answer = await fetch(at + where, { method, headers: { Origin: at, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
    const text = await answer.text();
    let value: Record<string, unknown> = {};
    try { value = JSON.parse(text) as Record<string, unknown>; } catch { /* the page, or a stream */ }
    return { status: answer.status, text, value, headers: answer.headers };
  };
  return { data, clock, seen, logs, at, server, call };
}
const setUp = async (it: Awaited<ReturnType<typeof begin>>) => (await it.call('POST', '/api/setup', { passphrase: PASS })).value.token as string;

test('nothing readable reaches the disk, and only the passphrase opens it again', async () => {
  const it = await begin();
  assert.deepEqual((await it.call('GET', '/api/state')).value, { ready: false, open: false, version: '9.9.9' });
  assert.equal((await it.call('POST', '/api/setup', { passphrase: 'too short' })).value.error, 'SHORT');
  const token = await setUp(it);
  assert.equal((await it.call('POST', '/api/setup', { passphrase: 'another passphrase' })).status, 409);
  assert.equal((await it.call('PUT', '/api/items/athena.progress', 'my private answer', token)).value.v, 1);
  assert.equal((await it.call('PUT', '/api/key', { key: KEY }, token)).status, 200);
  const files = readdirSync(it.data, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(path.join(f.parentPath, f.name), 'latin1'));
  assert.ok(files.length >= 3);
  for (const text of files) for (const secret of ['my private answer', KEY, PASS]) assert.ok(!text.includes(secret));
  assert.ok(!it.logs.join().includes(KEY) && !it.logs.join().includes(PASS));

  const again = await begin({ data: it.data });
  assert.equal((await again.call('GET', '/api/items', undefined, token)).status, 423);
  assert.equal((await again.call('POST', '/api/unlock', { passphrase: 'three owls at moon' })).status, 403);
  const { value } = await again.call('POST', '/api/unlock', { passphrase: PASS });
  assert.equal(value.refused, 1);
  const { items } = (await again.call('GET', '/api/items', undefined, value.token as string)).value as { items: Record<string, { text: string }> };
  assert.equal(items['athena.progress']!.text, 'my private answer');
  assert.ok(!JSON.stringify(items).includes(KEY), 'the key never goes back to the page');
});

test('every address but the first ones asks for the session', async () => {
  const it = await begin();
  await setUp(it);
  for (const [how, where] of [['GET', '/api/items'], ['PUT', '/api/items/athena.x'], ['DELETE', '/api/items/athena.x'], ['GET', '/api/key'], ['PUT', '/api/key'], ['DELETE', '/api/key'], ['POST', '/api/mistral'], ['POST', '/api/batch'], ['GET', '/api/batch/a'], ['DELETE', '/api/batch/a'],
    ['POST', '/api/signin'], ['GET', '/api/signin'], ['DELETE', '/api/signin'], ['GET', '/api/latest'], ['GET', '/api/copies'], ['GET', '/api/copies/2026-01-01'], ['POST', '/api/lock'], ['POST', '/api/passphrase']] as const) {
    for (const token of ['', 'x'.repeat(43)]) assert.equal((await it.call(how, where, how === 'PUT' || how === 'POST' ? {} : undefined, token)).status, 423, `${how} ${where}`);
  }
  assert.equal(it.seen.length, 0);
});

test('another site cannot use the browser to come in', async () => {
  const it = await begin();
  for (const origin of ['https://evil.example', 'null', 'http://127.0.0.1:1', '']) assert.equal((await it.call('POST', '/api/setup', { passphrase: PASS }, '', { Origin: origin })).status, 403, origin);
  const { port } = it.server.address() as AddressInfo;
  const through = (host: string) => new Promise<number>((done) => request({ port, host: '127.0.0.1', path: '/api/state', headers: { Host: host } }, (r) => { r.resume(); done(r.statusCode!); }).end());
  assert.equal(await through(`evil.example:${port}`), 421);
  assert.equal(await through(`localhost:${port}`), 200);
  const public_ = await begin({ origin: 'https://athena.example' });
  assert.equal((await public_.call('POST', '/api/setup', { passphrase: PASS }, '', { Origin: 'https://other.example' })).status, 403);
});

test('guessing gets slower and slower, even with many guesses at once', async () => {
  const it = await begin();
  await setUp(it);
  const all = await Promise.all(Array.from({ length: 12 }, () => it.call('POST', '/api/unlock', { passphrase: 'wrong wrong wrong' })));
  assert.equal(all.filter((a) => a.status === 403).length, TRIES);
  assert.equal((await it.call('POST', '/api/unlock', { passphrase: PASS })).status, 429);
  it.clock.now += 5000;
  assert.equal((await it.call('POST', '/api/unlock', { passphrase: PASS })).value.refused, TRIES);
});

test('locks itself, and a write that arrives after the lock is refused', async () => {
  const it = await begin();
  const token = await setUp(it);
  await it.call('PUT', '/api/items/athena.progress', 'kept', token);
  const { port } = it.server.address() as AddressInfo;
  const late = new Promise<number>((done) => {
    const r = request({ port, host: '127.0.0.1', method: 'PUT', path: '/api/items/athena.progress', headers: { Origin: it.at, Host: `127.0.0.1:${port}`, Authorization: `Bearer ${token}`, 'Content-Length': 4 } }, (a) => { a.resume(); done(a.statusCode!); });
    r.write('la');
    setTimeout(() => void it.call('POST', '/api/lock', undefined, token).then(() => r.end('te')), 50);
  });
  assert.equal(await late, 423);
  const second = (await it.call('POST', '/api/unlock', { passphrase: PASS })).value.token as string;
  assert.match((await it.call('GET', '/api/items', undefined, second)).text, /kept/);
  it.clock.now += IDLE + 1;
  assert.equal((await it.call('GET', '/api/items', undefined, second)).status, 423);
});

test('a new passphrase replaces the old one, keeps the data and closes the other windows', async () => {
  const it = await begin();
  const token = await setUp(it);
  const other = (await it.call('POST', '/api/unlock', { passphrase: PASS })).value.token as string;
  await it.call('PUT', '/api/items/athena.progress', 'kept', token);
  assert.equal((await it.call('POST', '/api/passphrase', { before: 'not the right one', after: 'a much better one' }, token)).status, 403);
  assert.equal((await it.call('POST', '/api/passphrase', { before: PASS, after: 'a much better one' }, token)).status, 200);
  assert.equal((await it.call('GET', '/api/items', undefined, other)).status, 423);
  assert.match((await it.call('GET', '/api/items', undefined, token)).text, /kept/);
  assert.equal((await it.call('POST', '/api/unlock', { passphrase: PASS })).status, 403);
  assert.equal((await it.call('POST', '/api/unlock', { passphrase: 'a much better one' })).status, 200);
});

test('two windows do not write over each other', async () => {
  const it = await begin();
  const token = await setUp(it);
  assert.equal((await it.call('PUT', '/api/items/athena.progress', 'one', token, { 'If-Match': '0' })).value.v, 1);
  const refused = await it.call('PUT', '/api/items/athena.progress', 'two', token, { 'If-Match': '0' });
  assert.deepEqual([refused.status, refused.value.v, refused.value.text], [409, 1, 'one']);
  for (const name of ['..%2f..%2fvault.json', 'vault.json', 'athena.secret.mistral', 'athena..x', 'ATHENA.x']) assert.equal((await it.call('PUT', `/api/items/${name}`, 'x', token)).status, 404, name);
  assert.equal((await it.call('PUT', '/api/items/athena.x', 'x'.repeat(20 * 2 ** 20 + 1), token)).status, 413);
});

test('a copy of each day, and a damaged file is set aside', async () => {
  const it = await begin();
  let token = await setUp(it);
  for (let day = 0; day < COPIES + 4; day++) {
    if (day) { it.clock.now += 24 * 3_600_000; token = (await it.call('POST', '/api/unlock', { passphrase: PASS })).value.token as string; }
    for (const n of [1, 2]) await it.call('PUT', '/api/items/athena.progress', `day ${day}, ${n}`, token);
  }
  const { days } = (await it.call('GET', '/api/copies', undefined, token)).value as { days: string[] };
  assert.equal(days.length, COPIES);
  assert.equal((await it.call('GET', `/api/copies/${days[0]}`, undefined, token)).value.text, `day ${COPIES + 2}, 2`);
  assert.equal((await it.call('GET', '/api/copies/..%2fitems', undefined, token)).status, 404);
  const file = path.join(it.data, 'items', 'athena.progress.bin');
  const bytes = readFileSync(file); bytes[40]! ^= 1; writeFileSync(file, bytes);
  await it.call('PUT', '/api/items/athena.talk', '[]', token);
  const { items, damaged } = (await it.call('GET', '/api/items', undefined, token)).value as { items: object; damaged: string[] };
  assert.deepEqual([Object.keys(items), damaged], [['athena.talk'], ['athena.progress']]);
  assert.ok(readdirSync(path.join(it.data, 'items')).some((f) => f.includes('damaged')));
});

test('a disk that fails is an error, not a damaged file', async () => {
  const it = await begin();
  const token = await setUp(it);
  // A folder where the file should be: reading it fails, whoever runs the test.
  mkdirSync(path.join(it.data, 'items', 'athena.progress.bin'));
  assert.equal((await it.call('PUT', '/api/items/athena.progress', 'new', token)).status, 500);
  assert.deepEqual(readdirSync(path.join(it.data, 'items')), ['athena.progress.bin']);
});

test('a file put in the place of another one does not open', async () => {
  const vault = new Vault(mkdtempSync(path.join(tmpdir(), 'athena-vault-')));
  const key = await vault.create(PASS);
  vault.put(key, 'athena.a', { v: 1, text: 'a' });
  const folder = path.join((vault as unknown as { folder: string }).folder, 'items');
  writeFileSync(path.join(folder, 'athena.b.bin'), readFileSync(path.join(folder, 'athena.a.bin')));
  assert.throws(() => vault.get(key, 'athena.b'));
});

test('the server adds the key, and the answer of Mistral passes as it comes', async () => {
  const it = await begin({ ask: ({ url, method }) => (url.includes('/batch/') ? new Response(JSON.stringify({ url, method })) : new Response('data: {"a":1}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream', 'x-secret': 'no' } })) });
  const token = await setUp(it);
  assert.equal((await it.call('POST', '/api/mistral', '{"model":"m"}', token)).status, 401);
  assert.equal(it.seen.length, 0);
  await it.call('PUT', '/api/key', { key: KEY }, token);
  const answer = await it.call('POST', '/api/mistral', '{"model":"m"}', token);
  assert.equal(answer.text, 'data: {"a":1}\n\ndata: [DONE]\n\n');
  assert.equal(answer.headers.get('x-secret'), null);
  assert.deepEqual(it.seen[0], { url: 'https://api.mistral.ai/v1/chat/completions', method: 'POST', auth: `Bearer ${KEY}`, body: '{"model":"m"}' });
  assert.equal((await it.call('GET', '/api/batch/job-1', undefined, token)).value.url, 'https://api.mistral.ai/v1/batch/jobs/job-1?inline=true');
  assert.equal((await it.call('GET', '/api/batch/..%2fmodels', undefined, token)).status, 404);
  await it.call('DELETE', '/api/key', undefined, token);
  assert.equal((await it.call('GET', '/api/key', undefined, token)).value.has, false);
});

test('the sign-in at Mistral brings the key to the server only', async () => {
  let polls = 0;
  const console_ = 'https://console.mistral.ai';
  const it = await begin({ ask: ({ url, body }) => {
    if (url.endsWith('/sign-in')) { assert.match(body, /"S256"/); return Response.json({ process_id: 'p-1', poll_url: `${console_}/api/vibe/poll`, sign_in_url: `${console_}/vibe?p=1`, expires_at: '2099-01-01T00:00:00Z' }); }
    if (url.endsWith('/poll')) return Response.json(++polls < 2 ? { status: 'pending' } : { status: 'completed', exchange_token: 't' });
    assert.ok(url.endsWith('/sign-in/p-1/exchange'));
    return Response.json({ api_key: KEY });
  } });
  const token = await setUp(it);
  assert.equal((await it.call('POST', '/api/signin', undefined, token)).value.url, `${console_}/vibe?p=1`);
  assert.equal((await it.call('GET', '/api/signin', undefined, token)).value.state, 'pending');
  const done = await it.call('GET', '/api/signin', undefined, token);
  assert.equal(done.value.state, 'done');
  assert.ok(!done.text.includes(KEY));
  assert.equal((await it.call('GET', '/api/key', undefined, token)).value.has, true);
  const false_ = await begin({ ask: () => Response.json({ process_id: 'p', poll_url: 'https://console.mistral.ai.evil.example/api/x', sign_in_url: `${console_}/`, expires_at: '2099-01-01T00:00:00Z' }) });
  assert.equal((await false_.call('POST', '/api/signin', undefined, await setUp(false_))).status, 502);
});

test('the page may only speak to its server, and nobody may frame it', async () => {
  const it = await begin();
  const page = await it.call('GET', '/');
  assert.match(page.text, /connect-src 'self';/);
  assert.match(page.text, /name="athena-served"/);
  assert.ok(!page.text.includes('api.mistral.ai'));
  assert.match(page.headers.get('content-security-policy')!, /connect-src 'self';.*frame-ancestors 'none'/);
  assert.equal((await it.call('GET', '/', undefined, '', { 'If-None-Match': page.headers.get('etag')! })).status, 304);
  assert.equal((await it.call('GET', '/package.json')).status, 404);
  assert.throws(() => served('<html></html>'));
});
