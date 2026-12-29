<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import HistoryIcon from '@lucide/svelte/icons/history';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import FileDownIcon from '@lucide/svelte/icons/file-down';
  import FolderInputIcon from '@lucide/svelte/icons/folder-input';
  import TrashIcon from '@lucide/svelte/icons/trash-2';
  import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
  import LayoutTemplateIcon from '@lucide/svelte/icons/layout-template';
  import StarIcon from '@lucide/svelte/icons/star';
  import LoaderIcon from '@lucide/svelte/icons/loader';
  import XIcon from '@lucide/svelte/icons/x';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { goto, replaceState } from '$app/navigation';
  import { page } from '$app/stores';
  import { resolve } from '$app/paths';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import { Button } from '@cio/ui/base/button';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import type { Content, TiptapEditor } from '@cio/ui/custom/editor';
  import { KbPageCommentMark, KbPageLinkMark, TABLE_OF_CONTENTS_INITIAL_CONTENT } from '@cio/ui/custom/editor';
  import { Badge } from '@cio/ui/base/badge';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { TextEditor } from '$features/ui';
  import { SvelteMap } from 'svelte/reactivity';
  import BlockEditor from '$features/block/components/block-editor.svelte';
  import BlockReader from '$features/block/components/block-reader.svelte';
  import { BlockListApi } from '$features/block/api/block-list.svelte';
  import { setNoteEditorExtras } from '$features/block/utils/block-host';
  import { toBlockViewModel } from '$features/block/utils/block-list-utils';
  import type { BlockEditHost, BlockVideoPlayerProps, BlockViewHost } from '$features/block/utils/types';
  import PublicBlockVideoPlayer from '$features/course/components/public/public-block-video-player.svelte';
  import {
    createKbPageBlockOwner,
    KB_PAGE_BLOCK_LOCALE,
    KB_PAGE_BLOCK_SPACING_CLASS,
    KB_PAGE_DOCK_BLOCK_TYPES
  } from '../utils/kb-page-block-owner';
  import { kbPageBlockApi } from '../api/kb-page-block.svelte';
  import { kbSiteApi } from '../api/kb-site.svelte';
  import { readKbHeadingFragment } from '@cio/utils/functions/kb-heading-anchors';
  import KbHeadingCopyLink from '../components/kb-heading-copy-link.svelte';
  import KbPageSectionPicker from '../components/kb-page-section-picker.svelte';
  import { revealLocationKbHeading } from '../utils/kb-heading-anchor-dom';
  import { kbPageLinkOrigins } from '../utils/kb-page-public-url';
  import { parseKbPageUrl, resolveKbSectionLink, type KbPageSectionPickRequest } from '../utils/kb-section-link-utils';
  import { sidePanel } from '$features/side-panel';
  import { tagApi } from '$features/tag/api';
  import { currentOrgPath, currentOrg, currentOrgId } from '$lib/utils/store/org';
  import { profile, profileId } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi, kbCitationsApi, kbPageCommentsApi, kbSourcesApi } from '../api';
  import KbPageSyncedChip from '../components/sources/kb-page-synced-chip.svelte';
  import KbPageSyncedNotice from '../components/sources/kb-page-synced-notice.svelte';
  import { kbSourceProviderName } from '../utils/kb-source-utils';
  import { orgApi } from '$features/org/api/org.svelte';
  import type { MentionItem } from '@cio/ui/custom/mention-popover';
  import KbPageShareDialog from '../components/kb-page-share-dialog.svelte';
  import KbPageTagPicker from '../components/kb-page-tag-picker.svelte';
  import KbPageVersionHistory from '../components/kb-page-version-history.svelte';
  import KbPageCommentSelection from '../components/kb-page-comment-selection.svelte';
  import KbPageEmptyPagePicker, { type KbPageEmptyPageOption } from '../components/kb-page-empty-page-picker.svelte';
  import KbPageConvertCourseDialog from '../components/kb-page-convert-course-dialog.svelte';
  import KbPageTemplatesDialog from '../components/kb-page-templates-dialog.svelte';
  import KbPageBlockSurface from '../components/kb-page-block-surface.svelte';
  import KbPageSubpages from '../components/kb-page-subpages.svelte';
  import KbPagePageChrome from '../components/kb-page-page-chrome.svelte';
  import KbPageProperties from '../components/kb-page-properties.svelte';
  import LockIcon from '@lucide/svelte/icons/lock';
  import { isOrgAdmin, isOrgTeamMember } from '$lib/utils/store/org';
  import { kbPublishToastKey } from '../utils/kb-space-utils';
  import KbPageActionRow from '../components/kb-page-action-row.svelte';
  import KbPageDetailsPanel from '../components/kb-page-details-panel.svelte';
  import KbPageMoveDialog from '../components/kb-page-move-dialog.svelte';
  import { planKbPageMove, type KbSidebarDropTarget } from '../utils/kb-sidebar-dnd-utils';
  import KbPageDriftNotice from '../components/kb-page-drift-notice.svelte';
  import KbPageCreateLessonDialog from '../components/kb-page-create-lesson-dialog.svelte';
  import GraduationCapIcon from '@lucide/svelte/icons/graduation-cap';
  import { pageBreadcrumbs } from '$features/ui/navigation/page-breadcrumbs.svelte';
  import {
    listKbPageAncestors,
    kbPageReaderLabelKey,
    readKbPageSpace,
    rememberRecentKbPage,
    searchKbPages
  } from '../utils/kb-page-navigation-utils';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import { KB_PAGE_COMMENTS_PANEL_ID, openKbPageCommentsPanel, toggleKbPageCommentsPanel } from '../panel';
  import { kbPageCommentsBridge } from '../utils/kb-page-comments-bridge.svelte';
  import {
    applyCommentMarkToHtml,
    buildCommentAnchor,
    createThreadId,
    readCommentQuote,
    reapplyCommentMarkInEditor,
    scrollToCommentAnchor,
    stripCommentMarkFromHtml,
    syncActiveCommentMark,
    toCommentAnchor
  } from '../utils/comment-utils';
  import {
    isKbPageBlocksEmpty,
    holdKbPageScrollAnchor,
    readKbPageScrollAnchor,
    resolveKbPageOpeningMode,
    toKbPageReadingBlocks
  } from '../utils/kb-page-mode-utils';
  import { kbPageModeBridge } from '../utils/kb-page-mode.svelte';
  import { connectKbPageCommentStream } from '../utils/comment-stream';
  import { isKbPageContentEmpty } from '../utils/kb-page-content-utils';
  import { kbPageCoverUrl, pickDefaultKbPageCover } from '../utils/kb-page-covers';
  import type { TKbPageCommentAnchor } from '@cio/utils/validation/kb';
  import type {
    KbPageBacklink,
    KbPageCitingLesson,
    KbPageCommentThread,
    KbPageDetail,
    KbPageMode,
    KbPageShareVisibility,
    KbPageSyncedFrom,
    SidebarKbPageItem
  } from '../utils/types';

  interface Props {
    kbPageId: string;
  }

  let { kbPageId: requestedKbPageId }: Props = $props();

  let kbPageId = $state('');
  let loadRequestId = 0;

  let title = $state('');
  let content = $state('');
  let coverImageUrl = $state<string | null>(null);
  let pageIcon = $state<string | null>(null);
  let isSavingCover = $state(false);
  let kbPageOrigin = $state<'organization' | 'lesson_capture' | null>(null);
  let kbPageVisibility = $state<KbPageShareVisibility>('private');
  let kbPageSlug = $state<string | null>(null);
  let kbPageDetail = $state<KbPageDetail | null>(null);
  let isPublishing = $state(false);
  let convertedCourseId = $state<string | null>(null);
  let isFavorited = $state(false);
  let childKbPages = $state<Array<{ id: string; title: string; sortOrder?: number; updatedAt?: string }>>([]);
  let kbPageOwnerId = $state('');
  let isTemplateKbPage = $state(false);
  let ownerFullname = $state<string | null>(null);
  let updatedAt = $state<string | null>(null);
  let createdAt = $state<string | null>(null);
  let updatedByFullname = $state<string | null>(null);
  let kbPageParentId = $state<string | null>(null);
  let linkedFrom = $state<KbPageBacklink[]>([]);
  let detailsOpen = $state(false);
  let showMoveDialog = $state(false);
  let publicPageViews = $state(0);
  let readerFeedback = $state({ helpful: 0, notHelpful: 0 });
  let canWrite = $state(true);
  let syncedFrom = $state<KbPageSyncedFrom | null>(null);
  let showSyncedNudge = $state(false);
  let isDetaching = $state(false);
  const canEditContent = $derived(canWrite && !syncedFrom);
  let mode = $state<KbPageMode>('view');
  let modeKbPageId = '';
  let pageScroller = $state<HTMLElement | undefined>();
  const isEditing = $derived(canEditContent && mode === 'edit');

  const SYNCED_EDIT_KEYS = new Set(['Backspace', 'Delete', 'Enter']);

  function handleSyncedKeydown(event: KeyboardEvent) {
    if (!syncedFrom || event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key.length === 1 || SYNCED_EDIT_KEYS.has(event.key)) {
      showSyncedNudge = true;
    }
  }

  async function handleDetachFromSource() {
    isDetaching = true;
    const detached = await kbSourcesApi.detachPage(kbPageId);
    isDetaching = false;
    if (!detached) return;

    syncedFrom = null;
    showSyncedNudge = false;
    blockEditorKey += 1;
  }
  let selectedTagIds = $state<string[]>([]);
  let isTagPopoverOpen = $state(false);
  let showShareDialog = $state(false);
  let moreMenuOpen = $state(false);
  let isLoading = $state(true);
  let isSaving = $state(false);
  let isSavingTags = $state(false);
  let loadError = $state<string | null>(null);
  let showVersionHistory = $state(false);
  let showDeleteDialog = $state(false);
  let showConvertCourseDialog = $state(false);
  let showTemplatesDialog = $state(false);
  let focusNoteBlockId: string | null = null;
  let isCreatingFirstNote = false;
  let isDeleting = $state(false);
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let titleSaveTimer: ReturnType<typeof setTimeout> | null = null;
  let editor = $state<TiptapEditor | undefined>();
  let editorRoot = $state<HTMLElement | undefined>();
  let activeThreadId = $state<string | null>(null);
  let pendingComposer = $state<{
    threadId: string;
    anchor: TKbPageCommentAnchor;
    draft: string;
  } | null>(null);
  let submittingThreadId: string | null = null;
  let disconnectCommentStream: (() => void) | null = null;
  let emptyPagePickerDismissed = $state(false);
  let importInputRef = $state<HTMLInputElement | null>(null);
  let isImporting = $state(false);
  let blocksRoot = $state<HTMLElement | undefined>();
  let blockEditorKey = $state(0);

  let kbPageBlockList = $state.raw(new BlockListApi());
  const noteEditors = new SvelteMap<string, TiptapEditor>();
  const blockSpacingClass = KB_PAGE_BLOCK_SPACING_CLASS;
  const isBlockPage = $derived(kbPageOrigin === 'organization');
  const commentRoot = $derived(isBlockPage ? blocksRoot : editorRoot);
  const pageIsEmpty = $derived(isBlockPage ? kbPageBlockList.blocks.length === 0 : isKbPageContentEmpty(content));
  const blockEditHost = $derived<BlockEditHost>({ kbPageId });
  const blockViewHost: BlockViewHost = { videoPlayer: kbPageVideoPlayer };
  const viewBlocks = $derived(
    toKbPageReadingBlocks(kbPageBlockList.blocks.map((block) => toBlockViewModel(block, KB_PAGE_BLOCK_LOCALE)))
  );
  const convertBlocks = $derived(
    kbPageBlockList.blocks.map((block) => ({
      id: block.id,
      type: block.type,
      content: block.contents[KB_PAGE_BLOCK_LOCALE] ?? ''
    }))
  );

  const showEmptyPagePicker = $derived(
    isEditing && isBlockPage && !isLoading && !loadError && pageIsEmpty && !emptyPagePickerDismissed
  );

  const mentionItems = $derived.by((): MentionItem[] =>
    orgApi.teamMembers
      .filter((member) => member.profileId)
      .map((member) => ({
        id: member.profileId!,
        label: member.fullname || member.email,
        type: 'user'
      }))
  );

  const canComment = $derived(!isLoading && !loadError && (canWrite || kbPageVisibility !== 'private'));
  const commentsPanelOpen = $derived(sidePanel.activePanelId === KB_PAGE_COMMENTS_PANEL_ID);
  const commentExtensions = [KbPageCommentMark];
  let sectionPickRequest = $state<KbPageSectionPickRequest | null>(null);

  const kbPageLinkExtension = KbPageLinkMark.configure({
    groupTitle: t.get('kb.slash.link_to_page'),
    sectionGroupTitle: t.get('kb.slash.link_to_section'),
    searchPages: (query) =>
      searchKbPages(kbApi.sidebarKbPages, query, { excludeId: kbPageId, limit: 5 }).map((kbPage) => ({
        id: kbPage.id,
        title: displayKbPageTitle(kbPage.title),
        href: kbPageHref(kbPage.id)
      })),
    onOpen: openKbPageLink,
    onPickSection: (editor, target) => {
      sectionPickRequest = { editor, target, position: editor.state.selection.from };
    },
    resolvePastedUrl: resolvePastedKbPageUrl
  });

  /** Opens a page link; a link to a section opens at the heading's stable id, which the page shows as its anchor. */
  function openKbPageLink(target: { id: string; href: string; headingId: string | null }) {
    const fragment = target.headingId ?? readKbHeadingFragment(target.href);
    const pageHref = kbPageHref(target.id);

    void goto(fragment ? `${pageHref}#${encodeURIComponent(fragment)}` : pageHref);
  }

  function resolvePastedKbPageUrl(url: string) {
    const sitePath = kbSiteApi.settingsLoaded ? kbSiteApi.settings.address.path : null;
    const parsed = parseKbPageUrl(url, {
      origins: kbPageLinkOrigins($currentOrg),
      pages: kbApi.sidebarKbPages,
      sitePath
    });
    if (!parsed) return null;

    const pageTarget = {
      id: parsed.page.id,
      title: displayKbPageTitle(parsed.page.title),
      href: kbPageHref(parsed.page.id)
    };
    if (!parsed.fragment) return Promise.resolve(pageTarget);

    return kbPageBlockApi
      .listHeadings({ kbPageId: parsed.page.id })
      .then((headings) => resolveKbSectionLink(pageTarget, headings, parsed.fragment));
  }

  function handleReaderLinkClick(event: MouseEvent) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const link =
      event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-kb-page-link]') : null;
    const linkedKbPageId = link?.getAttribute('data-kb-page-link');
    if (!link || !linkedKbPageId) return;

    event.preventDefault();
    openKbPageLink({
      id: linkedKbPageId,
      href: link.getAttribute('href') ?? '',
      headingId: link.getAttribute('data-kb-heading')
    });
  }

  function kbSectionUrl(anchor: string) {
    const url = new URL(kbPageHref(kbPageId), window.location.origin);
    url.hash = anchor;

    return url.href;
  }

  const DETAILS_OPEN_STORAGE_KEY = 'kb-page-details-open';

  const breadcrumbTitle = $derived(title.trim() || defaultKbPageTitle);

  setNoteEditorExtras({
    extensions: [...commentExtensions, kbPageLinkExtension],
    bare: true,
    placeholderKey: 'kb.editor.note_placeholder',
    onReady: (blockId, noteEditor) => {
      noteEditors.set(blockId, noteEditor);
      if (blockId !== focusNoteBlockId) return;

      focusNoteBlockId = null;
      noteEditor.commands.focus('end');
    },
    onDestroy: (blockId) => noteEditors.delete(blockId)
  });

  /**
   * The editor holding the current text selection: the page editor of a lesson note, or the Note block being edited.
   */
  function selectionEditor(): TiptapEditor | undefined {
    if (!isBlockPage) return editor;

    const anchorNode = window.getSelection()?.anchorNode ?? null;

    return [...noteEditors.values()].find((noteEditor) => anchorNode && noteEditor.view.dom.contains(anchorNode));
  }

  async function loadBlocks() {
    await kbPageBlockList.load(createKbPageBlockOwner(kbPageId));
    blockEditorKey += 1;
  }

  async function loadBlockList(targetKbPageId: string) {
    const nextBlockList = new BlockListApi();
    await Promise.all([kbPageBlockList.flush(), nextBlockList.load(createKbPageBlockOwner(targetKbPageId))]);

    return nextBlockList;
  }

  /** Resolves once the cover is cached or after `timeoutMs`, so the page and its cover appear together. */
  function preloadCover(url: string, timeoutMs = 600) {
    return new Promise<void>((resolve) => {
      const image = new Image();
      const timer = setTimeout(resolve, timeoutMs);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      image.onload = done;
      image.onerror = done;
      image.src = url;
    });
  }
  const defaultKbPageTitle = $derived(t.get('kb.org.new_page_title'));
  const kbPageTitle = $derived(resolvePersistedTitle(title));

  function resolvePersistedTitle(displayTitle: string) {
    const trimmedTitle = displayTitle.trim();

    return trimmedTitle || defaultKbPageTitle;
  }

  function normalizeTitleForDisplay(storedTitle: string) {
    if (storedTitle.trim() === defaultKbPageTitle) {
      return '';
    }

    return storedTitle;
  }

  async function loadKbPage(targetKbPageId: string) {
    const requestId = ++loadRequestId;
    const hasPageOnScreen = Boolean(kbPageId) && !loadError;
    if (!hasPageOnScreen) {
      isLoading = true;
    }

    const kbPage = await kbApi.getKbPage(targetKbPageId);
    if (requestId !== loadRequestId) return;

    if (!kbPage) {
      loadError = t.get('kb.editor.load_error');
      kbPageId = targetKbPageId;
      isLoading = false;
      return;
    }

    const nextCanWrite = kbPage.canWrite ?? kbPage.ownerId === $profile.id;
    const coverUrl = kbPage.coverImageUrl ?? kbPageCoverUrl(pickDefaultKbPageCover(kbPage.id).id);
    const blockListPromise = kbPage.origin === 'organization' ? loadBlockList(targetKbPageId) : Promise.resolve(null);
    const tagIdsPromise =
      kbPage.origin === 'organization' && nextCanWrite
        ? Promise.all([tagApi.ensureTagGroups(), kbApi.getKbPageTags(targetKbPageId)]).then(([, tags]) =>
            tags.map((tag) => tag.id)
          )
        : Promise.resolve(null);
    const [nextBlockList, nextTagIds] = await Promise.all([blockListPromise, tagIdsPromise, preloadCover(coverUrl)]);
    if (requestId !== loadRequestId) return;

    kbPageId = targetKbPageId;
    loadError = null;
    emptyPagePickerDismissed = false;
    title = normalizeTitleForDisplay(kbPage.title);
    content = kbPage.content;
    coverImageUrl = kbPage.coverImageUrl ?? null;
    pageIcon = kbPage.icon ?? null;
    kbPageOrigin = kbPage.origin;
    kbPageVisibility = kbPage.visibility === 'private' ? 'private' : 'team';
    kbPageDetail = kbPage;
    kbPageSlug = kbPage.slug ?? null;
    convertedCourseId = kbPage.convertedCourseId ?? null;
    isFavorited = kbPage.isFavorited ?? false;
    childKbPages = kbPage.children ?? [];
    kbPageOwnerId = kbPage.ownerId;
    isTemplateKbPage = kbPage.isTemplate ?? false;
    ownerFullname = kbPage.ownerFullname;
    updatedAt = kbPage.updatedAt ?? null;
    createdAt = kbPage.createdAt ?? null;
    updatedByFullname = kbPage.updatedByFullname ?? null;
    kbPageParentId = kbPage.parentId ?? null;
    linkedFrom = kbPage.linkedFrom ?? [];
    publicPageViews = kbPage.publicPageViews ?? 0;
    readerFeedback = kbPage.readerFeedback;
    canWrite = nextCanWrite;
    syncedFrom = kbPage.syncedFrom ?? null;
    showSyncedNudge = false;

    if (nextBlockList) {
      kbPageBlockList = nextBlockList;
      blockEditorKey += 1;
    }

    if (modeKbPageId !== targetKbPageId) {
      modeKbPageId = targetKbPageId;
      const isEmpty = nextBlockList
        ? isKbPageBlocksEmpty(readBlockContents(nextBlockList))
        : isKbPageContentEmpty(kbPage.content);
      const isPersonal = isPersonalNote(kbPage, nextCanWrite);
      const requestedMode = $page.url.searchParams.get('mode');
      mode = resolveKbPageOpeningMode({
        canEditContent: nextCanWrite && !kbPage.syncedFrom,
        requestedMode,
        isTemplate: kbPage.isTemplate ?? false,
        isPersonalNote: isPersonal,
        isEmpty
      });
      syncModeParam();
    }

    if (nextTagIds) {
      selectedTagIds = nextTagIds;
    }

    isLoading = false;
    if (kbPage.origin === 'organization' && !kbPage.isTemplate && $isOrgTeamMember) {
      void kbCitationsApi.loadPageLessons(targetKbPageId);
    }
    rememberRecentKbPage($currentOrg.id, targetKbPageId);
    void orgApi.ensureOrgTeam();
    await kbPageCommentsApi.listThreads(kbPageId);
    focusThreadFromQuery();
  }

  /** A page only its owner reads: a lesson note or a private page outside every space. */
  function isPersonalNote(kbPage: KbPageDetail, viewerCanWrite: boolean) {
    if (kbPage.origin === 'lesson_capture') return viewerCanWrite;

    return kbPage.visibility === 'private' && !kbPage.spaceId && kbPage.ownerId === $profile.id;
  }

  function readBlockContents(blockList: BlockListApi) {
    return blockList.blocks.map((block) => ({ type: block.type, content: block.contents[KB_PAGE_BLOCK_LOCALE] ?? '' }));
  }

  /** Keeps `?mode=edit` in the address while editing, so a reload reopens the editor and reading drops it. */
  function syncModeParam() {
    const url = new URL(window.location.href);
    if (isEditing) {
      url.searchParams.set('mode', 'edit');
    } else {
      url.searchParams.delete('mode');
    }
    if (url.href === window.location.href) return;

    replaceState(url, $page.state);
  }

  /** Switches between reading and editing in place, keeping the block at the top of the viewport where it was. */
  async function setMode(nextMode: KbPageMode) {
    if (nextMode === mode || (nextMode === 'edit' && !canEditContent)) return;

    const scroller = pageScroller;
    const scrollAnchor = scroller ? readKbPageScrollAnchor(scroller) : null;

    if (nextMode === 'view') {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      window.getSelection()?.removeAllRanges();
      void savePendingEdits();
    }

    mode = nextMode;
    syncModeParam();
    await tick();
    if (scroller) holdKbPageScrollAnchor(scroller, scrollAnchor);
  }

  function toggleMode() {
    void setMode(mode === 'edit' ? 'view' : 'edit');
  }

  const kbPageSpace = $derived(kbPageDetail ? readKbPageSpace(kbPageDetail) : null);
  const readerLabelKey = $derived(
    kbPageDetail ? kbPageReaderLabelKey(kbPageDetail, kbPageOwnerId === $profile.id) : 'kb.details.audience_private'
  );

  const canPublish = $derived(
    canWrite && $isOrgTeamMember && Boolean(kbPageDetail?.spaceId) && !kbPageDetail?.isTemplate
  );

  const canUseLessons = $derived(isBlockPage && !isTemplateKbPage && $isOrgTeamMember);
  const pageLessons = $derived(
    canUseLessons && kbCitationsApi.pageLessonsKbPageId === kbPageId ? kbCitationsApi.pageLessons : null
  );
  const hasOutdatedLessons = $derived((pageLessons?.outdatedLessonCount ?? 0) > 0);
  const LESSONS_REFRESH_DELAY_MS = 1500;
  let lessonsRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  let lessonsRefreshBlocks: unknown = null;

  $effect(() => {
    const blocks = kbPageBlockList.blocks;
    const isSaving = kbPageBlockList.hasPendingEdits;
    if (!canUseLessons || !kbPageBlockList.isReady || isSaving) return;

    const isFirstSettle = lessonsRefreshBlocks === null;
    lessonsRefreshBlocks = blocks;
    const citedPageId = untrack(() => (pageLessons && pageLessons.lessonCount > 0 ? kbPageId : null));
    if (isFirstSettle || !citedPageId) return;

    if (lessonsRefreshTimer) clearTimeout(lessonsRefreshTimer);
    lessonsRefreshTimer = setTimeout(() => {
      lessonsRefreshTimer = null;
      void kbCitationsApi.loadPageLessons(citedPageId);
    }, LESSONS_REFRESH_DELAY_MS);
  });
  let showCreateLessonDialog = $state(false);
  let isConfirmingLessons = $state(false);

  function lessonEditorHref(lesson: Pick<KbPageCitingLesson, 'courseId' | 'lessonId'>) {
    return resolve(`/courses/${lesson.courseId}/lessons/${lesson.lessonId}?mode=edit`, {});
  }

  function handleOpenLesson(lesson: KbPageCitingLesson) {
    void goto(lessonEditorHref(lesson));
  }

  async function handleConfirmLessons() {
    isConfirmingLessons = true;
    const confirmed = await kbCitationsApi.confirmPageLessons(kbPageId);
    isConfirmingLessons = false;

    if (!confirmed) {
      snackbar.error('kb.lessons.confirm_error');
      return;
    }

    snackbar.success('kb.lessons.confirm_success');
    void kbApi.listReview();
  }

  function openDetails() {
    if (!detailsOpen) toggleDetails();
  }

  function applyKbPageDetail(updated: KbPageDetail) {
    kbPageDetail = { ...updated, children: kbPageDetail?.children ?? [] };
    kbPageSlug = updated.slug ?? null;
  }

  async function handlePublish() {
    if (!kbPageDetail) return;

    isPublishing = true;
    const published = await kbApi.publishKbPage(kbPageId);
    isPublishing = false;

    if (!published) {
      snackbar.error('kb.publish.error');
      return;
    }

    applyKbPageDetail(published as KbPageDetail);
    snackbar.success(kbPublishToastKey(published.spaceVisibility));
  }

  async function handleMoveToDraft() {
    const drafted = await kbApi.unpublishKbPage(kbPageId);

    if (!drafted) {
      snackbar.error('kb.publish.unpublish_error');
      return;
    }

    applyKbPageDetail(drafted as KbPageDetail);
    snackbar.success('kb.publish.unpublish_success');
  }

  function focusThreadFromQuery() {
    const threadId = $page.url.searchParams.get('thread');

    if (!threadId) {
      return;
    }

    const thread = kbPageCommentsApi.threads.find((item) => item.id === threadId);

    if (!thread) {
      return;
    }

    activeThreadId = thread.id;

    if (thread.status === 'resolved') {
      handleScrollToThread(thread);
    }
  }

  function handleDocumentVisibilityChange() {
    if (document.visibilityState === 'visible' && kbPageId) {
      void kbPageCommentsApi.listThreads(kbPageId);
    }
  }

  function toggleCommentsPanel() {
    if (commentsPanelOpen) {
      sidePanel.close();
      return;
    }

    toggleKbPageCommentsPanel();
  }

  function syncCommentsBridge() {
    kbPageCommentsBridge.bindEditorContext({
      kbPageId,
      canComment,
      currentUserId: $profileId,
      mentionItems,
      handlers: {
        onSelectThread: (threadId) => {
          activeThreadId = threadId;
        },
        onRequestScroll: handleScrollToThread,
        onSubmitPending: handleSubmitPendingComment,
        onCancelPending: handleCancelPendingComment,
        onResolveThread: handleResolveThread,
        onReopenThread: handleReopenThread
      }
    });
    kbPageCommentsBridge.activeThreadId = activeThreadId;

    if (kbPageCommentsBridge.pendingComposer !== pendingComposer) {
      kbPageCommentsBridge.pendingComposer = pendingComposer;
    }
  }

  $effect(() => {
    activeThreadId;
    pendingComposer;
    canComment;
    mentionItems;
    syncCommentsBridge();
  });

  $effect(() => {
    if (commentsPanelOpen || !pendingComposer) return;

    untrack(() => {
      const draft = (kbPageCommentsBridge.pendingComposer ?? pendingComposer)?.draft ?? '';
      if (!draft.trim()) handleCancelPendingComment();
    });
  });

  onDestroy(() => {
    kbPageCommentsBridge.reset();
    kbPageCommentsApi.reset();
    disconnectCommentStream?.();
    disconnectCommentStream = null;

    if (saveTimer) {
      clearTimeout(saveTimer);
    }

    if (titleSaveTimer) {
      clearTimeout(titleSaveTimer);
    }

    if (lessonsRefreshTimer) {
      clearTimeout(lessonsRefreshTimer);
    }
  });

  async function persistTags(nextTagIds: string[]) {
    isSavingTags = true;
    const tags = await kbApi.updateKbPageTags(kbPageId, nextTagIds);
    isSavingTags = false;

    if (!tags) {
      snackbar.error('kb.tags.save_error');
      return;
    }

    selectedTagIds = tags.map((tag) => tag.id);
  }

  function toggleTagSelection(tagId: string) {
    const nextTagIds = selectedTagIds.includes(tagId)
      ? selectedTagIds.filter((id) => id !== tagId)
      : [...selectedTagIds, tagId];

    selectedTagIds = nextTagIds;
    void persistTags(nextTagIds);
  }

  function removeSelectedTag(tagId: string) {
    selectedTagIds = selectedTagIds.filter((id) => id !== tagId);
    void persistTags(selectedTagIds);
  }

  const selectedTagChips = $derived.by(() => {
    const allTags = tagApi.tagGroups.flatMap((group) => group.tags);
    const tagById = new Map(allTags.map((tag) => [tag.id, tag]));

    return selectedTagIds
      .map((tagId) => tagById.get(tagId))
      .filter((tag): tag is NonNullable<typeof tag> => Boolean(tag));
  });

  async function persistContent(targetKbPageId: string, nextContent: string) {
    isSaving = true;
    await kbApi.updateKbPage(targetKbPageId, { content: nextContent });
    isSaving = false;
  }

  async function persistTitle(targetKbPageId: string, nextTitle: string) {
    isSaving = true;
    const updated = await kbApi.updateKbPage(targetKbPageId, { title: nextTitle });
    isSaving = false;

    if (!updated) {
      await kbApi.listSidebar();
    }
  }

  function scheduleContentSave(nextContent: Content) {
    if (!canWrite) return;

    const html = `${nextContent}`;
    content = html;

    if (saveTimer) {
      clearTimeout(saveTimer);
    }

    const targetKbPageId = kbPageId;
    saveTimer = setTimeout(() => {
      void persistContent(targetKbPageId, html);
    }, 800);
  }

  function scheduleTitleSave(event: Event) {
    if (!canWrite) return;

    const input = event.currentTarget;
    if (!(input instanceof HTMLTextAreaElement)) return;

    const nextTitle = input.value;
    title = nextTitle;
    const persistedTitle = resolvePersistedTitle(nextTitle);
    kbApi.setSidebarKbPageTitle(kbPageId, persistedTitle);

    if (titleSaveTimer) {
      clearTimeout(titleSaveTimer);
    }

    const targetKbPageId = kbPageId;
    titleSaveTimer = setTimeout(() => {
      void persistTitle(targetKbPageId, persistedTitle);
    }, 500);
  }

  async function handleDeleteKbPage() {
    isDeleting = true;
    const deleted = await kbApi.deleteKbPage(kbPageId);
    isDeleting = false;

    if (!deleted) {
      snackbar.error('kb.editor.delete_error');
      return;
    }

    snackbar.success('kb.editor.delete_success');
    showDeleteDialog = false;
    void goto(resolve(`${$currentOrgPath}/kb`, {}));
  }

  async function handleVersionRestore(restoredContent: string) {
    showVersionHistory = false;

    if (!isBlockPage) {
      content = restoredContent;
      return;
    }

    await loadKbPage(kbPageId);
  }

  function handleEditorReady(nextEditor: TiptapEditor) {
    editor = nextEditor;
    editorRoot = nextEditor.view.dom as HTMLElement;
  }

  /** Leaves the picker for an empty note on block pages, so the author can start typing. */
  async function dismissEmptyPagePicker() {
    emptyPagePickerDismissed = true;

    if (!isBlockPage) {
      editor?.commands.focus('end');
      return;
    }

    if (isCreatingFirstNote || kbPageBlockList.blocks.length > 0) return;

    isCreatingFirstNote = true;
    const note = await kbPageBlockList.insert('note', 0, { data: {}, content: '' }, KB_PAGE_BLOCK_LOCALE);
    isCreatingFirstNote = false;
    if (note) focusNoteBlockId = note.id;
  }

  async function handleEmptyPageOption(option: KbPageEmptyPageOption) {
    if (option === 'empty') {
      await dismissEmptyPagePicker();
      return;
    }

    if (option === 'table_of_contents') {
      emptyPagePickerDismissed = true;
      await kbPageBlockApi.create({ kbPageId }, { type: 'note', data: {}, content: TABLE_OF_CONTENTS_INITIAL_CONTENT });
      await loadBlocks();
      return;
    }

    if (option === 'templates') {
      showTemplatesDialog = true;
      return;
    }

    importInputRef?.click();
  }

  async function handleTemplateApplied() {
    await Promise.all([loadKbPage(kbPageId), kbApi.listSidebar()]);
    await setMode('edit');
  }

  async function handleImportFile(file: File) {
    isImporting = true;
    const importedKbPage = await kbApi.importKbPage(file);
    isImporting = false;

    if (!importedKbPage) {
      snackbar.error('kb.org.import_error');
      return;
    }

    if (pageIsEmpty) {
      await kbApi.deleteKbPage(kbPageId);
    }

    snackbar.success('kb.org.import_success');
    emptyPagePickerDismissed = true;
    await goto(resolve(`${$currentOrgPath}/kb/${importedKbPage.id}?mode=edit`, {}));
  }

  function handleImportInputChange(event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;

    const file = input.files?.[0];
    input.value = '';

    if (!file) return;

    void handleImportFile(file);
  }

  async function handleConvertToTemplate() {
    const converted = await kbApi.convertToTemplate(kbPageId);

    if (!converted) {
      snackbar.error('kb.templates.convert_error');
      return;
    }

    snackbar.success('kb.templates.convert_copy_success');
    await kbApi.refreshList();
    await kbApi.listTemplates();
  }

  async function handleToggleFavorite() {
    if (isFavorited) {
      await kbApi.unfavoriteKbPage(kbPageId);
      isFavorited = false;
      snackbar.success('kb.favorite.remove');
    } else {
      await kbApi.favoriteKbPage(kbPageId);
      isFavorited = true;
      snackbar.success('kb.favorite.add');
    }

    await kbApi.listSidebar();
  }

  async function handleIconChange(nextIcon: string | null) {
    const updated = await kbApi.updateKbPage(kbPageId, { icon: nextIcon });

    if (!updated) {
      snackbar.error('kb.page.icon_picker.error');
      return;
    }

    pageIcon = updated.icon ?? null;
  }

  async function handleCoverSelected(url: string) {
    isSavingCover = true;
    const updated = await kbApi.updateKbPage(kbPageId, { coverImageUrl: url });
    isSavingCover = false;

    if (!updated) {
      snackbar.error('kb.page.cover_upload_error');
      return;
    }

    coverImageUrl = updated.coverImageUrl ?? url;
    snackbar.success('kb.page.cover_upload_success');
  }

  async function handleCoverRemoved() {
    isSavingCover = true;
    const updated = await kbApi.updateKbPage(kbPageId, { coverImageUrl: null });
    isSavingCover = false;

    if (!updated) {
      snackbar.error('kb.page.cover_remove_error');
      return;
    }

    coverImageUrl = null;
    snackbar.success('kb.page.cover_remove_success');
  }

  async function handleCreateSubpage() {
    const created = await kbApi.createOrganizationKbPage(t.get('kb.subpages.new'), kbPageId);

    if (!created) {
      return;
    }

    childKbPages = [...childKbPages, created];
    await kbApi.listSidebar();
    await goto(resolve(`${$currentOrgPath}/kb/${created.id}`, {}));
  }

  function kbPageHref(targetKbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${targetKbPageId}`, {});
  }

  function readDetailsOpenPreference() {
    try {
      return window.localStorage.getItem(DETAILS_OPEN_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  function toggleDetails() {
    detailsOpen = !detailsOpen;

    try {
      window.localStorage.setItem(DETAILS_OPEN_STORAGE_KEY, detailsOpen ? '1' : '0');
    } catch {
      return;
    }
  }

  async function writeToClipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function handleCopyLink() {
    const url = new URL(kbPageHref(kbPageId), window.location.origin).toString();
    const copied = await writeToClipboard(url);

    if (!copied) {
      snackbar.error('kb.page_actions.link_copy_error');
      return;
    }

    snackbar.success('kb.page_actions.link_copied');
  }

  /**
   * Saves a pending title and block edits, and reports whether everything on the page reached the server.
   */
  async function savePendingEdits() {
    if (titleSaveTimer) {
      clearTimeout(titleSaveTimer);
      titleSaveTimer = null;
      await persistTitle(kbPageId, resolvePersistedTitle(title));
    }

    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      await persistContent(kbPageId, content);
    }

    await kbPageBlockList.flush();

    return !kbPageBlockList.hasFailedSave && !kbPageBlockList.hasPendingEdits;
  }

  async function handleDuplicate() {
    const saved = await savePendingEdits();

    if (!saved) {
      snackbar.error('kb.page_menu.unsaved_error');
      return;
    }

    const duplicateTitle = t.get('kb.page_menu.duplicate_title', { title: kbPageTitle });
    const duplicated = await kbApi.duplicateKbPage(kbPageId, duplicateTitle);

    if (!duplicated) {
      snackbar.error('kb.page_menu.duplicate_error');
      return;
    }

    snackbar.success('kb.page_menu.duplicate_success');
    await goto(`${kbPageHref(duplicated.id)}?mode=edit`);
  }

  async function handleCopyMarkdown() {
    const saved = await savePendingEdits();

    if (!saved) {
      snackbar.error('kb.page_menu.unsaved_error');
      return;
    }

    const markdown = await kbApi.getKbPageMarkdown(kbPageId);
    const copied = markdown !== null && (await writeToClipboard(markdown));

    if (!copied) {
      snackbar.error('kb.page_menu.markdown_error');
      return;
    }

    snackbar.success('kb.page_menu.markdown_copied');
  }

  /** Keeps the open page's parent and space in step when it, or a page above it, moves in the sidebar. */
  function followSidebarPlacement(sidebarKbPage: SidebarKbPageItem) {
    kbPageParentId = sidebarKbPage.parentId ?? null;
    if (!kbPageDetail || kbPageDetail.spaceId === sidebarKbPage.spaceId) return;

    const space = kbApi.spaces.find((candidate) => candidate.id === sidebarKbPage.spaceId);
    kbPageDetail = {
      ...kbPageDetail,
      parentId: sidebarKbPage.parentId,
      spaceId: sidebarKbPage.spaceId,
      spaceName: space?.name ?? null,
      spaceIcon: space?.icon ?? null,
      spaceVisibility: space?.visibility ?? null
    };
  }

  async function handleMove(target: KbSidebarDropTarget) {
    const viewer = { userId: $profile.id ?? '', isTeamMember: $isOrgTeamMember };
    const move = planKbPageMove(kbApi.sidebarKbPages, kbPageId, target, viewer);
    if (!move) return;

    const moved = await kbApi.moveKbPage(move);
    if (!moved) {
      snackbar.error(kbApi.error || 'kb.move.error');
      return;
    }

    snackbar.success('kb.move.success');
  }

  async function openHistory() {
    await savePendingEdits();
    showVersionHistory = true;
  }

  async function handleUnsetTemplate() {
    const updated = await kbApi.unsetTemplate(kbPageId);

    if (!updated) {
      snackbar.error('kb.templates.remove_error');
      return;
    }

    isTemplateKbPage = false;
    snackbar.success('kb.templates.remove_success');
    await kbApi.refreshList();
    await kbApi.listTemplates();
  }

  /** Moves the caret from the title into the body: the first note, or a new note when the page has none. */
  async function focusKbPageBody() {
    if (!isBlockPage) {
      editor?.commands.focus(pageIsEmpty ? 'end' : 'start');
      return;
    }

    if (pageIsEmpty) {
      await dismissEmptyPagePicker();
      return;
    }

    const firstNote = kbPageBlockList.blocks.find((block) => block.type === 'note');
    const firstNoteEditor = firstNote ? noteEditors.get(firstNote.id) : undefined;
    if (firstNoteEditor) {
      firstNoteEditor.commands.focus('start');
      return;
    }

    if (firstNote) {
      focusNoteBlockId = firstNote.id;
      return;
    }

    if (isCreatingFirstNote) return;

    isCreatingFirstNote = true;
    const note = await kbPageBlockList.insert('note', 0, { data: {}, content: '' }, KB_PAGE_BLOCK_LOCALE);
    isCreatingFirstNote = false;
    if (note) focusNoteBlockId = note.id;
  }

  function handleTitleKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) {
      return;
    }

    event.preventDefault();
    if (isEditing) void focusKbPageBody();
  }

  /** Starts a comment on text selected while reading: marks the quote in its Note block and opens the composer. */
  function startReadingComment() {
    const selection = window.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const startNode = range?.startContainer;
    const startElement = startNode instanceof Element ? startNode : startNode?.parentElement;
    const blockElement = startElement?.closest<HTMLElement>('[data-block-id]');
    if (!range || !blockElement || !blocksRoot?.contains(blockElement)) return;

    const quoteRoot = blockElement.querySelector('.lesson-note') ?? blockElement;
    const quote = readCommentQuote(quoteRoot, range);
    if (!quote) return;

    if (pendingComposer && pendingComposer.threadId !== submittingThreadId) handleCancelPendingComment();

    const threadId = createThreadId();
    const block = kbPageBlockList.blocks.find((candidate) => candidate.id === blockElement.dataset.blockId);
    const html = block?.type === 'note' ? (block.contents[KB_PAGE_BLOCK_LOCALE] ?? '') : null;
    const markedHtml = canEditContent && html !== null ? applyCommentMarkToHtml(html, threadId, quote) : null;
    if (block && markedHtml) kbPageBlockList.setContent(block.id, KB_PAGE_BLOCK_LOCALE, markedHtml);

    selection?.removeAllRanges();
    pendingComposer = { threadId, anchor: toCommentAnchor(threadId, quote), draft: '' };
    activeThreadId = threadId;
    openKbPageCommentsPanel();
  }

  function readingNoteBlocks() {
    return kbPageBlockList.blocks.filter((block) => block.type === 'note');
  }

  function unmarkThreadInReadingBlocks(threadId: string) {
    if (!canEditContent) return;

    for (const block of readingNoteBlocks()) {
      const html = block.contents[KB_PAGE_BLOCK_LOCALE] ?? '';
      if (!html.includes(`data-kb-page-comment="${threadId}"`)) continue;

      kbPageBlockList.setContent(block.id, KB_PAGE_BLOCK_LOCALE, stripCommentMarkFromHtml(html, threadId));
    }
  }

  function markThreadInReadingBlocks(thread: KbPageCommentThread) {
    if (!canEditContent) return;

    for (const block of readingNoteBlocks()) {
      const markedHtml = applyCommentMarkToHtml(block.contents[KB_PAGE_BLOCK_LOCALE] ?? '', thread.id, thread.anchor);
      if (!markedHtml) continue;

      kbPageBlockList.setContent(block.id, KB_PAGE_BLOCK_LOCALE, markedHtml);
      return;
    }
  }

  function handleStartComment() {
    if (isBlockPage && !isEditing) {
      if (canComment) startReadingComment();
      return;
    }

    const target = selectionEditor();
    if (!target || !canComment) {
      return;
    }

    if (pendingComposer && pendingComposer.threadId !== submittingThreadId) handleCancelPendingComment();

    const threadId = createThreadId();
    const applied = target.chain().focus().setKbPageComment({ threadId }).run();

    if (!applied) {
      return;
    }

    const anchor = buildCommentAnchor(target, threadId);
    if (!isBlockPage) content = target.getHTML();
    pendingComposer = { threadId, anchor, draft: '' };
    activeThreadId = threadId;
    openKbPageCommentsPanel();
  }

  async function handleSubmitPendingComment() {
    const payload = kbPageCommentsBridge.pendingComposer ?? pendingComposer;

    if (!payload) {
      return;
    }

    submittingThreadId = payload.threadId;
    await kbPageBlockList.flush();
    const nextContent = isBlockPage ? undefined : editor?.getHTML();

    const created = await kbPageCommentsApi.createThread(kbPageId, {
      threadId: payload.threadId,
      body: payload.draft.trim(),
      anchor: payload.anchor,
      content: nextContent
    });

    if (submittingThreadId === payload.threadId) submittingThreadId = null;
    if (!created) {
      return;
    }

    if (nextContent !== undefined) content = nextContent;
    if (pendingComposer?.threadId !== payload.threadId) return;

    pendingComposer = null;
    activeThreadId = created.id;
  }

  function handleCancelPendingComment() {
    const payload = kbPageCommentsBridge.pendingComposer ?? pendingComposer;

    if (isBlockPage && !isEditing) {
      if (payload) unmarkThreadInReadingBlocks(payload.threadId);
      pendingComposer = null;
      kbPageCommentsBridge.pendingComposer = null;
      activeThreadId = null;

      return;
    }

    const editors = isBlockPage ? [...noteEditors.values()] : editor ? [editor] : [];

    if (editors.length === 0 || !payload) {
      pendingComposer = null;
      kbPageCommentsBridge.pendingComposer = null;

      return;
    }

    for (const target of editors) {
      target.commands.unsetKbPageComment({ threadId: payload.threadId });
    }

    if (!isBlockPage && editor) content = editor.getHTML();
    pendingComposer = null;
    kbPageCommentsBridge.pendingComposer = null;
    activeThreadId = null;
  }

  async function handleResolveThread(thread: KbPageCommentThread) {
    if (isBlockPage) {
      if (isEditing) {
        for (const noteEditor of noteEditors.values()) {
          noteEditor.commands.unsetKbPageComment({ threadId: thread.id });
        }
      } else {
        unmarkThreadInReadingBlocks(thread.id);
      }

      await kbPageBlockList.flush();
      await kbPageCommentsApi.updateThreadStatus(kbPageId, thread.id, { status: 'resolved' });
      return;
    }

    const nextContent = stripCommentMarkFromHtml(content, thread.id);
    content = nextContent;
    editor?.commands.setContent(nextContent, { emitUpdate: false });

    await kbPageCommentsApi.updateThreadStatus(kbPageId, thread.id, {
      status: 'resolved',
      content: nextContent
    });
  }

  async function handleReopenThread(thread: KbPageCommentThread) {
    let reappliedContent: string | undefined;

    if (isBlockPage) {
      if (isEditing) {
        [...noteEditors.values()].some((noteEditor) =>
          reapplyCommentMarkInEditor(noteEditor, thread.id, thread.anchor)
        );
      } else {
        markThreadInReadingBlocks(thread);
      }
      await kbPageBlockList.flush();
      await kbPageCommentsApi.updateThreadStatus(kbPageId, thread.id, { status: 'open' });
      return;
    }

    if (editor) {
      const reapplied = reapplyCommentMarkInEditor(editor, thread.id, thread.anchor);

      if (reapplied) {
        reappliedContent = editor.getHTML();
        content = reappliedContent;
      }
    }

    await kbPageCommentsApi.updateThreadStatus(kbPageId, thread.id, {
      status: 'open',
      ...(reappliedContent ? { content: reappliedContent } : {})
    });
  }

  function handleScrollToThread(thread: KbPageCommentThread) {
    activeThreadId = thread.id;

    if (commentRoot) {
      scrollToCommentAnchor(commentRoot, thread.anchor, thread.id);
    }
  }

  $effect(() => {
    syncActiveCommentMark(commentRoot, activeThreadId);
  });

  $effect(() => {
    const root = commentRoot;
    if (!root) {
      return;
    }

    const handleEditorClick = (event: MouseEvent) => {
      const target = event.target;

      if (!(target instanceof Element)) {
        return;
      }

      const mark = target.closest('[data-kb-page-comment]');

      if (!(mark instanceof HTMLElement) || !root.contains(mark)) {
        return;
      }

      const threadId = mark.getAttribute('data-kb-page-comment');

      if (!threadId) {
        return;
      }

      activeThreadId = threadId;
    };

    root.addEventListener('click', handleEditorClick);

    return () => {
      root.removeEventListener('click', handleEditorClick);
    };
  });

  $effect(() => {
    if (!isLoading && !pageIsEmpty) {
      emptyPagePickerDismissed = true;
    }
  });

  $effect(() => {
    const targetKbPageId = requestedKbPageId;
    if (!targetKbPageId || !$currentOrgId) {
      return;
    }

    void untrack(() => loadKbPage(targetKbPageId));
  });

  $effect(() => {
    const sidebarKbPage = kbApi.sidebarKbPages.find((candidate) => candidate.id === kbPageId);
    if (!sidebarKbPage) return;

    untrack(() => followSidebarPlacement(sidebarKbPage));
  });

  $effect(() => {
    if (isLoading || loadError || !kbPageId) {
      pageBreadcrumbs.clear();
      return;
    }

    const ancestors = listKbPageAncestors(kbApi.sidebarKbPages, kbPageId);
    const spaceCrumbs = kbPageSpace ? [{ label: kbPageSpace.name, href: resolve(`${$currentOrgPath}/kb`, {}) }] : [];
    const ancestorCrumbs = ancestors.map((ancestor) => ({
      label: displayKbPageTitle(ancestor.title),
      href: kbPageHref(ancestor.id)
    }));

    pageBreadcrumbs.set([...spaceCrumbs, ...ancestorCrumbs, { label: breadcrumbTitle, href: kbPageHref(kbPageId) }]);
  });

  /** Publishes the column's viewport offsets so the block editor's fixed Add content row centres on the page column. */
  function pinBlockDockToColumn(column: HTMLElement) {
    function syncDockBounds() {
      const bounds = column.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;

      column.style.setProperty('--block-dock-left', `${bounds.left}px`);
      column.style.setProperty('--block-dock-right', `${viewportWidth - bounds.right}px`);
    }

    syncDockBounds();

    const observer = new ResizeObserver(syncDockBounds);
    observer.observe(column);
    window.addEventListener('resize', syncDockBounds);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncDockBounds);
    };
  }

  const locationHash = $derived($page.url.hash);

  $effect(() => {
    const root = commentRoot;
    const hash = locationHash;
    const isShowingRequestedPage = kbPageId === requestedKbPageId;
    void blockEditorKey;
    if (!root || !hash || isLoading || !isShowingRequestedPage) return;

    return untrack(() => revealLocationKbHeading(root));
  });

  $effect(() => {
    const root = blocksRoot;
    if (!root || isEditing) return;

    root.addEventListener('click', handleReaderLinkClick);

    return () => root.removeEventListener('click', handleReaderLinkClick);
  });

  $effect(() => {
    if (!$currentOrgId || kbSiteApi.settingsLoaded) return;

    void untrack(() => kbSiteApi.loadSettings());
  });

  $effect(() => {
    kbPageModeBridge.canEdit = !isLoading && !loadError && canEditContent;
    kbPageModeBridge.mode = isEditing ? 'edit' : 'view';
  });

  onMount(() => {
    detailsOpen = readDetailsOpenPreference();
    window.addEventListener('kb:toggle-details', toggleDetails);
    window.addEventListener('kb:toggle-edit', toggleMode);

    return () => {
      window.removeEventListener('kb:toggle-details', toggleDetails);
      window.removeEventListener('kb:toggle-edit', toggleMode);
      kbPageModeBridge.reset();
      pageBreadcrumbs.clear();
    };
  });

  $effect(() => {
    if (isLoading || loadError || !kbPageId) {
      return;
    }

    disconnectCommentStream?.();
    disconnectCommentStream = connectKbPageCommentStream(kbPageId, () => {
      void kbPageCommentsApi.listThreads(kbPageId);
    });

    return () => {
      disconnectCommentStream?.();
      disconnectCommentStream = null;
    };
  });
</script>

<svelte:document onvisibilitychange={handleDocumentVisibilityChange} />

{#snippet kbPagePropertyChips()}
  {#if kbPageDetail}
    <KbPageProperties kbPage={kbPageDetail} canEdit={canPublish} onChange={applyKbPageDetail}>
      {#snippet extra()}
        {#if syncedFrom}
          <KbPageSyncedChip {syncedFrom} />
        {/if}
        {@render usedInLessonsChip()}
      {/snippet}
    </KbPageProperties>
  {/if}
{/snippet}

{#snippet usedInLessonsChip()}
  {#if pageLessons && pageLessons.lessonCount > 0}
    <button
      type="button"
      class="ui:hover:bg-muted ui:hover:text-foreground inline-flex h-[26px] items-center gap-1.5 rounded-md px-1.5 whitespace-nowrap"
      onclick={openDetails}
      data-testid="kb-page-used-in-chip"
    >
      <BookOpenIcon size={14} />
      {$t('kb.lessons.used_in', { count: pageLessons.lessonCount })}
    </button>
  {/if}
{/snippet}

{#snippet kbPageVideoPlayer(props: BlockVideoPlayerProps)}
  <PublicBlockVideoPlayer
    block={props.block}
    fallbackTitle={kbPageTitle}
    resolveHlsUrl={(link) => link}
    onBeforeHlsLoad={async () => {}}
  />
{/snippet}

<div class="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
  {#if !isLoading && !loadError}
    <KbPageActionRow
      {updatedAt}
      editorName={updatedByFullname ?? ownerFullname}
      {isSaving}
      canShare={canWrite && kbPageOrigin === 'organization'}
      {canComment}
      commentsOpen={commentsPanelOpen}
      {detailsOpen}
      shareOpen={showShareDialog}
      canEdit={canEditContent}
      editing={isEditing}
      onToggleEdit={toggleMode}
      onShare={() => (showShareDialog = true)}
      onToggleComments={toggleCommentsPanel}
      onCopyLink={handleCopyLink}
      onToggleDetails={toggleDetails}
    >
      {#snippet primary()}
        {#if syncedFrom?.externalUrl}
          <Button size="sm" class="h-7 px-3 text-[13px]" href={syncedFrom.externalUrl} target="_blank" rel="noopener">
            <ExternalLinkIcon size={14} />
            {$t('kb.sources.synced.edit_in', { provider: kbSourceProviderName(syncedFrom.provider) })}
          </Button>
        {:else if canPublish && kbPageDetail?.status === 'draft'}
          <Button size="sm" class="h-7 px-3 text-[13px]" loading={isPublishing} onclick={handlePublish}>
            {$t('kb.publish.button')}
          </Button>
        {/if}
      {/snippet}
      {#snippet menu()}
        {#if canWrite}
          <DropdownMenu.Root bind:open={moreMenuOpen}>
            <DropdownMenu.Trigger>
              {#snippet child({ props })}
                <IconButton
                  {...props}
                  variant={moreMenuOpen ? 'secondary' : 'outline'}
                  size="icon-sm"
                  aria-label={$t('kb.editor.more_actions')}
                >
                  <EllipsisIcon size={16} />
                </IconButton>
              {/snippet}
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" class="w-56">
              {#if kbPageOrigin === 'organization' && !isTemplateKbPage}
                <DropdownMenu.Item onclick={() => (showMoveDialog = true)}>
                  <FolderInputIcon size={16} />
                  {$t('kb.page_menu.move_to')}
                </DropdownMenu.Item>
                <DropdownMenu.Item onclick={handleDuplicate}>
                  <CopyIcon size={16} />
                  {$t('kb.page_menu.duplicate')}
                </DropdownMenu.Item>
              {/if}
              <DropdownMenu.Item onclick={handleCopyMarkdown}>
                <FileDownIcon size={16} />
                {$t('kb.page_menu.copy_markdown')}
              </DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => void openHistory()}>
                <HistoryIcon size={16} />
                {$t('kb.page_menu.view_history')}
              </DropdownMenu.Item>
              {#if kbPageOrigin === 'organization' && !isTemplateKbPage}
                <DropdownMenu.Item onclick={handleToggleFavorite}>
                  <StarIcon size={16} class={isFavorited ? 'custom text-amber-500' : ''} />
                  {isFavorited ? $t('kb.page_menu.remove_favorite') : $t('kb.page_menu.add_favorite')}
                </DropdownMenu.Item>
              {/if}
              {#if canPublish && kbPageDetail?.status === 'published'}
                <DropdownMenu.Item onclick={handleMoveToDraft}>
                  <LockIcon size={16} />
                  {$t('kb.publish.move_to_draft')}
                </DropdownMenu.Item>
              {/if}
              <DropdownMenu.Separator />
              {#if kbPageOrigin === 'organization' && !isTemplateKbPage}
                <DropdownMenu.Item onclick={handleConvertToTemplate}>
                  <LayoutTemplateIcon size={16} />
                  {$t('kb.editor.convert_to_template')}
                </DropdownMenu.Item>
              {/if}
              {#if kbPageOrigin === 'organization' && isTemplateKbPage}
                <DropdownMenu.Item onclick={handleUnsetTemplate}>
                  <LayoutTemplateIcon size={16} />
                  {$t('kb.templates.remove_template')}
                </DropdownMenu.Item>
              {/if}
              {#if canUseLessons}
                <DropdownMenu.Item onclick={() => (showCreateLessonDialog = true)}>
                  <GraduationCapIcon size={16} />
                  {$t('kb.lessons.create_from_page')}
                </DropdownMenu.Item>
              {/if}
              {#if kbPageOrigin === 'organization'}
                {#if $isOrgAdmin && !isTemplateKbPage}
                  <DropdownMenu.Item onclick={() => (showConvertCourseDialog = true)}>
                    <BookOpenIcon size={16} />
                    {$t('kb.convert_course.button')}
                  </DropdownMenu.Item>
                {/if}
                <DropdownMenu.Separator />
                <DropdownMenu.Item variant="destructive" onclick={() => (showDeleteDialog = true)}>
                  <TrashIcon size={16} />
                  {$t('kb.editor.delete')}
                </DropdownMenu.Item>
              {/if}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        {/if}
      {/snippet}
    </KbPageActionRow>
  {/if}

  <div class="relative flex min-h-0 w-full flex-1 overflow-hidden">
    <div bind:this={pageScroller} class="min-h-0 min-w-0 flex-1 overflow-y-auto" {@attach pinBlockDockToColumn}>
      {#if isLoading}
        <div class="ui:text-muted-foreground flex h-40 items-center justify-center text-sm">
          <LoaderIcon size={18} class="mr-2 animate-spin" />
          {$t('kb.editor.loading')}
        </div>
      {:else if loadError}
        <p class="ui:text-destructive px-8 py-6 text-sm">{loadError}</p>
      {:else}
        <KbPagePageChrome
          {title}
          {kbPageId}
          visibility={kbPageVisibility}
          ownerName={ownerFullname}
          {coverImageUrl}
          icon={pageIcon}
          canWrite={canEditContent}
          editing={isEditing}
          {isSavingCover}
          onTitleInput={scheduleTitleSave}
          onTitleKeydown={handleTitleKeydown}
          onCoverSelected={handleCoverSelected}
          onIconChange={handleIconChange}
          onCoverRemoved={handleCoverRemoved}
          properties={kbPageDetail?.spaceId ? kbPagePropertyChips : undefined}
        >
          {#snippet meta()}
            {#if kbPageOrigin === 'organization' && kbPageDetail?.spaceVisibility === 'anyone' && publicPageViews > 0}
              <span class="flex h-[26px] items-center px-1.5">
                {$t('kb.page.public_views', { count: publicPageViews })}
              </span>
            {/if}

            {#if !canWrite && ownerFullname}
              <span class="flex h-[26px] items-center px-1.5">{$t('kb.share.by_author', { name: ownerFullname })}</span>
            {/if}

            {#if !canWrite}
              <span class="flex h-[26px] items-center px-1.5">{$t('kb.share.read_only_banner')}</span>
            {/if}

            {#if kbPageOrigin === 'organization' && canWrite}
              <div class="flex flex-wrap items-center gap-1 px-1.5">
                {#each selectedTagChips as tag (tag.id)}
                  <Badge variant="secondary" class="h-[22px] gap-1 px-1.5 text-xs font-normal">
                    <span
                      class="inline-block h-2 w-2 rounded-full border"
                      style={`background-color: ${tag.color}`}
                      aria-hidden="true"
                    ></span>
                    <span>{tag.name}</span>
                    {#if isEditing}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        class="h-4 w-4"
                        onclick={() => removeSelectedTag(tag.id)}
                      >
                        <XIcon />
                      </Button>
                    {/if}
                  </Badge>
                {/each}

                {#if isEditing}
                  <KbPageTagPicker
                    tagGroups={tagApi.tagGroups}
                    {selectedTagIds}
                    bind:open={isTagPopoverOpen}
                    onTagToggle={toggleTagSelection}
                  />
                {/if}

                {#if isSavingTags}
                  <LoaderIcon size={14} class="ui:text-muted-foreground animate-spin" />
                {/if}
              </div>
            {/if}
          {/snippet}

          {#snippet children()}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <div
              class="relative min-h-0 min-w-0 flex-1 outline-none"
              tabindex={syncedFrom ? -1 : undefined}
              onkeydown={handleSyncedKeydown}
              role="presentation"
            >
              {#if syncedFrom && showSyncedNudge}
                <KbPageSyncedNotice {syncedFrom} canDetach={canWrite} {isDetaching} onDetach={handleDetachFromSource} />
              {/if}

              <input
                bind:this={importInputRef}
                type="file"
                accept=".md,.txt,.docx,text/markdown,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                class="hidden"
                onchange={handleImportInputChange}
              />

              {#if pageLessons && hasOutdatedLessons}
                <KbPageDriftNotice
                  lessons={pageLessons}
                  isConfirming={isConfirmingLessons}
                  onOpenLesson={handleOpenLesson}
                  onConfirm={handleConfirmLessons}
                />
              {/if}

              {#if showEmptyPagePicker}
                <KbPageEmptyPagePicker
                  onSelect={handleEmptyPageOption}
                  paused={showTemplatesDialog}
                  class="min-h-[40vh]"
                />
              {/if}

              {#if isBlockPage}
                <KbPageBlockSurface
                  bind:ref={blocksRoot}
                  hidden={showEmptyPagePicker}
                  editing={isEditing}
                  showComments={canComment}
                  changedBlockIds={hasOutdatedLessons ? (pageLessons?.highlightBlockIds ?? []) : []}
                >
                  {#key blockEditorKey}
                    {#if isEditing}
                      <BlockEditor
                        api={kbPageBlockList}
                        locale={KB_PAGE_BLOCK_LOCALE}
                        host={blockEditHost}
                        spacingClass={blockSpacingClass}
                        askAi={false}
                        dockTypes={KB_PAGE_DOCK_BLOCK_TYPES}
                        showRail={false}
                      />
                    {:else}
                      <BlockReader
                        blocks={viewBlocks}
                        host={blockViewHost}
                        spacingClass={blockSpacingClass}
                        showRail={false}
                        emptyTitle={$t('kb.editor.empty_title')}
                        emptyDescription={$t('kb.editor.empty_description')}
                      />
                    {/if}
                  {/key}
                </KbPageBlockSurface>
              {:else}
                <div class="kb-pages-editor-surface">
                  <TextEditor
                    {content}
                    showToolBar={false}
                    editable={isEditing}
                    frameless
                    extraExtensions={commentExtensions}
                    editorClass="min-h-[50vh] px-0 py-0"
                    onChange={scheduleContentSave}
                    onReady={handleEditorReady}
                    placeholder={$t('kb.editor.placeholder')}
                  />
                </div>
              {/if}

              {#if !showEmptyPagePicker}
                <KbPageCommentSelection root={commentRoot} enabled={canComment} onComment={handleStartComment} />
                {#if isBlockPage}
                  <KbHeadingCopyLink root={blocksRoot ?? null} buildUrl={kbSectionUrl} />
                {/if}
              {/if}
              <KbPageSectionPicker request={sectionPickRequest} onClose={() => (sectionPickRequest = null)} />

              {#if kbPageOrigin === 'organization' && !showEmptyPagePicker}
                <KbPageSubpages
                  {kbPageId}
                  children={childKbPages}
                  canWrite={isEditing}
                  {kbPageHref}
                  onCreateChild={handleCreateSubpage}
                />
              {/if}

              {#if isImporting}
                <div class="ui:text-muted-foreground mt-2 flex items-center gap-2 text-sm">
                  <LoaderIcon size={16} class="animate-spin" />
                  {$t('kb.org.import')}
                </div>
              {/if}
            </div>
          {/snippet}
        </KbPagePageChrome>
      {/if}
    </div>

    {#if detailsOpen && !isLoading && !loadError}
      <KbPageDetailsPanel
        space={kbPageSpace}
        {readerLabelKey}
        isDraft={Boolean(kbPageSpace) && kbPageDetail?.status !== 'published'}
        ownerName={ownerFullname}
        editorName={updatedByFullname}
        {createdAt}
        {updatedAt}
        backlinks={linkedFrom}
        {kbPageHref}
        lessons={pageLessons}
        lessonHref={lessonEditorHref}
        onCreateLesson={canUseLessons ? () => (showCreateLessonDialog = true) : undefined}
        onViewHistory={() => void openHistory()}
      >
        {#snippet sections()}
          {#if readerFeedback.helpful + readerFeedback.notHelpful > 0 || publicPageViews > 0}
            <section class="ui:border-border/60 border-t px-4 py-4">
              <h4 class="ui:text-muted-foreground mb-2 text-xs font-medium">{$t('kb.details.help_site_readers')}</h4>
              {#if publicPageViews > 0}
                <p>{$t('kb.page.public_views', { count: publicPageViews })}</p>
              {/if}
              {#if readerFeedback.helpful + readerFeedback.notHelpful > 0}
                <p>{$t('kb.page.reader_feedback', readerFeedback)}</p>
              {/if}
            </section>
          {/if}
        {/snippet}
      </KbPageDetailsPanel>
    {/if}
  </div>
</div>

<KbPageMoveDialog
  bind:open={showMoveDialog}
  {kbPageId}
  pages={kbApi.sidebarKbPages}
  spaces={kbApi.spaces}
  canMoveToSpaces={$isOrgTeamMember}
  currentParentId={kbPageParentId}
  onMove={handleMove}
/>

<KbPageCreateLessonDialog bind:open={showCreateLessonDialog} {kbPageId} kbPageTitle={displayKbPageTitle(title)} />

<KbPageTemplatesDialog
  bind:open={showTemplatesDialog}
  {kbPageId}
  keepTitle={title.trim() !== ''}
  beforeApply={savePendingEdits}
  onApplied={handleTemplateApplied}
/>

<KbPageConvertCourseDialog
  bind:open={showConvertCourseDialog}
  {kbPageId}
  {kbPageTitle}
  blocks={convertBlocks}
  {convertedCourseId}
  onConverted={(courseId) => {
    convertedCourseId = courseId;
  }}
/>

<KbPageShareDialog
  {kbPageId}
  {kbPageTitle}
  ownerId={kbPageOwnerId}
  visibility={kbPageVisibility}
  spaceId={kbPageDetail?.spaceId ?? null}
  {kbPageSlug}
  bind:open={showShareDialog}
  onVisibilityChange={() => loadKbPage(kbPageId)}
/>

<KbPageVersionHistory
  {kbPageId}
  open={showVersionHistory}
  onClose={() => (showVersionHistory = false)}
  onRestore={handleVersionRestore}
/>

<Dialog.Root bind:open={showDeleteDialog}>
  <Dialog.Content class="max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('kb.editor.delete_title')}</Dialog.Title>
      <Dialog.Description>{$t('kb.editor.delete_description')}</Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (showDeleteDialog = false)}>{$t('kb.share.cancel')}</Button>
      <Button variant="destructive" size="sm" loading={isDeleting} onclick={handleDeleteKbPage}>
        {$t('kb.editor.delete_confirm')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
