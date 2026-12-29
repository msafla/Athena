/** Opens the built page in the Chrome of this machine: a page that passes its tests may still show nothing. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome = process.env.CHROME ?? 'google-chrome';
const page = execFileSync(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--virtual-time-budget=8000', `--user-data-dir=${mkdtempSync(path.join(tmpdir(), 'athena-'))}`, '--dump-dom', pathToFileURL('dist/index.html').href], { maxBuffer: 400_000_000, stdio: ['ignore', 'pipe', 'ignore'], timeout: 120_000 }).toString();
for (const words of ['Learn by answering', 'aria-label="Settings"', 'id="audio-1.1"']) if (!page.includes(words)) throw new Error(`The page opened without: ${words}`);
console.log('The page opens.');
