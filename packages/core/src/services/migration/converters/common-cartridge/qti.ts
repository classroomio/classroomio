import { QUESTION_TYPE_IDS as QUESTION_TYPE } from '@cio/question-types';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { hasImages, plainText } from '../html';
import { attr, child, children, descendants, shortHash, text, type TXmlNode } from '../shared';

type TQuestion = TMigrationConvertedPackage['courses'][number]['exercises'][number]['questions'][number];

/** A question that does not come across, or something of a quiz that is not kept. */
export type TQtiNote = { kind: string; sourceId?: string; title?: string; reason: string };

/** Canvas names its question types itself; the Common Cartridge profile names cover the portable ones. */
const CANVAS_TYPES: Record<string, string> = {
  multiple_choice_question: 'multiple_choice',
  true_false_question: 'true_false',
  multiple_answers_question: 'multiple_response',
  short_answer_question: 'fib',
  essay_question: 'essay'
};

function profileOf(fields: Map<string, string>, item: TXmlNode) {
  const ccProfile = /^cc\.([a-z_]+)\.v\d/.exec(fields.get('cc_profile') ?? '')?.[1];
  if (ccProfile) return ccProfile.replace(/^mutliple_/, 'multiple_');
  const canvas = fields.get('question_type');
  if (canvas) return CANVAS_TYPES[canvas] ?? canvas;

  const lid = descendants(child(item, 'presentation'), 'response_lid')[0];
  if (lid) return attr(lid, 'rcardinality').toLowerCase() === 'multiple' ? 'multiple_response' : 'multiple_choice';
  if (descendants(child(item, 'presentation'), 'response_str')[0]) return 'fib';

  return 'unknown';
}

function metadataFields(node: TXmlNode | undefined) {
  const fields = new Map<string, string>();
  for (const field of descendants(node, 'qtimetadatafield')) {
    fields.set(text(child(field, 'fieldlabel')).trim().toLowerCase(), text(child(field, 'fieldentry')).trim());
  }

  return fields;
}

/** The HTML of the materials directly in an element or its flows, leaving out those of the choices. */
function materialHtml(node: TXmlNode | undefined): string {
  if (!node) return '';
  const own = children(node, 'material').flatMap((material) => children(material, 'mattext').map(text));
  const flows = children(node, 'flow').map(materialHtml);

  return [...own, ...flows].filter(Boolean).join(' ');
}

/** Response idents a condition scores positively, leaving out those under `not`. */
function positiveValues(conditionvar: TXmlNode | undefined): string[] {
  const values: string[] = [];
  const visit = (node: unknown) => {
    if (typeof node !== 'object' || node === null) return;
    for (const [key, value] of Object.entries(node as TXmlNode)) {
      const name = key.slice(key.indexOf(':') + 1).toLowerCase();
      if (key.startsWith('@_') || key.startsWith('#') || name === 'not') continue;
      for (const entry of Array.isArray(value) ? value : [value]) {
        if (name === 'varequal') values.push(text(entry).trim());
        else visit(entry);
      }
    }
  };
  visit(conditionvar);

  return values.filter(Boolean);
}

function correctValues(item: TXmlNode) {
  const correct = new Set<string>();
  for (const condition of descendants(child(item, 'resprocessing'), 'respcondition')) {
    const scored = children(condition, 'setvar').some((setvar) => {
      const action = attr(setvar, 'action').toLowerCase() || 'set';
      return (action === 'set' || action === 'add') && Number(text(setvar)) > 0;
    });
    if (scored) for (const value of positiveValues(child(condition, 'conditionvar'))) correct.add(value);
  }

  return correct;
}

function choicesOf(item: TXmlNode) {
  return descendants(child(item, 'presentation'), 'response_label').map((label) => ({
    ident: attr(label, 'ident'),
    html: materialHtml(label)
  }));
}

function pointsOf(fields: Map<string, string>) {
  const raw = Number(fields.get('points_possible') ?? fields.get('cc_weighting') ?? fields.get('qmd_weighting') ?? 1);

  return Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1;
}

type TBuilt = { question: Omit<TQuestion, 'sourceId' | 'order'> } | { reason: string };

function choiceQuestion(item: TXmlNode, title: string, points: number, multiple: boolean): TBuilt {
  const correct = correctValues(item);
  const choices = choicesOf(item).map((choice) => ({ ...choice, label: plainText(choice.html) }));
  if (choices.length < 2) return { reason: 'It needs at least two choices' };
  if (choices.some((choice) => !choice.label)) return { reason: 'A choice has no text, for example only an image' };
  const options = choices.map((choice) => ({ label: choice.label, isCorrect: correct.has(choice.ident) }));
  if (!options.some((option) => option.isCorrect)) return { reason: 'It has no correct answer' };

  return {
    question: {
      question: title,
      questionTypeId: multiple ? QUESTION_TYPE.CHECKBOX : QUESTION_TYPE.RADIO,
      points,
      options
    }
  };
}

function trueFalseQuestion(item: TXmlNode, title: string, points: number): TBuilt {
  const built = choiceQuestion(item, title, points, false);
  if (!('question' in built)) return built;
  const options = built.question.options ?? [];
  const labels = options.map((option) => option.label.toLowerCase());
  if (options.length !== 2 || !labels.includes('true') || !labels.includes('false')) return built;
  const correctValue = options.find((option) => option.isCorrect)?.label.toLowerCase() === 'true';

  return {
    question: {
      question: title,
      questionTypeId: QUESTION_TYPE.TRUE_FALSE,
      points,
      settings: { correctValue },
      options: [
        { label: 'True', isCorrect: correctValue },
        { label: 'False', isCorrect: !correctValue }
      ]
    }
  };
}

function fillBlankQuestion(item: TXmlNode, title: string, points: number): TBuilt {
  const answers = [...correctValues(item)].map((answer) => answer.trim()).filter(Boolean);
  if (answers.length === 0) {
    return descendants(child(item, 'resprocessing'), 'varsubstring').length > 0
      ? { reason: 'Its answers only need to contain a word, which fill-in-the-blank questions cannot check' }
      : { reason: 'It has no accepted answer' };
  }
  if (answers.some((answer) => answer.includes(','))) {
    return { reason: 'An accepted answer contains a comma, which fill-in-the-blank answers cannot hold' };
  }
  const withBlank = title.replace(/\[_+\]|_{3,}/g, '___');

  return {
    question: {
      question: withBlank.includes('___') ? withBlank : `${withBlank} ___`,
      questionTypeId: QUESTION_TYPE.FILL_BLANK,
      points,
      settings: { acceptedAnswers: answers.join(', ') }
    }
  };
}

const UNSUPPORTED: Record<string, string> = {
  pattern_match: 'Pattern-match questions are not supported',
  matching: 'Matching questions are not supported',
  unknown: 'The question type could not be recognised'
};

function buildQuestion(profile: string, item: TXmlNode, title: string, points: number): TBuilt {
  switch (profile) {
    case 'multiple_choice':
      return choiceQuestion(item, title, points, false);
    case 'multiple_response':
      return choiceQuestion(item, title, points, true);
    case 'true_false':
      return trueFalseQuestion(item, title, points);
    case 'fib':
      return fillBlankQuestion(item, title, points);
    case 'essay':
      return { question: { question: title, questionTypeId: QUESTION_TYPE.TEXTAREA, points } };
    default:
      return { reason: UNSUPPORTED[profile] ?? `Questions of type "${profile}" are not supported` };
  }
}

/** Items of an assessment in order, through nested sections; sections drawn from a bank are reported instead. */
function itemsOf(node: TXmlNode, notes: TQtiNote[], exerciseSourceId: string): TXmlNode[] {
  const items: TXmlNode[] = [];
  for (const section of children(node, 'section')) {
    if (descendants(section, 'sourcebank_ref').length > 0) {
      notes.push({
        kind: 'question_group',
        sourceId: `${exerciseSourceId}/${attr(section, 'ident') || 'group'}`,
        title: attr(section, 'title') || undefined,
        reason: 'Question groups drawn from a question bank are not imported'
      });
      continue;
    }
    const nested = itemsOf(section, notes, exerciseSourceId);
    const selected = Number(text(child(section, 'selection_ordering', 'selection', 'selection_number')));
    if (Number.isFinite(selected) && selected > 0 && selected < nested.length + children(section, 'item').length) {
      notes.push({
        kind: 'question_selection',
        sourceId: `${exerciseSourceId}/${attr(section, 'ident') || 'selection'}`,
        reason: `Students get all questions: picking ${selected} at random is not kept`
      });
    }
    items.push(...children(section, 'item'), ...nested);
  }

  return items;
}

/**
 * Turns a QTI 1.2 assessment (the Common Cartridge profile, and the Canvas types that map onto it) into exercise
 * questions. Questions we cannot hold are left out with a note saying why; question ids come from the item idents.
 */
export function convertQtiAssessment(root: TXmlNode, exerciseSourceId: string) {
  const assessment = descendants(root, 'assessment')[0];
  const notes: TQtiNote[] = [];
  const questions: TQuestion[] = [];
  if (!assessment) return { title: '', questions, notes };

  const fields = metadataFields(child(assessment, 'qtimetadata'));
  if (Number(fields.get('qmd_timelimit') ?? fields.get('cc_timelimit') ?? 0) > 0) {
    notes.push({ kind: 'time_limit', sourceId: exerciseSourceId, reason: 'Time limits are not kept' });
  }

  const usedIds = new Set<string>();
  for (const item of itemsOf(assessment, notes, exerciseSourceId)) {
    const ident = attr(item, 'ident') || shortHash(JSON.stringify(item));
    let sourceId = `${exerciseSourceId}/${ident}`.slice(0, 255);
    for (let count = 2; usedIds.has(sourceId); count += 1) sourceId = `${exerciseSourceId}/${ident}~${count}`;
    usedIds.add(sourceId);

    const itemFields = metadataFields(child(item, 'itemmetadata'));
    const html = materialHtml(child(item, 'presentation'));
    const title = plainText(html);
    const label = title.slice(0, 120) || attr(item, 'title') || undefined;
    if (!title) {
      notes.push({ kind: 'question', sourceId, title: label, reason: 'The question has no text' });
      continue;
    }

    const built = buildQuestion(profileOf(itemFields, item), item, title, pointsOf(itemFields));
    if ('reason' in built) {
      notes.push({ kind: 'question', sourceId, title: label, reason: built.reason });
      continue;
    }
    if (hasImages(html) || choicesOf(item).some((choice) => hasImages(choice.html))) {
      notes.push({
        kind: 'question_image',
        sourceId,
        title: label,
        reason: 'Images in the question or its choices are not imported'
      });
    }
    questions.push({ ...built.question, sourceId, order: questions.length + 1 });
  }

  return { title: attr(assessment, 'title'), questions, notes };
}
