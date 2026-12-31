#!/usr/bin/env python3
"""Summarises Apple Vision hand poses into one hand centre per detected hand, per frame.

Usage: hands.py pose.jsonl hands.js [--fps 30] [--min-confidence 0.3]
pose.jsonl comes from motion-graphics' examples/teach-once/tools/pose.swift run over frames
extracted at --fps (frame 1 = t 0). Writes `window.HANDS = [[[x, y, spread], ...], ...]`, one entry
per frame, coordinates normalised with the origin at the top left, for runtime/footage-kit.js.
Also prints moments where a hand rises above `--raised` (default 0.62 of the frame height).
"""
import argparse
import json


def centre(joints, min_confidence):
    points = [(x, y) for x, y, confidence in joints if confidence > min_confidence]
    if len(points) < 4:
        return None

    xs = [x for x, _ in points]
    ys = [y for _, y in points]
    spread = (max(xs) - min(xs) + max(ys) - min(ys)) / 2

    return [round(sum(xs) / len(xs), 3), round(sum(ys) / len(ys), 3), round(spread, 3)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('pose')
    parser.add_argument('out')
    parser.add_argument('--fps', type=float, default=30)
    parser.add_argument('--min-confidence', type=float, default=0.3)
    parser.add_argument('--raised', type=float, default=0.62)
    args = parser.parse_args()
    frames = []
    for line in open(args.pose):
        record = json.loads(line)
        hands = [centre(joints, args.min_confidence) for joints in record.get('hands', [])]
        frames.append([hand for hand in hands if hand])
    with open(args.out, 'w') as handle:
        handle.write('window.HANDS = ' + json.dumps(frames, separators=(',', ':')) + ';\n')
    previous = False
    for index, hands in enumerate(frames):
        raised = [hand for hand in hands if hand[1] < args.raised]
        if raised and not previous:
            side = ', '.join(f"{'left' if hand[0] < 0.5 else 'right'} of frame at ({hand[0]}, {hand[1]})" for hand in raised)
            print(f'{index / args.fps:7.2f}s  hand raised: {side}')
        previous = bool(raised)


if __name__ == '__main__':
    main()
