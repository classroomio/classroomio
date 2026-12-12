import { SvelteSet } from 'svelte/reactivity';
import type { TSiteBlockType, TSiteBreakpoint, TSitePageDocument } from '@cio/utils/validation/site';
import {
  createBlock,
  createSection,
  deleteNode,
  duplicateNode,
  findNode,
  getParentId,
  insertBlock,
  insertSection,
  moveNode,
  setBlockProp,
  setBlockVariant,
  setNodeAnchor,
  setNodeHidden,
  setNodeStyle,
  setSectionColumnCount
} from '../utils/document-commands';
import type {
  SiteBlockItemKind,
  InsertTarget,
  SiteAutosaveStatus,
  SiteBackupStorage,
  SiteEditorStoreOptions,
  SiteHistoryEntry,
  SiteLocalBackup,
  SiteStyleKey
} from '../utils/types';

const DEFAULT_DEBOUNCE_MS = 800;
const DEFAULT_RETRY_MS = 5000;
const DEFAULT_MAX_HISTORY = 100;
const DEFAULT_COALESCE_WINDOW_MS = 1000;

export function getSiteBackupKey(pageId: string): string {
  return `site-draft:${pageId}`;
}

function getDefaultStorage(): SiteBackupStorage | null {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

/**
 * Holds one page draft with a command history for undo and redo, the selection, the active breakpoint and the
 * autosave state machine. Every document change goes through `dispatch`, so history and autosave cannot be bypassed.
 */
export class SiteEditorStore {
  readonly pageId: string;

  document = $state.raw<TSitePageDocument>({ version: 1, sections: [] });
  version = $state(1);
  status = $state<SiteAutosaveStatus>('saved');
  errorMessage = $state<string | null>(null);
  selectedId = $state<string | null>(null);
  hoveredId = $state<string | null>(null);
  breakpoint = $state<TSiteBreakpoint>('desktop');
  blockItems = $state<Record<string, string[]>>({});
  localBackup = $state.raw<SiteLocalBackup | null>(null);
  lockedIds = new SvelteSet<string>();
  insertCursor = $state<InsertTarget | null>(null);

  private past = $state.raw<SiteHistoryEntry[]>([]);
  private future = $state.raw<SiteHistoryEntry[]>([]);
  private savedDocument = $state.raw<TSitePageDocument>({ version: 1, sections: [] });
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private isSaving = false;
  private flushRequested = false;
  private readonly options: SiteEditorStoreOptions;
  private readonly storage: SiteBackupStorage | null;

  canUndo = $derived(this.past.length > 0);
  canRedo = $derived(this.future.length > 0);
  hasUnsavedChanges = $derived(this.document !== this.savedDocument);
  selectedLocation = $derived(this.selectedId ? findNode(this.document, this.selectedId) : null);

  constructor(options: SiteEditorStoreOptions) {
    this.options = options;
    this.pageId = options.pageId;
    this.document = options.document;
    this.savedDocument = options.document;
    this.version = options.version;
    this.blockItems = options.blockItems ?? {};
    this.storage = options.storage === undefined ? getDefaultStorage() : options.storage;
    this.localBackup = this.readBackup();
  }

  private get maxHistory() {
    return this.options.maxHistory ?? DEFAULT_MAX_HISTORY;
  }

  private readBackup(): SiteLocalBackup | null {
    const raw = this.storage?.getItem(getSiteBackupKey(this.pageId));

    if (!raw) return null;

    try {
      const backup = JSON.parse(raw) as SiteLocalBackup;

      if (backup.version !== this.version || JSON.stringify(backup.document) === JSON.stringify(this.document)) {
        this.storage?.removeItem(getSiteBackupKey(this.pageId));

        return null;
      }

      return backup;
    } catch {
      this.storage?.removeItem(getSiteBackupKey(this.pageId));

      return null;
    }
  }

  /**
   * Writes the current draft to local storage so a closed tab or a dropped connection loses nothing.
   */
  backupLocally() {
    if (!this.storage || this.document === this.savedDocument) return;

    const backup: SiteLocalBackup = { document: this.document, version: this.version, savedAt: Date.now() };

    try {
      this.storage.setItem(getSiteBackupKey(this.pageId), JSON.stringify(backup));
    } catch {
      return;
    }
  }

  private clearBackup() {
    this.storage?.removeItem(getSiteBackupKey(this.pageId));
    this.localBackup = null;
  }

  restoreLocalBackup() {
    if (!this.localBackup) return;

    this.dispatch('Restore local changes', () => this.localBackup!.document);
    this.clearBackup();
  }

  discardLocalBackup() {
    this.clearBackup();
  }

  dispatch(label: string, update: (document: TSitePageDocument) => TSitePageDocument, coalesceKey?: string) {
    const before = this.document;
    const after = update(before);

    if (after === before) return;

    const now = Date.now();
    const last = this.past[this.past.length - 1];
    const windowMs = this.options.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS;

    if (coalesceKey && last?.coalesceKey === coalesceKey && now - last.at < windowMs) {
      this.past = [...this.past.slice(0, -1), { ...last, after, at: now }];
    } else {
      this.past = [...this.past, { label, before, after, coalesceKey, at: now }].slice(-this.maxHistory);
    }

    this.future = [];
    this.document = after;
    this.scheduleSave();
  }

  undo() {
    const entry = this.past[this.past.length - 1];

    if (!entry) return;

    this.past = this.past.slice(0, -1);
    this.future = [...this.future, entry];
    this.applyHistoryDocument(entry.before);
  }

  redo() {
    const entry = this.future[this.future.length - 1];

    if (!entry) return;

    this.future = this.future.slice(0, -1);
    this.past = [...this.past, entry];
    this.applyHistoryDocument(entry.after);
  }

  private applyHistoryDocument(document: TSitePageDocument) {
    this.document = document;

    if (this.selectedId && !findNode(document, this.selectedId)) this.selectedId = null;

    this.scheduleSave();
  }

  select(id: string | null) {
    this.selectedId = id;
    this.insertCursor = null;
  }

  hover(id: string | null) {
    this.hoveredId = id;
  }

  selectParent() {
    if (!this.selectedId) return;

    this.selectedId = getParentId(this.document, this.selectedId);
  }

  isLocked(id: string): boolean {
    let current: string | null = id;

    while (current) {
      if (this.lockedIds.has(current)) return true;

      current = getParentId(this.document, current);
    }

    return false;
  }

  toggleLock(id: string) {
    if (this.lockedIds.has(id)) this.lockedIds.delete(id);
    else this.lockedIds.add(id);

    if (this.selectedId && this.isLocked(this.selectedId)) this.selectedId = null;
  }

  setBreakpoint(breakpoint: TSiteBreakpoint) {
    this.breakpoint = breakpoint;
  }

  private resolveInsertTarget(): InsertTarget {
    if (this.insertCursor) return this.insertCursor;

    const location = this.selectedLocation;

    if (!location) return { sectionIndex: this.document.sections.length };

    if (location.kind === 'section') return { sectionIndex: location.sectionIndex + 1 };

    const column = this.document.sections[location.sectionIndex].columns[location.columnIndex];

    if (location.kind === 'column') return { columnId: column.id, index: column.blocks.length };

    return { columnId: column.id, index: location.blockIndex + 1 };
  }

  /**
   * Inserts a new block after the selection (or as a new last section) and selects it. An explicit `target` is used
   * by drag-to-insert and the insert buttons between sections.
   */
  insertBlockOfType(type: TSiteBlockType, target: InsertTarget = this.resolveInsertTarget(), variant?: string): string {
    const block = createBlock(type, variant);

    this.dispatch(`Add ${type}`, (document) => insertBlock(document, block, target));
    this.selectedId = block.id;
    this.insertCursor = null;

    return block.id;
  }

  insertSectionWithColumns(columnCount: number, index = this.document.sections.length): string {
    const section = createSection(columnCount);

    this.dispatch('Add section', (document) => insertSection(document, section, index));
    this.selectedId = section.id;

    return section.id;
  }

  move(id: string, target: InsertTarget) {
    this.dispatch('Move', (document) => moveNode(document, id, target));
  }

  moveBy(id: string, delta: -1 | 1) {
    const location = findNode(this.document, id);

    if (!location || location.kind === 'column') return;

    if (location.kind === 'section') {
      const next = location.sectionIndex + delta;

      if (next < 0 || next >= this.document.sections.length) return;

      this.move(id, { sectionIndex: next });

      return;
    }

    const column = this.document.sections[location.sectionIndex].columns[location.columnIndex];
    const next = location.blockIndex + delta;

    if (next < 0 || next >= column.blocks.length) return;

    this.move(id, { columnId: column.id, index: next });
  }

  deleteNodeById(id: string) {
    const parentId = getParentId(this.document, id);

    this.dispatch('Delete', (document) => deleteNode(document, id));

    if (this.selectedId === id || (this.selectedId && !findNode(this.document, this.selectedId))) {
      this.selectedId = parentId && findNode(this.document, parentId) ? parentId : null;
    }
  }

  deleteSelected() {
    if (this.selectedId) this.deleteNodeById(this.selectedId);
  }

  duplicateNodeById(id: string) {
    const result = duplicateNode(this.document, id);

    if (!result) return;

    this.dispatch('Duplicate', () => result.document);
    this.selectedId = result.newId;
  }

  duplicateSelected() {
    if (this.selectedId) this.duplicateNodeById(this.selectedId);
  }

  setProp(blockId: string, path: string, value: unknown) {
    this.dispatch(
      'Edit content',
      (document) => setBlockProp(document, blockId, path, value),
      `prop:${blockId}:${path}`
    );
  }

  setVariant(blockId: string, variant: string | undefined) {
    this.dispatch('Change layout', (document) => setBlockVariant(document, blockId, variant));
  }

  setStyle(id: string, key: SiteStyleKey, value: unknown, breakpoint: TSiteBreakpoint = this.breakpoint) {
    this.dispatch(
      'Edit style',
      (document) => setNodeStyle(document, id, key, value, breakpoint),
      `style:${id}:${key}:${breakpoint}`
    );
  }

  setHidden(id: string, hidden: boolean, breakpoint: TSiteBreakpoint = this.breakpoint) {
    this.dispatch('Change visibility', (document) => setNodeHidden(document, id, breakpoint, hidden));
  }

  setAnchor(id: string, anchor: string | undefined) {
    this.dispatch('Edit anchor', (document) => setNodeAnchor(document, id, anchor), `anchor:${id}`);
  }

  setColumnCount(sectionId: string, count: number) {
    this.dispatch('Change columns', (document) => setSectionColumnCount(document, sectionId, count));
  }

  private scheduleSave() {
    this.errorMessage = null;

    if (this.status === 'conflict') return;

    this.status = 'saving';

    if (this.timer) clearTimeout(this.timer);

    this.timer = setTimeout(() => void this.flush(), this.options.debounceMs ?? DEFAULT_DEBOUNCE_MS);
  }

  /**
   * Saves the draft now when it differs from the last saved one. Calls while a save is in flight run once it ends.
   */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    if (this.status === 'conflict') return;

    if (this.isSaving) {
      this.flushRequested = true;

      return;
    }

    if (this.document === this.savedDocument) {
      if (this.status !== 'offline') this.status = 'saved';

      return;
    }

    this.isSaving = true;
    this.status = 'saving';

    const sent = this.document;
    const result = await this.options.save(this.pageId, sent, this.version);

    this.isSaving = false;

    if (result.status === 'saved') {
      this.version = result.draftVersion;
      this.savedDocument = sent;
      this.status = 'saved';

      if (this.document === sent) this.clearBackup();
    } else if (result.status === 'conflict') {
      this.status = 'conflict';
      this.backupLocally();
    } else if (result.status === 'offline') {
      this.status = 'offline';
      this.backupLocally();
      this.scheduleRetry();
    } else {
      this.status = 'error';
      this.errorMessage = result.message;
      this.backupLocally();
    }

    const shouldContinue = result.status === 'saved' && (this.flushRequested || this.document !== sent);

    this.flushRequested = false;

    if (shouldContinue) await this.flush();
  }

  private scheduleRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);

    this.retryTimer = setTimeout(() => void this.retry(), this.options.retryMs ?? DEFAULT_RETRY_MS);
  }

  /**
   * Tries again after an offline or error state, for example when the browser reports it is back online.
   */
  async retry() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    if (this.status !== 'offline' && this.status !== 'error') return;

    await this.flush();
  }

  /**
   * Replaces the draft with the server copy after a conflict, dropping history and the local backup.
   */
  replaceFromServer(document: TSitePageDocument, version: number, blockItems: Record<string, string[]> = {}) {
    if (this.timer) clearTimeout(this.timer);

    this.document = document;
    this.savedDocument = document;
    this.version = version;
    this.blockItems = blockItems;
    this.past = [];
    this.future = [];
    this.status = 'saved';
    this.errorMessage = null;
    this.clearBackup();

    if (this.selectedId && !findNode(document, this.selectedId)) this.selectedId = null;
  }

  /**
   * Stores a hand-picked list of courses or posts. The block must exist on the server first, so a pending draft save
   * runs before.
   */
  async setBlockItems(blockId: string, ids: string[], kind: SiteBlockItemKind = 'course') {
    this.blockItems = { ...this.blockItems, [blockId]: ids };

    await this.flush();

    const result = await this.options.saveBlockItems?.(this.pageId, blockId, ids, kind);

    return result?.ok ?? false;
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);

    if (this.retryTimer) clearTimeout(this.retryTimer);
  }
}
