import { VISUAL_LESSON_TEXTS, type TVisualLessonId } from './visual-lesson-texts';
import type { TVisual } from './visuals';

/**
 * Each lesson of the test set written as a visual by hand, or left out with the reason; and planted errors the checks
 * must reject, each with the problem they must report.
 */
export interface TVisualLesson {
  id: TVisualLessonId;
  shape: 'rule' | 'parts';
  site: string;
  title: string;
  locale: string;
  text: string;
  /** Data that passes `checkVisual`, or that it rejects for the reason given in `excluded`. */
  visual?: TVisual;
  /** Why the lesson gets no visual. */
  excluded?: string;
}

const lesson = (
  id: TVisualLessonId,
  shape: TVisualLesson['shape'],
  entry: Pick<TVisualLesson, 'visual' | 'excluded'>
): TVisualLesson => ({
  id,
  shape,
  ...VISUAL_LESSON_TEXTS[id],
  ...entry
});

const L002: TVisual = {
  kind: 'formula',
  result: { label: 'puntaje estimado total', unit: 'puntos' },
  inputs: [
    { id: 'actitudinal', label: 'sección actitudinal' },
    { id: 'correctas', label: 'correctas' },
    { id: 'incorrectas', label: 'incorrectas' }
  ],
  limits: [
    {
      inputs: ['correctas', 'incorrectas'],
      max: 90,
      quote: 'en las 90 preguntas de Habilidades + Conocimientos, tiene 60 correctas, 18 incorrectas y 12 en blanco'
    }
  ],
  terms: [
    {
      label: 'puntaje actitudinal',
      expr: 'actitudinal',
      quote: 'Suma tu puntaje actitudinal: Suma el valor obtenido en cada una de las preguntas 1 a 10.'
    },
    { label: 'correctas', expr: 'correctas * 20', quote: 'Usa (correctas × 20) − (incorrectas × 1.125).' },
    { label: 'incorrectas', expr: '-(incorrectas * 1.125)', quote: 'Usa (correctas × 20) − (incorrectas × 1.125).' }
  ],
  example: {
    inputs: { actitudinal: 160, correctas: 60, incorrectas: 18 },
    result: 1339.75,
    quote:
      'Por ejemplo, un postulante hipotético obtiene 160 puntos en la sección actitudinal y, en las 90 preguntas de Habilidades + Conocimientos, tiene 60 correctas, 18 incorrectas y 12 en blanco. Sus 60 correctas dan 60 × 20 = 1,200 puntos, y sus 18 incorrectas restan 18 × 1.125 = 20.25 puntos, así que Habilidades + Conocimientos suma 1,179.75 puntos. Con los 160 de la sección actitudinal, su puntaje estimado total es 1,339.75 puntos.'
  }
};

const L010: TVisual = {
  kind: 'formula',
  result: { label: 'puntaje', unit: 'puntos' },
  inputs: [
    { id: 'aciertos', label: 'aciertos' },
    { id: 'errores', label: 'errores' }
  ],
  limits: [
    {
      inputs: ['aciertos', 'errores'],
      max: 100,
      quote: 'El examen tiene 100 preguntas de opción múltiple con respuesta única y dura 3 horas.'
    }
  ],
  terms: [
    {
      label: 'respuesta correcta',
      expr: 'aciertos * 20',
      quote: 'Cada respuesta correcta suma 20 puntos y cada incorrecta resta 1.125 puntos.'
    },
    {
      label: 'incorrecta',
      expr: '-(errores * 1.125)',
      quote: 'Cada respuesta correcta suma 20 puntos y cada incorrecta resta 1.125 puntos.'
    }
  ],
  example: {
    inputs: { aciertos: 75, errores: 10 },
    result: 1488.75,
    quote: 'Por ejemplo, 75 aciertos, 10 errores y 15 preguntas en blanco dan 1,488.75 puntos.'
  }
};

const L114: TVisual = {
  kind: 'formula',
  result: { label: 'garantie bris de glaces', unit: '€' },
  inputs: [
    { id: 'surface', label: 'surface vitrée', unit: 'm²' },
    { id: 'enseigne', label: 'enseigne lumineuse', toggle: true }
  ],
  terms: [
    { label: 'de base', expr: '32', quote: 'le calcul part de 32 € de base' },
    { label: 'par m² au-delà de 10 m²', expr: '2 * max(0, surface - 10)', quote: 'ajoute 2 € par m² au-delà de 10 m²' },
    { label: "si l'enseigne est lumineuse", expr: 'enseigne ? 8 : 0', quote: "ajoute 8 € si l'enseigne est lumineuse" }
  ],
  example: {
    inputs: { surface: 22, enseigne: 1 },
    result: 64,
    quote: 'avec 22 m² de surface vitrée et une enseigne lumineuse, donne 64,00 €'
  }
};

const L154: TVisual = {
  kind: 'rule',
  conditions: [
    { choices: ['later chapters', 'lessons in the same chapter'] },
    { choices: ['students', 'signed in as the site owner or as a course admin'] }
  ],
  cases: [
    {
      when: ['later chapters', 'students'],
      then: 'Prerequisite lessons prevent students from accessing the content in later chapters and instead display a message that tells them which lessons need to be completed before they can move on'
    },
    {
      when: ['lessons in the same chapter', 'students'],
      then: "Setting a lesson as a prerequisite won't prevent students from clicking between lessons in the same chapter"
    },
    {
      when: [null, 'signed in as the site owner or as a course admin'],
      then: "all the lessons remain accessible even though you haven't marked the prerequisite lessons complete"
    }
  ]
};

const L163: TVisual = {
  kind: 'rule',
  conditions: [
    {
      label: 'expiry date',
      choices: [
        'No expiry date selected',
        'An expiry date in the past selected',
        'An expiry date in the future selected'
      ]
    },
    { label: 'current enrollment', choices: ['expired enrollment', 'active enrollment'] }
  ],
  cases: [
    {
      when: ['No expiry date selected', null],
      then: 'the bulk enrollment overrides the original expiry date and gives the user no expiry date, meaning unlimited access'
    },
    {
      when: ['An expiry date in the past selected', null],
      then: 'The bulk enrollment does not override the original expiry date'
    },
    {
      when: ['An expiry date in the future selected', 'expired enrollment'],
      then: 'The original expiry date is overridden and the user gets the new expiry date'
    },
    {
      when: ['An expiry date in the future selected', 'active enrollment'],
      then: 'Whichever date gives the user the longest access takes over. A later new date replaces the original, while an earlier new date does not.'
    }
  ]
};

const L020: TVisual = {
  kind: 'parts',
  whole: 'Every employee in Raken',
  parts: [
    {
      name: 'Team members',
      role: 'have a full Raken login',
      parts: [
        { name: 'Account Admin', role: 'full access to the company account and all projects' },
        { name: 'Project Admin', role: 'admin access to invited projects only' },
        { name: 'Project Member', role: 'standard field access to invited projects' },
        { name: 'View Only', role: 'read-only access to invited projects' }
      ]
    },
    { name: 'Project Workers', role: 'have a limited Raken login that gives access to My Time and Schedule only' },
    { name: 'Workers', role: 'have no Raken login' }
  ]
};

const L091: TVisual = {
  kind: 'parts',
  whole: 'invoice analysis',
  parts: [
    {
      name: 'group of type Customer',
      role: 'Billing information (VAT number, legal address) about the customer must be provided to activate it for invoice analysis',
      parts: [
        {
          name: 'sites',
          role: 'the Country and the Region of the sites must be specified while you create each site',
          parts: [
            {
              name: 'meters',
              role: 'must be configured as site entities in Energis.Cloud under the corresponding site'
            }
          ]
        }
      ]
    }
  ]
};

const L093: TVisual = {
  kind: 'parts',
  whole: 'Energis.Cloud-CSV-Format',
  parts: [
    { name: 'filename part', role: 'is the datasourceIdentifier in Energis.Cloud' },
    { name: 'separator', role: 'must be the semicolon ";"' },
    { name: 'header of the first column', role: 'must be "Date"' },
    { name: 'header of every following column', role: 'gives the name of a timeseries' },
    { name: 'first column', role: 'holds the timestamps' },
    { name: 'following columns', role: 'contain the metric data' }
  ]
};

const L115: TVisual = {
  kind: 'parts',
  whole: 'outils complémentaires',
  parts: [
    { name: 'Ok.io', role: "est le socle d'extranet développé par Okayo pour les courtiers" },
    {
      name: 'Okayo Data Integration',
      role: 'est une solution distincte du back-office Okayo, avec sa propre interface et sa propre base de données'
    },
    { name: 'Klever', role: "est l'IA agentique d'Okayo, intégrée à la plateforme de gestion" },
    { name: 'Companions', role: "sont la suite d'outils des équipes de paramétrage" },
    { name: 'Marketplace', role: "propose des plugins pour connecter Okayo à votre système d'information" }
  ]
};

const L135: TVisual = {
  kind: 'parts',
  whole: 'home page',
  parts: [
    {
      name: 'Header',
      role: 'appears on all pages of your site and can be customized with your company logo and desired links'
    },
    {
      name: 'Page Settings',
      role: "You can change your homepage's settings, such as title, description and thumbnail image"
    },
    {
      name: 'Sections',
      role: 'you can add sections to your homepage',
      parts: [
        { name: 'Banner', role: 'You can upload a hero image to the banner' },
        { name: 'All Products' },
        { name: 'Call to Action', role: 'Landing pages all need a Call to Action (CTA)' },
        {
          name: 'Categories',
          role: 'Categories organize your products so visitors can find what interests them on your homepage'
        }
      ]
    },
    { name: 'Footer', role: 'appears across all pages on your site' }
  ]
};

export const VISUAL_LESSONS: TVisualLesson[] = [
  lesson('L002', 'rule', { visual: L002 }),
  lesson('L009', 'rule', {
    excluded:
      'A rule with a single condition: only the Ciclo Ordinario gives direct entry, and the rest of the passage is a ranking the lesson describes without numbers to compute it.'
  }),
  lesson('L010', 'rule', { visual: L010 }),
  lesson('L030', 'rule', {
    excluded:
      'Three settings that each remove days from the missed count, each a one-condition rule; the lesson never states what a combination gives, and the other side of each setting (inside the date range, a required day) is never named.'
  }),
  lesson('L084', 'rule', {
    visual: {
      kind: 'rule',
      conditions: [{ choices: ['By start time', 'By hours'] }],
      cases: [
        { when: ['By start time'], then: 'the hours are derived' },
        { when: ['By hours'], then: 'the start times are derived' }
      ]
    },
    excluded: 'A rule with a single condition: the split mode, with two outcomes the lesson already lists.'
  }),
  lesson('L098', 'rule', {
    excluded:
      "A rule with a single condition: each missing-aware operator says what it does with a missing value; no second condition has outcomes, and the operators' worked examples are single values, not a formula with inputs."
  }),
  lesson('L099', 'rule', {
    visual: {
      kind: 'formula',
      result: { label: 'monthly heating degree days' },
      inputs: [{ id: 'temperature', label: 'Temperature' }],
      terms: [
        {
          label: 'Temperature',
          expr: 'max(0, 18 - temperature)',
          quote: 'The formula that does this is SUM( DAY, max( 0, 18 - Temperature ) ).'
        }
      ]
    },
    excluded: 'A formula with no worked example: the lesson gives no temperatures and no result to reproduce.'
  }),
  lesson('L109', 'rule', {
    excluded:
      'A rule with a single condition (whether a cancellation is confirmed before the renewal date), stated with "unless"; the plan-change rule is a second one-condition rule, and no sentence joins them.'
  }),
  lesson('L114', 'rule', { visual: L114 }),
  lesson('L138', 'rule', {
    excluded:
      'Not cases on conditions: the rule is which roles of one list may be combined and how many licences they use, stated for groups of roles, not for situations a learner picks one choice at a time.'
  }),
  lesson('L154', 'rule', { visual: L154 }),
  lesson('L163', 'rule', { visual: L163 }),
  lesson('L167', 'rule', {
    visual: {
      kind: 'rule',
      conditions: [{ choices: ['a bundle or Membership', 'a course that is within that bundle or Membership'] }],
      cases: [
        { when: ['a bundle or Membership'], then: 'they only receive the bundle welcome email' },
        {
          when: ['a course that is within that bundle or Membership'],
          then: 'they only receive the course welcome email'
        }
      ]
    },
    excluded: 'A rule with a single condition: what the customer enrolls in, three cases the lesson already lists.'
  }),
  lesson('L173', 'rule', {
    visual: {
      kind: 'rule',
      conditions: [
        { choices: ['New Course Builder', 'Classic Course Builder'] },
        { choices: ['posts made on that lesson', 'posts made directly in the community space'] }
      ],
      cases: [
        { when: [null, 'posts made on that lesson'], then: 'become posts in the linked community space' },
        { when: [null, 'posts made directly in the community space'], then: 'do not appear under a lesson' },
        { when: ['Classic Course Builder', null], then: 'discussions are standalone to the lesson' }
      ]
    },
    excluded:
      'Two conditions, but no sentence states an outcome for both: what happens to posts is said only for the New Course Builder, in sentences that do not name it, so the cases clash under the Classic Course Builder.'
  }),
  lesson('L178', 'rule', {
    excluded:
      "No formula is stated: the percentages of Jeff's example follow from completed lessons over all lessons, which the lesson never writes; as cases it is a single condition (recalculated or not)."
  }),
  lesson('L020', 'parts', { visual: L020 }),
  lesson('L091', 'parts', { visual: L091 }),
  lesson('L093', 'parts', { visual: L093 }),
  lesson('L115', 'parts', { visual: L115 }),
  lesson('L135', 'parts', { visual: L135 })
];

const replace = <T>(value: T, change: (copy: T) => void): T => {
  const copy = structuredClone(value);
  change(copy);
  return copy;
};
const formula = (visual: TVisual) => visual as Extract<TVisual, { kind: 'formula' }>;
const rule = (visual: TVisual) => visual as Extract<TVisual, { kind: 'rule' }>;
const parts = (visual: TVisual) => visual as Extract<TVisual, { kind: 'parts' }>;

/** Errors planted in passing visuals, each with words its problems must contain. */
export const PLANTED_VISUAL_ERRORS: Array<{
  lesson: TVisualLessonId;
  error: string;
  visual: unknown;
  problem: string;
}> = [
  {
    lesson: 'L114',
    error: 'a changed number: 3 € a square metre instead of 2 €',
    visual: replace(L114, (copy) => (formula(copy).terms[1].expr = '3 * max(0, surface - 10)')),
    problem: 'the number 3 is not in the sentence it cites'
  },
  {
    lesson: 'L010',
    error: 'a changed number: a penalty of 1.25 instead of 1.125',
    visual: replace(L010, (copy) => (formula(copy).terms[1].expr = '-(errores * 1.25)')),
    problem: 'the number 1.25 is not in the sentence it cites'
  },
  {
    lesson: 'L002',
    error: 'a changed number in the worked example: 62 correct answers instead of 60',
    visual: replace(L002, (copy) => (formula(copy).example!.inputs.correctas = 62)),
    problem: 'the number 62 is not in its quote'
  },
  {
    lesson: 'L114',
    error: 'a worked example the formula does not reproduce: the 10 m² threshold left out',
    visual: replace(L114, (copy) => (formula(copy).terms[1].expr = '2 * surface')),
    problem: 'the formula does not reproduce the worked example'
  },
  {
    lesson: 'L002',
    error: 'a worked example the formula does not reproduce: correct and incorrect answers swapped',
    visual: replace(
      L002,
      (copy) => (formula(copy).example!.inputs = { actitudinal: 160, correctas: 18, incorrectas: 60 })
    ),
    problem: 'the formula does not reproduce the worked example'
  },
  {
    lesson: 'L114',
    error: 'goals written into the data instead of made by code',
    visual: { ...L114, goals: [{ total: 70 }] },
    problem: 'goals'
  },
  {
    lesson: 'L163',
    error: 'swapped outcomes: the two future-date cases',
    visual: replace(L163, (copy) => {
      const cases = rule(copy).cases;
      [cases[2].then, cases[3].then] = [cases[3].then, cases[2].then];
    }),
    problem: 'case 3: its choices and its outcome are not together'
  },
  {
    lesson: 'L154',
    error: 'swapped outcomes: later chapters and the same chapter',
    visual: replace(L154, (copy) => {
      const cases = rule(copy).cases;
      [cases[0].then, cases[1].then] = [cases[1].then, cases[0].then];
    }),
    problem: 'case 1: its choices and its outcome are not together'
  },
  {
    lesson: 'L163',
    error: 'a choice that is not in the lesson',
    visual: replace(L163, (copy) => {
      rule(copy).conditions[0].choices[1] = 'An expiry date today selected';
      rule(copy).cases[1].when[0] = 'An expiry date today selected';
    }),
    problem: 'the choice "An expiry date today selected" is not word for word in the lesson'
  },
  {
    lesson: 'L020',
    error: 'a role moved to another part: Workers given the login of Project Workers',
    visual: replace(L020, (copy) => (parts(copy).parts[2].role = 'have a limited Raken login')),
    problem: 'the role of "Workers" is the role of "Project Workers"'
  },
  {
    lesson: 'L093',
    error: 'roles moved between parts: the separator and the first column swapped',
    visual: replace(L093, (copy) => {
      const all = parts(copy).parts;
      [all[1].role, all[4].role] = [all[4].role, all[1].role];
    }),
    problem: '"separator" and its role are not together'
  },
  {
    lesson: 'L020',
    error: 'a name that appears only inside a longer name: "Member" for "Project Member"',
    visual: replace(L020, (copy) => (parts(copy).parts[0].parts![2].name = 'Member')),
    problem: 'the part "Member" appears in the lesson only inside a longer name ("Project Member")'
  },
  {
    lesson: 'L020',
    error: 'a part nested under the wrong parent: Project Workers under Team members',
    visual: replace(L020, (copy) => {
      const all = parts(copy).parts;
      all[0].parts!.push(all[1]);
      all.splice(1, 1);
    }),
    problem: '"Project Workers" never appears with its parent "Team members"'
  }
];
