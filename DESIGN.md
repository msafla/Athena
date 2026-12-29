# Design

Athena follows a charter shared with other projects of its author (palette `violet`). One object of its own carries
the meaning: the round shield of the strategist.

## Colour

Tokens are at the top of `src/web/styles.css`, for a light and a dark theme. No colour is written elsewhere, except in the mark and its icons.

| Token | Light | Role |
| --- | --- | --- |
| `action` `violet` | `#451dc7` | Actions, links, selection, identity |
| `deep` | `#360058` | The band, the pressed button, level 5 |
| `accent` | `#04f06a` | Marks on a dark ground only: rim of the shield in the band, beak of the owl, mastery in the dark theme |
| `ink` `muted` | `#111111` `#625b70` | Text |
| `card` `ground` `line` | `#ffffff` `#f7f5fc` `#e5e0f0` | Panels, page, thin lines |
| `good` `bad` | `#065f46` `#991b1b` | Right and wrong, always with a sign and a word |
| `l0` to `l5` | lines, violets, deep violet | Levels |

The charter has no dark theme. Athena's keeps the hues: a violet black ground, light violet for actions, green for mastery.
`tests/contrast.test.ts` measures text (4.5) and shapes (3) in both themes and on both ends of the band.

## Type

Poppins, carried in the page, in four weights: 300 for headings, 400 for text, 500 and 600 for questions, actions and emphasis. No italics.
Figures that change are tabular.

## Rules

- Actions, tabs, switches and chips are pills. Panels and fields have 8 px corners and a thin line.
- The band, from deep violet to violet with a green halo, appears once: at the top of Today, with the shield.
- Glass only on what floats: the header and the tabs. A filter goes on a pseudo-element of the header, never on the header itself: it would capture the fixed tabs.
- One main button on a screen. The others are outlined.
- After an answer, each other option says why it fails, in small muted text that begins with the name of the trap in bold.
- Under a correction, the green or red block says what is right, and the violet block gives the CISSP mindset.
- The day's work is a route with steps, not a wall of cards. Schemas share one look, whether written by hand or drawn by the tutor.
- Phone: tabs at the thumb, targets of 44 px or more. PC: tabs in the header, two columns, the same screens.
- Motion only confirms an action. Less motion, less transparency, more contrast and forced colours are respected.

## Mark

An owl's face on a violet disc, with a green beak: `Owl` in `Shield.tsx`, the page icon in `index.html`, the Android icons in `drawable/`.

Podcast player: one card for each domain with its length, a full view with the text of the current chapter, and a small bar above the navigation while it plays. Same violet for the play button, no other accent.
