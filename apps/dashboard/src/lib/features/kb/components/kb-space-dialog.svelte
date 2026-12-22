<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import * as Field from '@cio/ui/base/field';
  import { Button } from '@cio/ui/base/button';
  import { Input } from '@cio/ui/base/input';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi } from '../api';
  import KbPageEmojiPicker from './kb-page-emoji-picker.svelte';
  import { KB_SPACE_VISIBILITY_OPTIONS, kbSpaceReaderHintKey, kbSpaceReaderLabelKey } from '../utils/kb-space-utils';
  import type { KbSpace, KbSpaceVisibility } from '../utils/types';

  interface Props {
    open?: boolean;
    space?: KbSpace | null;
    onSaved?: (space: KbSpace) => void;
  }

  let { open = $bindable(false), space = null, onSaved }: Props = $props();

  const DEFAULT_SPACE_ICON = '📁';

  let name = $state('');
  let icon = $state<string | null>(DEFAULT_SPACE_ICON);
  let visibility = $state<KbSpaceVisibility>('team');
  let isSaving = $state(false);

  const isEditing = $derived(Boolean(space));
  const canSave = $derived(name.trim().length > 0 && !isSaving);

  $effect(() => {
    if (!open) return;

    name = space?.name ?? '';
    icon = space ? space.icon : DEFAULT_SPACE_ICON;
    visibility = space?.visibility ?? 'team';
  });

  async function handleSave(event: SubmitEvent) {
    event.preventDefault();
    if (!canSave) return;

    isSaving = true;
    const fields = { name: name.trim(), icon, visibility };
    const saved = space ? await kbApi.updateSpace(space.id, fields) : await kbApi.createSpace(fields);
    isSaving = false;

    if (!saved) {
      snackbar.error('kb.spaces.save_error');
      return;
    }

    snackbar.success(isEditing ? 'kb.spaces.update_success' : 'kb.spaces.create_success');
    open = false;
    onSaved?.(saved);
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-w-md">
    <form onsubmit={handleSave} class="flex flex-col gap-4">
      <Dialog.Header>
        <Dialog.Title>{isEditing ? $t('kb.spaces.edit_title') : $t('kb.spaces.create_title')}</Dialog.Title>
        <Dialog.Description>{$t('kb.spaces.dialog_description')}</Dialog.Description>
      </Dialog.Header>

      <Field.Group class="gap-4">
        <Field.Field>
          <Field.Label for="kb-space-name">{$t('kb.spaces.name_label')}</Field.Label>
          <div class="flex items-center gap-2">
            <KbPageEmojiPicker selected={icon} onSelect={(next) => (icon = next)}>
              <span
                class="ui:hover:bg-muted flex size-9 items-center justify-center rounded-md border text-lg leading-none"
                aria-label={$t('kb.spaces.icon_label')}
              >
                {icon ?? DEFAULT_SPACE_ICON}
              </span>
            </KbPageEmojiPicker>
            <Input
              id="kb-space-name"
              bind:value={name}
              placeholder={$t('kb.spaces.name_placeholder')}
              maxlength={120}
            />
          </div>
        </Field.Field>

        <Field.Set>
          <Field.Legend variant="label">{$t('kb.spaces.readers_label')}</Field.Legend>
          <RadioGroup.Root bind:value={visibility} class="gap-1">
            {#each KB_SPACE_VISIBILITY_OPTIONS as option (option)}
              <label
                for={`kb-space-visibility-${option}`}
                class="ui:hover:bg-muted flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5"
              >
                <RadioGroup.Item value={option} id={`kb-space-visibility-${option}`} class="mt-0.5" />
                <span class="flex flex-col">
                  <span class="text-[13px] font-medium">{$t(kbSpaceReaderLabelKey(option))}</span>
                  <span class="ui:text-muted-foreground text-xs">{$t(kbSpaceReaderHintKey(option))}</span>
                </span>
              </label>
            {/each}
          </RadioGroup.Root>
        </Field.Set>
      </Field.Group>

      <Dialog.Footer>
        <Button type="button" variant="secondary" onclick={() => (open = false)}>{$t('kb.share.cancel')}</Button>
        <Button type="submit" loading={isSaving} disabled={!canSave}>
          {isEditing ? $t('kb.share.save') : $t('kb.spaces.create')}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
