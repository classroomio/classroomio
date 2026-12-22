<script lang="ts">
  import * as Select from '@cio/ui/base/select';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../../api';
  import { KB_SOURCE_NEW_SPACE, kbSourceProviderName } from '../../utils/kb-source-utils';
  import type { KbSourceProvider } from '../../utils/types';

  interface Props {
    value: string;
    provider: KbSourceProvider;
    disabled?: boolean;
    class?: string;
  }

  let { value = $bindable(), provider, disabled = false, class: className = '' }: Props = $props();

  const newSpaceLabel = $derived($t('kb.sources.add.new_space', { provider: kbSourceProviderName(provider) }));
  const selectedSpace = $derived(kbApi.spaces.find((space) => space.id === value));

  let requestedSpaces = false;

  $effect(() => {
    if (requestedSpaces || kbApi.spaces.length > 0) return;

    requestedSpaces = true;
    kbApi.listSpaces();
  });

  function spaceLabel(space: { name: string; icon: string | null }) {
    return space.icon ? `${space.icon} ${space.name}` : space.name;
  }
</script>

<Select.Root type="single" bind:value {disabled}>
  <Select.Trigger class="h-8 text-[13px] {className}">
    <span class="truncate">{selectedSpace ? spaceLabel(selectedSpace) : newSpaceLabel}</span>
  </Select.Trigger>
  <Select.Content>
    <Select.Item value={KB_SOURCE_NEW_SPACE}>{newSpaceLabel}</Select.Item>
    {#each kbApi.spaces as space (space.id)}
      <Select.Item value={space.id}>{spaceLabel(space)}</Select.Item>
    {/each}
  </Select.Content>
</Select.Root>
