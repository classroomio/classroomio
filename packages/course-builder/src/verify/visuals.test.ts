import { describe, expect, it } from 'vitest';

import { PLANTED_VISUAL_ERRORS, VISUAL_LESSONS } from './visual-lessons';
import {
  checkVisual,
  compileExpression,
  decimalsOf,
  formulaFormat,
  formulaGoals,
  numbersIn,
  numberStyle,
  runProgram,
  sameTotal,
  type TFormulaVisual,
  type TVisual
} from './visuals';

const lessonOf = (id: string) => VISUAL_LESSONS.find((entry) => entry.id === id)!;

describe('checkVisual on the test set', () => {
  it('passes every visual written from a lesson, and leaves out each other lesson with its reason', () => {
    const passing = VISUAL_LESSONS.filter((entry) => !entry.excluded);

    expect(VISUAL_LESSONS).toHaveLength(20);
    expect(passing.map((entry) => `${entry.id} ${entry.visual?.kind}`)).toEqual([
      'L002 formula',
      'L010 formula',
      'L114 formula',
      'L154 rule',
      'L163 rule',
      'L020 parts',
      'L091 parts',
      'L093 parts',
      'L115 parts',
      'L135 parts'
    ]);
    for (const entry of passing) expect([entry.id, checkVisual(entry.visual, entry)]).toEqual([entry.id, []]);
  });

  it('rejects the visual written for an excluded lesson for the reason recorded', () => {
    const excluded = VISUAL_LESSONS.filter((entry) => entry.excluded);

    expect(excluded.map((entry) => entry.id)).toEqual([
      'L009',
      'L030',
      'L084',
      'L098',
      'L099',
      'L109',
      'L138',
      'L167',
      'L173',
      'L178'
    ]);
    expect(checkVisual(lessonOf('L084').visual, lessonOf('L084'))).toEqual([
      "a rule needs two or more conditions, each with its own choices; with one condition the lesson's own list already says it"
    ]);
    expect(checkVisual(lessonOf('L099').visual, lessonOf('L099'))).toContain(
      'there is no worked example from the lesson: a calculator is never built without one'
    );
    expect(checkVisual(lessonOf('L173').visual, lessonOf('L173'))).toContain(
      'cases 1 and 3 give different outcomes for the same situation (Classic Course Builder + posts made on that lesson)'
    );
  });

  it('rejects flat parts the lesson already lists or tabulates one entry each, and keeps them when nested or in sentences', () => {
    const visual: TVisual = {
      kind: 'parts',
      whole: 'Raken',
      parts: [
        { name: 'Daily reports', role: 'crews log their day' },
        { name: 'Time tracking', role: 'hours are captured on time cards' },
        { name: 'Safety', role: 'toolbox talks are delivered' },
        { name: 'Documents', role: 'files are shared from the web' }
      ]
    };
    const list =
      'Raken has four areas.\n\n- Daily reports: crews log their day.\n- Time tracking: hours are captured on time cards.\n- Safety: toolbox talks are delivered.\n- Documents: files are shared from the web.';
    const prose =
      'Raken has four areas. In Daily reports, crews log their day. In Time tracking, hours are captured on time cards. In Safety, toolbox talks are delivered. In Documents, files are shared from the web.';

    expect(checkVisual(visual, { text: list })).toContain(
      'the parts are already a list or table in the lesson, one entry each: a page would only repeat it'
    );
    expect(checkVisual(visual, { text: prose })).toEqual([]);
    expect(
      checkVisual(visual, {
        text: 'Raken has four areas.\n\n| Area | What happens |\n|---|---|\n| Daily reports | crews log their day |\n| Time tracking | hours are captured on time cards |\n| Safety | toolbox talks are delivered |\n| Documents | files are shared from the web |'
      })
    ).toContain('the parts are already a list or table in the lesson, one entry each: a page would only repeat it');
    expect(checkVisual(lessonOf('L020').visual, lessonOf('L020'))).toEqual([]);
  });

  it('rejects a rule with a choice no case names, which the page would call silent', () => {
    const L163 = lessonOf('L163').visual as Extract<TVisual, { kind: 'rule' }>;
    const unused = { ...L163, cases: L163.cases.filter((entry) => !entry.when.includes(L163.cases[0].when[0])) };

    expect(checkVisual(unused, lessonOf('L163'))).toContain(
      `the choice "${L163.cases[0].when[0]}" is named by no case, so the page would say the lesson is silent where it may not be`
    );
  });

  it('keeps a rule whose outcomes come before their choices, and a number outcome inside other numbers', () => {
    const lesson = {
      locale: 'es',
      text: [
        '- Preguntas 1 a 10 (actitudinales): hasta 20 puntos cada una, sin puntaje negativo.',
        '- Preguntas 11 a 100 (habilidades y conocimientos): +20 por respuesta correcta, −1.125 por incorrecta y 0 en blanco.'
      ].join('\n')
    };
    const rule = {
      kind: 'rule',
      conditions: [
        { choices: ['Preguntas 1 a 10', 'Preguntas 11 a 100'] },
        { choices: ['correcta', 'incorrecta', 'en blanco'] }
      ],
      cases: [
        { when: ['Preguntas 1 a 10', null], then: 'hasta 20 puntos cada una, sin puntaje negativo' },
        { when: ['Preguntas 11 a 100', 'correcta'], then: '+20' },
        { when: ['Preguntas 11 a 100', 'incorrecta'], then: '−1.125' },
        { when: ['Preguntas 11 a 100', 'en blanco'], then: '0' }
      ]
    };

    expect(checkVisual(rule, lesson)).toEqual([]);
    expect(
      checkVisual(
        { ...rule, cases: rule.cases.map((entry, index) => (index === 2 ? { ...entry, then: '+20' } : entry)) },
        lesson
      )
    ).toContain('case 3: in its sentence the outcome sits nearer to "correcta" than to "incorrecta"');
  });

  it.each(PLANTED_VISUAL_ERRORS.map((planted) => [planted.lesson, planted.error, planted] as const))(
    'rejects %s with %s',
    (_lesson, _error, planted) => {
      const problems = checkVisual(planted.visual, lessonOf(planted.lesson));

      expect(problems.some((problem) => problem.includes(planted.problem))).toBe(true);
    }
  );

  it('plants every kind of error the checks must catch', () => {
    const errors = PLANTED_VISUAL_ERRORS.map((planted) => planted.error).join('\n');

    for (const kind of [
      'a changed number',
      'swapped outcomes',
      'a role moved to another part',
      'a choice that is not in the lesson',
      'a name that appears only inside a longer name',
      'a worked example the formula does not reproduce'
    ])
      expect(errors).toContain(kind);
  });
});

describe("numbers written the lesson's way", () => {
  it('reads the decimal and group marks of a text, French or English', () => {
    const french = 'Le total est de 1 234,50 € et 2,5 m².';

    expect(numberStyle(french, 'fr')).toEqual({ decimal: ',', group: ' ' });
    expect(numberStyle('It costs 1,234.50 and 2.5 more.', 'en')).toEqual({ decimal: '.', group: ',' });
    expect(numbersIn(french, numberStyle(french, 'fr')).map((number) => number.value)).toEqual([1234.5, 2.5]);
  });

  it('counts a decimal followed by punctuation as evidence of its mark', () => {
    expect(numberStyle('The multiplier is 1.25, and the base is 4.', 'fr').decimal).toBe('.');
    expect(numberStyle('Le coefficient est 1,25. La base est 4.', 'en').decimal).toBe(',');
  });

  it('reads the sign written before a number, but not the dash of a span', () => {
    const style = numberStyle('', 'en');

    expect(numbersIn('A loss of −5, a gain of +3, x=-2 and pages 1-10.', style).map((number) => number.signed)).toEqual(
      [-5, 3, -2, 1, 10]
    );
  });

  it('counts the decimal places of a number written with an exponent', () => {
    expect([decimalsOf(3), decimalsOf(0.25), decimalsOf(1e-7), decimalsOf(1.5e-7)]).toEqual([0, 2, 7, 8]);
  });

  it('writes a formula with the marks, decimals and unit place of its lesson', () => {
    expect(formulaFormat(lessonOf('L002').visual as TFormulaVisual, lessonOf('L002'))).toEqual({
      decimal: '.',
      group: ',',
      decimals: 2,
      unitBefore: false
    });
    expect(formulaFormat(lessonOf('L114').visual as TFormulaVisual, lessonOf('L114'))).toEqual({
      decimal: ',',
      group: ' ',
      decimals: 2,
      unitBefore: false
    });
  });
});

describe('formula programs and goals', () => {
  it('never takes a total that is not finite for another total', () => {
    expect(sameTotal(Infinity, 3)).toBe(false);
    expect(sameTotal(-Infinity, -Infinity)).toBe(false);
    expect(sameTotal(NaN, 3)).toBe(false);
    expect(sameTotal(0.1 + 0.2, 0.3)).toBe(true);
  });

  it('rejects a worked example whose result has the other sign from the lesson', () => {
    const negated = structuredClone(lessonOf('L010').visual as TFormulaVisual);
    negated.terms[0].expr = '-(aciertos * 20)';
    negated.terms[1].expr = 'errores * 1.125';
    negated.example!.result = -1488.75;

    expect(checkVisual(negated, lessonOf('L010'))).toContain(
      'the worked example: the result -1488.75 is not in its quote'
    );
  });

  it('makes a second goal from the same input when a calculator has only one', () => {
    const single: TFormulaVisual = {
      kind: 'formula',
      result: { label: 'price' },
      inputs: [{ id: 'quantity', label: 'quantity' }],
      terms: [{ label: 'price', expr: '2 * quantity', quote: 'Each item costs 2.' }],
      example: { inputs: { quantity: 10 }, result: 20, quote: 'A quantity of 10 costs 20.' }
    };

    expect(formulaGoals(single, 0)).toEqual([
      { inputs: { quantity: 15 }, changed: ['quantity'], total: 30 },
      { inputs: { quantity: 5 }, changed: ['quantity'], total: 10 }
    ]);
  });

  it('holds an expression to the calculation its sentence writes, not only to its numbers', () => {
    const formula: TFormulaVisual = {
      kind: 'formula',
      result: { label: 'price' },
      inputs: [{ id: 'quantity', label: 'quantity' }],
      terms: [{ label: 'price', expr: '2 * quantity', quote: 'The price is 2 × Quantity.' }],
      example: { inputs: { quantity: 2 }, result: 4, quote: 'A quantity of 2 costs 4.' }
    };
    const text =
      'The price is 2 × Quantity.\n\nA quantity of 2 costs 4.\n\nA quantity of 3 costs 6.\n\nA quantity of 4 costs 8.';

    expect(checkVisual(formula, { text })).toEqual([]);
    expect(checkVisual({ ...formula, terms: [{ ...formula.terms[0], expr: '2 + quantity' }] }, { text })).toEqual([
      'the term "price": its expression uses + where the sentence it cites writes only *'
    ]);
  });

  it('compiles an expression to a program that runs, and refuses anything else', () => {
    const { program, inputs } = compileExpression('max(0, 18 - t) * 2');

    expect(inputs).toEqual(['t']);
    expect(runProgram(program, { t: 10 })).toBe(16);
    expect(runProgram(program, { t: 30 })).toBe(0);
    expect(() => compileExpression('alert(1)')).toThrow();
    expect(() => compileExpression('a +')).toThrow();
  });

  it('reports a name that is a built-in property, as an input or in an expression, and never throws', () => {
    const formula = lessonOf('L114').visual as TFormulaVisual;
    const { program } = compileExpression('constructor + __proto__ + 2');

    expect(runProgram(program, {})).toBe(2);
    for (const name of ['constructor', '__proto__', 'toString']) {
      const inExpression = { ...formula, terms: [{ ...formula.terms[0], expr: name }, ...formula.terms.slice(1)] };
      const asInput = { ...formula, inputs: [{ ...formula.inputs[0], id: name }, ...formula.inputs.slice(1)] };

      expect(checkVisual(inExpression, lessonOf('L114'))).toContain(
        `the term "${formula.terms[0].label}": it uses the unknown input ${name}`
      );
      expect(checkVisual(asInput, lessonOf('L114')).length).toBeGreaterThan(0);
    }
  });

  it('makes two or three goals from the worked example by changing one or two inputs within their limits', () => {
    expect(formulaGoals(lessonOf('L002').visual as TFormulaVisual, 2)).toEqual([
      { inputs: { actitudinal: 210, correctas: 60, incorrectas: 18 }, changed: ['actitudinal'], total: 1389.75 },
      { inputs: { actitudinal: 160, correctas: 65, incorrectas: 18 }, changed: ['correctas'], total: 1439.75 },
      { inputs: { actitudinal: 160, correctas: 60, incorrectas: 28 }, changed: ['incorrectas'], total: 1328.5 }
    ]);
    expect(formulaGoals(lessonOf('L010').visual as TFormulaVisual, 2)).toEqual([
      { inputs: { aciertos: 80, errores: 10 }, changed: ['aciertos'], total: 1588.75 },
      { inputs: { aciertos: 75, errores: 20 }, changed: ['errores'], total: 1477.5 },
      { inputs: { aciertos: 80, errores: 20 }, changed: ['aciertos', 'errores'], total: 1577.5 }
    ]);
  });
});

describe("a part's role naming another part", () => {
  const tabs = [
    '## Explore by goal',
    '',
    "The library's content is organized into four areas: Learn, Build, Optimize, and Grow.",
    '',
    '[tabs]',
    "- Learn: Start with the Foundations. Get familiar with Tape, explore what's possible, and build a strong foundation with our free resources. This area includes the Free Playbook (email opt-in), introductory tutorials, Foundations lessons, and practical tips and best practices.",
    '- Build: Create practical workflows, systems, and automations in Tape. This area includes workflow design, database structure, automations, and templates and more.',
    '- Optimize: Improve existing systems, reduce manual work, and get more value from Tape. This area includes advanced automations, dashboards and reporting, process improvement, and integrations and more.',
    '- Grow: Expand Tape across your business and develop the expertise to lead and scale. This area includes team enablement, advanced strategies, Internal Champion training, and certifications.'
  ].join('\n');
  const navigation = [
    '## The left side navigation',
    '',
    '- Dashboard: your home screen, with a live summary of project activity across your account, including recent daily reports, time card status and items that need your attention.',
    '- Messages: send and receive messages with your team directly within Raken, from both web and mobile.',
    "- Schedule: view and manage your team's schedule across projects.",
    '- Time: your central hub for all time tracking activity.'
  ].join('\n');
  const menu: TVisual = {
    kind: 'parts',
    whole: 'left side navigation',
    parts: [
      {
        name: 'Dashboard',
        role: 'your home screen, with a live summary of project activity across your account, including recent daily reports, time card status and items that need your attention.'
      },
      {
        name: 'Messages',
        role: 'send and receive messages with your team directly within Raken, from both web and mobile.'
      },
      { name: 'Schedule', role: "view and manage your team's schedule across projects." },
      { name: 'Time', role: 'your central hub for all time tracking activity.' }
    ]
  };

  it('keeps a role that names another part inside it, as a tab or a list item', () => {
    const areas: TVisual = {
      kind: 'parts',
      whole: "The library's content",
      parts: [
        {
          name: 'Learn',
          role: "Start with the Foundations. Get familiar with Tape, explore what's possible, and build a strong foundation with our free resources."
        },
        { name: 'Build', role: 'Create practical workflows, systems, and automations in Tape.' },
        { name: 'Optimize', role: 'Improve existing systems, reduce manual work, and get more value from Tape.' },
        { name: 'Grow', role: 'Expand Tape across your business and develop the expertise to lead and scale.' }
      ]
    };

    expect(checkVisual(areas, { text: tabs, locale: 'en' })).toEqual([
      'the parts are already a list or table in the lesson, one entry each: a page would only repeat it'
    ]);
    expect(checkVisual(menu, { text: navigation, locale: 'en' })).toEqual([
      'the parts are already a list or table in the lesson, one entry each: a page would only repeat it'
    ]);
  });

  it("still rejects a role swapped into another part's list item, and one another part stands nearer to", () => {
    const swapped = structuredClone(menu) as Extract<TVisual, { kind: 'parts' }>;
    [swapped.parts[1].role, swapped.parts[2].role] = [swapped.parts[2].role, swapped.parts[1].role];
    const nearer = structuredClone(menu) as Extract<TVisual, { kind: 'parts' }>;
    nearer.parts[0].role = 'you track hours';

    expect(checkVisual(swapped, { text: navigation, locale: 'en' })).toEqual([
      '"Messages" and its role are not together in one sentence or list item of the lesson',
      '"Schedule" and its role are not together in one sentence or list item of the lesson'
    ]);
    expect(
      checkVisual(nearer, {
        text: `${navigation}\n\nOn the Dashboard you see reports, and in Time you track hours.`,
        locale: 'en'
      })
    ).toEqual(['the role of "Dashboard" belongs to "Time" in its sentence']);
  });
});
