/** New versions are published on GitHub. The question carries nothing about the learner. */
export const PAGE = 'https://github.com/msafla/Athena/releases/latest';
export const LATEST = 'https://api.github.com/repos/msafla/Athena/releases/latest';
export const FILE = `${PAGE}/download/athena.html`;

export interface Update { version: string; notes: string[] }
const parts = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);

/** What GitHub answered, when it names a version above this one. Anything else is no news. */
export function newer(answer: string, current: string): Update | undefined {
  let tag: unknown, body: unknown;
  try { ({ tag_name: tag, body } = JSON.parse(answer) as { tag_name?: unknown; body?: unknown }); } catch { return undefined; }
  const [theirs, ours] = [typeof tag === 'string' ? parts(tag) : undefined, parts(current)];
  if (!theirs || !ours) return undefined;
  const at = theirs.findIndex((n, i) => n !== ours[i]);
  if (at < 0 || theirs[at]! < ours[at]!) return undefined;
  const notes = (typeof body === 'string' ? body : '').split(/\r?\n/).filter((l) => l.startsWith('- ')).slice(0, 8).map((l) => l.slice(2, 300).replaceAll('**', ''));
  return { version: theirs.join('.'), notes };
}
