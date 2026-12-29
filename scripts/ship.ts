/**
 * Publishes a new version: npm run ship -- minor "What changed" "What else changed"
 * Raises the version, writes the changelog, checks, commits and pushes. GitHub builds, signs and publishes.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [size = '', ...changes] = process.argv.slice(2);
if (!['patch', 'minor', 'major'].includes(size) || !changes.length) throw new Error('npm run ship -- patch|minor|major "What changed" ["What else changed"]');
// Under WSL, the access to GitHub is in Windows.
const git = existsSync('/proc/sys/fs/binfmt_misc/WSLInterop') || process.env.WSL_DISTRO_NAME ? 'git.exe' : 'git';
const run = (what: string, ...args: string[]) => execFileSync(what, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
if (run(git, 'branch', '--show-current') !== 'main') throw new Error('A version is published from main.');
run(git, 'fetch', '-q', 'origin');
if (run(git, 'rev-list', '--count', 'HEAD..origin/main') !== '0') throw new Error('GitHub is ahead: pull first.');

const [log, before] = ['CHANGELOG.md', ['package.json', 'package-lock.json', 'CHANGELOG.md'].map((f) => [f, readFileSync(f, 'utf8')] as const)];
try {
  const version = run('npm', 'version', size, '--no-git-tag-version').split('\n').at(-1)!.replace('v', '');
  writeFileSync(log, readFileSync(log, 'utf8').replace(/^## /m, () => `## ${version}\n\n${changes.map((c) => `- ${c}`).join('\n')}\n\n## `));
  execFileSync('npm', ['run', 'check'], { stdio: 'inherit' });
  run(git, 'add', '-A');
  console.log(run(git, 'status', '--short'));
  run(git, 'commit', '-q', '-m', `release: ${version}`, '-m', changes.map((c) => `- ${c}`).join('\n'));
  run(git, 'push', '-q', 'origin', 'main');
  console.log(`\n${version} is on its way: https://github.com/msafla/Athena/actions`);
} catch (error) {
  if (run(git, 'log', '-1', '--format=%s').startsWith('release: ') && !run(git, 'status', '--short')) throw error; // committed, not pushed: push again
  for (const [file, text] of before) writeFileSync(file, text);
  throw error;
}
