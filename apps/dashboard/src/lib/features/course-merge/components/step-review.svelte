<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import ListChecksIcon from '@lucide/svelte/icons/list-checks';
  import * as Alert from '@cio/ui/base/alert';
  import * as Item from '@cio/ui/base/item';
  import * as Select from '@cio/ui/base/select';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import { Badge, type BadgeVariant } from '@cio/ui/base/badge';
  import { t } from '$lib/utils/functions/translations';
  import {
    differingItems,
    groupCellsByClass,
    groupItemsBySection,
    hasItemRef,
    missingItems,
    similarTitleMatches,
    withItemRef
  } from '../utils/merge-utils';
  import type { CourseMergeActions, CourseMergePlan, CourseMergePlanCell } from '../utils/types';

  interface Props {
    plan: CourseMergePlan;
    actions: CourseMergeActions;
    onChangeActions: (actions: CourseMergeActions) => void;
  }

  let { plan, actions, onChangeActions }: Props = $props();

  const CLASS_ORDER = ['same', 'schedule', 'differs', 'missing', 'only_in_copy'] as const;
  const CLASS_VARIANT: Record<CourseMergePlanCell['class'], BadgeVariant> = {
    same: 'outline',
    schedule: 'secondary',
    differs: 'secondary',
    missing: 'outline'
  };

  const titleById = $derived(new Map(plan.courses.map((course) => [course.id, course.title])));
  const copyIds = $derived(plan.copies.map((copy) => copy.courseId));
  const similar = $derived(similarTitleMatches(plan));
  const missing = $derived(missingItems(plan));
  const differs = $derived(differingItems(plan));
  const stamped = $derived(plan.items.filter((item) => item.clearsStampedDueBy));
  const decisionCount = $derived(similar.length + missing.length + plan.onlyInCopy.length);
  const sections = $derived(groupItemsBySection(plan.items));

  function setOnlyInCopy(copyCourseId: string, itemType: 'lesson' | 'exercise', itemId: string, value: string) {
    const ref = { copyCourseId, itemType, itemId };
    onChangeActions({ ...actions, addToPrimary: withItemRef(actions.addToPrimary, ref, value === 'add') });
  }

  function setSimilar(copyCourseId: string, itemType: 'lesson' | 'exercise', copyItemId: string, value: string) {
    const ref = { copyCourseId, itemType, itemId: copyItemId };
    onChangeActions({ ...actions, rejectMatches: withItemRef(actions.rejectMatches, ref, value === 'reject') });
  }

  function setMissing(copyCourseId: string, itemType: 'lesson' | 'exercise', itemId: string, value: string) {
    const ref = { copyCourseId, itemType, itemId };
    onChangeActions({ ...actions, lockForCohort: withItemRef(actions.lockForCohort, ref, value === 'lock') });
  }

  function restoreMatch(copyCourseId: string, itemType: 'lesson' | 'exercise', itemId: string) {
    const ref = { copyCourseId, itemType, itemId };
    onChangeActions({ ...actions, rejectMatches: withItemRef(actions.rejectMatches, ref, false) });
  }
</script>

{#snippet itemIcon(itemType: 'lesson' | 'exercise')}
  {#if itemType === 'lesson'}
    <BookOpenIcon size={16} class="ui:text-muted-foreground" />
  {:else}
    <ListChecksIcon size={16} class="ui:text-muted-foreground" />
  {/if}
{/snippet}

{#snippet choice(value: string, options: { value: string; label: string }[], onChange: (value: string) => void)}
  <Select.Root type="single" {value} onValueChange={onChange}>
    <Select.Trigger size="sm" class="w-52">
      <span class="truncate">{options.find((option) => option.value === value)?.label}</span>
    </Select.Trigger>
    <Select.Content>
      {#each options as option (option.value)}
        <Select.Item value={option.value} label={option.label} />
      {/each}
    </Select.Content>
  </Select.Root>
{/snippet}

<div class="flex flex-col gap-8">
  <div class="flex flex-wrap gap-2">
    {#each CLASS_ORDER as itemClass (itemClass)}
      <Tooltip.Root>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <span {...props}>
              <Badge variant={itemClass === 'only_in_copy' ? 'outline' : CLASS_VARIANT[itemClass]}>
                {$t(`course.merge.review.classes.${itemClass}`)} · {plan.summary[itemClass]}
              </Badge>
            </span>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content class="max-w-xs">{$t(`course.merge.review.class_hints.${itemClass}`)}</Tooltip.Content>
      </Tooltip.Root>
    {/each}
  </div>

  <section class="flex flex-col gap-3">
    <h2 class="text-sm font-medium">{$t('course.merge.review.needs_decision')} · {decisionCount}</h2>

    {#if decisionCount === 0}
      <p class="ui:text-muted-foreground text-sm">{$t('course.merge.review.all_clear')}</p>
    {:else}
      <Item.Group class="gap-2">
        {#each plan.onlyInCopy as item (`${item.copyCourseId}:${item.itemId}`)}
          <Item.Root variant="outline" size="sm">
            <Item.Media>{@render itemIcon(item.itemType)}</Item.Media>
            <Item.Content>
              <Item.Title>
                {item.title}
                {#if item.hasActivity}
                  <Badge variant="secondary">{$t('course.merge.review.has_activity')}</Badge>
                {/if}
              </Item.Title>
              <Item.Description>
                {$t('course.merge.review.only_in_copy', { course: titleById.get(item.copyCourseId) ?? '' })}
              </Item.Description>
            </Item.Content>
            <Item.Actions>
              {#if item.rejectedMatchItemId}
                {@render choice(
                  'reject',
                  [
                    { value: 'keep', label: $t('course.merge.review.similar_keep') },
                    { value: 'reject', label: $t('course.merge.review.similar_reject') }
                  ],
                  (value) => value === 'keep' && restoreMatch(item.copyCourseId, item.itemType, item.itemId)
                )}
              {/if}
              {@render choice(
                item.addToPrimary ? 'add' : 'keep',
                [
                  { value: 'keep', label: $t('course.merge.review.keep_in_copy') },
                  { value: 'add', label: $t('course.merge.review.add_to_primary') }
                ],
                (value) => setOnlyInCopy(item.copyCourseId, item.itemType, item.itemId, value)
              )}
            </Item.Actions>
          </Item.Root>
        {/each}

        {#each similar as match (`${match.copyCourseId}:${match.copyItemId}`)}
          <Item.Root variant="outline" size="sm">
            <Item.Media>{@render itemIcon(match.item.itemType)}</Item.Media>
            <Item.Content>
              <Item.Title>{match.item.title}</Item.Title>
              <Item.Description>
                {$t('course.merge.review.similar_title', { course: titleById.get(match.copyCourseId) ?? '' })}
              </Item.Description>
            </Item.Content>
            <Item.Actions>
              {@render choice(
                hasItemRef(actions.rejectMatches, {
                  copyCourseId: match.copyCourseId,
                  itemType: match.item.itemType,
                  itemId: match.copyItemId
                })
                  ? 'reject'
                  : 'keep',
                [
                  { value: 'keep', label: $t('course.merge.review.similar_keep') },
                  { value: 'reject', label: $t('course.merge.review.similar_reject') }
                ],
                (value) => setSimilar(match.copyCourseId, match.item.itemType, match.copyItemId, value)
              )}
            </Item.Actions>
          </Item.Root>
        {/each}

        {#each missing as entry (`${entry.copyCourseId}:${entry.item.itemId}`)}
          <Item.Root variant="outline" size="sm">
            <Item.Media>{@render itemIcon(entry.item.itemType)}</Item.Media>
            <Item.Content>
              <Item.Title>{entry.item.title}</Item.Title>
              <Item.Description>
                {$t('course.merge.review.missing_for', { course: titleById.get(entry.copyCourseId) ?? '' })}
              </Item.Description>
            </Item.Content>
            <Item.Actions>
              {@render choice(
                entry.item.cells[entry.copyCourseId]?.locked ? 'lock' : 'gain',
                [
                  { value: 'gain', label: $t('course.merge.review.missing_gain') },
                  { value: 'lock', label: $t('course.merge.review.missing_lock') }
                ],
                (value) => setMissing(entry.copyCourseId, entry.item.itemType, entry.item.itemId, value)
              )}
            </Item.Actions>
          </Item.Root>
        {/each}
      </Item.Group>
    {/if}
  </section>

  {#if stamped.length > 0}
    <Alert.Root variant="information">
      <Alert.Title>{$t('course.merge.review.stamped')}</Alert.Title>
      <Alert.Description>
        <p>{$t('course.merge.review.stamped_hint')}</p>
        <p class="mt-1">{stamped.map((item) => item.title).join(', ')}</p>
      </Alert.Description>
    </Alert.Root>
  {/if}

  <section class="flex flex-col gap-3">
    <h2 class="text-sm font-medium">{$t('course.merge.review.outline')}</h2>
    <div class="ui:border-border divide-y rounded-md border">
      {#each sections as section (section.title ?? '')}
        <div class="px-3 py-2">
          <p class="ui:text-muted-foreground pb-1 text-xs font-medium uppercase">
            {section.title ?? $t('course.merge.review.no_section')}
          </p>
          <ul class="flex flex-col">
            {#each section.items as item (item.itemId)}
              <li class="flex items-center gap-3 py-1.5">
                {@render itemIcon(item.itemType)}
                <span class="min-w-0 flex-1 truncate text-sm">{item.title}</span>
                <span class="flex shrink-0 gap-1">
                  {#each groupCellsByClass(item, copyIds) as group (group.itemClass)}
                    <Tooltip.Root>
                      <Tooltip.Trigger>
                        {#snippet child({ props })}
                          <span {...props}>
                            <Badge variant={CLASS_VARIANT[group.itemClass]}>
                              {$t(`course.merge.review.classes.${group.itemClass}`)}
                              {#if copyIds.length > 1}
                                · {group.copyCourseIds.length}
                              {/if}
                            </Badge>
                          </span>
                        {/snippet}
                      </Tooltip.Trigger>
                      <Tooltip.Content class="max-w-xs">
                        <p class="font-medium">
                          {group.copyCourseIds.map((copyId) => titleById.get(copyId)).join(', ')}
                        </p>
                        <p>{$t(`course.merge.review.class_hints.${group.itemClass}`)}</p>
                      </Tooltip.Content>
                    </Tooltip.Root>
                  {/each}
                </span>
              </li>
            {/each}
          </ul>
        </div>
      {/each}
    </div>
    {#if differs.length > 0}
      <p class="ui:text-muted-foreground text-xs">{$t('course.merge.review.differs_hint')}</p>
    {/if}
  </section>
</div>
