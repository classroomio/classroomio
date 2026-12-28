import { describe, expect, it, vi } from 'vitest';
import { VideoTimestampMark } from '@cio/ui/custom/editor/extensions/video-timestamp';
import { lessonVideoBus } from '$features/course/components/lesson/video/lesson-video-bus.svelte';

type AttributeSpec = {
  parseHTML: (element: HTMLElement) => unknown;
  renderHTML: (attributes: Record<string, unknown>) => Record<string, string>;
};

const config = VideoTimestampMark.config;
const attributes = (config.addAttributes as unknown as () => Record<string, AttributeSpec>).call({});

class FakeElement {
  constructor(
    private values: Record<string, string>,
    private matches: boolean
  ) {}

  getAttribute(name: string) {
    return this.values[name] ?? null;
  }

  closest() {
    return this.matches ? this : null;
  }
}

function fakeElement(values: Record<string, string>) {
  return new FakeElement(values, true) as unknown as HTMLElement;
}

type ClickHandler = (view: unknown, pos: number, event: MouseEvent) => boolean;

function clickHandler(onSeek: (target: { assetId: string; startSeconds: number }) => void): ClickHandler {
  const plugins = (
    config.addProseMirrorPlugins as unknown as () => Array<{ props: { handleClick: ClickHandler } }>
  ).call({ options: { onSeek } });

  return plugins[0].props.handleClick;
}

function click(target: FakeElement) {
  const preventDefault = vi.fn();
  const event = { target, preventDefault } as unknown as MouseEvent;

  return { event, preventDefault };
}

vi.stubGlobal('Element', FakeElement);

describe('VideoTimestampMark', () => {
  it('parses only timestamp anchors, ahead of the plain link mark', () => {
    const rules = (config.parseHTML as unknown as () => Array<{ tag: string }>).call({});

    expect(rules).toEqual([{ tag: 'a[data-video-timestamp]' }]);
    expect(config.priority).toBeGreaterThan(1000);
  });

  it('renders a real link that keeps the asset id and start time', () => {
    expect(attributes.assetId.renderHTML({ assetId: 'asset-1' })).toEqual({ 'data-video-timestamp': 'asset-1' });
    expect(attributes.startSeconds.renderHTML({ startSeconds: 42 })).toEqual({ 'data-start': '42', href: '#t=42' });
  });

  it('reads a saved timestamp back', () => {
    const element = fakeElement({ 'data-video-timestamp': 'asset-1', 'data-start': '75' });

    expect(attributes.assetId.parseHTML(element)).toBe('asset-1');
    expect(attributes.startSeconds.parseHTML(element)).toBe(75);
  });

  it('falls back to the start of the video for a malformed start', () => {
    expect(attributes.startSeconds.parseHTML(fakeElement({ 'data-start': 'abc' }))).toBe(0);
    expect(attributes.startSeconds.parseHTML(fakeElement({ 'data-start': '-5' }))).toBe(0);
  });

  it('seeks to the clicked timestamp instead of following the link', () => {
    const onSeek = vi.fn();
    const { event, preventDefault } = click(
      new FakeElement({ 'data-video-timestamp': 'asset-1', 'data-start': '24' }, true)
    );

    expect(clickHandler(onSeek)(null, 0, event)).toBe(true);
    expect(onSeek).toHaveBeenCalledWith({ assetId: 'asset-1', startSeconds: 24 });
    expect(preventDefault).toHaveBeenCalled();
  });

  it('leaves other clicks to the editor', () => {
    const onSeek = vi.fn();
    const { event, preventDefault } = click(new FakeElement({}, false));

    expect(clickHandler(onSeek)(null, 0, event)).toBe(false);
    expect(onSeek).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });
});

describe('lessonVideoBus.seekAsset', () => {
  function registerSource(assetId: string) {
    const seek = vi.fn();
    lessonVideoBus.registerTranscriptSource({
      assetId,
      videoIndex: 0,
      transcript: null,
      transcriptLoading: false,
      currentTimeSeconds: 0,
      seek
    });

    return seek;
  }

  it('seeks the video the timestamp was taken from, not the active one', () => {
    const seekA = registerSource('asset-a');
    const seekB = registerSource('asset-b');
    lessonVideoBus.selectTranscriptSource('asset-b');

    lessonVideoBus.seekAsset('asset-a', 24);

    expect(seekA).toHaveBeenCalledWith(24);
    expect(seekB).not.toHaveBeenCalled();
    lessonVideoBus.reset();
  });

  it('does nothing for a video that is not on the page', () => {
    const seek = registerSource('asset-a');

    lessonVideoBus.seekAsset('asset-missing', 24);

    expect(seek).not.toHaveBeenCalled();
    lessonVideoBus.reset();
  });
});
