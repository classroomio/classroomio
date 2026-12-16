<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { SourceList, type SourceListItem } from '@cio/ui/custom/source-list';

  import { FIELDS } from './fields';

  const LABELS = {
    matchTypes: { identical: 'Identical', minor: 'Minor changes', paraphrase: 'Paraphrased' },
    locked: 'You cannot open this source',
    exclude: 'Leave out of the score',
    include: 'Count in the score',
    excluded: 'Left out',
    empty: 'No matching sources',
    words: (count: number) => `${count} words`
  };

  const SOURCES: SourceListItem[] = [
    {
      key: 'a',
      tone: 0,
      title: 'Student in this course',
      subtitle: 'Reflection essay',
      percent: 41,
      matchedWords: 82,
      matchType: 'identical'
    },
    {
      key: 'b',
      tone: 1,
      title: 'Earlier run of this course',
      subtitle: 'Reflection essay',
      percent: 18,
      matchedWords: 36,
      matchType: 'minor'
    },
    {
      key: 'c',
      tone: 2,
      title: 'Web page',
      subtitle: 'example.org',
      percent: 6,
      matchedWords: 12,
      matchType: 'paraphrase',
      locked: true
    }
  ];

  const { Story } = defineMeta({
    title: 'Molecules/SourceList',
    component: SourceList,
    parameters: {
      layout: 'padded',
      controls: {
        include: FIELDS
      }
    },
    args: { sources: SOURCES, activeKey: 'a', labels: LABELS },
    tags: ['autodocs']
  });

  let sources = $state(SOURCES);
  let activeKey = $state<string | null>('a');

  function toggleExclude(source: SourceListItem) {
    sources = sources.map((item) => (item.key === source.key ? { ...item, excluded: !item.excluded } : item));
  }
</script>

<Story name="Default" />

<Story name="Interactive">
  {#snippet template()}
    <SourceList
      class="max-w-sm"
      {sources}
      {activeKey}
      labels={LABELS}
      onSelect={(source) => (activeKey = source.key)}
      onToggleExclude={toggleExclude}
    />
  {/snippet}
</Story>

<Story name="Empty">
  {#snippet template()}
    <SourceList class="max-w-sm" sources={[]} labels={LABELS} />
  {/snippet}
</Story>
