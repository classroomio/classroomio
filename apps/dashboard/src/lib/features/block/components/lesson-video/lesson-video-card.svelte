<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import { courseApi, lessonApi } from '$features/course/api';
  import { formatVideoCreatedAt, formatVideoDuration } from '$features/course/components/lesson/video/video-card-utils';
  import { readLessonVideoDetails, readLessonVideoDuration } from '$features/lesson-video/utils/details';
  import type { LessonVideoDetails, LessonVideoStudioControls } from '$features/lesson-video/utils/types';
  import { t } from '$lib/utils/functions/translations';
  import type { BlockOf } from '../../utils/types';
  import LessonVideoDropdown from './lesson-video-dropdown.svelte';
  import { lessonVideoBlockMedia } from './lesson-video-utils';

  interface Props {
    block: BlockOf<'lesson_video'>;
    studio: LessonVideoStudioControls;
  }

  let { block, studio }: Props = $props();

  let details = $state<LessonVideoDetails | null>(null);
  let durationMs = $state<number | null>(null);

  const language = $derived(block.data.language);
  const media = $derived(lessonVideoBlockMedia(block.data as unknown as Record<string, unknown>));
  const title = $derived(details?.title || lessonApi.lesson?.title || $t('lesson_video.studio.title'));
  const playerOrigin = $derived(media.playerOrigin ?? '');
  const playbackToken = $derived(media.playback?.token ?? '');
  const durationLabel = $derived(
    durationMs ? (formatVideoDuration(Math.round(durationMs / 1000)) ?? undefined) : undefined
  );
  const channelLine = $derived(
    courseApi.course?.title?.trim() || $t('course.navItem.lessons.materials.tabs.video.simple_card.course_fallback')
  );
  const metaLine = $derived(
    [media.status && $t('lesson_video.block.made_from_lesson'), formatVideoCreatedAt(media.createdAt)]
      .filter(Boolean)
      .join(' · ')
  );

  $effect(() => {
    const origin = playerOrigin;
    const token = playbackToken;
    let replaced = false;

    if (!origin || !token) {
      details = null;
      durationMs = null;
      return;
    }

    void readLessonVideoDetails(origin, token).then((value) => {
      if (!replaced) details = value;
    });
    void readLessonVideoDuration(origin, token).then((value) => {
      if (!replaced) durationMs = value;
    });

    return () => {
      replaced = true;
    };
  });
</script>

<Block.Video
  {title}
  thumbnailUrl={details?.posterUrl}
  {durationLabel}
  {channelLine}
  {metaLine}
  editable
  changeLabel={$t('lesson_video.action.edit')}
  onChange={() => studio.openVideo(language)}
>
  {#snippet actions()}
    <LessonVideoDropdown {studio} {language} status={media.status} />
  {/snippet}

  {#snippet status()}
    {#if media.status === 'draft'}
      <span
        class="ui:bg-muted ui:text-muted-foreground ui:border-border shrink-0 rounded-full border px-2 py-0.5 text-xs"
        title={$t('lesson_video.block.draft')}
      >
        {$t('lesson_video.badge.draft')}
      </span>
    {/if}
  {/snippet}
</Block.Video>
