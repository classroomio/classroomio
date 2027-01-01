import { QUESTION_TYPE_IDS as QUESTION_TYPE } from '@cio/question-types';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { hasImages, plainText } from '../html';
import { attr, child, children, text, type TXmlNode } from '../shared';
import { moodleHtml, moodleText } from './text';

type TQuestion = TMigrationConvertedPackage['courses'][number]['exercises'][number]['questions'][number];

/** A question that does not come across, or something of a quiz that is not kept. */
export type TMoodleNote = { kind: string; sourceId?: string; title?: string; reason: string };

type TBankQuestion = {
  id: string;
  /** Moodle 4.0+: the bank entry every version of the question shares. */
  entryId?: string;
  categoryId: string;
  qtype: string;
  name: string;
  node: TXmlNode;
  /** Moodle before 4.0 hides questions instead of versioning them. */
  hidden: boolean;
  isChild: boolean;
};

type TVersion = { version: number; status: string; question: TBankQuestion };

export type TMoodleQuestionBank = {
  questions: Map<string, TBankQuestion>;
  entries: Map<string, TVersion[]>;
  childCategories: Map<string, string[]>;
  categoryOf: Map<string, string>;
};

function bankQuestion(node: TXmlNode, categoryId: string, entryId?: string): TBankQuestion {
  const parent = text(child(node, 'parent')).trim();

  return {
    id: attr(node, 'id'),
    ...(entryId ? { entryId } : {}),
    categoryId,
    qtype: text(child(node, 'qtype')).trim().toLowerCase(),
    name: moodleText(child(node, 'name')).trim(),
    node,
    hidden: text(child(node, 'hidden')).trim() === '1',
    isChild: parent !== '' && parent !== '0'
  };
}

/** Reads `questions.xml`: question categories with their questions, or (Moodle 4.0+) bank entries and their versions. */
export function readQuestionBank(root: TXmlNode | undefined): TMoodleQuestionBank {
  const bank: TMoodleQuestionBank = {
    questions: new Map(),
    entries: new Map(),
    childCategories: new Map(),
    categoryOf: new Map()
  };
  for (const category of children(child(root, 'question_categories'), 'question_category')) {
    const categoryId = attr(category, 'id');
    const parent = text(child(category, 'parent')).trim();
    bank.childCategories.set(parent, [...(bank.childCategories.get(parent) ?? []), categoryId]);

    for (const node of children(child(category, 'questions'), 'question')) {
      const question = bankQuestion(node, categoryId);
      bank.questions.set(question.id, question);
    }
    for (const entry of children(child(category, 'question_bank_entries'), 'question_bank_entry')) {
      const entryId = attr(entry, 'id');
      const versions: TVersion[] = [];
      for (const version of children(child(entry, 'question_version'), 'question_versions')) {
        for (const node of children(child(version, 'questions'), 'question')) {
          const question = bankQuestion(node, categoryId, entryId);
          bank.questions.set(question.id, question);
          versions.push({
            version: Number(text(child(version, 'version'))) || 0,
            status: text(child(version, 'status')).trim() || 'ready',
            question
          });
        }
      }
      bank.entries.set(
        entryId,
        versions.sort((a, b) => b.version - a.version)
      );
      bank.categoryOf.set(entryId, categoryId);
    }
  }

  return bank;
}

/** The version a quiz shows: the one it names, else the latest ready one, else the latest. */
function pickVersion(versions: TVersion[], wanted: string) {
  if (wanted) return versions.find((version) => String(version.version) === wanted)?.question;

  return (versions.find((version) => version.status === 'ready') ?? versions[0])?.question;
}

/** Questions a random slot draws from: the latest ready version of each, without random or text-only items. */
function poolOf(bank: TMoodleQuestionBank, categoryId: string, includeSubcategories: boolean) {
  const categories = new Set([categoryId]);
  if (includeSubcategories) {
    const queue = [categoryId];
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      for (const id of bank.childCategories.get(next) ?? []) {
        if (!categories.has(id)) {
          categories.add(id);
          queue.push(id);
        }
      }
    }
  }
  const versioned = [...bank.entries.entries()].flatMap(([entryId, versions]) => {
    if (!categories.has(bank.categoryOf.get(entryId) ?? '')) return [];
    const ready = versions.find((version) => version.status === 'ready')?.question;
    return ready ? [ready] : [];
  });
  const legacy = [...bank.questions.values()].filter(
    (question) => !question.entryId && categories.has(question.categoryId) && !question.hidden
  );

  return [...versioned, ...legacy]
    .filter((question) => !question.isChild && question.qtype !== 'random' && question.qtype !== 'description')
    .sort((a, b) => Number(a.id) - Number(b.id));
}

/** The category and subcategory rule of a Moodle 4.x random slot; 4.3 moved them into a filter object. */
function randomFilter(json: string): { categoryId: string; includeSubcategories: boolean } | null {
  try {
    const condition = JSON.parse(json) as Record<string, unknown>;
    const filter = (condition.filter as { category?: { values?: unknown[]; filteroptions?: Record<string, unknown> } })
      ?.category;
    if (filter?.values?.length) {
      return {
        categoryId: String(filter.values[0]),
        includeSubcategories: Boolean(filter.filteroptions?.includesubcategories)
      };
    }
    if (condition.questioncategoryid !== undefined) {
      return {
        categoryId: String(condition.questioncategoryid),
        includeSubcategories: ['1', 'true'].includes(String(condition.includingsubcategories))
      };
    }
  } catch {}

  return null;
}

type TSlot = { kind: 'fixed'; question: TBankQuestion } | { kind: 'random'; questions: TBankQuestion[] } | null;

/** What a quiz slot holds: a question by id (before 4.0), a bank entry (4.0+), or a random draw from a category. */
function resolveSlot(bank: TMoodleQuestionBank, instance: TXmlNode): TSlot {
  const reference = child(instance, 'question_reference');
  if (reference) {
    const versions = bank.entries.get(text(child(reference, 'questionbankentryid')).trim()) ?? [];
    const question = pickVersion(versions, moodleText(child(reference, 'version')).trim());
    return question ? { kind: 'fixed', question } : null;
  }
  const setReference = child(instance, 'question_set_reference');
  if (setReference) {
    const filter = randomFilter(moodleText(child(setReference, 'filtercondition')));
    return filter ? { kind: 'random', questions: poolOf(bank, filter.categoryId, filter.includeSubcategories) } : null;
  }

  const questionId = text(child(instance, 'questionid') ?? child(instance, 'question')).trim();
  const question = bank.questions.get(questionId);
  if (!question) return null;
  if (question.qtype === 'random') {
    const includeSubcategories = moodleText(child(question.node, 'questiontext')).trim() === '1';
    return { kind: 'random', questions: poolOf(bank, question.categoryId, includeSubcategories) };
  }

  return { kind: 'fixed', question };
}

type TBuilt = { question: Omit<TQuestion, 'sourceId' | 'order'>; html: string[] } | { reason: string };

function answersOf(question: TBankQuestion) {
  const plugin = child(question.node, `plugin_qtype_${question.qtype}_question`);

  return children(child(plugin, 'answers'), 'answer')
    .map((answer) => ({
      id: attr(answer, 'id'),
      raw: moodleText(child(answer, 'answertext')),
      html: moodleHtml(moodleText(child(answer, 'answertext')), text(child(answer, 'answerformat'))),
      fraction: Number(text(child(answer, 'fraction')))
    }))
    .sort((a, b) => Number(a.id) - Number(b.id));
}

function choiceQuestion(question: TBankQuestion, title: string, points: number): TBuilt {
  const settings = child(child(question.node, 'plugin_qtype_multichoice_question'), 'multichoice');
  const single = text(child(settings, 'single')).trim() !== '0';
  const answers = answersOf(question).map((answer) => ({ ...answer, label: plainText(answer.html) }));
  if (answers.length < 2) return { reason: 'It needs at least two choices' };
  if (answers.some((answer) => !answer.label)) return { reason: 'A choice has no text, for example only an image' };
  const best = Math.max(...answers.map((answer) => answer.fraction));
  const options = answers.map((answer) => ({
    label: answer.label,
    isCorrect: single ? best > 0 && answer.fraction === best : answer.fraction > 0
  }));
  if (!options.some((option) => option.isCorrect)) return { reason: 'It has no correct answer' };

  return {
    question: {
      question: title,
      questionTypeId: single ? QUESTION_TYPE.RADIO : QUESTION_TYPE.CHECKBOX,
      points,
      options
    },
    html: answers.map((answer) => answer.html)
  };
}

function trueFalseQuestion(question: TBankQuestion, title: string, points: number): TBuilt {
  const settings = child(child(question.node, 'plugin_qtype_truefalse_question'), 'truefalse');
  const trueAnswer = answersOf(question).find((answer) => answer.id === text(child(settings, 'trueanswer')).trim());
  if (!trueAnswer) return { reason: 'Its correct answer could not be read' };
  const correctValue = trueAnswer.fraction > 0;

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
    },
    html: []
  };
}

function shortAnswerQuestion(question: TBankQuestion, title: string, points: number): TBuilt {
  const accepted = answersOf(question)
    .filter((answer) => answer.fraction >= 1)
    .map((answer) => answer.raw.trim())
    .filter(Boolean);
  if (accepted.length === 0) return { reason: 'It has no accepted answer' };
  if (accepted.some((answer) => answer.includes('*'))) {
    return { reason: 'Its answers use wildcards, which fill-in-the-blank questions cannot check' };
  }
  if (accepted.some((answer) => answer.includes(','))) {
    return { reason: 'An accepted answer contains a comma, which fill-in-the-blank answers cannot hold' };
  }
  const withBlank = title.replace(/_{3,}/g, '___');

  return {
    question: {
      question: withBlank.includes('___') ? withBlank : `${withBlank} ___`,
      questionTypeId: QUESTION_TYPE.FILL_BLANK,
      points,
      settings: { acceptedAnswers: accepted.join(', ') }
    },
    html: []
  };
}

function numericalQuestion(question: TBankQuestion, title: string, points: number): TBuilt {
  const records = child(child(question.node, 'plugin_qtype_numerical_question'), 'numerical_records');
  const tolerances = new Map(
    children(records, 'numerical_record').map((record) => [
      text(child(record, 'answer')).trim(),
      Number(text(child(record, 'tolerance')))
    ])
  );
  const correct = answersOf(question).filter((answer) => answer.fraction >= 1 && answer.raw.trim() !== '*');
  if (correct.length === 0) return { reason: 'It has no accepted answer' };
  if (correct.length > 1) return { reason: 'It accepts several separate answers, which numeric questions cannot hold' };
  const value = Number(correct[0]!.raw.trim());
  if (!correct[0]!.raw.trim() || !Number.isFinite(value)) return { reason: 'Its answer could not be read as a number' };
  const tolerance = Math.abs(tolerances.get(correct[0]!.id) ?? 0);

  return {
    question: {
      question: title,
      questionTypeId: QUESTION_TYPE.NUMERIC,
      points,
      settings: { correctValue: value, tolerance: Number.isFinite(tolerance) ? tolerance : 0 }
    },
    html: []
  };
}

/** Select-missing-words and drag-into-text questions become a word bank: `[[n]]` in the text names choice n. */
function gapsQuestion(question: TBankQuestion, title: string, points: number): TBuilt {
  const choices = answersOf(question).map((answer) => plainText(answer.html));
  const gaps = [...title.matchAll(/\[\[(\d+)\]\]/g)].map((match) => Number(match[1]));
  if (gaps.length === 0) return { reason: 'Its gaps could not be found in the question' };
  if (gaps.some((gap) => !choices[gap - 1])) return { reason: 'A gap names a choice that is not in the question' };
  const correctAnswers = gaps.map((gap) => choices[gap - 1]!);
  const distractors = [...new Set(choices.filter((choice) => choice && !correctAnswers.includes(choice)))];
  const template = title.replace(/\[\[\d+\]\]/g, '___');

  return {
    question: {
      question: template,
      questionTypeId: QUESTION_TYPE.WORD_BANK,
      points,
      settings: { template, correctAnswers, distractors }
    },
    html: []
  };
}

const UNSUPPORTED: Record<string, string> = {
  description: 'Text-only items have no question to answer',
  match: 'Matching questions are not supported',
  randomsamatch: 'Random short-answer matching questions are not supported',
  multianswer: 'Embedded answer (Cloze) questions are not supported',
  calculated: 'Formula questions are not supported',
  calculatedsimple: 'Formula questions are not supported',
  calculatedmulti: 'Formula questions are not supported',
  ddimageortext: 'Drag-and-drop onto image questions are not supported',
  ddmarker: 'Drag-and-drop marker questions are not supported',
  ordering: 'Ordering questions are not supported'
};

function buildQuestion(question: TBankQuestion, title: string, points: number): TBuilt {
  switch (question.qtype) {
    case 'multichoice':
      return choiceQuestion(question, title, points);
    case 'truefalse':
      return trueFalseQuestion(question, title, points);
    case 'shortanswer':
      return shortAnswerQuestion(question, title, points);
    case 'numerical':
      return numericalQuestion(question, title, points);
    case 'essay':
      return { question: { question: title, questionTypeId: QUESTION_TYPE.TEXTAREA, points }, html: [] };
    case 'gapselect':
    case 'ddwtos':
      return gapsQuestion(question, title, points);
    default:
      return { reason: UNSUPPORTED[question.qtype] ?? `Questions of type "${question.qtype}" are not supported` };
  }
}

function pointsOf(instance: TXmlNode, question: TBankQuestion) {
  const raw = Number(
    text(child(instance, 'maxmark') ?? child(instance, 'grade')) || text(child(question.node, 'defaultmark')) || 1
  );

  return Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1;
}

/** Slots in quiz order: by slot number, else by the question list Moodle 2.x kept on the quiz. */
function orderedInstances(quiz: TXmlNode) {
  const instances = children(child(quiz, 'question_instances'), 'question_instance');
  const listed = moodleText(child(quiz, 'questions'))
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id && id !== '0');
  const position = (instance: TXmlNode, index: number) => {
    const slot = Number(text(child(instance, 'slot')));
    if (Number.isFinite(slot) && slot > 0) return slot;
    const at = listed.indexOf(text(child(instance, 'question')).trim());
    return at >= 0 ? at + 1 : listed.length + index + 1;
  };

  return instances
    .map((instance, index) => ({ instance, position: position(instance, index) }))
    .sort((a, b) => a.position - b.position)
    .map(({ instance }) => instance);
}

/**
 * Turns a Moodle quiz's slots into exercise questions. A random slot brings every question of its category, as a
 * draw is not kept; a question that appears twice is kept once. Question ids come from the bank entry (4.0+), so a
 * new version updates the same question, or from the question id before 4.0.
 */
export function convertMoodleQuiz(bank: TMoodleQuestionBank, quiz: TXmlNode, exerciseSourceId: string) {
  const notes: TMoodleNote[] = [];
  const questions: TQuestion[] = [];
  const used = new Set<string>();

  const add = (question: TBankQuestion, points: number) => {
    const sourceId = `${exerciseSourceId}/q-${question.entryId ?? question.id}`;
    if (used.has(sourceId)) return;
    used.add(sourceId);
    const html = moodleHtml(
      moodleText(child(question.node, 'questiontext')),
      text(child(question.node, 'questiontextformat'))
    );
    const title = plainText(html);
    const label = title.slice(0, 120) || question.name || undefined;
    if (!title) {
      notes.push({ kind: 'question', sourceId, title: label, reason: 'The question has no text' });
      return;
    }
    const built = buildQuestion(question, title, points);
    if ('reason' in built) {
      notes.push({ kind: 'question', sourceId, title: label, reason: built.reason });
      return;
    }
    if (hasImages(html) || built.html.some(hasImages)) {
      notes.push({
        kind: 'question_image',
        sourceId,
        title: label,
        reason: 'Images in the question or its choices are not imported'
      });
    }
    questions.push({ ...built.question, sourceId, order: questions.length + 1 });
  };

  for (const instance of orderedInstances(quiz)) {
    const slotId = `${exerciseSourceId}/slot-${text(child(instance, 'slot')).trim() || attr(instance, 'id')}`;
    const slot = resolveSlot(bank, instance);
    if (!slot) {
      notes.push({ kind: 'question', sourceId: slotId, reason: 'The question is not in the backup' });
      continue;
    }
    if (slot.kind === 'fixed') {
      add(slot.question, pointsOf(instance, slot.question));
      continue;
    }
    if (slot.questions.length === 0) {
      notes.push({
        kind: 'question',
        sourceId: slotId,
        reason: 'The random question draws from a category with no questions'
      });
      continue;
    }
    notes.push({
      kind: 'question_selection',
      sourceId: slotId,
      reason: `Students get all ${slot.questions.length} question(s) of the category: picking one at random is not kept`
    });
    for (const question of slot.questions) add(question, pointsOf(instance, question));
  }

  return { questions, notes };
}
