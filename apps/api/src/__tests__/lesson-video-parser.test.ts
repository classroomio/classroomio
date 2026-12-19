import { describe, expect, it } from 'vitest';
import {
  LessonVideoLineBuilder,
  LessonVideoStreamParser,
  type LessonVideoSceneMeta,
  type LessonVideoStep
} from '@cio/ai-assistant';

const document = JSON.stringify({
  title: 'Photosynthesis',
  scenes: [
    {
      layout: 'title',
      heading: 'How leaves eat',
      kind: null,
      n: null,
      steps: [
        {
          say: 'Plants make their own food from sunlight and water every day.',
          actions: [{ op: 'write', id: 'a1', text: 'Photosynthesis', role: 'heading', at: 'sunlight' }]
        },
        {
          say: 'Chlorophyll inside the leaf catches light energy.',
          actions: [{ op: 'sketch', id: 'a2', icon: 'leaf', label: null, at: 'Chlorophyll' }]
        }
      ]
    },
    {
      layout: 'formula',
      heading: 'The reaction',
      kind: null,
      n: null,
      steps: [
        {
          say: 'Six carbon dioxide and six water become sugar and oxygen.',
          actions: [
            { op: 'write', id: 'b1', text: '6CO_2 + 6H_2O -> C_6H_12O_6 + 6O_2', role: 'formula', at: null },
            { op: 'arrow', from: 'b1', to: 'b2', label: null, at: null },
            { op: 'mark', target: 'b1', shape: 'highlight', at: 'sugar' }
          ]
        }
      ]
    }
  ]
});

function parse(chunks: string[]) {
  const steps: Array<{ step: LessonVideoStep; scene: LessonVideoSceneMeta; ordinal: number }> = [];
  let title = '';

  const parser = new LessonVideoStreamParser({
    onTitle: (value) => {
      title = value;
    },
    onStep: (step, scene, ordinal) => steps.push({ step, scene, ordinal })
  });

  for (const chunk of chunks) parser.push(chunk);

  return { parser, steps, title };
}

describe('lesson video stream parser', () => {
  it('finds every closed step however the document is chunked', () => {
    const single = parse([document]);
    const fragmented = parse(document.split('').map((character) => character));

    expect(single.steps).toHaveLength(3);
    expect(fragmented.steps).toHaveLength(3);
    expect(fragmented.title).toBe('Photosynthesis');
    expect(fragmented.steps[0].scene).toMatchObject({ layout: 'title', heading: 'How leaves eat' });
    expect(fragmented.steps[2].scene).toMatchObject({ layout: 'formula', heading: 'The reaction' });
    expect(fragmented.steps.map((entry) => entry.ordinal)).toEqual([1, 1, 2]);
  });

  it('skips a step whose shape breaks the schema and keeps the rest', () => {
    const broken = document.replace('"icon":"leaf"', '"icon":"volcano"');
    const { steps } = parse([broken]);

    expect(steps).toHaveLength(2);
    expect(steps[0].step.say).toContain('Plants make their own food');
  });
});

describe('lesson video line builder', () => {
  const scene: LessonVideoSceneMeta = { layout: 'bullets', heading: null, kind: null, n: null, in: null, out: null };

  it('drops references to ids that were never written and keeps the rest', () => {
    const builder = new LessonVideoLineBuilder('Photosynthesis', 'en');

    builder.addStep(
      {
        say: 'The sugar is stored, and the oxygen leaves through the pores.',
        actions: [
          { op: 'write', id: 'a1', text: 'Sugar', role: 'body', at: null },
          { op: 'arrow', from: 'a1', to: 'missing', label: null, at: null },
          { op: 'mark', target: 'a1', shape: 'circle', at: null },
          { op: 'mark', target: 'gone', shape: 'underline', at: null }
        ]
      },
      scene,
      0
    );

    const lines = builder.finish();
    const writes = lines.filter((line) => line.t === 'write');
    const draws = lines.filter((line) => line.t === 'draw');

    expect(writes).toHaveLength(1);
    expect(draws).toHaveLength(1);
    expect(draws[0]).toMatchObject({ shape: 'circle', target: 'a1' });
  });

  it('anchors an op only to a word the narration actually says', () => {
    const builder = new LessonVideoLineBuilder('Photosynthesis', 'en');

    builder.addStep(
      {
        say: 'The plant releases oxygen into the air.',
        actions: [
          { op: 'write', id: 'a1', text: 'Oxygen', role: 'body', at: 'oxygen' },
          { op: 'write', id: 'a2', text: 'Air', role: 'body', at: 'atmosphere' }
        ]
      },
      scene,
      0
    );

    const writes = builder.finish().filter((line) => line.t === 'write');

    expect(writes[0]).toMatchObject({ at: 'oxygen' });
    expect(writes[1]).not.toHaveProperty('at');
  });

  it('opens a new scene only when the scene ordinal changes', () => {
    const builder = new LessonVideoLineBuilder('Photosynthesis', 'en');
    const step: LessonVideoStep = {
      say: 'One short line of narration about leaves.',
      actions: [{ op: 'write', id: 'a1', text: 'Leaf', role: 'body', at: null }]
    };

    builder.addStep(step, scene, 0);
    builder.addStep(step, scene, 0);
    builder.addStep(step, { ...scene, layout: 'flow' }, 1);

    const scenes = builder.finish().filter((line) => line.t === 'scene');

    expect(scenes).toHaveLength(2);
    expect(scenes[1]).toMatchObject({ id: 's2', layout: 'flow' });
  });
});
