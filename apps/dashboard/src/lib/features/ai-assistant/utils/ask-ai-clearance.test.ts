// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { askAiObstacles, keepClearOfAskAi, watchStrip } from './ask-ai-clearance';

type Report = (entries: { target: Element; isIntersecting: boolean }[]) => void;

const observer = vi.hoisted(() => ({ create: vi.fn(), observe: vi.fn(), disconnect: vi.fn() }));

describe('keeping the Ask AI button off a player', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = observer.observe;
        disconnect = observer.disconnect;
        constructor(report: Report, options: IntersectionObserverInit) {
          observer.create(report, options);
        }
      }
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('lists a player only while it is on the page', () => {
    const player = document.createElement('div');

    const release = keepClearOfAskAi(player);
    expect([...askAiObstacles]).toEqual([player]);

    release();
    expect(askAiObstacles.size).toBe(0);
  });

  it("watches the button's own strip of the window, and reports until every player has left it", () => {
    const [first, second] = [document.createElement('div'), document.createElement('div')];
    const onChange = vi.fn();

    const stop = watchStrip([first, second], { top: 848, bottom: 884, windowHeight: 900 }, onChange);
    const [report, options] = observer.create.mock.calls[0] as [Report, IntersectionObserverInit];
    expect(options.rootMargin).toBe('-848px 0px -16px 0px');
    expect(observer.observe.mock.calls.map(([element]) => element)).toEqual([first, second]);

    report([
      { target: first, isIntersecting: true },
      { target: second, isIntersecting: true }
    ]);
    report([{ target: first, isIntersecting: false }]);
    report([{ target: second, isIntersecting: false }]);
    expect(onChange.mock.calls).toEqual([[true], [true], [false]]);

    stop();
    expect(observer.disconnect).toHaveBeenCalledOnce();
  });
});
