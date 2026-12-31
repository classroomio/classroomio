<script lang="ts">
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import * as Card from '@cio/ui/base/card';

  import ZapierMark from '$features/automation/components/zapier-mark.svelte';
  import { ZAPIER_LOGO_URL, ZAPIER_URLS } from '$features/automation/utils/zapier-utils';
  import { t } from '$lib/utils/functions/translations';

  const T = 'automation.zapier.listing_card';
</script>

<Card.Root class="p-0">
  <a
    href={ZAPIER_URLS.listing}
    target="_blank"
    rel="noopener noreferrer"
    class="ui:hover:bg-muted flex items-center gap-4 rounded-xl p-4 transition-colors"
    data-testid="zapier-listing-card"
  >
    <ZapierMark src={ZAPIER_LOGO_URL} name="Zapier" />
    <div class="min-w-0 flex-1">
      <p class="text-sm font-medium">{$t(`${T}.title`)}</p>
      <p class="ui:text-muted-foreground text-sm">{$t(`${T}.description`)}</p>
    </div>
    <ArrowUpRightIcon size={16} class="ui:text-muted-foreground shrink-0" />
  </a>
</Card.Root>
