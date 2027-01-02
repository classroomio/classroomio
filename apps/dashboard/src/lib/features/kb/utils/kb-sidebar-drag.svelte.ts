import {
  kbSidebarDropPosition,
  type KbSidebarDragItem,
  type KbSidebarDragOptions,
  type KbSidebarDropIndicator,
  type KbSidebarDropTarget
} from './kb-sidebar-dnd-utils';

const DRAG_THRESHOLD_PX = 4;
const ROW_INDENT_PX = 14;
const ROW_INSET_PX = 4;
const HOVER_EXPAND_MS = 550;
const SCROLL_EDGE_PX = 40;
const SCROLL_MAX_STEP_PX = 14;

type PendingDrag = { row: HTMLElement; startX: number; startY: number };

type SpaceDrop = { spaceId: string; position: 'before' | 'after' };

/**
 * Pointer-driven drag and drop for the Knowledge Base sidebar. Rows opt in through data attributes: `data-kb-row`
 * (`page`, `space` or `private`), `data-id`, `data-depth`, `data-draggable`, `data-can-nest`, `data-collapsed`,
 * `data-first-child-id`, `data-last`, `data-label` and `data-icon`; space groups carry `data-kb-space-block`.
 * Controls marked `data-kb-no-drag` never start a drag, and a press that moves less than a few pixels stays a click.
 */
export class KbSidebarDrag {
  item = $state<KbSidebarDragItem | null>(null);
  indicator = $state<KbSidebarDropIndicator | null>(null);
  pointer = $state({ x: 0, y: 0 });

  private options: KbSidebarDragOptions;
  private container: HTMLElement | null = null;
  private pending: PendingDrag | null = null;
  private pageTarget: KbSidebarDropTarget | null = null;
  private spaceTarget: SpaceDrop | null = null;
  private hoverKey: string | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | null = null;
  private scrollFrame = 0;
  private started = false;

  constructor(options: KbSidebarDragOptions) {
    this.options = options;
  }

  attach(container: HTMLElement | null) {
    this.container = container;
  }

  handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || event.pointerType === 'touch' || this.item) return;

    const origin = event.target as Element | null;
    if (!origin || origin.closest('[data-kb-no-drag]')) return;

    const row = origin.closest<HTMLElement>('[data-kb-row]');
    if (!row || row.dataset.draggable !== 'true') return;

    this.pending = { row, startX: event.clientX, startY: event.clientY };
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.cancel);
    window.addEventListener('keydown', this.handleKeyDown);
  };

  private handlePointerMove = (event: PointerEvent) => {
    if (!this.item) {
      if (!this.pending || this.started) return;

      const distance = Math.hypot(event.clientX - this.pending.startX, event.clientY - this.pending.startY);
      if (distance < DRAG_THRESHOLD_PX) return;

      this.start(this.pending.row);
    }

    event.preventDefault();
    this.pointer = { x: event.clientX, y: event.clientY };
    this.updateTarget();
    this.scheduleScroll();
  };

  private handlePointerUp = () => {
    const item = this.item;
    const pageTarget = this.pageTarget;
    const spaceTarget = this.spaceTarget;
    const started = this.started;

    this.finish();
    if (!started) return;

    swallowNextClick();
    if (!item) return;

    if (item.kind === 'page' && pageTarget) {
      this.options.dropPage(item.id, pageTarget);
    }

    if (item.kind === 'space' && spaceTarget) {
      this.options.dropSpace(item.id, spaceTarget.spaceId, spaceTarget.position);
    }
  };

  private handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !this.item) return;

    event.preventDefault();
    this.clearTarget();
    this.item = null;
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = 0;
    document.body.style.cursor = '';
  };

  cancel = () => {
    this.finish();
  };

  private start(row: HTMLElement) {
    this.started = true;
    this.item = {
      kind: row.dataset.kbRow === 'space' ? 'space' : 'page',
      id: row.dataset.id ?? '',
      label: row.dataset.label ?? '',
      icon: row.dataset.icon ?? ''
    };
    document.body.style.cursor = 'grabbing';
    window.getSelection()?.removeAllRanges();
  }

  private finish() {
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.cancel);
    window.removeEventListener('keydown', this.handleKeyDown);
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = 0;
    this.clearHover();
    this.pending = null;
    this.started = false;
    this.item = null;
    this.indicator = null;
    this.pageTarget = null;
    this.spaceTarget = null;
    document.body.style.cursor = '';
  }

  private clearTarget() {
    this.indicator = null;
    this.pageTarget = null;
    this.spaceTarget = null;
    this.clearHover();
  }

  private updateTarget() {
    const element = document.elementFromPoint(this.pointer.x, this.pointer.y);
    if (!element || !this.container?.contains(element) || !this.item) {
      this.clearTarget();
      return;
    }

    if (this.item.kind === 'space') {
      this.updateSpaceTarget(element, this.item.id);
      return;
    }

    this.updatePageTarget(element, this.item.id);
  }

  private updateSpaceTarget(element: Element, draggedSpaceId: string) {
    const block = element.closest<HTMLElement>('[data-kb-space-block]');
    const spaceId = block?.dataset.id;
    if (!block || !spaceId) {
      this.clearTarget();
      return;
    }

    const rect = block.getBoundingClientRect();
    const position = this.pointer.y < rect.top + rect.height / 2 ? 'before' : 'after';
    if (!this.options.canDropSpace(draggedSpaceId, spaceId, position)) {
      this.clearTarget();
      return;
    }

    this.spaceTarget = { spaceId, position };
    this.indicator = { rowKey: `space:${spaceId}`, position, depth: 0 };
  }

  private updatePageTarget(element: Element, kbPageId: string) {
    const row = element.closest<HTMLElement>('[data-kb-row]');
    const resolved = row ? this.resolvePageDrop(row) : null;
    if (!resolved || !this.options.canDropPage(kbPageId, resolved.target)) {
      this.clearTarget();
      return;
    }

    this.pageTarget = resolved.target;
    this.indicator = resolved.indicator;
    this.armHoverExpand(row!, resolved.indicator.position);
  }

  private resolvePageDrop(row: HTMLElement): { target: KbSidebarDropTarget; indicator: KbSidebarDropIndicator } | null {
    const rowId = row.dataset.id ?? '';

    if (row.dataset.kbRow === 'space') {
      return {
        target: { kind: 'space', spaceId: rowId },
        indicator: { rowKey: `space-row:${rowId}`, position: 'inside', depth: 0 }
      };
    }

    if (row.dataset.kbRow === 'private') {
      return { target: { kind: 'private' }, indicator: { rowKey: 'private', position: 'inside', depth: 0 } };
    }

    if (row.dataset.kbRow !== 'page') return null;

    const rect = row.getBoundingClientRect();
    const depth = Number(row.dataset.depth ?? 0);
    const position = kbSidebarDropPosition((this.pointer.y - rect.top) / rect.height, row.dataset.canNest === 'true');
    const firstChildId = row.dataset.firstChildId;

    if (position === 'after' && firstChildId) {
      return {
        target: { kind: 'page', kbPageId: firstChildId, position: 'before' },
        indicator: { rowKey: `page:${firstChildId}`, position: 'before', depth: depth + 1 }
      };
    }

    if (position === 'after' && row.dataset.last === 'true') {
      const pointerDepth = Math.floor((this.pointer.x - rect.left - ROW_INSET_PX) / ROW_INDENT_PX);
      const anchor = this.options.climbPage(rowId, Math.max(depth - pointerDepth, 0));

      return {
        target: { kind: 'page', kbPageId: anchor.kbPageId, position: 'after' },
        indicator: { rowKey: `page:${rowId}`, position: 'after', depth: depth - anchor.climbed }
      };
    }

    return {
      target: { kind: 'page', kbPageId: rowId, position },
      indicator: { rowKey: `page:${rowId}`, position, depth }
    };
  }

  private armHoverExpand(row: HTMLElement, position: KbSidebarDropIndicator['position']) {
    const key = `${row.dataset.kbRow}:${row.dataset.id}`;
    const shouldExpand = position === 'inside' && row.dataset.collapsed === 'true';

    if (!shouldExpand) {
      this.clearHover();
      return;
    }

    if (this.hoverKey === key) return;

    this.clearHover();
    this.hoverKey = key;
    this.hoverTimer = setTimeout(() => {
      const id = row.dataset.id ?? '';
      if (row.dataset.kbRow === 'space') {
        this.options.expandSpace(id);
      } else {
        this.options.expandPage(id);
      }
      this.hoverTimer = null;
    }, HOVER_EXPAND_MS);
  }

  private clearHover() {
    if (this.hoverTimer) clearTimeout(this.hoverTimer);
    this.hoverTimer = null;
    this.hoverKey = null;
  }

  private scheduleScroll() {
    if (this.scrollFrame || !this.item) return;

    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      if (!this.item || !this.container) return;

      const step = edgeScrollStep(this.container.getBoundingClientRect(), this.pointer.y);
      if (step === 0) return;

      this.container.scrollTop += step;
      this.updateTarget();
      this.scheduleScroll();
    });
  }
}

function edgeScrollStep(rect: DOMRect, pointerY: number) {
  const fromTop = pointerY - rect.top;
  const fromBottom = rect.bottom - pointerY;

  if (fromTop < SCROLL_EDGE_PX) return -Math.ceil(SCROLL_MAX_STEP_PX * (1 - Math.max(fromTop, 0) / SCROLL_EDGE_PX));
  if (fromBottom < SCROLL_EDGE_PX) {
    return Math.ceil(SCROLL_MAX_STEP_PX * (1 - Math.max(fromBottom, 0) / SCROLL_EDGE_PX));
  }

  return 0;
}

function swallowNextClick() {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}
