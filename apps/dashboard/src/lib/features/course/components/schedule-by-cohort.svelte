<script lang="ts">
  import { untrack } from 'svelte';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import { Button } from '@cio/ui/base/button';
  import { InputField } from '@cio/ui/custom/input-field';
  import InfoIcon from '@lucide/svelte/icons/info';
  import { courseApi, cohortScheduleApi } from '$features/course/api';
  import { t } from '$lib/utils/functions/translations';
  import { getCohortFilterStatus, type CohortFilterStatus } from '$features/course/utils/cohort-filter';
  import {
    draftFromItem,
    followsCourse,
    formatScheduleDate,
    inheritItem,
    isDateField,
    itemFromDraft,
    scheduleFieldsFor,
    type CohortScheduleDraft,
    type ScheduleAccessMode,
    type ScheduleFieldMode,
    type ScheduleItemType,
    type ScheduleValueField
  } from '$features/course/utils/cohort-schedule-utils';
  import type { CohortScheduleItem } from '$features/course/utils/types';

  interface Props {
    itemType: ScheduleItemType;
    itemId: string;
    isLiveSession?: boolean;
    /** Adds a separator after the panel, for use between sections of a settings form. */
    withSeparator?: boolean;
  }

  let { itemType, itemId, isLiveSession = false, withSeparator = false }: Props = $props();

  const STATUS_DOT: Record<CohortFilterStatus, string> = {
    open: 'bg-emerald-500',
    upcoming: 'bg-amber-500',
    closed: 'ui:bg-muted-foreground'
  };
  const FIELD_MODES: ScheduleFieldMode[] = ['inherit', 'set', 'cleared'];
  const ACCESS_MODES: ScheduleAccessMode[] = ['inherit', 'open', 'locked', 'opens_on'];

  let loadedKey = '';
  let editingCohortId = $state<string | null>(null);
  let draft = $state<CohortScheduleDraft | null>(null);

  const courseId = $derived(courseApi.course?.id ?? '');
  const cohorts = $derived(
    (courseApi.course?.enrollmentGroups ?? [])
      .filter((group) => group.cohortId)
      .map((group) => ({ id: group.cohortId!, name: group.cohortName ?? '', status: getCohortFilterStatus(group) }))
  );
  const fields = $derived(scheduleFieldsFor(itemType, isLiveSession));

  $effect(() => {
    const key = `${courseId}:${cohorts.map((cohort) => cohort.id).join(',')}`;
    if (!courseId || cohorts.length === 0 || key === loadedKey) return;

    loadedKey = key;
    const cohortIds = cohorts.map((cohort) => cohort.id);
    untrack(() => void cohortScheduleApi.load(cohortIds, courseId));
  });

  function itemFor(cohortId: string): CohortScheduleItem | undefined {
    return cohortScheduleApi.schedules
      .get(cohortId)
      ?.items.find((item) => item.itemType === itemType && item.itemId === itemId);
  }

  function fieldLabel(field: ScheduleValueField): string {
    return t.get(`course.cohorts.schedule.field.${field}`);
  }

  function displayValue(field: ScheduleValueField, value: unknown): string {
    if (value === null || value === undefined || value === '') return t.get('course.cohorts.schedule.none');

    return isDateField(field) ? formatScheduleDate(String(value)) : String(value);
  }

  function accessLabel(item: CohortScheduleItem): string {
    const { unlockAt, isUnlocked } = item.resolved;
    if (unlockAt && new Date(unlockAt) > new Date()) {
      return t.get('course.cohorts.schedule.access.opens_on_value', { date: formatScheduleDate(unlockAt) });
    }

    return t.get(isUnlocked ? 'course.cohorts.schedule.access.open' : 'course.cohorts.schedule.access.locked');
  }

  /** What differs from the course, as short phrases. Empty when the cohort follows the course. */
  function summary(item: CohortScheduleItem): string[] {
    if (followsCourse(item)) return [];

    const changed = fields
      .filter((field) => field in item.values || (item.clearedFields as string[]).includes(field))
      .map((field) => `${fieldLabel(field)}: ${displayValue(field, item.resolved[field])}`);
    const accessChanged = 'isUnlocked' in item.values || 'unlockAt' in item.values;

    return accessChanged ? [...changed, accessLabel(item)] : changed;
  }

  function modeLabel(field: ScheduleValueField, mode: ScheduleFieldMode, item: CohortScheduleItem): string {
    if (mode === 'inherit') {
      return t.get('course.cohorts.schedule.same_as_course_value', { value: displayValue(field, item.base[field]) });
    }

    return t.get(mode === 'set' ? 'course.cohorts.schedule.custom' : 'course.cohorts.schedule.none');
  }

  function accessModeLabel(mode: ScheduleAccessMode, item: CohortScheduleItem): string {
    if (mode === 'inherit') {
      const base = t.get(
        item.base.isUnlocked ? 'course.cohorts.schedule.access.open' : 'course.cohorts.schedule.access.locked'
      );
      return t.get('course.cohorts.schedule.same_as_course_value', { value: base });
    }

    return t.get(`course.cohorts.schedule.access.${mode}`);
  }

  function startEditing(cohortId: string) {
    const item = itemFor(cohortId);
    if (!item) return;

    editingCohortId = cohortId;
    draft = draftFromItem(item);
  }

  function stopEditing() {
    editingCohortId = null;
    draft = null;
  }

  async function save(cohortId: string) {
    const item = itemFor(cohortId);
    if (!item || !draft) return;

    const saved = await cohortScheduleApi.save(cohortId, courseId, itemFromDraft(item, draft, fields));
    if (saved) stopEditing();
  }

  async function useCourseSchedule(cohortId: string) {
    const item = itemFor(cohortId);
    if (!item) return;

    const saved = await cohortScheduleApi.save(cohortId, courseId, inheritItem(item));
    if (saved) stopEditing();
  }
</script>

{#if cohorts.length > 0 && itemId}
  <Field.Set data-testid="schedule-by-cohort">
    <Field.Legend class="flex items-center gap-1.5">
      {$t('course.cohorts.schedule.heading')}
      <Tooltip.Root>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <span {...props} class="ui:text-muted-foreground inline-flex">
              <InfoIcon size={14} />
            </span>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content class="max-w-xs">{$t('course.cohorts.schedule.hint')}</Tooltip.Content>
      </Tooltip.Root>
    </Field.Legend>

    <ul class="ui:border-border divide-y rounded-md border">
      {#each cohorts as cohort (cohort.id)}
        {@const item = itemFor(cohort.id)}
        {@const changes = item ? summary(item) : []}
        <li class="ui:border-border">
          <div class="flex items-center gap-3 px-3 py-2">
            <span class={['h-2 w-2 shrink-0 rounded-full', STATUS_DOT[cohort.status]]}></span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{cohort.name}</p>
              <p class="ui:text-muted-foreground truncate text-xs">
                {#if !item}
                  …
                {:else if changes.length === 0}
                  {$t('course.cohorts.schedule.same_as_course')}
                {:else}
                  {changes.join(' · ')}
                {/if}
              </p>
            </div>
            {#if item && editingCohortId !== cohort.id}
              <Button variant="ghost" size="sm" onclick={() => startEditing(cohort.id)}>
                {$t('course.cohorts.schedule.edit')}
              </Button>
            {/if}
          </div>

          {#if item && draft && editingCohortId === cohort.id}
            <div class="ui:bg-muted/40 space-y-3 px-3 pt-1 pb-3">
              {#each fields as field (field)}
                <div class="grid gap-2 sm:grid-cols-[110px_minmax(0,1fr)] sm:items-center">
                  <span class="text-sm">{fieldLabel(field)}</span>
                  <Select.Root type="single" bind:value={draft.fields[field].mode}>
                    <Select.Trigger size="sm" class="w-full" aria-label={fieldLabel(field)}>
                      <span class="truncate">{modeLabel(field, draft.fields[field].mode, item)}</span>
                    </Select.Trigger>
                    <Select.Content>
                      {#each FIELD_MODES as mode (mode)}
                        <Select.Item value={mode} label={modeLabel(field, mode, item)} />
                      {/each}
                    </Select.Content>
                  </Select.Root>
                  {#if draft.fields[field].mode === 'set'}
                    <div class="sm:col-start-2">
                      <InputField
                        type={isDateField(field) ? 'datetime-local' : 'url'}
                        placeholder={isDateField(field) ? '' : 'https://'}
                        bind:value={draft.fields[field].value}
                      />
                    </div>
                  {/if}
                </div>
              {/each}

              <div class="grid gap-2 sm:grid-cols-[110px_minmax(0,1fr)] sm:items-center">
                <span class="text-sm">{$t('course.cohorts.schedule.field.access')}</span>
                <Select.Root type="single" bind:value={draft.access.mode}>
                  <Select.Trigger size="sm" class="w-full" aria-label={$t('course.cohorts.schedule.field.access')}>
                    <span class="truncate">{accessModeLabel(draft.access.mode, item)}</span>
                  </Select.Trigger>
                  <Select.Content>
                    {#each ACCESS_MODES as mode (mode)}
                      <Select.Item value={mode} label={accessModeLabel(mode, item)} />
                    {/each}
                  </Select.Content>
                </Select.Root>
                {#if draft.access.mode === 'opens_on'}
                  <div class="sm:col-start-2">
                    <InputField type="datetime-local" bind:value={draft.access.unlockAt} />
                  </div>
                {/if}
              </div>

              <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                {#if !followsCourse(item)}
                  <Button
                    variant="secondary"
                    size="sm"
                    class="mr-auto"
                    onclick={() => useCourseSchedule(cohort.id)}
                    disabled={cohortScheduleApi.savingCohortId === cohort.id}
                  >
                    {$t('course.cohorts.schedule.reset')}
                  </Button>
                {/if}
                <Button variant="outline" size="sm" onclick={stopEditing}>
                  {$t('course.cohorts.schedule.cancel')}
                </Button>
                <Button
                  size="sm"
                  onclick={() => save(cohort.id)}
                  loading={cohortScheduleApi.savingCohortId === cohort.id}
                >
                  {$t('course.cohorts.schedule.save')}
                </Button>
              </div>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </Field.Set>

  {#if withSeparator}
    <Field.Separator />
  {/if}
{/if}
