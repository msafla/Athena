/** Copies the page for the PC and the app for the phone to release/, under one version. Both must hold the same page. */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const app = 'android/app/build/outputs/apk/release/app-release.apk';
const inside = execFileSync('unzip', ['-p', app, 'assets/index.html'], { maxBuffer: 200_000_000 });
if (!inside.equals(readFileSync('dist/index.html'))) throw new Error('The phone app does not hold the page of the PC: build it again.');
mkdirSync('release', { recursive: true });
copyFileSync('dist/index.html', `release/athena-${version}.html`);
copyFileSync(app, `release/athena-${version}.apk`);
console.log(`release/athena-${version}.html and .apk`);
