# Athena

![Athena: CISSP revision, by answering](docs/social-preview.png)

[![ci](https://github.com/msafla/Athena/actions/workflows/ci.yml/badge.svg)](https://github.com/msafla/Athena/actions/workflows/ci.yml)

CISSP revision by questions, on a PC and an Android phone. In English. The lessons work offline and without an account;
an optional tutor uses your own Mistral access.

| | |
| --- | --- |
| ![Today: what is due, then the next lesson](docs/today.png) | ![A lesson starts with a question, answered in your own words first](docs/lesson.png) |

The app asks before it explains. It follows the rules of Jane Street's
[`socratic-tutor`](https://github.com/janestreet/agent_skills) skill: placement first, one question at a time, a narrower
question after a miss, an explanation only after two, levels earned by independent checks, and unannounced review.

## Install

- **Phone** (Android 12 or later): download [`athena.apk`](https://github.com/msafla/Athena/releases/latest/download/athena.apk) and open it. Android asks once to allow your browser to install apps.
- **PC**: download [`athena.html`](https://github.com/msafla/Athena/releases/latest/download/athena.html) and open it in Chrome, Edge or Firefox. One file, nothing to install.
- **PC, encrypted**: with Docker, `curl -fsSLO https://github.com/msafla/Athena/releases/latest/download/compose.yaml && docker compose up -d`, then <http://127.0.0.1:4341>. Your progress and your Mistral key are encrypted by your passphrase. [How it works](docs/SERVER.md).

**Updates**: once a day, Athena asks GitHub for the number of the latest version, and offers it on Today. On the phone, touch Install: your progress stays. On a PC, put the new file in place of the old one. Settings turns this off.

**Start over**: one domain at the bottom of its list in Learn, or everything in Settings. Your notes stay.

[Obtainium](https://github.com/ImranR98/Obtainium) works too, with the address of this repository.

Each file has its fingerprint in `SHA256SUMS` and a provenance: `gh attestation verify athena.apk --repo msafla/Athena`.

Progress stays on each device. Settings, "Save my progress", then "Open a progress file" on the other one joins both.
On the phone, each answer is also written to a second copy that survives a power cut. Uninstalling the app or clearing its data erases both copies: keep a progress file elsewhere. After two weeks and 150 answers without a copy, Today proposes to save one.

## What is in it

- 67 lessons covering the 62 objectives of the ISC2 outline: a dialogue of three questions, a teach-back, key points, cards, test questions.
- 307 test questions and 30 "put in order" or "match" exercises, 315 cards, 203 dialogue questions. All original.
- Every answer is corrected at once, with its explanation and the CISSP mindset behind it. Only the mock exam waits for the end.
- Manager's calls: 117 decisions where every option is reasonable, three of them on Today each day. The correction says why each other option fails and names its trap; the mindset page counts the traps that catch you.
- Today: what is due for review, then the next lesson, at a pace set by the exam date.
- Reviews return after 2, 6, 15, 35, then 80 days, and everything returns once in the last two weeks before the exam. A session holds the 20 questions that need it most, in the formats of the exam only: cards and dialogue questions stay in their own drills and lessons.
- Podcasts: eight, one for each domain, from 13 to 37 minutes. Each is a recorded conversation, with a chapter for each lesson: its idea, its hardest question, time to choose, then why each wrong answer is wrong. Maya does the job, Sam studies for the exam and makes your mistakes. Their voices are made by AI (Mistral's Voxtral), once, and travel in the app. The speed can be changed, and each chapter can be read: touch a line to hear it.
  On the phone they go on with the screen off, with buttons in the notification and on the headset.
- A missed question comes back at the end of the same session until it is right. Only the first answer counts for the levels.
- Listening: a lesson read aloud, or questions with time to answer. On the phone it goes on with the screen off. Nothing is sent: it uses the voices installed on the device, or the recording carried in the app.
- Your own notes in each lesson, typed or taken from a text file.
- Practice: short tests, an adaptive mock exam (100 to 150 questions, 3 hours), calculation drills, missed items.
- Progress: skill map from 0 to 5 for each lesson, weighted like the exam.
- An explanation for each lesson, with its sources and word for word quotations from the official documents (NIST, IETF, ISC2, OWASP, EU law), and a schema.
- Technical terms open their definition where they stand.
- "How to revise": what research supports, study by study, and one piece of advice where it can be used.
- "Copy the tutor prompt": continues a lesson as a free conversation with any AI assistant. In Claude Code, opened in this
  folder, the skill is in `.claude/skills/socratic-tutor`: "teach me objective 3.6".

Progress files saved by version 1, when the app was called Elencho, still open.

Two outlines are known: April 2024, and the one that applies from 15 April 2027. The exam date picks the right one.

## The tutor

Connect Vibe in Settings. On the phone, sign in at Mistral in the browser; the key is encrypted by the phone's hardware.
With the [server](docs/SERVER.md) on a PC, the same sign-in works and the key stays encrypted on the server.
In `athena.html`, Mistral accepts no sign-in from a local page: paste a key from console.mistral.ai. It is forgotten with the tab.

The model is Mistral 5 Flash (`mistral-5-0-flash`) at its longest reasoning, `max`. The choice is one line in `src/engine/mistral.ts`.
Three small tasks use Mistral 5 Nano (`mistral-5-0-nano`), at half the price: checking a card, the note of the day and the memory of the tutor. If Nano is refused, Flash answers.
The memory is updated in a batch of Mistral, at half the price again: the update arrives within a day, when the app is open. If batches are refused, it is asked for at once.
`scripts/review.ts` has the test questions solved again without the key, in a batch too.
Settings names it, the screen shows it at work with the time spent, and each text is signed by the model that Mistral says answered.
The conversation appears while it is written, and a request can be stopped.

It knows the whole course, and it sees your levels, your mistakes with the option you chose, and what you wrote. With that it explains a miss, reacts to
your answer with a hint, checks what you teach back, draws schemas, writes memory hooks and new questions for a lesson, explains
a term, checks your own notes, writes a conversation in two voices to listen to, and leaves a short note each day. It also trains you on the trap that catches you most (Practice, Manager's calls), and after a mock
exam it reads all your misses together to name their causes and plan your week. Before you see its questions, it solves them again
without the answers: those where it disagrees with itself are dropped. This lowers the number of wrong questions, not to zero. What it makes is kept in the lesson and travels with your progress file. It is silent
during tests, and its questions never raise a level.

Also with the tutor:

- **What your tutor remembers**: a dozen lines on what you confuse, what helps you and what you know. You correct or delete them in Settings.
- **Defend your answer**: say why the other options fail before you see the correction. It tells a solid reason from a weak one.
- **Ask about this**: a short conversation under any corrected question. A definition typed from memory is compared with the card.
- **Interactive illustrations**: a schema becomes something to act on. "More detail" and "Higher level" change its depth, a touch on one part details that part, "Change it" takes your request. Each one is tried out of sight first. It runs in a closed frame without network, storage or key.
- **Crisis room**: six decisions in your own words. Each one changes what follows, and the review quotes you.
- **Weekly review**: what progresses, what holds you back, and a plan for seven days that Today ticks off.
- A counter of the tokens used, by day and month, in Settings.

The tutor sends to `api.mistral.ai` and nowhere else: the lesson concerned (the whole course in a conversation), your levels, exam date, recent mistakes, written answers, your notes on the lesson and what the tutor remembers.

## Limits

- The tutor can be wrong. The quoted sources decide.
- The review rhythm was compared with others on a simulated memory only, not on real learners.
- The mock exam imitates the adaptive exam. ISC2 publishes neither its algorithm nor its difficulties, and the passing line here is an assumption.
- Lessons were written by an AI and checked by automatic tests of form, and their quotations against the documents (`scripts/quotes.py`). Another model solved every test question without the key (`docs/questions-review.md`). They were not reviewed by a certified professional. Check a doubtful point in the official references.
- About 300 test questions: enough for two or three full mock exams before repeats dominate.
- No automatic synchronization between devices.

CISSP and ISC2 are marks of ISC2, Inc. This project is independent and not endorsed by ISC2.

## Build

Node 24, and for the phone JDK 17 with the Android SDK (platform 36).

```bash
npm ci
npm run dev     # in a browser
npm run check   # types, tests, build
npm run apk     # the phone app, unsigned
npm run image   # the server image, and the checks of a real container
python3 -I scripts/quotes.py <folder>   # checks the quotations again; needs pypdf and the network
```

## Publish a version

```bash
npm run ship -- minor "What changed" "What else changed"
```

It raises the version, writes the changelog, checks, builds and signs the app, commits and pushes. GitHub Actions then tests everything again, looks for
secrets and weaknesses, builds the same app, compares the two, and publishes the release. Phones offer it within a day. A push that keeps the version is only checked.

The signing key never leaves the owner's computer (`ATHENA_SIGNING`, by default `~/.local/share/athena/signing.properties`). If a push was cut or a release is missing: `npm run ship -- again`.
Keep a copy of the key elsewhere: Android only accepts an update signed with the same one, and `android/certificate.sha256` names it.

## Contribute

A mistake in a lesson or a problem in the app: [open an issue](https://github.com/msafla/Athena/issues/new/choose). A weakness: [SECURITY.md](SECURITY.md).
`AGENTS.md` holds the rules of the project, for people and AI assistants. Never bring questions from the real exam or a question bank.

## Licence

[MIT](LICENSE). The work of others: [THIRD_PARTY.md](THIRD_PARTY.md).
