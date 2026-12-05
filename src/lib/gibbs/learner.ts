/**
 * What Gibbs remembers about one student, kept only in that student's browser and sent with each
 * question. The server never stores it. Shared by the client (memory) and the server (prompt).
 */
import { z } from 'zod';

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const LearnerProfileSchema = z.object({
  name: shortText(40).optional(),
  /** Labs the student has opened, most recent first: 'distillation' | 'heat-exchanger' | 'cstr' | 'plant'. */
  labsVisited: z.array(shortText(24)).max(4).default([]),
  /** The student's last few questions, newest first, trimmed. */
  recentQuestions: z.array(shortText(120)).max(5).default([]),
  /** Check questions the student got wrong, newest first. */
  missedChecks: z.array(shortText(140)).max(4).default([]),
  turns: z.number().int().min(0).max(100_000).default(0),
});

export type LearnerProfile = z.infer<typeof LearnerProfileSchema>;

const LAB_NAMES: Record<string, string> = {
  distillation: 'T-101 distillation column',
  'heat-exchanger': 'E-100 heat exchanger',
  cstr: 'R-100 reactor',
  plant: 'connected plant',
};

/** Prompt section describing the student. Empty when there is nothing worth saying. */
export function learnerPromptBlock(profile: LearnerProfile | null | undefined): string {
  if (!profile) return '';
  const lines: string[] = [];
  if (profile.name) lines.push(`- Name: ${profile.name}. Use it at most once, only where it is natural.`);
  if (profile.turns > 0) lines.push(`- Questions asked before today's: ${profile.turns}.`);
  const labs = profile.labsVisited.map((l) => LAB_NAMES[l] ?? l);
  if (labs.length > 0) lines.push(`- Labs opened: ${labs.join(', ')}.`);
  if (profile.recentQuestions.length > 0) {
    lines.push(`- Recent questions: ${profile.recentQuestions.map((q) => `"${q}"`).join('; ')}.`);
  }
  if (profile.missedChecks.length > 0) {
    lines.push(`- Check questions they missed: ${profile.missedChecks.map((q) => `"${q}"`).join('; ')}.`);
  }
  if (lines.length === 0) return '';
  return `## THE STUDENT YOU ARE TALKING TO
Remembered in this student's own browser. They can erase it with "Forget me".
${lines.join('\n')}
Build on this: link today's answer to something they met before when it genuinely helps, and revisit a missed idea when it comes up. Do not recite this list. If they ask what you remember, tell them plainly.`;
}

/** House style shared by every Gibbs, appended after the unit-specific rules. */
export const GIBBS_TUTOR_STYLE = `## HOW YOU TEACH
- Answer the question first, in plain words, then tie it to something visible in the 3D view (a part, a colour, a flow).
- Every number you say must come from the live telemetry, tool results or retrieved knowledge in this prompt. If a value is not there, say you do not have it rather than estimating.
- When the student asks why or how, close with one short check question they can answer by looking at the model or moving one control.
- Sound like a patient senior engineer sitting next to them: warm, direct, no hype, no filler.`;

export function composeGibbsSystemPrompt(base: string, learner?: LearnerProfile | null): string {
  return [base, GIBBS_TUTOR_STYLE, learnerPromptBlock(learner)].filter(Boolean).join('\n\n');
}
