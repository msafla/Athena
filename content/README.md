# Lesson format

One file per domain. Each line starts with a sign, then a space.

| Sign | Meaning |
| --- | --- |
| `# 3.6.1 Title \| essence` | New lesson. The first two numbers are the ISC2 objective. |
| `-` `+` `!` `>` | Key point, new in the 2027 outline, trap, exam mindset |
| `?predict` `?why` `?flaw` `?apply` `?connect` | A question of the dialogue |
| `= answer \| reply` | The right option, and what the tutor says next |
| `x answer \| narrower question` | A wrong option, and the question that exposes the contradiction. Never the answer. |
| `E` | Explanation, shown after two misses (dialogue) or after the answer (test) |
| `W` | After `E`, for a medium or hard test question: the CISSP mindset, a way of thinking that serves other questions too. Easy ones show the `>` of their lesson. |
| `x option \| [trap] reason` | In a test question: why this option fails, shown after the answer. Required for `Q3`. The trap is one of `life` `soon` `tech` `part` `owner` `much` `bypass` `aside` `idle` (names in `src/engine/method.ts`); leave it out when the option is simply false. A question whose three wrong options have a trap joins the manager's calls. |
| `T` | Teach-back prompt |
| `K front :: back` | Card |
| `Q1` `Q2` `Q3` | Test question: easy, medium, hard |
| `O2` then `1 …`, `2 …` | Put in order |
| `M2` then `left :: right` | Match |

Options are shuffled when shown. Changing the wording of a question resets its history, not that of the lesson.
The right option must not be the longest more often than chance: a test checks it.
Questions are original. Never paste questions from ISC2 or from a question bank.

## Explanations, quotations, schemas

`more/1.md` to `8.md`, one entry for each lesson:

| Sign | Meaning |
| --- | --- |
| `# 3.6.1` | The lesson |
| `D` | A paragraph of explanation. `[sp800-57]` names a source of `sources.md`. |
| `S source \| quotation` | Copied word for word from that document |
| `G kind \| title` | A schema: `flow`, `layers`, `cycle`, `timeline`, `tree`, `chat`, or `compare` followed by its column names |
| `. label \| note` | A row. In a tree, one more dot for each level. In a chat, `. A > B \| message`. In a comparison, one cell for each column. |

## Podcasts

`talk/<domain>.md` holds what is recorded and heard: `M` is Maya, `S` is Sam, `_ 8` leaves eight seconds to answer, `{SIEM|sim}` shows SIEM and says sim, `U S B` is shown as USB (`scripts/record.py`, `audio/`).
The file below is read by the voices of the device, only when a lesson of the domain has no recording yet.

`podcast.md`, one paragraph under each `# lesson`: an expert thinks aloud on the hardest question of that lesson, 40 to 85 words. It names the options by what they say,
never by a letter, and does not read the answer: the script does it next. Rewrite it if that question changes. The rest comes from the lessons (`src/engine/podcast.ts`).

`sources.md`: `identifier | title | publisher, year | address`, one source on each line.
