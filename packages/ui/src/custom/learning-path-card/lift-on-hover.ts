import type { Attachment } from 'svelte/attachments';

const FAN_SETTLE_MS = 550;

interface LiftedBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * While the pointer or keyboard focus is inside the stack, pins its first
 * `[data-lift-layer]` child to the viewport at the same spot, so the hover fan
 * renders above sidebars and clipping ancestors. The stack keeps the layer's
 * height as a placeholder, and the layer follows the stack every frame while
 * pinned. The layer carries `data-lifted` while pinned; its position and
 * stacking come from classes keyed on that attribute.
 */
export function liftOnHover(): Attachment<HTMLElement> {
  return (stack) => {
    const layer = stack.querySelector<HTMLElement>(':scope > [data-lift-layer]');
    if (!layer) return;

    return pinWhileActive(stack, layer);
  };
}

function pinWhileActive(stack: HTMLElement, layer: HTMLElement) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let isHovered = false;
  let hasFocus = false;
  let isLifted = false;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let trackingFrame = 0;
  let pinnedBox: LiftedBox | undefined;

  function placeLayer(box: LiftedBox) {
    layer.style.top = `${box.top}px`;
    layer.style.left = `${box.left}px`;
    layer.style.width = `${box.width}px`;
    layer.style.height = `${box.height}px`;
  }

  function readStackBox(): LiftedBox {
    const rect = stack.getBoundingClientRect();

    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
  }

  function alignToStack() {
    const target = readStackBox();
    pinnedBox = target;
    placeLayer(target);

    const placed = layer.getBoundingClientRect();
    const offsetTop = target.top - placed.top;
    const offsetLeft = target.left - placed.left;
    if (Math.abs(placed.width - target.width) > 1) return false;
    if (Math.abs(offsetTop) < 0.5 && Math.abs(offsetLeft) < 0.5) return true;

    placeLayer({ ...target, top: target.top + offsetTop, left: target.left + offsetLeft });

    return true;
  }

  function releaseLayer() {
    delete layer.dataset.lifted;
    layer.style.removeProperty('top');
    layer.style.removeProperty('left');
    layer.style.removeProperty('width');
    layer.style.removeProperty('height');
    stack.style.removeProperty('height');
  }

  function pinToStack() {
    releaseLayer();
    const box = readStackBox();
    stack.style.height = `${box.height}px`;
    layer.dataset.lifted = '';

    return alignToStack();
  }

  function realignToStack(pinned: LiftedBox) {
    const box = readStackBox();
    if (Math.abs(box.width - pinned.width) > 0.5) return pinToStack();

    const slotMoved = Math.abs(box.top - pinned.top) > 0.5 || Math.abs(box.left - pinned.left) > 0.5;
    if (!slotMoved) return true;

    return alignToStack();
  }

  function followStack() {
    if (!pinnedBox || !realignToStack(pinnedBox)) {
      drop();
      return;
    }

    trackingFrame = requestAnimationFrame(followStack);
  }

  function lift() {
    clearTimeout(settleTimer);
    if (isLifted) return;

    isLifted = true;
    if (!pinToStack()) {
      drop();
      return;
    }

    trackingFrame = requestAnimationFrame(followStack);
  }

  function drop() {
    clearTimeout(settleTimer);
    if (!isLifted) return;

    isLifted = false;
    cancelAnimationFrame(trackingFrame);
    pinnedBox = undefined;
    releaseLayer();
  }

  function settle() {
    if (isHovered || hasFocus) return;

    clearTimeout(settleTimer);
    if (reducedMotion.matches) {
      drop();
      return;
    }

    settleTimer = setTimeout(drop, FAN_SETTLE_MS);
  }

  function handlePointerEnter() {
    isHovered = true;
    lift();
  }

  function handlePointerLeave() {
    isHovered = false;
    settle();
  }

  function handleFocusIn() {
    hasFocus = true;
    lift();
  }

  function handleFocusOut(event: FocusEvent) {
    if (event.relatedTarget instanceof Node && stack.contains(event.relatedTarget)) return;

    hasFocus = false;
    settle();
  }

  stack.addEventListener('pointerenter', handlePointerEnter);
  stack.addEventListener('pointerleave', handlePointerLeave);
  stack.addEventListener('focusin', handleFocusIn);
  stack.addEventListener('focusout', handleFocusOut);

  return () => {
    drop();
    stack.removeEventListener('pointerenter', handlePointerEnter);
    stack.removeEventListener('pointerleave', handlePointerLeave);
    stack.removeEventListener('focusin', handleFocusIn);
    stack.removeEventListener('focusout', handleFocusOut);
  };
}
