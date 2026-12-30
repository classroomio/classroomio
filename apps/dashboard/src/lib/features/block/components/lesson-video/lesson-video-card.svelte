<script lang="ts">
  import SquarePlayIcon from '@lucide/svelte/icons/square-play';
  import { Badge } from '@cio/ui/base/badge';
  import * as Block from '@cio/ui/custom/block';
  import { courseApi, lessonApi } from '$features/course/api';
  import { formatVideoCreatedAt, formatVideoDuration } from '$features/course/components/lesson/video/video-card-utils';
  import type { LessonVideoStudioControls } from '$features/lesson-video/utils/types';
  import { t } from '$lib/utils/functions/translations';
  import type { BlockOf } from '../../utils/types';
  import LessonVideoDropdown from './lesson-video-dropdown.svelte';
  import { lessonVideoBlockMedia } from './lesson-video-utils';

  interface Props {
    block: BlockOf<'lesson_video'>;
    studio: LessonVideoStudioControls;
  }

  let { block, studio }: Props = $props();

  const language = $derived(block.data.language);
  const assetId = $derived(block.data.assetId);
  const media = $derived(lessonVideoBlockMedia(block.data as unknown as Record<string, unknown>));
  const title = $derived(media.playback?.title || lessonApi.lesson?.title || $t('lesson_video.studio.title'));
  const durationMs = $derived(media.playback?.durationMs);
  const durationLabel = $derived(
    durationMs ? (formatVideoDuration(Math.round(durationMs / 1000)) ?? undefined) : undefined
  );
  const channelLine = $derived(
    courseApi.course?.title?.trim() || $t('course.navItem.lessons.materials.tabs.video.simple_card.course_fallback')
  );
  const metaLine = $derived(
    [
      media.status && $t(assetId ? 'lesson_video.block.from_library' : 'lesson_video.block.made_from_lesson'),
      formatVideoCreatedAt(media.createdAt)
    ]
      .filter(Boolean)
      .join(' · ')
  );

  function openStudio() {
    if (assetId) studio.openLibraryVideo(assetId, title, language);
    else studio.openVideo(language, media.videoId);
  }
</script>

<Block.Video
  {title}
  thumbnailUrl={media.playback?.posterUrl ?? undefined}
  {durationLabel}
  {channelLine}
  {metaLine}
  editable
  changeLabel={$t('lesson_video.action.edit')}
  onChange={openStudio}
>
  {#snippet titleBadge()}
    <Badge variant="outline" class="ui:border-primary ui:text-primary">
      <SquarePlayIcon />
      {$t('lesson_video.button.label')}
    </Badge>
  {/snippet}

  {#snippet actions()}
    {#if !assetId}
      <LessonVideoDropdown {studio} {language} videoId={media.videoId} status={media.status} />
    {/if}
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
