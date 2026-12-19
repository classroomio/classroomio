<script lang="ts">
  import Clapperboard from '@lucide/svelte/icons/clapperboard';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { t } from '$lib/utils/functions/translations';
  import LessonVideoPlayer from './lesson-video-player.svelte';

  interface Props {
    courseId: string;
    lessonId: string;
    language: string;
    size?: 'sm' | 'default';
  }

  let { courseId, lessonId, language, size = 'sm' }: Props = $props();

  let open = $state(false);
  let session = $state(0);

  function openDialog() {
    session += 1;
    open = true;
  }
</script>

<Button variant="outline" {size} onclick={openDialog} data-testid="explain-as-video">
  <Clapperboard class="size-4" />
  {$t('lesson_video.explain_as_video')}
</Button>

<Dialog.Root bind:open>
  <Dialog.Content class="max-w-4xl!">
    <Dialog.Header>
      <Dialog.Title>{$t('lesson_video.dialog_title')}</Dialog.Title>
      <Dialog.Description>{$t('lesson_video.dialog_description')}</Dialog.Description>
    </Dialog.Header>

    {#if open}
      {#key session}
        <LessonVideoPlayer {courseId} {lessonId} {language} />
      {/key}
    {/if}
  </Dialog.Content>
</Dialog.Root>
