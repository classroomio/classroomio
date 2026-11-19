<script lang="ts">
  import { onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import NewspaperIcon from '@lucide/svelte/icons/newspaper';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import RocketIcon from '@lucide/svelte/icons/rocket';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import * as Table from '@cio/ui/base/table';
  import { Empty } from '@cio/ui/custom/empty';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { Search } from '@cio/ui/custom/search';
  import { env } from '$env/dynamic/public';
  import { orgApi } from '$features/org/api/org.svelte';
  import SortSelect from '$features/ui/sort-select.svelte';
  import TablePagination from '$features/ui/table-pagination.svelte';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { siteApi } from '../../api/site.svelte';
  import { sitePostsApi } from '../../api/site-posts.svelte';
  import type { SitePostSummary } from '../../utils/types';
  import { findMemberLabel, formatFullDate } from '../manage/manage-utils';
  import PostsHomeDialog from './posts-home-dialog.svelte';
  import { POST_STATUS_BADGE_VARIANTS, POST_STATUS_FILTERS, formatPostPath, type PostStatusFilter } from './post-utils';

  const PAGE_SIZE = 20;

  let statusFilter = $state<PostStatusFilter>('all');
  let currentPage = $state(1);
  let isHomeOpen = $state(false);
  let isCreating = $state(false);
  let loadedOrgId = '';
  let pendingAction = $state<{ kind: 'delete' | 'unpublish'; post: SitePostSummary } | null>(null);
  let isActing = $state(false);

  const search = new DebouncedSearch({
    onApply: () => {
      currentPage = 1;
      void load();
    }
  });

  const list = $derived(sitePostsApi.list);
  const posts = $derived((list?.items ?? []) as SitePostSummary[]);
  const homePath = $derived(list?.homePath ?? 'blog');
  const isPaid = $derived(siteApi.overview?.plan.isPaid ?? true);
  const hasNoPosts = $derived(list !== null && list.counts.all === 0);
  const statusOptions = $derived(
    POST_STATUS_FILTERS.map((status) => ({
      value: status,
      label: $t(`site.posts.status.${status}`, { count: list?.counts[status] ?? 0 })
    }))
  );

  function load() {
    return sitePostsApi.load({
      status: statusFilter === 'all' ? undefined : statusFilter,
      q: search.applied || undefined,
      page: String(currentPage),
      limit: String(PAGE_SIZE)
    });
  }

  function editorHref(postId: string) {
    return resolve(`${$currentOrgPath}/site/posts/${postId}`, {});
  }

  function handleStatusChange(value: string) {
    statusFilter = value as PostStatusFilter;
    currentPage = 1;
    void load();
  }

  function handlePageChange(page: number) {
    currentPage = page;
    void load();
  }

  async function createPost() {
    isCreating = true;
    await goto(editorHref('new'));
    isCreating = false;
  }

  async function previewPost(post: SitePostSummary) {
    const previewWindow = window.open('about:blank', '_blank');
    const token = await sitePostsApi.createPreviewToken(post.id);

    if (!token || !previewWindow) {
      previewWindow?.close();

      return;
    }

    const previewBase = (env.PUBLIC_SITE_PREVIEW_URL || window.location.origin).replace(/\/$/, '');

    previewWindow.opener = null;
    previewWindow.location.href = `${previewBase}/_site-preview/post/${post.id}?token=${encodeURIComponent(token)}`;
  }

  async function publishNow(post: SitePostSummary) {
    const published = await sitePostsApi.publish(post.id);

    if (published) await load();
  }

  async function confirmPendingAction() {
    if (!pendingAction) return;

    isActing = true;

    const { kind, post } = pendingAction;
    const result = kind === 'delete' ? await sitePostsApi.remove(post.id) : await sitePostsApi.unpublish(post.id);

    isActing = false;

    if (!result) return;

    pendingAction = null;
    await load();
  }

  function handlePendingOpenChange(isOpen: boolean) {
    if (!isOpen && !isActing) pendingAction = null;
  }

  $effect(() => {
    const organizationId = $currentOrg.id;

    if (!organizationId || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    void load();
  });

  onDestroy(() => search.destroy());
</script>

<div class="flex flex-col gap-4">
  {#if siteApi.overview && !isPaid}
    <div class="ui:border-border ui:bg-muted/40 flex flex-col gap-1 rounded-lg border p-4 text-sm">
      <p class="font-medium">{$t('site.posts.plan_notice.title')}</p>
      <p class="ui:text-muted-foreground">{$t('site.posts.plan_notice.description')}</p>
    </div>
  {/if}

  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <Search
        class="w-64 max-w-full"
        placeholder={$t('site.posts.search_placeholder')}
        value={search.draft}
        onValueChange={(value) => search.input(value)}
      />
      <SortSelect options={statusOptions} value={statusFilter} onValueChange={handleStatusChange} />
    </div>
    <div class="flex items-center gap-2">
      <Button variant="outline" size="sm" onclick={() => (isHomeOpen = true)}>
        <SettingsIcon class="size-4" />
        {$t('site.posts.home.cta', { path: homePath })}
      </Button>
      <Button size="sm" onclick={createPost} loading={isCreating} disabled={!isPaid} data-testid="site-new-post">
        <PlusIcon class="size-4" />
        {$t('site.posts.new_post')}
      </Button>
    </div>
  </div>

  {#if hasNoPosts}
    <Empty
      title={$t('site.posts.empty.title')}
      description={$t('site.posts.empty.description', { path: homePath })}
      icon={NewspaperIcon}
      variant="page"
    >
      <Button size="sm" onclick={createPost} disabled={!isPaid}>
        <PlusIcon class="size-4" />
        {$t('site.posts.empty.cta')}
      </Button>
    </Empty>
  {:else}
    <div class="ui:border-border overflow-x-auto rounded-lg border">
      <Table.Root>
        <Table.Header>
          <Table.Row>
            <Table.Head>{$t('site.posts.columns.post')}</Table.Head>
            <Table.Head>{$t('site.posts.columns.status')}</Table.Head>
            <Table.Head>{$t('site.posts.columns.author')}</Table.Head>
            <Table.Head>{$t('site.posts.columns.tags')}</Table.Head>
            <Table.Head>{$t('site.posts.columns.length')}</Table.Head>
            <Table.Head class="w-12"><span class="sr-only">{$t('site.manage.columns.actions')}</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#if !list}
            {#each [0, 1, 2, 3] as index (index)}
              <Table.Row>
                <Table.Cell><Skeleton class="h-12 w-64" /></Table.Cell>
                <Table.Cell><Skeleton class="h-5 w-20" /></Table.Cell>
                <Table.Cell><Skeleton class="h-5 w-28" /></Table.Cell>
                <Table.Cell><Skeleton class="h-5 w-24" /></Table.Cell>
                <Table.Cell><Skeleton class="h-5 w-16" /></Table.Cell>
                <Table.Cell><Skeleton class="size-8" /></Table.Cell>
              </Table.Row>
            {/each}
          {:else if posts.length === 0}
            <Table.Row>
              <Table.Cell colspan={6} class="ui:text-muted-foreground py-10 text-center text-sm">
                {$t('site.posts.no_results')}
              </Table.Cell>
            </Table.Row>
          {:else}
            {#each posts as post (post.id)}
              {@const authorLabel = post.authorName ?? findMemberLabel(post.authorProfileId, orgApi.teamMembers)}
              <Table.Row data-testid="site-post-row">
                <Table.Cell>
                  <div class="flex items-center gap-3">
                    {#if post.cover}
                      <img src={post.cover.url} alt="" class="h-12 w-[72px] shrink-0 rounded-md border object-cover" />
                    {:else}
                      <div
                        class="ui:bg-muted flex h-12 w-[72px] shrink-0 items-center justify-center rounded-md border"
                      >
                        <NewspaperIcon class="ui:text-muted-foreground size-4" aria-hidden="true" />
                      </div>
                    {/if}
                    <div class="min-w-0">
                      <a href={editorHref(post.id)} class="line-clamp-2 font-medium hover:underline">{post.title}</a>
                      <code class="ui:text-muted-foreground text-xs">{formatPostPath(homePath, post.slug)}</code>
                    </div>
                  </div>
                </Table.Cell>
                <Table.Cell>
                  <Badge variant={POST_STATUS_BADGE_VARIANTS[post.status]}>
                    {$t(`site.posts.status_label.${post.status}`)}
                  </Badge>
                  {#if post.status === 'scheduled' && post.publishAt}
                    <p class="ui:text-muted-foreground mt-1 text-xs">{formatFullDate(post.publishAt)}</p>
                  {/if}
                </Table.Cell>
                <Table.Cell>
                  <div class="text-sm">
                    <p class="max-w-40 truncate">{authorLabel ?? '-'}</p>
                    <p class="ui:text-muted-foreground text-xs">
                      {post.publishAt ? formatFullDate(post.publishAt) : $t('site.posts.no_date')}
                    </p>
                  </div>
                </Table.Cell>
                <Table.Cell>
                  <div class="flex flex-wrap gap-1">
                    {#each post.tags as tag (tag.id)}
                      <Badge variant="outline">{tag.name}</Badge>
                    {/each}
                  </div>
                </Table.Cell>
                <Table.Cell class="ui:text-muted-foreground text-sm whitespace-nowrap">
                  {$t('site.posts.read_time', { count: post.readMinutes })}
                </Table.Cell>
                <Table.Cell>
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger>
                      <IconButton variant="secondary" aria-label={$t('site.manage.columns.actions')}>
                        <EllipsisVerticalIcon size={16} />
                      </IconButton>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content align="end">
                      <DropdownMenu.Item onclick={() => goto(editorHref(post.id))}>
                        <PencilIcon size={16} class="mr-2" />
                        {$t('site.manage.actions.edit')}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onclick={() => previewPost(post)}>
                        <ExternalLinkIcon size={16} class="mr-2" />
                        {$t('site.posts.actions.preview')}
                      </DropdownMenu.Item>
                      <DropdownMenu.Separator />
                      {#if post.status === 'draft'}
                        <DropdownMenu.Item onclick={() => publishNow(post)} disabled={!isPaid}>
                          <RocketIcon size={16} class="mr-2" />
                          {$t('site.posts.actions.publish_now')}
                        </DropdownMenu.Item>
                      {:else}
                        <DropdownMenu.Item onclick={() => (pendingAction = { kind: 'unpublish', post })}>
                          <EyeOffIcon size={16} class="mr-2" />
                          {$t('site.posts.actions.unpublish')}
                        </DropdownMenu.Item>
                      {/if}
                      <DropdownMenu.Item
                        class="ui:text-destructive"
                        onclick={() => (pendingAction = { kind: 'delete', post })}
                      >
                        <Trash2Icon size={16} class="mr-2" />
                        {$t('site.manage.actions.delete')}
                      </DropdownMenu.Item>
                    </DropdownMenu.Content>
                  </DropdownMenu.Root>
                </Table.Cell>
              </Table.Row>
            {/each}
          {/if}
        </Table.Body>
      </Table.Root>
    </div>

    {#if list && list.total > PAGE_SIZE}
      <TablePagination count={list.total} perPage={PAGE_SIZE} page={currentPage} onPageChange={handlePageChange} />
    {/if}
  {/if}
</div>

<PostsHomeDialog bind:open={isHomeOpen} {homePath} onSaved={load} />

<Dialog.Root open={pendingAction !== null} onOpenChange={handlePendingOpenChange}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t(`site.posts.confirm.${pendingAction?.kind ?? 'delete'}.title`)}</Dialog.Title>
      <Dialog.Description>
        {$t(`site.posts.confirm.${pendingAction?.kind ?? 'delete'}.description`, {
          title: pendingAction?.post.title ?? ''
        })}
      </Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (pendingAction = null)} disabled={isActing}>
        {$t('site.manage.actions.cancel')}
      </Button>
      <Button variant="destructive" size="sm" onclick={confirmPendingAction} loading={isActing}>
        {$t(`site.posts.confirm.${pendingAction?.kind ?? 'delete'}.confirm`)}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
