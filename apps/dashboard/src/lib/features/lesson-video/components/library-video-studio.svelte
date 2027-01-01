<script lang="ts">
  import { tick } from 'svelte';
  import LessonVideoStudio from './lesson-video-studio.svelte';

  interface Props {
    /** Called whenever the library or a lesson may show this video differently. */
    onVideoChange?: () => void;
  }

  let { onVideoChange }: Props = $props();

  let studio = $state<LessonVideoStudio>();
  let assetId = $state('');
  let title = $state('');

  /** Opens the studio on a Video Maker video of the media library. */
  export async function openVideo(videoAssetId: string, videoTitle: string, language: string) {
    assetId = videoAssetId;
    title = videoTitle;
    await tick();
    studio?.openVideo(language);
  }
</script>

<LessonVideoStudio
  bind:this={studio}
  courseId={null}
  lessonId={assetId}
  lessonTitle={title}
  onVideoChange={() => onVideoChange?.()}
/>
