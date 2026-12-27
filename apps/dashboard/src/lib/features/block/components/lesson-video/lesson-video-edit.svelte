<script lang="ts">
  import type { BlockEditProps } from '../../utils/types';
  import LessonVideoCard from './lesson-video-card.svelte';
  import LessonVideoView from './lesson-video-view.svelte';

  let { block, index, content, lessonVideoStudio }: BlockEditProps<'lesson_video'> = $props();
</script>

{#if lessonVideoStudio}
  <LessonVideoCard {block} studio={lessonVideoStudio} />
{:else}
  <LessonVideoView block={{ ...block, content }} {index} />
{/if}
