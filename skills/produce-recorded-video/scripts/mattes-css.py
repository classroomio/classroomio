#!/usr/bin/env python3
"""Turns motion-graphics behind mattes (white = graphics allowed) into CSS mask PNGs.

Usage: mattes-css.py <mattesDir>/behind <mattesDir>/css [--width 960]
footage-kit.js masks individual layers with mattes/css/f_NNNNN.png (fkBehind / fkUpdateBehind), so a
graphic can sit behind the speaker while another one, in the same scene, stays in front of him.
"""
import argparse
import os
from concurrent.futures import ThreadPoolExecutor

from PIL import Image


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source')
    parser.add_argument('out')
    parser.add_argument('--width', type=int, default=960)
    args = parser.parse_args()
    os.makedirs(args.out, exist_ok=True)

    def convert(name):
        matte = Image.open(os.path.join(args.source, name)).convert('L')
        size = (args.width, round(args.width * matte.height / matte.width))
        mask = Image.new('LA', size, 255)
        mask.putalpha(matte.resize(size, Image.BILINEAR))
        mask.save(os.path.join(args.out, name))

    names = sorted(name for name in os.listdir(args.source) if name.endswith('.png'))
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(convert, names))
    print(len(names), 'masks')


if __name__ == '__main__':
    main()
