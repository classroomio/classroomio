import { describe, expect, it } from 'vitest';

import { nodePosAtDOM } from '@cio/ui/custom/editor/extensions/drag-handle';

const options = { dragHandleWidth: 20 };
const ROOT_POSITION = -1;

function blockElement(top: number, height: number) {
  return {
    getBoundingClientRect: () => ({ top, bottom: top + height, left: 100, height })
  } as unknown as Element;
}

function viewWithBlockAt(block: { top: number; height: number; pos: number }) {
  const probes: Array<{ left: number; top: number }> = [];
  const view = {
    posAtCoords: (coords: { left: number; top: number }) => {
      probes.push(coords);
      const insideBlock = coords.top >= block.top && coords.top < block.top + block.height;

      return { pos: block.pos, inside: insideBlock ? block.pos : ROOT_POSITION };
    }
  };

  return { view, probes };
}

describe('drag handle nodePosAtDOM', () => {
  it('returns undefined when the probe resolves to the document root', () => {
    const view = { posAtCoords: () => ({ pos: 30, inside: ROOT_POSITION }) };

    expect(nodePosAtDOM(blockElement(100, 24), view, options)).toBeUndefined();
  });

  it('returns undefined when the probe is outside the editor', () => {
    const view = { posAtCoords: () => null };

    expect(nodePosAtDOM(blockElement(100, 24), view, options)).toBeUndefined();
  });

  it('resolves a 1px divider instead of probing its bottom edge', () => {
    const { view, probes } = viewWithBlockAt({ top: 106.5, height: 1, pos: 29 });

    expect(nodePosAtDOM(blockElement(106.5, 1), view, options)).toBe(29);
    expect(probes[0].top).toBe(107);
  });

  it('probes 1px below the top of a regular block', () => {
    const { view, probes } = viewWithBlockAt({ top: 40, height: 24, pos: 0 });

    expect(nodePosAtDOM(blockElement(40, 24), view, options)).toBe(0);
    expect(probes[0]).toEqual({ left: 170, top: 41 });
  });
});
