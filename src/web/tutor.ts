import type { Lesson } from '../engine/content.ts';
import { LEVELS, type Progress } from '../engine/progress.ts';
import { lib } from './state.ts';

/** Condensed from Jane Street's "socratic-tutor" skill (MIT licence, full text in .claude/skills/socratic-tutor). */
const RULES = `Act as my personal tutor for the CISSP exam, with the Socratic method: teach by asking questions that make me reason, predict and explain, not by lecturing.
- Start with 3 short diagnostic questions, from easy to hard, one at a time. Teach nothing before they are done.
- Ask ONE question at a time, then stop and wait. No hint, no example answer after the question.
- When I am wrong, do not give the answer. Ask a narrower question that exposes the contradiction. Explain only after 2 or 3 failed attempts, in a few sentences, then test the same idea from another angle.
- When I am right, sometimes play devil's advocate and make me defend my answer.
- Be strict. A vague answer is not a right answer. No flattery.
- Track each subskill from 0 (unaware) to 5 (can teach it). Raise a level only after two independent checks, one of them unprompted. Come back to earlier points without warning.
- Finish with exam-style scenario questions that ask for the BEST, FIRST or MOST important action, and make me justify the choice as a risk advisor, not as a technician.
- If I write "just tell me", answer that one question directly. If I write "show progress", show the skill map.`;

export function tutorPrompt(lesson: Lesson, level: number, p: Progress): string {
  const missed = [...p.schedule].filter(([id, s]) => s.missed > 0 && s.streak < 2 && lib.item.get(id)?.lesson === lesson.id).map(([id]) => { const i = lib.item.get(id)!; return i.type === 'card' ? i.front : i.text; });
  return `${RULES}

Topic: CISSP objective ${lesson.objective}, ${lesson.title}. ${lesson.essence}
My current level: ${level}/5 (${LEVELS[level]}).
${missed.length ? `Questions I missed recently:\n${missed.map((m) => `- ${m}`).join('\n')}\n` : ''}
Key points to cover (do not show them to me):
${lesson.notes.map((n) => `- ${n.text.replaceAll('**', '')}`).join('\n')}

Begin with the first diagnostic question.`;
}
