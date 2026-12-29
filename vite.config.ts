import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { BOOT } from './src/engine/frame.ts';

const fingerprint = (script: string) => `sha256-${createHash('sha256').update(script).digest('base64')}`;

/** The recorded podcasts, as blocks of data that no browser runs. They stay out of the script, which would be slower to start. */
const AUDIO = 'content/audio';
const recordings = () => (existsSync(AUDIO) ? readdirSync(AUDIO).filter((f) => f.endsWith('.ogg')).sort() : [])
  .map((f) => `<script type="text/plain" id="audio-${f.slice(0, -4)}">${readFileSync(`${AUDIO}/${f}`).toString('base64')}</script>`).join('\n');

/** One file holds everything: it opens with a double click on a PC, and the Android app packages the same one. */
const oneFile = (): Plugin => ({
  name: 'one-file',
  enforce: 'post',
  transformIndexHtml: (html, { server }) => (server ? html.replace('</body>', () => `${recordings()}</body>`) : html),
  generateBundle(_, bundle) {
    const page = bundle['index.html'];
    if (page?.type !== 'asset') throw new Error('index.html is missing');
    let [script, style] = ['', ''];
    for (const [name, part] of Object.entries(bundle)) {
      if (part.type === 'chunk') script += part.code;
      else if (name.endsWith('.css')) style += String(part.source);
      else if (name !== 'index.html') throw new Error(`${name} was not inlined`);
      if (name !== 'index.html') delete bundle[name];
    }
    script = script.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');
    // Nothing may be loaded. The page can speak to two addresses: Mistral, and GitHub for the number of the latest version. The second script and blob: are for the closed frame of
    // the illustrations, which inherits this policy: only a script already running here could make a blob. Recorded podcasts play from a blob too.
    const policy = `default-src 'none'; script-src '${fingerprint(script)}' '${fingerprint(BOOT)}' blob:; style-src 'unsafe-inline'; font-src data:; img-src data:; media-src blob:; connect-src https://api.mistral.ai https://api.github.com; base-uri 'none'; form-action 'none'`;
    page.source = String(page.source)
      .replace(/\s*<script type="module"[^>]*><\/script>/, '')
      .replace(/\s*<link rel="stylesheet"[^>]*>/, '')
      .replace('<meta name="viewport"', () => `<meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <meta name="viewport"`)
      .replace('</head>', () => `<style>${style}</style>\n  </head>`)
      .replace('</body>', () => `${recordings()}\n  <script type="module">${script}</script>\n  </body>`);
  },
});

export default defineConfig({
  define: { __VERSION__: JSON.stringify((JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version), __BOOT_FINGERPRINT__: JSON.stringify(fingerprint(BOOT)) },
  plugins: [react(), oneFile()],
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 10_000_000, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 2000 },
});
