<script lang="ts">
  import ClockIcon from '@lucide/svelte/icons/clock';
  import { Empty } from '@cio/ui/custom/empty';
  import { t } from '$lib/utils/functions/translations';
</script>

<div class="flex h-screen w-screen flex-col items-center justify-center">
  <Empty
    title={$t('common.student_locked_page.title')}
    description={$t('common.student_locked_page.description')}
    icon={ClockIcon}
    variant="page"
    layout="full-page"
    showLogo={true}
  />
</div>
