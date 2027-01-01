"""Mixkit sound effects (Mixkit Sound Effects Free License) placed with sfxlib's bus."""
import os
import wave
import numpy as np
import sfxlib
from sfxlib import place, RATE

FOLDER = os.environ.get('PRV_SFX', os.path.expanduser('~/.cache/produce-recorded-video/mixkit'))
CACHE = {}


def load(clip_id):
    if clip_id not in CACHE:
        with wave.open(f'{FOLDER}/{clip_id}.wav') as handle:
            data = np.frombuffer(handle.readframes(handle.getnframes()), dtype='<i2').astype(np.float64) / 32768
        peak = np.max(np.abs(data)) or 1
        CACHE[clip_id] = data / peak
    return CACHE[clip_id]


def onset(clip_id, threshold_db=-36):
    sound = load(clip_id)
    above = np.nonzero(np.abs(sound) > 10 ** (threshold_db / 20))[0]
    return above[0] / RATE if len(above) else 0.0


def peak_time(clip_id):
    sound = load(clip_id)
    window = int(0.02 * RATE)
    energy = np.convolve(sound ** 2, np.ones(window), 'same')
    return int(np.argmax(energy)) / RATE


def hit(at, clip_id, gain_db, pan=0.0, width=0.0):
    """Starts the sound so its first audible sample lands on `at`."""
    sound = load(clip_id)
    start = int(onset(clip_id) * RATE)
    place(at, sound[start:], gain_db, pan, width)


def peak(at, clip_id, gain_db, pan=0.0, width=0.0):
    """Places the sound so its loudest moment lands on `at` (whooshes into a cut)."""
    sound = load(clip_id)
    offset = peak_time(clip_id)
    begin_at = at - offset
    if begin_at < 0:
        sound = sound[int(-begin_at * RATE):]
        begin_at = 0
    place(begin_at, sound, gain_db, pan, width)
