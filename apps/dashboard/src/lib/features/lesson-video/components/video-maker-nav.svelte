<script lang="ts">
  import { untrack } from 'svelte';
  import { page } from '$app/state';
  import { CoachMark } from '@cio/ui/custom/coach-mark';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath, isOrgTeamMember } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { takeRequestedFeature } from '../utils/requested-feature';
  import { clearFeatureRequest, goToVideoForm, hasVideoMaker } from '../utils/video-maker';
  import VideoMakerButton from './video-maker-button.svelte';

  let isCoachMarkOpen = $state(false);

  const isShown = $derived(hasVideoMaker() && $isOrgTeamMember === true);
  const coachMarkKey = $derived(`classroomio:video-maker-coach-mark-seen:${$profile.id}`);
  /** The coach mark waits for a verified email, and for the welcome window to close. */
  const canShowCoachMark = $derived(
    isShown && Boolean($profile.id && $profile.isEmailVerified) && page.url.searchParams.get('welcomePopup') !== 'true'
  );

  $effect(() => {
    if (!canShowCoachMark) return;

    if (takeRequestedFeature('video-maker')) {
      forgetCoachMarkSeen(coachMarkKey);
      void clearFeatureRequest(untrack(() => page.url));
    }

    isCoachMarkOpen = true;
  });

  function forgetCoachMarkSeen(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      return;
    }
  }

  function openVideoMaker() {
    isCoachMarkOpen = false;
    void goToVideoForm($currentOrgPath);
  }
</script>

{#if isShown}
  <div class="ml-3 md:relative">
    <VideoMakerButton isCompact testId="nav-video-maker" onclick={openVideoMaker} />
    {#if isCoachMarkOpen && canShowCoachMark}
      <CoachMark
        title={$t('lesson_video.coach.title')}
        description={$t('lesson_video.coach.description')}
        dismissLabel={$t('video_guide.dismiss')}
        actionLabel={$t('lesson_video.coach.action')}
        storageKey={coachMarkKey}
        class="max-md:right-4!"
        arrowClass="max-xl:right-[15px]! max-md:right-[117px]!"
        testId="video-maker-coach-mark"
        onAction={openVideoMaker}
      />
    {/if}
  </div>
{/if}
