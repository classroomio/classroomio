<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { MatchHighlighter } from '@cio/ui/custom/match-highlighter';

  import { FIELDS } from './fields';

  const TEXT =
    'Privacy rules matter because trust is the quiet foundation of every clinical conversation. ' +
    'A patient who fears that a diagnosis will leak starts to hold back details. ' +
    'As one guide puts it, "access is limited to the people treating a patient" (Health Records Guide, 2024).';

  const HIGHLIGHTS = [
    { id: 'a-0', group: 'a', start: 0, end: 89, tone: 0 },
    { id: 'b-0', group: 'b', start: 90, end: 166, tone: 1 },
    { id: 'c-0', group: 'c', start: 186, end: 227, tone: 2, muted: true }
  ];

  const { Story } = defineMeta({
    title: 'Molecules/MatchHighlighter',
    component: MatchHighlighter,
    parameters: {
      layout: 'padded',
      controls: {
        include: FIELDS
      }
    },
    args: { text: TEXT, highlights: HIGHLIGHTS, idPrefix: 'story', label: 'Submitted text' },
    tags: ['autodocs']
  });

  let activeGroup = $state<string | null>('a');
</script>

<Story name="Default" />

<Story name="Pasted passages">
  {#snippet template()}
    <MatchHighlighter
      class="max-w-xl"
      text={TEXT}
      highlights={HIGHLIGHTS}
      markers={[
        { start: 0, end: 89, variant: 'paste_match' },
        { start: 167, end: 227, variant: 'paste' }
      ]}
      idPrefix="story-pastes"
      label="Submitted text"
    />
  {/snippet}
</Story>

<Story name="Interactive">
  {#snippet template()}
    <MatchHighlighter
      class="max-w-xl"
      text={TEXT}
      highlights={HIGHLIGHTS}
      markers={[{ start: 23, end: 28, variant: 'flag' }]}
      {activeGroup}
      idPrefix="story-interactive"
      label="Submitted text"
      onSelect={(highlight) => (activeGroup = highlight.group)}
    />
  {/snippet}
</Story>
