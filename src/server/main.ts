import { readFileSync } from 'node:fs';
import { athena } from './app.ts';

const { ATHENA_DATA = 'data', ATHENA_HOST = '127.0.0.1', ATHENA_PORT = '4341', ATHENA_PAGE = 'dist/index.html', ATHENA_ORIGIN } = process.env;
const log = (event: string, more: object = {}) => console.log(JSON.stringify({ time: new Date().toISOString(), event, ...more }));
const stop = (why: string): never => { console.error(why); process.exit(1); };

const port = Number(ATHENA_PORT);
if (!Number.isInteger(port) || port < 1 || port > 65_535) stop('ATHENA_PORT must be a port number.');
if (!['127.0.0.1', '0.0.0.0'].includes(ATHENA_HOST)) stop('ATHENA_HOST must be 127.0.0.1 or 0.0.0.0.');
// The passphrase would cross the network in clear.
if (ATHENA_ORIGIN && (!URL.canParse(ATHENA_ORIGIN) || new URL(ATHENA_ORIGIN).protocol !== 'https:')) stop('ATHENA_ORIGIN must be the https:// address where Athena is served.');
process.umask(0o077);

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
const server = athena({ data: ATHENA_DATA, page: readFileSync(ATHENA_PAGE, 'utf8'), version, origin: ATHENA_ORIGIN || undefined, log });
server.listen(port, ATHENA_HOST, () => log('started', { version, address: ATHENA_ORIGIN || `http://127.0.0.1:${port}` }));
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { server.close(() => { log('stopped'); process.exit(0); }); server.closeAllConnections(); });
