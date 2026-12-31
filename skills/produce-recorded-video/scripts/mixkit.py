#!/usr/bin/env python3
"""Lists and downloads Mixkit sound effects (Mixkit Sound Effects Free License: commercial use, no attribution).

Usage:
  mixkit.py index whoosh transition pop impact magic glitch click interface technology   → mixkit-index.json + a printed list
  mixkit.py get 1492 1490 3005 2903 ...                                                   → <PRV_SFX>/<id>.wav (44.1 kHz mono)
Re-read https://mixkit.co/license/ before a release; the licence forbids redistributing the files on their own,
so they stay in the cache and never in this repository.
"""
import html
import json
import os
import re
import subprocess
import sys

FOLDER = os.environ.get('PRV_SFX', os.path.expanduser('~/.cache/produce-recorded-video/mixkit'))
PREVIEW = 'https://assets.mixkit.co/active_storage/sfx/{id}/{id}-preview.mp3'


def fetch(url):
    return subprocess.run(['curl', '-sL', '-A', 'Mozilla/5.0', url], capture_output=True, text=True).stdout


def index(categories):
    found = {}
    for category in categories:
        page = fetch(f'https://mixkit.co/free-sound-effects/{category}/')
        for match in re.finditer(r'data-audio-player-preview-url-value="[^"]*/sfx/(\d+)/', page):
            tail = page[match.end():match.end() + 3000]
            title = re.search(r'class="item-grid-sfx-preview__meta-title"[^>]*>\s*([^<]+)<', tail) or re.search(r'<h2[^>]*>\s*([^<]+)<', tail)
            length = re.search(r'(\d+:\d\d)', tail)
            found[match.group(1)] = [category, html.unescape(title.group(1).strip()) if title else '?', length.group(1) if length else '?']
    os.makedirs(FOLDER, exist_ok=True)
    json.dump(found, open(os.path.join(FOLDER, 'mixkit-index.json'), 'w'), indent=0)
    for clip_id, (category, title, length) in found.items():
        print(f'{clip_id:>5}  {length}  {category:<12} {title}')


def get(ids):
    os.makedirs(FOLDER, exist_ok=True)
    for clip_id in ids:
        mp3 = os.path.join(FOLDER, f'{clip_id}.mp3')
        subprocess.run(['curl', '-sfL', '-A', 'Mozilla/5.0', PREVIEW.format(id=clip_id), '-o', mp3], check=True)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', mp3, '-ar', '44100', '-ac', '1', '-c:a', 'pcm_s16le',
                        os.path.join(FOLDER, f'{clip_id}.wav')], check=True)
        print('saved', clip_id)


if __name__ == '__main__':
    command, *rest = sys.argv[1:]
    index(rest) if command == 'index' else get(rest)
