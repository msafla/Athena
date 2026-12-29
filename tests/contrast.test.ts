import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/web/styles.css', import.meta.url), 'utf8');
const tokens = (selector: string) => Object.fromEntries([...css.slice(css.indexOf(selector), css.indexOf('}', css.indexOf(selector))).matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
const light = tokens(':root {');
const themes = { light, dark: { ...light, ...tokens(":root[data-theme='dark'] {") } };
const luminance = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const ratio = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
/** Text needs 4.5, symbols and outlines of controls 3. */
const TEXT = ['ink ground', 'ink card', 'ink well', 'ink tint', 'ink lift', 'ink good-well', 'ink bad-well', 'muted ground', 'muted card', 'muted well', 'muted tint', 'on-action action', 'on-action action-hover', 'action tint', 'action well', 'action card', 'good card', 'good ground', 'good good-well', 'bad card', 'bad ground', 'bad bad-well', 'card good', 'card bad', 'ground ink'];
const SHAPES = ['edge ground', 'edge card', 'action ground', 'l4 l0', 'l5 card'];
for (const [name, t] of Object.entries(themes)) test(`colours are readable in the ${name} theme`, () => {
  const weak = [...TEXT.map((p) => [p, 4.5] as const), ...SHAPES.map((p) => [p, 3] as const)].map(([p, min]) => { const [a, b] = p.split(' ') as [string, string]; return { p, min, r: ratio((t as Record<string, string>)[a]!, (t as Record<string, string>)[b]!) }; }).filter((x) => x.r < x.min);
  assert.deepEqual(weak.map((x) => `${x.p} ${x.r.toFixed(2)}`), []);
});
test('the numbers on the skill map are readable at every level', () => {
  for (const n of [0, 1, 2]) assert.ok(ratio('#111111', themes.light[`l${n}`]!) >= 4.5, `light l${n}`);
  for (const n of [3, 4, 5]) assert.ok(ratio('#ffffff', themes.light[`l${n}`]!) >= 4.5, `light l${n}`);
  for (const n of [0, 1, 2, 3]) assert.ok(ratio('#ffffff', themes.dark[`l${n}`]!) >= 4.5, `dark l${n}`);
  for (const n of [4, 5]) assert.ok(ratio('#111111', themes.dark[`l${n}`]!) >= 4.5, `dark l${n}`);
});
test('text and marks are readable on both ends of the band', () => {
  const band = tokens('.band {');
  for (const end of [light.deep!, light.violet!]) {
    for (const t of ['ink', 'muted']) assert.ok(ratio(band[t]!, end) >= 4.5, `${t} on ${end}`);
    assert.ok(ratio(light.accent!, end) >= 3 && ratio(band.l4!, end) >= 3, end);
  }
  assert.ok(ratio(band['on-action']!, band.action!) >= 4.5);
});
