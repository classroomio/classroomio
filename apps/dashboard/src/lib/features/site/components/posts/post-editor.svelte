<script lang="ts">
  import { onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
  import ClockIcon from '@lucide/svelte/icons/clock';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import RocketIcon from '@lucide/svelte/icons/rocket';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import XIcon from '@lucide/svelte/icons/x';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Switch } from '@cio/ui/base/switch';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { getSitePostsHomePath, type TSiteChrome } from '@cio/utils/validation/site';
  import { env } from '$env/dynamic/public';
  import { orgApi } from '$features/org/api/org.svelte';
  import CourseTagPicker from '$features/course/components/course-tag-picker.svelte';
  import { tagApi } from '$features/tag/api';
  import TextEditor from '$features/ui/text-editor.svelte';
  import UnsavedChanges from '$features/ui/unsaved-changes.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { siteApi } from '../../api/site.svelte';
  import { sitePostsApi } from '../../api/site-posts.svelte';
  import type { SitePostDetail } from '../../utils/types';
  import ImagePicker from '../inspector/image-picker.svelte';
  import SelectControl from '../inspector/controls/select-control.svelte';
  import { formatFullDate } from '../manage/manage-utils';
  import { SitePostDraft } from './post-draft.svelte';
  import {
    POST_SEO_DESCRIPTION_MAX_LENGTH,
    POST_SEO_TITLE_MAX_LENGTH,
    POST_STATUS_BADGE_VARIANTS,
    formatPostPath,
    fromDateTimeLocal,
    isFutureDateTimeLocal,
    toDateTimeLocal
  } from './post-utils';

  interface Props {
    postId: string;
  }

  const NEW_POST_ID = 'new';

  let { postId }: Props = $props();

  const uid = $props.id();
  const draft = new SitePostDraft();

  let detail = $state<SitePostDetail | null>(null);
  let isLoading = $state(true);
  let isSaving = $state(false);
  let isPublishing = $state(false);
  let isPreviewing = $state(false);
  let isDeleting = $state(false);
  let skipLeavePrompt = $state(false);
  let isPublishOpen = $state(false);
  let isDeleteOpen = $state(false);
  let isTagPopoverOpen = $state(false);
  let publishMode = $state<'now' | 'schedule'>('now');
  let scheduleValue = $state('');
  let loadedKey = '';

  const isNew = $derived(postId === NEW_POST_ID);
  const status = $derived(detail?.status ?? 'draft');
  const homePath = $derived(getSitePostsHomePath(siteApi.overview?.site.draftChrome as TSiteChrome | undefined));
  const isPaid = $derived(siteApi.overview?.plan.isPaid ?? true);
  const canSave = $derived(draft.title.trim().length > 0 && !isSaving && (isNew || draft.hasChanges));
  const authorOptions = $derived(
    orgApi.teamMembers.flatMap((member) => (member.profileId ? [{ value: member.profileId, label: member.email }] : []))
  );
  const selectedTags = $derived(
    tagApi.tagGroups.flatMap((group) => group.tags).filter((tag) => draft.tagIds.includes(tag.id))
  );
  const seoTitlePreview = $derived(draft.seoTitle.trim() || draft.title.trim());
  const seoDescriptionPreview = $derived(draft.seoDescription.trim() || draft.excerpt.trim());
  const isScheduleValid = $derived(publishMode === 'now' || isFutureDateTimeLocal(scheduleValue));

  function listHref() {
    return resolve(`${$currentOrgPath}/site/posts`, {});
  }

  async function load() {
    isLoading = true;

    if (isNew) {
      detail = null;
      draft.authorProfileId = $profile.id ?? null;
      draft.markSaved();
      isLoading = false;

      return;
    }

    const post = await sitePostsApi.get(postId);

    isLoading = false;

    if (!post) return;

    detail = post;
    draft.load(post);
  }

  async function save(): Promise<boolean> {
    if (!canSave) return !draft.hasChanges;

    isSaving = true;
    sitePostsApi.errors = {};

    const body = draft.toBody();

    if (isNew) {
      const created = await sitePostsApi.create(body);

      isSaving = false;

      if (!created) return false;

      draft.load(created);
      skipLeavePrompt = true;
      await goto(resolve(`${$currentOrgPath}/site/posts/${created.id}`, {}), { replaceState: true });
      skipLeavePrompt = false;

      return true;
    }

    const updated = await sitePostsApi.update(postId, body);

    isSaving = false;

    if (!updated) return false;

    detail = updated;
    draft.load(updated);

    return true;
  }

  function openPublish() {
    publishMode = status === 'scheduled' ? 'schedule' : 'now';
    scheduleValue = toDateTimeLocal(detail?.publishAt);
    isPublishOpen = true;
  }

  async function confirmPublish() {
    if (!isScheduleValid) return;

    isPublishing = true;

    const isSaved = await save();
    const targetId = detail?.id;

    if (!isSaved || !targetId) {
      isPublishing = false;

      return;
    }

    const publishAt = publishMode === 'schedule' ? fromDateTimeLocal(scheduleValue) : undefined;
    const published = await sitePostsApi.publish(targetId, publishAt);

    isPublishing = false;

    if (!published) return;

    detail = published;
    isPublishOpen = false;
  }

  async function unpublish() {
    if (!detail) return;

    const unpublished = await sitePostsApi.unpublish(detail.id);

    if (unpublished) detail = unpublished;
  }

  async function preview() {
    if (isNew || !detail) return;

    isPreviewing = true;

    const previewWindow = window.open('about:blank', '_blank');
    const isSaved = await save();
    const token = isSaved ? await sitePostsApi.createPreviewToken(detail.id) : null;

    isPreviewing = false;

    if (!token || !previewWindow) {
      previewWindow?.close();

      return;
    }

    const previewBase = (env.PUBLIC_SITE_PREVIEW_URL || window.location.origin).replace(/\/$/, '');

    previewWindow.opener = null;
    previewWindow.location.href = `${previewBase}/_site-preview/post/${detail.id}?token=${encodeURIComponent(token)}`;
  }

  async function confirmDelete() {
    if (!detail) return;

    isDeleting = true;

    const result = await sitePostsApi.remove(detail.id);

    isDeleting = false;

    if (!result) return;

    skipLeavePrompt = true;
    await goto(listHref());
  }

  $effect(() => {
    const organizationId = $currentOrg.id;
    const loadKey = `${organizationId}:${postId}`;

    if (!organizationId || loadKey === loadedKey) return;

    loadedKey = loadKey;
    void load();

    if (!siteApi.overview) void siteApi.load();

    void tagApi.getTagGroups();
    void orgApi.getOrgTeam();
  });

  onDestroy(() => {
    sitePostsApi.errors = {};
  });
</script>

<UnsavedChanges hasUnsavedChanges={draft.hasChanges} skipPrompt={skipLeavePrompt} />

<div class="flex flex-col gap-6 pb-16">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex min-w-0 items-center gap-3">
      <Button href={listHref()} variant="secondary" size="icon" aria-label={$t('site.posts.editor.back')}>
        <ArrowLeftIcon class="size-4" />
      </Button>
      <h1 class="truncate text-lg font-semibold">{draft.title.trim() || $t('site.posts.editor.new_title')}</h1>
      <Badge variant={POST_STATUS_BADGE_VARIANTS[status]}>{$t(`site.posts.status_label.${status}`)}</Badge>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onclick={preview} loading={isPreviewing} disabled={isNew}>
        <ExternalLinkIcon class="size-4" />
        {$t('site.posts.actions.preview')}
      </Button>
      <Button variant="secondary" size="sm" onclick={save} loading={isSaving} disabled={!canSave}>
        {status === 'draft' ? $t('site.posts.editor.save_draft') : $t('common.save_changes')}
      </Button>
      <Button size="sm" onclick={openPublish} disabled={isNew || !isPaid || isLoading} data-testid="site-post-publish">
        <RocketIcon class="size-4" />
        {status === 'published'
          ? $t('site.posts.editor.republish')
          : status === 'scheduled'
            ? $t('site.posts.editor.reschedule')
            : $t('site.posts.editor.publish')}
      </Button>
    </div>
  </div>

  {#if isLoading}
    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div class="flex flex-col gap-4">
        <Skeleton class="h-48 w-full" />
        <Skeleton class="h-12 w-full" />
        <Skeleton class="h-96 w-full" />
      </div>
      <Skeleton class="h-96 w-full" />
    </div>
  {:else if !isNew && !detail}
    <p class="ui:text-muted-foreground text-sm">{$t('site.posts.editor.load_failed')}</p>
  {:else}
    {#if !isPaid}
      <div class="ui:border-border ui:bg-muted/40 rounded-lg border p-4 text-sm">
        <p class="font-medium">{$t('site.posts.plan_notice.title')}</p>
        <p class="ui:text-muted-foreground">{$t('site.posts.plan_notice.description')}</p>
      </div>
    {/if}

    <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div class="flex min-w-0 flex-col gap-5">
        <Field.Field>
          <Field.Label>{$t('site.posts.editor.cover')}</Field.Label>
          <div class="flex items-center gap-3">
            {#if draft.cover}
              <img src={draft.cover.url} alt="" class="h-24 w-40 rounded-md border object-cover" />
            {/if}
            <div class="flex items-center gap-2">
              <ImagePicker
                value={draft.cover ?? undefined}
                requireAlt={false}
                onchange={(image) => (draft.cover = image ?? null)}
              />
            </div>
          </div>
        </Field.Field>

        <InputField
          name={`post-title-${uid}`}
          label={$t('site.posts.editor.title')}
          placeholder={$t('site.posts.editor.title_placeholder')}
          value={draft.title}
          onInput={(event) => draft.setTitle((event.currentTarget as HTMLInputElement).value)}
          errorMessage={sitePostsApi.errors.title ?? ''}
        />

        <TextareaField
          name={`post-excerpt-${uid}`}
          label={$t('site.posts.editor.excerpt')}
          placeholder={$t('site.posts.editor.excerpt_placeholder')}
          rows={3}
          bind:value={draft.excerpt}
          errorMessage={sitePostsApi.errors.excerpt ?? ''}
        />

        <Field.Field>
          <Field.Label>{$t('site.posts.editor.body')}</Field.Label>
          <TextEditor
            content={draft.body}
            placeholder={$t('site.posts.editor.body_placeholder')}
            class="w-full"
            editorClass="min-h-[420px]"
            onChange={(html) => (draft.body = html)}
          />
          {#if sitePostsApi.errors.body}
            <Field.Error>{sitePostsApi.errors.body}</Field.Error>
          {/if}
        </Field.Field>
      </div>

      <aside class="flex flex-col gap-5">
        <Field.Set>
          <Field.Legend>{$t('site.posts.editor.publishing')}</Field.Legend>
          <Field.Group>
            <Field.Field>
              <Field.Label>{$t('site.posts.editor.status')}</Field.Label>
              <p class="text-sm">
                {$t(`site.posts.status_label.${status}`)}
                {#if detail?.publishAt && status !== 'draft'}
                  <span class="ui:text-muted-foreground"> · {formatFullDate(detail.publishAt)}</span>
                {/if}
              </p>
              {#if status !== 'draft'}
                <Button variant="outline" size="sm" onclick={unpublish}>{$t('site.posts.actions.unpublish')}</Button>
              {/if}
            </Field.Field>

            <Field.Field>
              <Field.Label>{$t('site.posts.editor.author')}</Field.Label>
              <SelectControl
                value={draft.authorProfileId ?? ''}
                options={authorOptions}
                placeholder={$t('site.posts.editor.author_placeholder')}
                ariaLabel={$t('site.posts.editor.author')}
                onchange={(next) => (draft.authorProfileId = next || null)}
              />
            </Field.Field>
          </Field.Group>
        </Field.Set>

        <Field.Separator />

        <Field.Set>
          <Field.Legend>{$t('site.posts.editor.link')}</Field.Legend>
          <Field.Group>
            <InputField
              name={`post-slug-${uid}`}
              label={$t('site.posts.editor.url')}
              value={draft.slug}
              placeholder={draft.resolvedSlug}
              helperMessage={formatPostPath(homePath, draft.resolvedSlug)}
              errorMessage={sitePostsApi.errors.slug ?? ''}
              onInput={(event) => draft.setSlug((event.currentTarget as HTMLInputElement).value.trim())}
            />
            <Field.Description>{$t('site.posts.editor.url_redirect_hint')}</Field.Description>
          </Field.Group>
        </Field.Set>

        <Field.Separator />

        <Field.Set>
          <Field.Legend>{$t('site.posts.editor.tags')}</Field.Legend>
          <div class="flex flex-wrap items-center gap-2">
            {#each selectedTags as tag (tag.id)}
              <Badge variant="outline" class="flex items-center gap-1">
                {tag.name}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  class="h-5 w-5"
                  aria-label={$t('site.inspector.remove')}
                  onclick={() => draft.toggleTag(tag.id)}
                >
                  <XIcon />
                </Button>
              </Badge>
            {/each}
            <CourseTagPicker
              tagGroups={tagApi.tagGroups}
              selectedTagIds={draft.tagIds}
              bind:open={isTagPopoverOpen}
              onTagToggle={(tagId) => draft.toggleTag(tagId)}
              onTagCreated={(tagId) => draft.toggleTag(tagId)}
            />
          </div>
          {#if sitePostsApi.errors.tagIds}
            <Field.Error>{sitePostsApi.errors.tagIds}</Field.Error>
          {/if}
        </Field.Set>

        <Field.Separator />

        <Field.Set>
          <Field.Legend>{$t('site.posts.editor.reading_time')}</Field.Legend>
          <p class="flex items-center gap-2 text-sm">
            <ClockIcon class="size-4" />
            {$t('site.posts.read_time', { count: detail?.readMinutes ?? 1 })}
          </p>
          <Field.Description>{$t('site.posts.editor.reading_time_hint')}</Field.Description>
        </Field.Set>

        <Field.Separator />

        <Field.Set>
          <Field.Legend>{$t('site.posts.editor.seo')}</Field.Legend>
          <div class="ui:border-border flex flex-col gap-1 rounded-md border p-3 text-sm">
            <span class="ui:text-muted-foreground truncate text-xs">{formatPostPath(homePath, draft.resolvedSlug)}</span
            >
            <b class="truncate font-medium">{seoTitlePreview || $t('site.posts.editor.untitled_preview')}</b>
            <p class="ui:text-muted-foreground line-clamp-2 text-xs">
              {seoDescriptionPreview.slice(0, POST_SEO_DESCRIPTION_MAX_LENGTH) ||
                $t('site.posts.editor.no_description')}
            </p>
          </div>
          <Field.Group>
            <InputField
              name={`post-seo-title-${uid}`}
              label={$t('site.posts.editor.seo_title')}
              placeholder={draft.title}
              value={draft.seoTitle}
              helperMessage={`${seoTitlePreview.length}/${POST_SEO_TITLE_MAX_LENGTH}`}
              onInput={(event) => (draft.seoTitle = (event.currentTarget as HTMLInputElement).value)}
            />
            <TextareaField
              name={`post-seo-description-${uid}`}
              label={$t('site.posts.editor.seo_description')}
              placeholder={draft.excerpt}
              rows={3}
              helperMessage={`${seoDescriptionPreview.length}/${POST_SEO_DESCRIPTION_MAX_LENGTH}`}
              bind:value={draft.seoDescription}
            />
            <Field.Field orientation="horizontal">
              <Switch bind:checked={draft.seoNoindex} />
              <Field.Label>{$t('site.posts.editor.noindex')}</Field.Label>
            </Field.Field>
          </Field.Group>
        </Field.Set>

        {#if detail}
          <Field.Separator />
          <Button variant="outline" size="sm" class="ui:text-destructive" onclick={() => (isDeleteOpen = true)}>
            <Trash2Icon class="size-4" />
            {$t('site.posts.actions.delete_post')}
          </Button>
        {/if}
      </aside>
    </div>
  {/if}
</div>

<Dialog.Root bind:open={isPublishOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('site.posts.publish.title')}</Dialog.Title>
      <Dialog.Description
        >{$t('site.posts.publish.description', {
          path: formatPostPath(homePath, draft.resolvedSlug)
        })}</Dialog.Description
      >
    </Dialog.Header>

    <div class="flex flex-col gap-3">
      <label class="flex items-center gap-2 text-sm">
        <input type="radio" name={`publish-mode-${uid}`} value="now" bind:group={publishMode} />
        {status === 'published' ? $t('site.posts.publish.keep_date') : $t('site.posts.publish.now')}
      </label>
      <label class="flex items-center gap-2 text-sm">
        <input type="radio" name={`publish-mode-${uid}`} value="schedule" bind:group={publishMode} />
        {$t('site.posts.publish.schedule')}
      </label>
      {#if publishMode === 'schedule'}
        <InputField
          name={`publish-at-${uid}`}
          type="datetime-local"
          label={$t('site.posts.publish.publish_on')}
          bind:value={scheduleValue}
          errorMessage={scheduleValue && !isScheduleValid ? $t('site.posts.publish.must_be_future') : ''}
        />
      {/if}
    </div>

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (isPublishOpen = false)} disabled={isPublishing}>
        {$t('site.manage.actions.cancel')}
      </Button>
      <Button
        size="sm"
        onclick={confirmPublish}
        loading={isPublishing}
        disabled={!isScheduleValid || (publishMode === 'schedule' && !scheduleValue)}
      >
        {publishMode === 'schedule' ? $t('site.posts.publish.confirm_schedule') : $t('site.posts.publish.confirm_now')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={isDeleteOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('site.posts.confirm.delete.title')}</Dialog.Title>
      <Dialog.Description>{$t('site.posts.confirm.delete.description', { title: draft.title })}</Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (isDeleteOpen = false)} disabled={isDeleting}>
        {$t('site.manage.actions.cancel')}
      </Button>
      <Button variant="destructive" size="sm" onclick={confirmDelete} loading={isDeleting}>
        {$t('site.posts.confirm.delete.confirm')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
