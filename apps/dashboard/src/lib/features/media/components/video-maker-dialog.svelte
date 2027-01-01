<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { LIBRARY_VIDEO_TITLE_MAX_LENGTH, LESSON_VIDEO_MAX_TEXT_LENGTH } from '@cio/utils/validation/lesson-video';

  import { textTooLongText, videosLeftText } from '$features/lesson-video/utils/monthly-limit';
  import type { LessonVideoMonth } from '$features/lesson-video/utils/types';
  import { mediaApi } from '$features/media/api';
  import type { OrganizationAsset } from '$features/media/utils';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    open?: boolean;
    /** The videos the account can make. Without a number no count is shown. */
    monthlyVideos?: LessonVideoMonth;
    /** Called with the new library entry, whose video is still to be made. */
    onCreated: (asset: OrganizationAsset) => void;
  }

  let { open = $bindable(false), monthlyVideos, onCreated }: Props = $props();

  let title = $state('');
  let text = $state('');
  let isCreating = $state(false);

  const trialMaxLength = $derived(monthlyVideos?.trial?.maxTextLength);
  const tooLong = $derived(textTooLongText(monthlyVideos, text.trim().length));
  const videosLeft = $derived(videosLeftText(monthlyVideos));
  const canCreate = $derived(title.trim() !== '' && text.trim() !== '' && !tooLong && !isCreating);

  async function create(event: SubmitEvent) {
    event.preventDefault();
    if (!canCreate) return;

    isCreating = true;
    const asset = await mediaApi.createVideoFromText({ title, text });
    isCreating = false;
    if (!asset) return;

    open = false;
    title = '';
    text = '';
    onCreated(asset);
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="w-[95%] max-w-2xl">
    <form class="space-y-4" onsubmit={create}>
      <Dialog.Header>
        <Dialog.Title>{$t('media_manager.video_maker.title')}</Dialog.Title>
        <Dialog.Description>{$t('media_manager.video_maker.description')}</Dialog.Description>
      </Dialog.Header>

      <InputField
        label={$t('media_manager.video_maker.title_label')}
        placeholder={$t('media_manager.video_maker.title_placeholder')}
        maxLength={LIBRARY_VIDEO_TITLE_MAX_LENGTH}
        isRequired
        bind:value={title}
      />
      <TextareaField
        label={$t('media_manager.video_maker.text_label')}
        placeholder={$t('media_manager.video_maker.text_placeholder')}
        helperMessage={$t('media_manager.video_maker.text_count', {
          count: text.length.toLocaleString(),
          max: (trialMaxLength ?? LESSON_VIDEO_MAX_TEXT_LENGTH).toLocaleString()
        })}
        maxlength={LESSON_VIDEO_MAX_TEXT_LENGTH}
        rows={12}
        className="[&_textarea]:max-h-[45vh]"
        errorMessage={tooLong ?? mediaApi.errors.text}
        isRequired
        bind:value={text}
      />

      {#if videosLeft}
        <p class="ui:text-muted-foreground text-sm">{videosLeft}</p>
      {/if}

      <Dialog.Footer>
        <Button variant="outline" type="button" onclick={() => (open = false)}>
          {$t('media_manager.edit.cancel')}
        </Button>
        <Button type="submit" loading={isCreating} disabled={!canCreate}>
          {$t('media_manager.video_maker.continue')}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
