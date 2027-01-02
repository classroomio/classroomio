<script lang="ts">
  import { AddVideoModal } from '$features/course/components/lesson';
  import { captureLessonVideoPicks } from '$features/course/components/lesson/media-picks';
  import { lessonVideoUpload } from '$features/course/components/lesson/store';
  import type { TVideoBlockData } from '@cio/utils/validation/block';
  import { getBlockEditHost } from '../../utils/block-host';
  import type { BlockPickerProps } from '../../utils/types';

  let { open, onPick, onClose, single = false }: BlockPickerProps<'video'> & { single?: boolean } = $props();

  const host = getBlockEditHost();

  $effect(() => {
    if (!open) return;

    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: true }));

    return captureLessonVideoPicks((videos) =>
      onPick(videos.map(({ watchEnforced: _watchEnforced, ...video }) => video as TVideoBlockData))
    );
  });

  function handleClose() {
    if ($lessonVideoUpload.isUploading) return;

    $lessonVideoUpload.isModalOpen = false;
    onClose();
  }
</script>

<AddVideoModal lessonId={'lessonId' in host ? host.lessonId : ''} {single} onClose={handleClose} />
