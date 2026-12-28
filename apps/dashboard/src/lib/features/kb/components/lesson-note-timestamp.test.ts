import { describe, expect, it } from 'vitest';
import { VideoTimestampMark } from '@cio/ui/custom/editor/extensions/video-timestamp';

type AttributeSpec = {
  parseHTML: (element: HTMLElement) => unknown;
  renderHTML: (attributes: Record<string, unknown>) => Record<string, string>;
};

const config = VideoTimestampMark.config;
const attributes = (config.addAttributes as unknown as () => Record<string, AttributeSpec>).call({});

function fakeElement(values: Record<string, string>) {
  return { getAttribute: (name: string) => values[name] ?? null } as unknown as HTMLElement;
}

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
});
