import { describe, expect, it } from 'vitest';

import { AudioExtended } from '@cio/ui/custom/editor/extensions/audio/AudiExtended';
import { AudioPlaceholder } from '@cio/ui/custom/editor/extensions/audio/AudioPlaceholder';
import { IFrameExtended } from '@cio/ui/custom/editor/extensions/iframe/IFrameExtended';
import { IFramePlaceholder } from '@cio/ui/custom/editor/extensions/iframe/IFramePlaceholder';
import { ImageExtended } from '@cio/ui/custom/editor/extensions/image/ImageExtended';
import { ImagePlaceholder } from '@cio/ui/custom/editor/extensions/image/ImagePlaceholder';
import { VideoExtended } from '@cio/ui/custom/editor/extensions/video/VideoExtended';
import { VideoPlaceholder } from '@cio/ui/custom/editor/extensions/video/VideoPlaceholder';

interface ExtensionLike {
  name: string;
  config: { content?: unknown };
  parent: ExtensionLike | null;
}

const nodeViewComponent = (() => {}) as never;

const mediaNodes = [
  ImagePlaceholder(nodeViewComponent),
  VideoPlaceholder(nodeViewComponent),
  AudioPlaceholder(nodeViewComponent),
  IFramePlaceholder(nodeViewComponent),
  ImageExtended(nodeViewComponent),
  VideoExtended(nodeViewComponent),
  AudioExtended(nodeViewComponent),
  IFrameExtended(nodeViewComponent)
].map((node) => ({ name: node.name, node: node as unknown as ExtensionLike }));

function resolveContent(node: ExtensionLike | null): unknown {
  if (!node) return undefined;

  return node.config.content ?? resolveContent(node.parent);
}

describe('editor media nodes', () => {
  it.each(mediaNodes)('$name holds no text, so the browser cannot edit inside its node view', ({ node }) => {
    expect(resolveContent(node)).toBeUndefined();
  });
});
