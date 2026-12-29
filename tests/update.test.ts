import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { newer } from '../src/engine/update.ts';

const says = (tag_name: unknown, body: unknown = '') => JSON.stringify({ tag_name, body });
test('only a higher version is news', () => {
  assert.equal(newer(says('v2.14.1'), '2.14.0')?.version, '2.14.1');
  assert.equal(newer(says('v2.100.0'), '2.99.9')?.version, '2.100.0');
  assert.equal(newer(says('v3.0.0'), '2.14.9')?.version, '3.0.0');
  for (const answer of [says('v2.14.0'), says('v2.13.9'), says('v1.99.99'), says('nightly'), says(4), 'null', '{}', '<html>', '']) assert.equal(newer(answer, '2.14.0'), undefined, answer);
});
test('the notes are the list of the release, as plain text', () => {
  assert.deepEqual(newer(says('v9.0.0', '## New\r\n- **One** thing\r\n- Two\n\nVerify it'), '2.14.0')?.notes, ['One thing', 'Two']);
});
test('the version in package.json has its entry in the changelog', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  assert.match(readFileSync('CHANGELOG.md', 'utf8'), new RegExp(`^## ${version.replaceAll('.', '\\.')}\\n\\n- `, 'm'));
});
