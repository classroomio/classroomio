<script lang="ts">
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import { Label } from '@cio/ui/base/label';
  import { Button } from '@cio/ui/base/button';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { INTEGRITY_REVIEW_NOTE_MAX_LENGTH, type TIntegrityReviewStatus } from '@cio/utils/validation/integrity';
  import { t } from '$lib/utils/functions/translations';
  import UpgradeLock from '$features/ui/upgrade-lock.svelte';
  import ReviewStatusBadge from './review-status-badge.svelte';

  interface Props {
    reviewStatus: string;
    reviewNote: string | null;
    reviewedAt: string | null;
    canReview: boolean;
    saving: boolean;
    onSave: (status: TIntegrityReviewStatus, note: string | null) => Promise<boolean>;
  }

  let { reviewStatus, reviewNote, reviewedAt, canReview, saving, onSave }: Props = $props();

  const REVIEW_OPTIONS: TIntegrityReviewStatus[] = ['no_concern', 'needs_follow_up', 'confirmed_concern'];

  let draftStatus = $state<TIntegrityReviewStatus | null>(null);
  let draftNote = $state<string | null>(null);

  const selectedStatus = $derived(draftStatus ?? (reviewStatus as TIntegrityReviewStatus));
  const noteValue = $derived(draftNote ?? reviewNote ?? '');
  const hasChanges = $derived(selectedStatus !== reviewStatus || noteValue !== (reviewNote ?? ''));

  async function handleSave() {
    const trimmedNote = noteValue.trim();
    const saved = await onSave(selectedStatus, trimmedNote ? trimmedNote : null);
    if (!saved) return;

    draftStatus = null;
    draftNote = null;
  }
</script>

<div class="flex flex-col gap-4">
  <div class="flex items-center justify-between gap-2">
    <ReviewStatusBadge status={reviewStatus} />
    {#if reviewedAt}
      <span class="ui:text-muted-foreground text-xs">
        {$t('originality.review.reviewed_on', { date: new Date(reviewedAt).toLocaleDateString() })}
      </span>
    {/if}
  </div>

  <RadioGroup.Root
    value={selectedStatus}
    onValueChange={(value) => (draftStatus = value as TIntegrityReviewStatus)}
    disabled={!canReview}
    class="gap-2"
  >
    {#each REVIEW_OPTIONS as option (option)}
      <div class="flex items-start gap-2">
        <RadioGroup.Item value={option} id="originality-review-{option}" class="mt-0.5" />
        <Label for="originality-review-{option}" class="flex flex-col items-start gap-0.5 font-normal">
          <span class="text-sm font-medium">{$t(`originality.review.status.${option}`)}</span>
          <span class="ui:text-muted-foreground text-xs">{$t(`originality.review.hint.${option}`)}</span>
        </Label>
      </div>
    {/each}
  </RadioGroup.Root>

  <TextareaField
    label={$t('originality.review.note_label')}
    placeholder={$t('originality.review.note_placeholder')}
    value={noteValue}
    maxlength={INTEGRITY_REVIEW_NOTE_MAX_LENGTH}
    rows={3}
    disabled={!canReview}
    oninput={(event) => (draftNote = event.currentTarget.value)}
    helperMessage={$t('originality.review.note_helper')}
  />

  <div class="flex items-center gap-2">
    <Button
      size="sm"
      onclick={handleSave}
      loading={saving}
      disabled={!canReview || !hasChanges || saving}
      testId="originality-review-save"
    >
      {$t('originality.review.save')}
    </Button>
    <UpgradeLock locked={!canReview} />
  </div>

  <p class="ui:text-muted-foreground text-xs">{$t('originality.review.grade_note')}</p>
</div>
