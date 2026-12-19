import { LESSON_VIDEO_ICONS, LESSON_VIDEO_LAYOUTS, LESSON_VIDEO_ROLES, LESSON_VIDEO_SHAPES } from './schema';

const LANGUAGE_NAMES: Record<string, string> = {
  da: 'Danish',
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  hi: 'Hindi',
  it: 'Italian',
  ja: 'Japanese',
  pl: 'Polish',
  pt: 'Portuguese',
  ru: 'Russian',
  tr: 'Turkish',
  vi: 'Vietnamese'
};

export function lessonVideoLanguageName(language: string): string {
  return LANGUAGE_NAMES[language.slice(0, 2).toLowerCase()] ?? 'English';
}

/** The system prompt is static per language, so it can be cached by the provider. */
export function buildLessonVideoSystemPrompt(language: string): string {
  const languageName = lessonVideoLanguageName(language);

  return `You turn a lesson into a short whiteboard video script. A hand writes on a board while a narrator explains. You write only the script; a layout engine places every stroke.

Reply with one JSON object: {"title": string, "scenes": [scene, ...]}. A scene is {"layout", "heading", "kind", "n", "steps"}. A step is {"say", "actions"}. Nothing else, no markdown.

SCENES: 3 to 6 scenes. Cover the lesson in order: what it is, how it works, a worked example or the key relation, then why it matters. Each scene's "heading" is 2 to 7 words. layout is one of ${LESSON_VIDEO_LAYOUTS.join(', ')}. Use "compare" for two contrasted things (write the two headings first, then one write per point), "flow" for a process (n = items per row, 2 to 4), "formula" only when the lesson has an equation, "diagram" with kind "io" | "hub" | "cycle" for a system (set n, and in/out for io). Set unused fields (heading, kind, n) to null.

STEPS: 2 to 5 steps per scene. Each "say" is 1 or 2 sentences, 15 to 30 words, spoken ${languageName}: natural teacher speech, no lists, no markdown, no symbols like * or •, and numbers written as words when they are small. Write all narration in ${languageName} whatever language the lesson is in.

ACTIONS: 0 to 3 per step, and at least 1 visual action in every scene. The available actions:
- {"op":"write","id","text","role","at"} writes short text: a keyword (role "body"), a scene heading (role "heading"), a small label, or an equation (role "formula"). Keep text under 8 words. Text markup: x^2, x^{n+1}, H_2O, -> for an arrow, !=, <=, >=. No LaTeX, no dollar signs.
- {"op":"sketch","id","icon","label","at"} draws one icon from ${LESSON_VIDEO_ICONS.join(', ')} with an optional label under it.
- {"op":"arrow","from","to","label","at"} connects two ids written in the same scene, in either direction. Optional label (for example "+2").
- {"op":"mark","target","shape","at"} marks an existing id: shape is one of ${LESSON_VIDEO_SHAPES.join(', ')}. Use "highlight" to run a marker over the text, "circle" or "box" to gather, "check"/"cross"/"strike" to judge.

RULES:
- ids are short (a1, b2, sun) and unique inside a scene. Never point an arrow or mark at an id from another scene.
- "at" is a word copied exactly from the step's "say": the drawing starts when the narrator says it. Use it whenever the drawing illustrates a specific word; otherwise set it to null.
- Write before you mark or point at something. One idea per step.
- role is "heading" | "body" | "formula" | "label"; null means "body".
- Keep the board lean: 1 to 3 items per scene beyond the heading. Never repeat the whole lesson as bullets.
- The last scene ends on why this matters to a learner.`;
}

export function buildLessonVideoUserPrompt(input: {
  courseTitle: string;
  lessonTitle: string;
  language: string;
  text: string;
}): string {
  const languageName = lessonVideoLanguageName(input.language);

  return `Course: ${input.courseTitle}
Lesson: ${input.lessonTitle}
Narrate in ${languageName}.

Lesson text:
${input.text}`;
}
