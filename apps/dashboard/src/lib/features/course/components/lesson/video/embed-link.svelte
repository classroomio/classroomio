<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { ensureHttpsProtocol, extractUniqueLinks } from '@cio/utils';
  import { addExternalVideosToLesson, filterDuplicateVideoLinks, getExistingLessonVideos } from './video-card-utils';
  import { findUnplayableVideoLinks, probeVideoUrl } from './video-url-probe';
  import AddedVideoList from './added-video-list.svelte';
  import { lessonVideoUpload } from '$features/course/components/lesson/store';

  import { InputField } from '@cio/ui/custom/input-field';
  import { Button } from '@cio/ui/base/button';

  interface Props {
    lessonId?: string;
    single?: boolean;
    onAdded?: () => void;
  }

  let { lessonId = '', single = false, onAdded = () => {} }: Props = $props();

  let genericLinks = $state('');
  let error = $state('');
  let isSubmitting = $state(false);
  let linkCheck: AbortController | null = null;

  const isDialogOpen = $derived($lessonVideoUpload.isModalOpen);

  $effect(() => {
    if (!isDialogOpen) return;

    return () => linkCheck?.abort();
  });

  function isValidLink(link = ''): boolean {
    const trimmed = link.trim();
    if (!trimmed) return false;

    try {
      const url = new URL(
        trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`
      );
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }

  async function addVideo() {
    if (isSubmitting) return;

    const dedupedValidLinks = extractUniqueLinks(genericLinks, (link) =>
      isValidLink(link) ? ensureHttpsProtocol(link.trim()) : null
    );

    if (dedupedValidLinks.length === 0) {
      error = $t('course.navItem.lessons.materials.tabs.video.add_video.invalid_link');

      return;
    }

    if (single && dedupedValidLinks.length > 1) {
      error = $t('course.navItem.lessons.materials.tabs.video.add_video.single_link_only');

      return;
    }

    isSubmitting = true;
    linkCheck = new AbortController();
    const { signal } = linkCheck;

    try {
      const existingVideos = getExistingLessonVideos(lessonId);
      const { uniqueLinks } = filterDuplicateVideoLinks(dedupedValidLinks, 'generic', existingVideos);
      const unplayableLinks = await findUnplayableVideoLinks(uniqueLinks, (url) => probeVideoUrl(url, { signal }));
      if (signal.aborted) return;

      if (unplayableLinks.length > 0) {
        error = $t('course.navItem.lessons.materials.tabs.video.add_video.unplayable_link', {
          links: unplayableLinks.join(', ')
        });

        return;
      }

      const addedCount = await addExternalVideosToLesson({
        links: dedupedValidLinks,
        type: 'generic',
        lessonId,
        existingVideos
      });

      genericLinks = '';
      error = '';
      if (addedCount > 0) onAdded();
    } catch (err) {
      error = typeof err === 'string' ? err : (err as Error)?.message || 'Failed to add video';
    } finally {
      isSubmitting = false;
    }
  }

  function handleInputChange() {
    if (error) {
      error = '';
    }
  }
</script>

<form
  class="flex w-full items-end justify-between gap-4"
  onsubmit={(event) => {
    event.preventDefault();
    void addVideo();
  }}
>
  <InputField
    label={$t('course.navItem.lessons.materials.tabs.video.embed_link')}
    bind:value={genericLinks}
    className="flex-1"
    isDisabled={isSubmitting}
    onInput={handleInputChange}
    placeholder="https://www.videoplayer.com/"
    errorMessage={error}
  />
  <Button type="submit" disabled={isSubmitting}>
    {$t('course.navItem.lessons.materials.tabs.video.add_video.add_video')}
  </Button>
</form>

{#if !single}
  <AddedVideoList type="generic" {lessonId} />
{/if}
