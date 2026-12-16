<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { WritingTimeline } from '@cio/ui/custom/writing-timeline';

  import { FIELDS } from './fields';

  const MINUTE = 60_000;

  const TYPED = Array.from({ length: 40 }, (_, index) => ({ atMs: index * MINUTE, chars: index * 45 }));

  const WITH_PASTES = [
    { atMs: 0, chars: 0 },
    { atMs: 4 * MINUTE, chars: 220 },
    { atMs: 9 * MINUTE, chars: 410 },
    { atMs: 9 * MINUTE + 1_000, chars: 1_150 },
    { atMs: 18 * MINUTE, chars: 1_320 },
    { atMs: 33 * MINUTE, chars: 1_380 },
    { atMs: 33 * MINUTE + 1_000, chars: 2_620 },
    { atMs: 37 * MINUTE, chars: 2_540 }
  ];

  const PASTES = [
    { atMs: 9 * MINUTE, chars: 740 },
    { atMs: 33 * MINUTE, chars: 1_240, overlapsMatch: true }
  ];

  const { Story } = defineMeta({
    title: 'Molecules/WritingTimeline',
    component: WritingTimeline,
    parameters: {
      layout: 'padded',
      controls: {
        include: FIELDS
      }
    },
    args: {
      points: WITH_PASTES,
      pastes: PASTES,
      durationMs: 37 * MINUTE,
      label: 'Answer length over time, with pastes marked',
      maxLabel: '2,620 characters',
      startLabel: 'First edit',
      endLabel: 'Submitted after 37 minutes'
    },
    argTypes: {
      pasteLabel: { control: false }
    },
    tags: ['autodocs']
  });
</script>

<Story name="Default">
  {#snippet template(args)}
    <div class="max-w-2xl">
      <WritingTimeline {...args} pasteLabel={(paste) => `Paste of ${paste.chars} characters`} />
    </div>
  {/snippet}
</Story>

<Story name="Typed only">
  {#snippet template()}
    <div class="max-w-2xl">
      <WritingTimeline
        points={TYPED}
        label="Answer length over time"
        maxLabel="1,755 characters"
        startLabel="First edit"
        endLabel="Submitted after 39 minutes"
      />
    </div>
  {/snippet}
</Story>

<Story name="Without labels">
  {#snippet template()}
    <div class="max-w-2xl">
      <WritingTimeline points={WITH_PASTES} pastes={PASTES} label="Answer length over time" />
    </div>
  {/snippet}
</Story>

<Story name="Empty">
  {#snippet template()}
    <div class="max-w-2xl">
      <WritingTimeline points={[]} label="Answer length over time" />
    </div>
  {/snippet}
</Story>
