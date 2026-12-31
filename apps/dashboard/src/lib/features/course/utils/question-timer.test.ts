import { beforeEach, describe, expect, it } from 'vitest';

import { QuestionTimer } from './question-timer';

describe('QuestionTimer', () => {
  let nowMs = 0;
  let timer: QuestionTimer;

  const advance = (seconds: number) => {
    nowMs += seconds * 1000;
  };

  beforeEach(() => {
    nowMs = 0;
    timer = new QuestionTimer(() => nowMs);
  });

  it('records nothing until a question is on screen', () => {
    advance(30);

    expect(timer.snapshot()).toEqual({});
    expect(timer.secondsFor('q1')).toBeNull();
  });

  it('times only the question on screen', () => {
    timer.focus('q1');
    advance(12);
    timer.focus('q2');
    advance(5);

    expect(timer.secondsFor('q1')).toBe(12);
    expect(timer.secondsFor('q2')).toBe(5);
  });

  it('adds up time across revisits', () => {
    timer.focus('q1');
    advance(10);
    timer.focus('q2');
    advance(4);
    timer.focus('q1');
    advance(6);
    timer.focus(null);
    advance(100);

    expect(timer.secondsFor('q1')).toBe(16);
    expect(timer.secondsFor('q2')).toBe(4);
  });

  it('pauses while the tab is hidden', () => {
    timer.focus('q1');
    advance(8);
    timer.setVisible(false);
    advance(600);
    timer.setVisible(true);
    advance(2);

    expect(timer.secondsFor('q1')).toBe(10);
  });

  it('does not start a question shown while the tab is hidden until the tab is visible', () => {
    timer.setVisible(false);
    timer.focus('q1');
    advance(50);

    expect(timer.secondsFor('q1')).toBeNull();

    timer.setVisible(true);
    advance(3);

    expect(timer.secondsFor('q1')).toBe(3);
  });

  it('caps a question at one hour and never reports a recorded time as zero', () => {
    timer.focus('q1');
    advance(5400);
    timer.focus('q2');
    advance(0.2);

    expect(timer.secondsFor('q1')).toBe(3600);
    expect(timer.secondsFor('q2')).toBe(1);
  });

  it('restores saved time and keeps counting from there', () => {
    timer.restore({ q1: 20_000, q2: 'bad', q3: -5, q4: Number.NaN });
    timer.focus('q1');
    advance(5);

    expect(timer.snapshot()).toEqual({ q1: 25_000 });
  });

  it('does not count time away between a checkpoint and its restore', () => {
    timer.focus('q1');
    advance(120);
    const checkpoint = timer.snapshot();

    advance(3600);

    const resumedTimer = new QuestionTimer(() => nowMs);
    resumedTimer.restore(checkpoint);
    resumedTimer.focus('q1');
    advance(5);

    expect(resumedTimer.secondsFor('q1')).toBe(125);
  });

  it('ignores a saved value that is not an object', () => {
    timer.restore('nope');

    expect(timer.snapshot()).toEqual({});
  });

  it('clears everything on reset and restarts the question on screen', () => {
    timer.focus('q1');
    advance(30);
    timer.reset();
    advance(2);

    expect(timer.snapshot()).toEqual({ q1: 2000 });
  });

  it('does not change the recorded time when a snapshot is taken', () => {
    timer.focus('q1');
    advance(4);
    timer.snapshot();
    advance(4);

    expect(timer.secondsFor('q1')).toBe(8);
  });
});
