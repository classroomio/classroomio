<script lang="ts">
  import PlusIcon from '@lucide/svelte/icons/plus';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import { removeListItem, replaceListItem } from './navigation-utils';

  interface Props {
    label: string;
    addText: string;
    urls: string[];
    path: string;
    max: number;
    onchange: (urls: string[]) => void;
  }

  let { label, addText, urls, path, max, onchange }: Props = $props();

  const errorFor = getChromeIssuesContext();
</script>

<div class="flex flex-col gap-2">
  <div class="flex items-center justify-between gap-2">
    <Field.Label>{label}</Field.Label>
    <span class="ui:text-muted-foreground text-xs">{urls.length}/{max}</span>
  </div>

  {#each urls as url, index (index)}
    {@const errorMessage = errorFor(`${path}.${index}`)}
    <Field.Field data-invalid={errorMessage !== ''}>
      <div class="flex items-center gap-2">
        <Input
          class="min-w-0 flex-1"
          value={url}
          placeholder="https://"
          aria-label={label}
          aria-invalid={errorMessage !== ''}
          maxlength={2048}
          oninput={(event) => onchange(replaceListItem(urls, index, event.currentTarget.value))}
        />
        <Button
          variant="secondary"
          size="icon-sm"
          aria-label={$t('site.navigation.remove')}
          onclick={() => onchange(removeListItem(urls, index))}
        >
          <Trash2Icon />
        </Button>
      </div>
      {#if errorMessage}
        <Field.Error>{errorMessage}</Field.Error>
      {/if}
    </Field.Field>
  {/each}

  <Button variant="outline" size="sm" disabled={urls.length >= max} onclick={() => onchange([...urls, ''])}>
    <PlusIcon />
    {addText}
  </Button>
</div>
