<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import type { Feed } from '$features/course/utils/types';
  import { courseApi, newsfeedApi } from '$features/course/api';
  import { Button } from '@cio/ui/base/button';

  import * as Dialog from '@cio/ui/base/dialog';
  import * as Select from '@cio/ui/base/select';
  import { untrack } from 'svelte';
  import { page } from '$app/state';
  import { buildCohortFilterOptions, getCohortFilter } from '$features/course/utils/cohort-filter';
  import { TextEditor } from '$features/ui';

  interface Props {
    courseId?: string;
    edit?: boolean;
    editFeed: Feed | null;
  }

  let { courseId = '', edit = $bindable(false), editFeed = $bindable() }: Props = $props();

  const EVERYONE = 'everyone';

  let isLoading = $state(false);
  let newPost = $state('');
  let audience = $state(EVERYONE);

  const audienceOptions = $derived(
    buildCohortFilterOptions(courseApi.course?.enrollmentGroups ?? [], courseApi.course?.group?.members ?? [])
  );
  const hasCohorts = $derived(audienceOptions.some((option) => option.cohortId));
  const audienceLabel = $derived(
    audience === EVERYONE
      ? $t('course.cohorts.audience.everyone')
      : (audienceOptions.find((option) => option.value === audience)?.name ?? $t('course.cohorts.filter.direct'))
  );

  $effect(() => {
    if (!newsfeedApi.isNewFeedModalOpen) {
      return;
    }

    if (edit && editFeed) {
      newPost = editFeed.content || '';
      return;
    }

    newPost = '';
    audience = untrack(() => getCohortFilter(page.url)) ?? EVERYONE;
  });

  const onPost = async () => {
    isLoading = true;

    try {
      if (edit && editFeed) {
        await newsfeedApi.update(courseId, editFeed.id, { content: newPost ?? '' });

        if (newsfeedApi.success) {
          resetEditor();
        } else if (newsfeedApi.errors.content) {
          snackbar.error(newsfeedApi.errors.content);
        } else {
          snackbar.error('snackbar.newsfeed.error.editing');
        }
      } else {
        await newsfeedApi.create(courseId, {
          courseId,
          content: newPost ?? '',
          isPinned: false,
          cohortId: audience === EVERYONE ? undefined : audience
        });

        if (newsfeedApi.success) {
          resetEditor();
        }
      }
    } catch (error) {
      snackbar.error(
        'snackbar.newsfeed.error.error ' +
          (edit ? 'snackbar.newsfeed.error.editing' : 'snackbar.newsfeed.error.creating')
      );
    } finally {
      isLoading = false;
    }
  };

  const resetEditor = () => {
    newPost = '';
    edit = false;
    editFeed = null;
    newsfeedApi.closeNewFeedModal();
  };
</script>

<Dialog.Root
  bind:open={newsfeedApi.isNewFeedModalOpen}
  onOpenChange={(isOpen) => {
    if (!isOpen) {
      newsfeedApi.closeNewFeedModal();
      resetEditor();
    }
  }}
>
  <Dialog.Content class="h-fit! w-fit! max-w-none!">
    <Dialog.Header>
      <Dialog.Title>
        {edit === true
          ? $t('course.navItem.news_feed.heading_button.edit_post')
          : $t('course.navItem.news_feed.heading_button.make_a_post')}
      </Dialog.Title>
    </Dialog.Header>
    <section class="max-w-lg">
      {#key edit ? editFeed?.id : 'new'}
        <TextEditor
          content={newPost}
          onChange={(text) => {
            newPost = text;
          }}
          editorClass="max-h-[400px]"
          placeholder={$t('course.navItem.news_feed.heading_button.placeholder')}
        />
      {/key}
      {#if newsfeedApi.errors.content}
        <p class="ui:text-destructive text-sm">{newsfeedApi.errors.content}</p>
      {/if}
      {#if hasCohorts && !edit}
        <div class="mt-3 flex items-center gap-2 text-sm">
          <span class="ui:text-muted-foreground">{$t('course.cohorts.audience.label')}</span>
          <Select.Root type="single" bind:value={audience}>
            <Select.Trigger size="sm" class="h-8 text-sm" data-testid="newsfeed-audience">
              {audienceLabel}
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={EVERYONE} label={$t('course.cohorts.audience.everyone')}>
                {$t('course.cohorts.audience.everyone')}
              </Select.Item>
              <Select.Separator />
              {#each audienceOptions as option (option.value)}
                <Select.Item value={option.value} label={option.name ?? $t('course.cohorts.filter.direct')}>
                  {option.name ?? $t('course.cohorts.filter.direct')}
                </Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
      {/if}
    </section>
    <Dialog.Footer>
      <Button variant="outline" onclick={resetEditor}>
        {$t('course.navItem.news_feed.heading_button.cancel')}
      </Button>
      <Button loading={isLoading} onclick={onPost}>
        {$t('course.navItem.news_feed.heading_button.post')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
