/** Opens the built page in the Chrome of this machine, as a file then through its server: a page that passes its tests may still show nothing. */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { athena } from '../src/server/app.ts';

const chrome = process.env.CHROME ?? 'google-chrome';
const folder = () => mkdtempSync(path.join(tmpdir(), 'athena-'));
async function see(address: string, expected: string[]): Promise<void> {
  const { stdout } = await promisify(execFile)(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--virtual-time-budget=8000', `--user-data-dir=${folder()}`, '--dump-dom', address], { maxBuffer: 400_000_000, timeout: 120_000 });
  for (const words of expected) if (!stdout.includes(words)) throw new Error(`${address} opened without: ${words}`);
}
await see(pathToFileURL('dist/index.html').href, ['Learn by answering', 'aria-label="Settings"', 'id="audio-1.1"']);
const server = athena({ data: folder(), page: readFileSync('dist/index.html', 'utf8'), version: 'test' });
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
await see(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, ['Choose a passphrase', 'id="audio-1.1"']);
server.close(); server.closeAllConnections();
console.log('The page opens, alone and through its server.');
