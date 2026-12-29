/**
 * Publishes a new version: npm run ship -- minor "What changed" "What else changed"
 * Raises the version, writes the changelog, checks, builds, signs here, commits and pushes. GitHub rebuilds, compares and publishes.
 * npm run ship -- again: signs and sends the present version once more, after a push that was cut.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';

const [size = '', ...changes] = process.argv.slice(2);
const again = size === 'again';
if (!again && (!['patch', 'minor', 'major'].includes(size) || !changes.length)) throw new Error('npm run ship -- patch|minor|major "What changed" ["What else changed"], or: npm run ship -- again');
process.env.ATHENA_SIGNING ??= `${homedir()}/.local/share/athena/signing.properties`;
if (!existsSync(process.env.ATHENA_SIGNING)) throw new Error(`No signing key: ${process.env.ATHENA_SIGNING}`);

// Under WSL, the access to GitHub is in Windows.
const git = process.env.WSL_DISTRO_NAME ? 'git.exe' : 'git';
const run = (what: string, args: string[], input?: string) => execFileSync(what, args, { encoding: 'utf8', input: input ?? '', stdio: ['pipe', 'pipe', 'inherit'] }).trim();
const version = () => (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;
if (run(git, ['branch', '--show-current']) !== 'main') throw new Error('A version is published from main.');
run(git, ['fetch', '-q', 'origin']);
if (run(git, ['rev-list', '--count', 'HEAD..origin/main']) !== '0') throw new Error('GitHub is ahead: pull first.');
if (again && run(git, ['status', '--short'])) throw new Error('Something is not committed: publish it as a new version.');

const before = ['package.json', 'package-lock.json', 'CHANGELOG.md'].map((file) => [file, readFileSync(file, 'utf8')] as const);
try {
  if (!again) {
    run('npm', ['version', size, '--no-git-tag-version']);
    writeFileSync('CHANGELOG.md', readFileSync('CHANGELOG.md', 'utf8').replace(/^## /m, () => `## ${version()}\n\n${changes.map((c) => `- ${c}`).join('\n')}\n\n## `));
  }
  execFileSync('npm', ['run', 'release'], { stdio: 'inherit' });
  if (!again) {
    run(git, ['add', '-A']);
    console.log(run(git, ['status', '--short']));
    run(git, ['commit', '-q', '-m', `release: ${version()}`, '-m', changes.map((c) => `- ${c}`).join('\n')]);
  }
} catch (error) {
  for (const [file, text] of before) writeFileSync(file, text);
  throw error;
}

// The signed app travels alone, outside the branches. The one before it has been published: it is removed.
const place = `refs/signed/v${version()}`;
const there = run(git, ['ls-remote', 'origin', 'refs/signed/*']).split('\n').map((l) => l.split('\t')[1]?.trim()).filter((r): r is string => !!r);
const old = there.filter((r) => r !== place);
// Sent again, it follows the one already there: nothing is ever forced.
if (there.includes(place)) run(git, ['fetch', '-q', 'origin', place]);
const parent = there.includes(place) ? ['-p', run(git, ['rev-parse', 'FETCH_HEAD'])] : [];
const blob = run(git, ['hash-object', '-w', '--no-filters', `release/athena-${version()}.apk`]);
const commit = run(git, ['commit-tree', run(git, ['mktree'], `100644 blob ${blob}\tathena.apk\n`), ...parent, '-m', `Athena ${version()}, signed`]);
run(git, ['push', '-q', 'origin', `${commit}:${place}`, ...old.map((r) => `:${r}`)]);
run(git, ['push', '-q', 'origin', 'main']);
console.log(`\n${version()} is on its way: https://github.com/msafla/Athena/actions${again ? '\nIf no run has started: Actions, ci, Run workflow.' : ''}`);
