<script lang="ts">
  import { AddVideoModal } from '$features/course/components/lesson';
  import { captureLessonVideoPicks } from '$features/course/components/lesson/media-picks';
  import { lessonVideoUpload } from '$features/course/components/lesson/store';
  import type { TLessonVideoBlockData, TVideoBlockData } from '@cio/utils/validation/block';
  import { getBlockEditHost } from '../../utils/block-host';
  import type { BlockPickerProps } from '../../utils/types';

  let {
    open,
    onPick,
    onPickVideoMaker,
    onClose,
    single = false
  }: BlockPickerProps<'video'> & { single?: boolean } = $props();

  const host = getBlockEditHost();

  $effect(() => {
    if (!open) return;

    lessonVideoUpload.update((state) => ({ ...state, isModalOpen: true }));

    return captureLessonVideoPicks(
      (videos) => onPick(videos.map(({ watchEnforced: _watchEnforced, ...video }) => video as TVideoBlockData)),
      onPickVideoMaker && pickVideoMaker
    );
  });

  function pickVideoMaker(video: TLessonVideoBlockData) {
    $lessonVideoUpload.isModalOpen = false;
    onPickVideoMaker?.(video);
  }

  function handleClose() {
    if ($lessonVideoUpload.isUploading) return;

    $lessonVideoUpload.isModalOpen = false;
    onClose();
  }
</script>

<AddVideoModal lessonId={host.lessonId} {single} onClose={handleClose} />
