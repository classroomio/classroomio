<script lang="ts">
  import SquarePlayIcon from '@lucide/svelte/icons/square-play';
  import { Badge } from '@cio/ui/base/badge';
  import { Button, type ButtonVariant } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    variant?: ButtonVariant;
    /** Shows only the icon until the screen is wide. The name stays readable for screen readers. */
    isCompact?: boolean;
    isLoading?: boolean;
    /** Says that the lesson's video is being made. */
    isMaking?: boolean;
    testId?: string;
    onclick: () => void;
  }

  let {
    variant = 'outline',
    isCompact = false,
    isLoading = false,
    isMaking = false,
    testId,
    onclick
  }: Props = $props();
</script>

<Button {variant} {testId} {onclick} loading={isLoading} class="ui:overflow-visible!">
  {#if isMaking}
    <Spinner />
    {$t('lesson_video.button.being_made')}
  {:else}
    <SquarePlayIcon />
    <span class={isCompact ? 'max-xl:sr-only' : ''}>{$t('lesson_video.button.label')}</span>
    <Badge
      class="pointer-events-none absolute -top-1 -left-4 -rotate-12 border-0! px-1.5! py-0! text-[10px]! leading-4"
    >
      {$t('video_guide.new_badge')}
    </Badge>
  {/if}
</Button>
