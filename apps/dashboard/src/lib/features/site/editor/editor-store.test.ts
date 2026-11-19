import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TSitePageDocument } from '@cio/utils/validation/site';
import { findNode, listBlocks } from '../utils/document-commands';
import type { SaveDraftResult, SiteBackupStorage } from '../utils/types';
import { SiteEditorStore, getSiteBackupKey } from './editor-store.svelte';

function createMemoryStorage(): SiteBackupStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();

  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key)
  };
}

function createStore(
  overrides: { save?: ReturnType<typeof vi.fn>; document?: TSitePageDocument; version?: number } = {}
) {
  const save = overrides.save ?? vi.fn(async (): Promise<SaveDraftResult> => ({ status: 'saved', draftVersion: 2 }));
  const storage = createMemoryStorage();
  const store = new SiteEditorStore({
    pageId: 'page-1',
    document: overrides.document ?? { version: 1, sections: [] },
    version: overrides.version ?? 1,
    save,
    saveBlockItems: vi.fn(async () => ({ ok: true as const })),
    storage
  });

  return { store, save, storage };
}

describe('SiteEditorStore commands', () => {
  it('inserts blocks into a new section and selects them', () => {
    const { store } = createStore();
    const id = store.insertBlockOfType('heading');

    expect(store.document.sections).toHaveLength(1);
    expect(listBlocks(store.document).map((block) => block.id)).toEqual([id]);
    expect(store.selectedId).toBe(id);
  });

  it('inserts below the selected block in the same column', () => {
    const { store } = createStore();
    const first = store.insertBlockOfType('heading');
    const second = store.insertBlockOfType('rich-text');

    expect(store.document.sections).toHaveLength(1);
    expect(listBlocks(store.document).map((block) => block.id)).toEqual([first, second]);
  });

  it('moves a block up and down inside its column', () => {
    const { store } = createStore();
    const first = store.insertBlockOfType('heading');
    const second = store.insertBlockOfType('rich-text');

    store.moveBy(second, -1);
    expect(listBlocks(store.document).map((block) => block.id)).toEqual([second, first]);

    store.moveBy(second, 1);
    expect(listBlocks(store.document).map((block) => block.id)).toEqual([first, second]);
  });

  it('moves a block into another column', () => {
    const { store } = createStore();
    const blockId = store.insertBlockOfType('heading');
    const sectionId = store.insertSectionWithColumns(2);
    const section = findNode(store.document, sectionId);

    if (section?.kind !== 'section') throw new Error('section missing');

    store.move(blockId, { columnId: section.node.columns[1].id, index: 0 });

    const moved = findNode(store.document, blockId);

    expect(moved).toMatchObject({ kind: 'block', sectionIndex: 1, columnIndex: 1 });
  });

  it('reorders sections', () => {
    const { store } = createStore();
    const first = store.insertSectionWithColumns(1);
    const second = store.insertSectionWithColumns(2);

    store.moveBy(second, -1);
    expect(store.document.sections.map((section) => section.id)).toEqual([second, first]);
  });

  it('duplicates a section with fresh unique ids', () => {
    const { store } = createStore();
    const blockId = store.insertBlockOfType('heading');
    const sectionId = findNode(store.document, blockId)!.kind === 'block' ? store.document.sections[0].id : '';

    store.duplicateNodeById(sectionId);

    const ids = store.document.sections.flatMap((section) => [
      section.id,
      ...section.columns.flatMap((column) => [column.id, ...column.blocks.map((block) => block.id)])
    ]);

    expect(store.document.sections).toHaveLength(2);
    expect(new Set(ids).size).toBe(ids.length);
    expect(store.selectedId).toBe(store.document.sections[1].id);
  });

  it('updates props by path and removes keys set to undefined', () => {
    const { store } = createStore();
    const id = store.insertBlockOfType('heading');

    store.setProp(id, 'title', 'Hello');
    expect((listBlocks(store.document)[0].props as { title?: string }).title).toBe('Hello');

    store.setProp(id, 'title', undefined);
    expect('title' in listBlocks(store.document)[0].props).toBe(false);
  });

  it('writes per-breakpoint padding overrides and removes them again', () => {
    const { store } = createStore();
    const sectionId = store.insertSectionWithColumns(1);

    store.setStyle(sectionId, 'paddingY', 'xl', 'mobile');
    expect(store.document.sections[0].style.paddingY).toEqual({ desktop: 'md', mobile: 'xl' });

    store.setStyle(sectionId, 'paddingY', undefined, 'mobile');
    expect(store.document.sections[0].style.paddingY).toEqual({ desktop: 'md' });
  });

  it('hides a node for one breakpoint only', () => {
    const { store } = createStore();
    const id = store.insertBlockOfType('heading');

    store.setHidden(id, true, 'mobile');
    expect(listBlocks(store.document)[0].hidden).toEqual({ mobile: true });

    store.setHidden(id, false, 'mobile');
    expect(listBlocks(store.document)[0].hidden).toBeUndefined();
  });

  it('drops the layout when the column count changes and keeps blocks', () => {
    const { store } = createStore();
    const blockId = store.insertBlockOfType('heading');
    const sectionId = store.document.sections[0].id;

    store.setColumnCount(sectionId, 3);
    store.setStyle(sectionId, 'layout', '2fr 1fr 1fr', 'desktop');
    store.setColumnCount(sectionId, 1);

    expect(store.document.sections[0].columns).toHaveLength(1);
    expect(store.document.sections[0].layout).toBeUndefined();
    expect(findNode(store.document, blockId)?.kind).toBe('block');
  });

  it('selects the parent and clears the selection when the node is deleted', () => {
    const { store } = createStore();
    const id = store.insertBlockOfType('heading');
    const sectionId = store.document.sections[0].id;

    store.selectParent();
    expect(store.selectedId).toBe(store.document.sections[0].columns[0].id);

    store.select(id);
    store.deleteSelected();
    expect(listBlocks(store.document)).toHaveLength(0);
    expect(store.selectedId).toBe(store.document.sections[0].columns[0].id);

    store.deleteNodeById(sectionId);
    expect(store.document.sections).toHaveLength(0);
  });
});

describe('SiteEditorStore history', () => {
  it('undoes and redoes commands', () => {
    const { store } = createStore();
    const id = store.insertBlockOfType('heading');

    store.deleteNodeById(id);
    expect(listBlocks(store.document)).toHaveLength(0);

    store.undo();
    expect(listBlocks(store.document)).toHaveLength(1);
    expect(store.canRedo).toBe(true);

    store.redo();
    expect(listBlocks(store.document)).toHaveLength(0);
    expect(store.canRedo).toBe(false);
  });

  it('clears the redo stack when a new command runs', () => {
    const { store } = createStore();

    store.insertBlockOfType('heading');
    store.undo();
    store.insertBlockOfType('rich-text');

    expect(store.canRedo).toBe(false);
  });

  it('keeps at most 100 steps', () => {
    const { store } = createStore();

    for (let step = 0; step < 120; step += 1) store.insertSectionWithColumns(1);

    let undone = 0;

    while (store.canUndo) {
      store.undo();
      undone += 1;
    }

    expect(undone).toBe(100);
    expect(store.document.sections).toHaveLength(20);
  });

  it('merges rapid edits to the same prop into one step', () => {
    const { store } = createStore();
    const id = store.insertBlockOfType('heading');

    store.setProp(id, 'title', 'H');
    store.setProp(id, 'title', 'He');
    store.setProp(id, 'title', 'Hel');
    store.undo();

    expect((listBlocks(store.document)[0].props as { title?: string }).title).toBeUndefined();
  });

  it('drops a selection that no longer exists after undo', () => {
    const { store } = createStore();
    const id = store.insertBlockOfType('heading');

    store.undo();
    expect(store.selectedId).not.toBe(id);
  });
});

describe('SiteEditorStore autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces edits into one save with the expected version', async () => {
    const { store, save } = createStore({ version: 4 });

    store.insertBlockOfType('heading');
    store.insertBlockOfType('rich-text');
    expect(store.status).toBe('saving');

    await vi.advanceTimersByTimeAsync(799);
    expect(save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toBe('page-1');
    expect(save.mock.calls[0][2]).toBe(4);
    expect(store.status).toBe('saved');
    expect(store.version).toBe(2);
    expect(store.hasUnsavedChanges).toBe(false);
  });

  it('saves again when the draft changed while a save was in flight', async () => {
    let release: (result: SaveDraftResult) => void = () => undefined;
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<SaveDraftResult>((resolve) => (release = resolve)))
      .mockResolvedValue({ status: 'saved', draftVersion: 3 });
    const { store } = createStore({ save });

    store.insertBlockOfType('heading');
    await vi.advanceTimersByTimeAsync(800);
    store.insertBlockOfType('rich-text');
    release({ status: 'saved', draftVersion: 2 });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);

    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][2]).toBe(2);
    expect(store.version).toBe(3);
  });

  it('enters the conflict state, stops saving and keeps a local backup', async () => {
    const save = vi.fn(async (): Promise<SaveDraftResult> => ({ status: 'conflict' }));
    const { store, storage } = createStore({ save });

    store.insertBlockOfType('heading');
    await vi.advanceTimersByTimeAsync(800);

    expect(store.status).toBe('conflict');
    expect(storage.data.has(getSiteBackupKey('page-1'))).toBe(true);

    store.insertBlockOfType('rich-text');
    await vi.advanceTimersByTimeAsync(2000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('recovers from a conflict by replacing the draft with the server copy', async () => {
    const save = vi.fn(async (): Promise<SaveDraftResult> => ({ status: 'conflict' }));
    const { store, storage } = createStore({ save });

    store.insertBlockOfType('heading');
    await vi.advanceTimersByTimeAsync(800);
    store.replaceFromServer({ version: 1, sections: [] }, 9, { block: ['course'] });

    expect(store.status).toBe('saved');
    expect(store.version).toBe(9);
    expect(store.canUndo).toBe(false);
    expect(store.blockItems).toEqual({ block: ['course'] });
    expect(storage.data.size).toBe(0);
  });

  it('queues changes while offline and retries until the save goes through', async () => {
    const save = vi
      .fn<() => Promise<SaveDraftResult>>()
      .mockResolvedValueOnce({ status: 'offline' })
      .mockResolvedValueOnce({ status: 'offline' })
      .mockResolvedValue({ status: 'saved', draftVersion: 2 });
    const { store, storage } = createStore({ save });

    store.insertBlockOfType('heading');
    await vi.advanceTimersByTimeAsync(800);

    expect(store.status).toBe('offline');
    expect(storage.data.has(getSiteBackupKey('page-1'))).toBe(true);

    await vi.advanceTimersByTimeAsync(5000);
    expect(store.status).toBe('offline');

    await vi.advanceTimersByTimeAsync(5000);
    expect(store.status).toBe('saved');
    expect(storage.data.size).toBe(0);
  });

  it('reports validation errors without discarding the draft', async () => {
    const save = vi.fn(async (): Promise<SaveDraftResult> => ({ status: 'invalid', message: 'Bad prop' }));
    const { store } = createStore({ save });

    store.insertBlockOfType('heading');
    await vi.advanceTimersByTimeAsync(800);

    expect(store.status).toBe('error');
    expect(store.errorMessage).toBe('Bad prop');
    expect(store.hasUnsavedChanges).toBe(true);
  });

  it('offers a local backup from a previous session when the version still matches', () => {
    const storage = createMemoryStorage();
    const document: TSitePageDocument = { version: 1, sections: [] };
    const backed: TSitePageDocument = {
      version: 1,
      sections: [
        {
          id: 'section-a',
          kind: 'section',
          style: { background: 'none', paddingY: { desktop: 'md' }, width: 'contained' },
          columns: [{ id: 'column-a', kind: 'column', blocks: [] }]
        }
      ]
    };

    storage.setItem(getSiteBackupKey('page-1'), JSON.stringify({ document: backed, version: 3, savedAt: 1 }));

    const store = new SiteEditorStore({
      pageId: 'page-1',
      document,
      version: 3,
      save: vi.fn(),
      storage
    });

    expect(store.localBackup?.document).toEqual(backed);

    store.restoreLocalBackup();
    expect(store.document.sections).toHaveLength(1);
    expect(store.localBackup).toBeNull();
  });

  it('ignores a local backup taken at an older version', () => {
    const storage = createMemoryStorage();

    storage.setItem(
      getSiteBackupKey('page-1'),
      JSON.stringify({ document: { version: 1, sections: [] }, version: 2, savedAt: 1 })
    );

    const store = new SiteEditorStore({
      pageId: 'page-1',
      document: { version: 1, sections: [] },
      version: 5,
      save: vi.fn(),
      storage
    });

    expect(store.localBackup).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it('flushes the draft before saving hand-picked courses', async () => {
    const order: string[] = [];
    const save = vi.fn(async (): Promise<SaveDraftResult> => {
      order.push('draft');

      return { status: 'saved', draftVersion: 2 };
    });
    const saveBlockItems = vi.fn(async () => {
      order.push('items');

      return { ok: true as const };
    });
    const store = new SiteEditorStore({
      pageId: 'page-1',
      document: { version: 1, sections: [] },
      version: 1,
      save,
      saveBlockItems,
      storage: null
    });
    const id = store.insertBlockOfType('course-grid');

    await store.setBlockItems(id, ['course-1']);

    expect(order).toEqual(['draft', 'items']);
    expect(store.blockItems[id]).toEqual(['course-1']);
  });

  it('saves hand-picked posts with the post kind', async () => {
    const saveBlockItems = vi.fn(async () => ({ ok: true as const }));
    const store = new SiteEditorStore({
      pageId: 'page-1',
      document: { version: 1, sections: [] },
      version: 1,
      save: vi.fn(async (): Promise<SaveDraftResult> => ({ status: 'saved', draftVersion: 2 })),
      saveBlockItems,
      storage: null
    });
    const id = store.insertBlockOfType('posts');

    await store.setBlockItems(id, ['post-1'], 'post');

    expect(saveBlockItems).toHaveBeenCalledWith('page-1', id, ['post-1'], 'post');
    expect(store.blockItems[id]).toEqual(['post-1']);
  });
});
