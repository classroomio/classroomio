<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import * as Block from '@cio/ui/custom/block';

  const { Story } = defineMeta({
    title: 'Blocks/LessonPage',
    parameters: { layout: 'fullscreen' }
  });

  const NOTE_HTML =
    '<h2>Customer retention</h2><p>Keeping customers is cheaper than winning new ones. This lesson walks through why, how to measure it, and how to put it to work.</p>';

  const TABS_LABELS = {
    tabList: 'Tabs',
    position: 'Tabs position',
    alignments: { left: 'Align tabs left', center: 'Align tabs center', right: 'Align tabs right' },
    tabName: 'Tab name',
    untitledTab: 'Untitled tab',
    notePlaceholder: 'Write a note for this tab…',
    addTab: 'Add tab',
    removeTab: 'Remove tab'
  };

  const TABS = [
    { id: 'overview', name: 'Overview', note: 'A quick overview of what this section covers.' },
    { id: 'setup', name: 'Setup', note: 'What learners need in place before they start.' },
    { id: 'advanced', name: 'Advanced', note: 'Go deeper once the basics are comfortable.' }
  ];

  const CHART_LABELS = {
    title: 'Chart title',
    titlePlaceholder: 'Chart title',
    chartType: 'Chart type',
    types: { bar: 'Bar chart', line: 'Line chart', pie: 'Pie chart', donut: 'Donut chart' },
    pointCount: (count: number) => `${count} ${count === 1 ? 'data point' : 'data points'}`,
    highest: 'Highest',
    total: 'Total',
    editData: 'Edit data',
    liveHint: 'Changes update the chart live.',
    labelColumn: 'Label',
    valueColumn: 'Value',
    labelPlaceholder: 'Label',
    addPoint: 'Add data point',
    removePoint: 'Remove data point'
  };

  const POINTS = [
    { id: 'q1', label: 'Q1', value: 30 },
    { id: 'q2', label: 'Q2', value: 55 },
    { id: 'q3', label: 'Q3', value: 40 },
    { id: 'q4', label: 'Q4', value: 70 }
  ];

  const CARD_LABELS = {
    editHint: '',
    flipHint: 'Click the card to flip',
    question: 'Question',
    answer: 'Answer',
    questionPlaceholder: 'Type the question',
    answerPlaceholder: 'Type the answer',
    flip: 'Flip card',
    showQuestion: 'Flashcard showing the answer. Press Space to see the question.',
    showAnswer: 'Flashcard showing the question. Press Space to see the answer.',
    previous: 'Previous card',
    next: 'Next card',
    progress: 'Deck progress',
    cards: 'Cards',
    addCard: 'Add card',
    removeCard: 'Remove card'
  };

  const CARDS = [
    {
      id: 'a',
      question: 'What is customer retention?',
      answer: 'The ability of a business to keep its customers over time.'
    },
    {
      id: 'b',
      question: 'Why does it matter?',
      answer: "It's typically 5–7× cheaper to keep a customer than to win a new one."
    },
    {
      id: 'c',
      question: 'How do you measure it?',
      answer: 'Compare customers at the start of a period to those remaining at the end.'
    }
  ];

  const MC_LABELS = {
    editHint: '',
    learnerHint: 'Choose one answer.',
    questionPlaceholder: 'Type your question',
    optionPlaceholder: 'Type an answer',
    markCorrect: 'Mark as correct answer',
    correctBadge: 'Correct answer',
    addOption: 'Add option',
    removeOption: 'Remove option',
    addMedia: 'Add media',
    imageOption: 'Image',
    removeImage: 'Remove image',
    check: 'Check answer',
    tryAgain: 'Try again',
    correctFeedback: 'Correct — well done!',
    wrongFeedback: 'Not quite. The correct answer is highlighted.',
    explanationLabel: 'Why:',
    explanationPlaceholder: 'Say why the correct answer is right (optional)'
  };

  const OPTIONS = [
    { id: 'rome', text: 'Rome' },
    { id: 'athens', text: 'Athens' },
    { id: 'lisbon', text: 'Lisbon' }
  ];

  const PROCESS_LABELS = {
    stepper: 'Steps',
    goToStep: (step: number) => `Go to step ${step}`,
    untitledStep: 'Untitled step',
    headingPlaceholder: 'Step heading',
    bodyPlaceholder: 'Describe this step',
    addMedia: 'Add media',
    imageOption: 'Image',
    removeImage: 'Remove image',
    deleteStep: 'Delete this step',
    addStep: 'Add step',
    back: 'Back',
    next: 'Next',
    startOver: 'Start over',
    progress: 'Process progress'
  };

  const STEPS = [
    {
      id: 'intro',
      heading: 'Introduction',
      body: 'Artificial intelligence has become one of the most transformative fields in technology.'
    },
    { id: 'how', heading: 'How it works', body: 'Describe what happens in this step of the process.' },
    { id: 'use', heading: 'Putting it to use', body: 'Show how learners apply what they have just seen.' }
  ];
</script>

{#snippet tabContent(tabId: string)}
  <div class="rounded-lg border border-dashed p-6 text-center text-sm text-gray-500">
    The image or video of “{tabId}”
  </div>
{/snippet}

<Story name="AllBlocks">
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
    <h1 class="text-2xl font-semibold">Retention basics</h1>

    <Block.Shell blockId="note" label="Note">
      <Block.Note editable={false} contentHtml={NOTE_HTML} empty={false} emptyLabel="Empty" />
    </Block.Shell>

    <Block.Shell blockId="tabs" label="Tabs">
      <Block.Tabs tabs={TABS} align="left" labels={TABS_LABELS} content={tabContent} />
    </Block.Shell>

    <Block.Shell blockId="chart" label="Chart">
      <Block.Chart title="Quarterly revenue" type="bar" points={POINTS} labels={CHART_LABELS} />
    </Block.Shell>

    <Block.Shell blockId="flashcards" label="Flashcards">
      <Block.Flashcards cards={CARDS} labels={CARD_LABELS} />
    </Block.Shell>

    <Block.Shell blockId="quiz" label="Multiple choice">
      <Block.MultipleChoice
        question="What is the capital city of Italy?"
        options={OPTIONS}
        correctOptionId="rome"
        labels={MC_LABELS}
      />
    </Block.Shell>

    <Block.Shell blockId="process" label="Process">
      <Block.Process steps={STEPS} labels={PROCESS_LABELS} />
    </Block.Shell>

    <Block.Shell blockId="note-end" label="Note">
      <Block.Note editable={false} contentHtml={NOTE_HTML} empty={false} emptyLabel="Empty" />
    </Block.Shell>
  </div>
</Story>
