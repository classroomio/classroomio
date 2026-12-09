<script lang="ts">
  import { onMount } from 'svelte';
  import * as Alert from '@cio/ui/base/alert';
  import { Button } from '@cio/ui/base/button';
  import { currentOrg, currentOrgPath, isOrgAdmin } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { courseMergeApi } from '../api';
  import { mergeWizardHref, suggestionKey } from '../utils/merge-utils';

  const DISMISSED_STORAGE_KEY = 'classroomio_dismissed_merge_suggestions';

  let loadedOrgId = '';
  let dismissed = $state<string[]>([]);

  const suggestion = $derived(
    (courseMergeApi.suggestions ?? []).find((candidate) => !dismissed.includes(suggestionKey(candidate))) ?? null
  );

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || !$isOrgAdmin || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    void courseMergeApi.loadSuggestions();
  });

  onMount(() => {
    try {
      dismissed = JSON.parse(localStorage.getItem(DISMISSED_STORAGE_KEY) ?? '[]');
    } catch {
      dismissed = [];
    }
  });

  function dismiss() {
    if (!suggestion) return;

    dismissed = [...dismissed, suggestionKey(suggestion)];
    try {
      localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(dismissed));
    } catch {
      return;
    }
  }
</script>

{#if $isOrgAdmin && suggestion}
  <Alert.Root onDismiss={dismiss} dismissLabel={$t('course.merge.banner.dismiss')} class="mb-4">
    <Alert.Title>
      {$t('course.merge.banner.title', { count: suggestion.courseIds.length, course: suggestion.title })}
    </Alert.Title>
    <Alert.Description class="flex flex-wrap items-center justify-between gap-3">
      <span>{$t('course.merge.banner.description')}</span>
      <Button
        variant="outline"
        size="sm"
        href={mergeWizardHref($currentOrgPath, suggestion.courseIds, suggestion.recommendedPrimaryId)}
      >
        {$t('course.merge.banner.action')}
      </Button>
    </Alert.Description>
  </Alert.Root>
{/if}
