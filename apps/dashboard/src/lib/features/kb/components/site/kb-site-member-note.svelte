<script lang="ts">
  import LockIcon from '@lucide/svelte/icons/lock';
  import { t } from '$lib/utils/functions/translations';

  type Props = {
    count: number;
    orgName: string;
    signInHref?: string | null;
  };

  let { count, orgName, signInHref = null }: Props = $props();
</script>

<div
  class="flex items-start gap-2 rounded-lg border border-dashed border-[var(--landing-border)] p-2.5 text-xs text-[var(--landing-fg-muted)]"
>
  <LockIcon class="custom mt-px size-3.5 shrink-0" />
  <span>
    {$t('kb.site.members.locked', { count, name: orgName })}
    {#if signInHref}
      <a href={signInHref} class="font-medium text-[var(--landing-accent)] hover:underline">
        {$t('kb.site.members.sign_in')}
      </a>
    {/if}
  </span>
</div>
