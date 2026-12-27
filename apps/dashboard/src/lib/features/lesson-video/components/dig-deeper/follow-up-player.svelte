<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { keepClearOfAskAi } from '$features/ai-assistant/utils/ask-ai-clearance';
  import type { FollowUpMedia } from '../../utils/dig-deeper-types';
  import { loadLessonVideoPlayer } from '../../utils/player-loader';
  import { LESSON_VIDEO_ELEMENT_TAG } from '../../utils/types';

  interface Props {
    media: FollowUpMedia;
    theme?: string;
    autoplay?: boolean;
  }

  let { media, theme = 'chalkboard', autoplay = false }: Props = $props();

  let failed = $state(false);

  function mountPlayer(host: HTMLDivElement) {
    void loadLessonVideoPlayer(media.playerOrigin)
      .then(() => {
        if (!host.isConnected) return;

        const element = document.createElement(LESSON_VIDEO_ELEMENT_TAG);
        element.setAttribute('board-only', '');
        element.setAttribute('theme', theme);
        element.setAttribute('token', media.playback.token);
        if (autoplay) element.setAttribute('autoplay', '');
        host.replaceChildren(element);
      })
      .catch(() => {
        failed = true;
      });

    return () => host.replaceChildren();
  }
</script>

<div {@attach mountPlayer} {@attach keepClearOfAskAi} class="ui:w-full"></div>
{#if failed}
  <p class="ui:p-4 ui:text-sm ui:text-muted-foreground">{$t('lesson_video.state.player_failed')}</p>
{/if}
