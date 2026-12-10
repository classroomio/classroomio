<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import UsersIcon from '@lucide/svelte/icons/users';
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import UserPlusIcon from '@lucide/svelte/icons/user-plus';
  import { KpiCard } from '$features/ui';
  import type { LandingStatsData } from '../utils/types';

  interface Props {
    data: LandingStatsData | null;
    loading?: boolean;
  }

  let { data, loading = false }: Props = $props();

  const totals = $derived(
    data?.totals ?? {
      landingViews: 0,
      coursePageViews: 0,
      kbPageViews: 0,
      uniqueVisitors: 0,
      enrollments: 0,
      completions: 0
    }
  );

  const viewSpark = $derived(data?.sparkline.map((row) => row.views) ?? []);
  const enrollSpark = $derived(data?.sparkline.map((row) => row.enrollments) ?? []);
</script>

<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
  <KpiCard
    title={$t('marketing.kpi.landing_views')}
    value={totals.landingViews.toLocaleString()}
    description={$t('marketing.kpi.range_description')}
    loading={loading && !data}
    icon={EyeIcon}
    accent="primary"
    sparkline={viewSpark}
  />
  <KpiCard
    title={$t('marketing.kpi.unique_visitors')}
    value={totals.uniqueVisitors.toLocaleString()}
    description={$t('marketing.kpi.range_description')}
    loading={loading && !data}
    icon={UsersIcon}
    accent="success"
  />
  <KpiCard
    title={$t('marketing.kpi.course_page_views')}
    value={totals.coursePageViews.toLocaleString()}
    description={$t('marketing.kpi.range_description')}
    loading={loading && !data}
    icon={BookOpenIcon}
    accent="warning"
  />
  <KpiCard
    title={$t('marketing.kpi.page_page_views')}
    value={totals.kbPageViews.toLocaleString()}
    description={$t('marketing.kpi.range_description')}
    loading={loading && !data}
    icon={FileTextIcon}
    accent="warning"
  />
  <KpiCard
    title={$t('marketing.kpi.enrollments')}
    value={totals.enrollments.toLocaleString()}
    description={$t('marketing.kpi.range_description')}
    loading={loading && !data}
    icon={UserPlusIcon}
    accent="primary"
    sparkline={enrollSpark}
  />
</div>
