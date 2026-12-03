import { describe, expect, it } from 'vitest';

import { courseHtml } from './preview.mjs';

const citation = { pageUrl: 'https://docs.example.com/meters', blockIds: ['b1'] };

function courseWith({ blocks = [], check = [] } = {}) {
  return {
    title: 'Meters',
    description: 'Reading meters',
    outcomes: [],
    sections: [{ title: 'Basics', lessons: [{ title: 'Add a meter', blocks }], check }],
    finalQuiz: [],
    practiceTasks: []
  };
}

describe('courseHtml', () => {
  it('escapes question text, options, steps and support ids', () => {
    const html = courseHtml(
      courseWith({
        check: [
          {
            type: 'ordering',
            bloom: 'apply',
            prompt: 'Order <b>these</b>',
            options: [{ label: 'Pick <meter>', correct: true }],
            orderedSteps: ['Enter <meter>'],
            supportBlockIds: ['<id>']
          }
        ]
      })
    );

    expect(html).toContain('Order &lt;b&gt;these&lt;/b&gt;');
    expect(html).toContain('Pick &lt;meter&gt;');
    expect(html).toContain('<li>Enter &lt;meter&gt;</li>');
    expect(html).toContain('supports: &lt;id&gt;');
  });

  it('escapes image alt text and refuses unsafe media and citation URLs', () => {
    const html = courseHtml(
      courseWith({
        blocks: [
          { type: 'image', url: 'javascript:alert(1)', alt: 'Choose "Add meter"', citation },
          { type: 'text', html: '<p>Hi</p>', citations: [{ pageUrl: 'javascript:alert(2)', blockIds: [] }] }
        ]
      })
    );

    expect(html).toContain('alt="Choose &quot;Add meter&quot;"');
    expect(html).not.toContain('javascript:');
  });

  it('reduces a javascript: link in generated text to its text and keeps http links', () => {
    const html = courseHtml(
      courseWith({
        blocks: [
          {
            type: 'text',
            html: '<p><a href="javascript:alert(1)">x</a> and <a href="https://docs.example.com">docs</a></p>',
            citations: [citation]
          }
        ]
      })
    );

    expect(html).not.toContain('javascript:');
    expect(html).toContain('<p>x and <a href="https://docs.example.com">docs</a></p>');
  });

  it('renders a catalogued block from its type and input, not as a video', () => {
    const html = courseHtml(
      courseWith({
        blocks: [{ type: 'block', blockType: 'steps', input: { items: ['Open <settings>'] }, citations: [citation] }]
      })
    );

    expect(html).toContain('<b>steps</b>');
    expect(html).toContain('Open &lt;settings&gt;');
    expect(html).not.toContain('undefined');
  });
});
