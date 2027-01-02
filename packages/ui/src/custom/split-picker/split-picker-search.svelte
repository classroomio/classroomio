<script lang="ts">
  import SearchIcon from '@lucide/svelte/icons/search';
  import { Input } from '../../base/input';

  interface Props {
    value?: string;
    placeholder: string;
  }

  let { value = $bindable(''), placeholder }: Props = $props();
</script>

<div class="ui:flex ui:items-center ui:gap-2 ui:rounded-md ui:border ui:border-input ui:bg-background ui:px-2">
  <SearchIcon class="ui:text-muted-foreground ui:size-4 ui:shrink-0" aria-hidden="true" />
  <Input
    type="search"
    class="ui:h-8 ui:border-0 ui:bg-transparent ui:px-0 ui:shadow-none ui:focus-visible:ring-0"
    {placeholder}
    aria-label={placeholder}
    autocomplete="off"
    bind:value
  />
</div>
