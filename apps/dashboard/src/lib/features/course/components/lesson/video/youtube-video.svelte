<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { YoutubeLinkForm } from '@cio/ui/custom/youtube-link-form';
  import { addExternalVideosToLesson } from './video-card-utils';
  import AddedVideoList from './added-video-list.svelte';

  interface Props {
    lessonId?: string;
    single?: boolean;
    onAdded?: () => void;
  }

  let { lessonId = '', single = false, onAdded = () => {} }: Props = $props();

  async function addVideo(validLinks: string[]) {
    if (single && validLinks.length > 1) {
      throw new Error($t('course.navItem.lessons.materials.tabs.video.add_video.single_link_only'));
    }

    await addExternalVideosToLesson({
      links: validLinks,
      type: 'youtube',
      lessonId,
      fallbackTitle: 'YouTube',
      onAdded
    });
  }
</script>

<YoutubeLinkForm
  inputLabel={$t('course.navItem.lessons.materials.tabs.video.add_video.youtube_link')}
  inputPlaceholder={$t('course.navItem.lessons.materials.tabs.video.add_video.youtube_link')}
  addButtonLabel={$t('course.navItem.lessons.materials.tabs.video.add_video.add_video')}
  invalidYoutubeMessage={$t('course.navItem.lessons.materials.tabs.video.add_video.invalid_youtube')}
  onSubmit={addVideo}
/>

{#if !single}
  <AddedVideoList type="youtube" {lessonId} />
{/if}
