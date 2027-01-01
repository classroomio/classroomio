#!/usr/bin/env python3
"""Renders a cut list: frame-accurate cut-and-join of the source, with optional background blur.

Usage: build.py --cutlist cutlist.json --out "<Name> - raw edit v1.mp4" --work <scratch dir>

Each clip is encoded once from the source, then the clips are stream-copied together.
Video keeps the source's HDR: HEVC Main10, HLG/BT.2020 tags and the Dolby Vision 8.4 RPU.
Audio is lossless ALAC with a 10 ms fade at each cut edge and no other processing.

Cut list keys: "source", "fps" (default 60), "clips": [{"section", "in", "out", "text"}],
optional "background_blur": {"sigma": 8, "head_guard": 0.38, "rotate180": true}.
"""
import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('PRV_CACHE', os.path.expanduser('~/.cache/produce-recorded-video'))


def personmask_binary():
    binary = os.path.join(CACHE, 'personmask')
    source = os.path.join(HERE, 'personmask.swift')
    if not os.path.exists(binary) or os.path.getmtime(source) > os.path.getmtime(binary):
        os.makedirs(CACHE, exist_ok=True)
        subprocess.run(['swiftc', '-O', source, '-o', binary], check=True)

    return binary


def blur_graph(blur):
    graph = open(os.path.join(HERE, 'blur-graph.txt')).read()
    graph = graph.replace('SIGMA', str(blur.get('sigma', 8))).replace('HEAD_GUARD', str(blur.get('head_guard', 0.38)))
    if not blur.get('rotate180', False):
        graph = graph.replace(',vflip,hflip', '')

    return graph.replace('\n', '')


def build_mask(source, clip, path, fps):
    frame_in = round(clip['in'] * fps)
    frame_count = round(clip['out'] * fps) - frame_in
    decode = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-ss', f'{frame_in / fps:.6f}', '-t', f'{frame_count / fps + 0.5:.6f}',
                               '-i', source, '-vf', f'fps={fps}:start_time=0,scale=1920:1080,format=bgra',
                               '-frames:v', str(frame_count), '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    segment = subprocess.Popen([personmask_binary(), '1920', '1080'], stdin=decode.stdout, stdout=subprocess.PIPE)
    decode.stdout.close()
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '1920x1080',
                    '-r', str(fps), '-i', '-', '-c:v', 'ffv1', path], stdin=segment.stdout, check=True)
    segment.wait()
    decode.wait()


def encode_clip(source, clip, path, fps, mask_path=None, blur=None):
    frame_in = round(clip['in'] * fps)
    frame_count = round(clip['out'] * fps) - frame_in
    duration = frame_count / fps
    audio_filter = f'atrim=duration={duration:.6f},afade=t=in:d=0.01,afade=t=out:st={duration - 0.01:.4f}:d=0.01'
    x265_params = ('colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc:range=limited:'
                   'repeat-headers=1:hrd=1:vbv-bufsize=160000:vbv-maxrate=160000:log-level=error')
    cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-noautorotate',
           '-ss', f'{frame_in / fps:.6f}', '-t', f'{duration + 0.5:.6f}', '-i', source]
    if mask_path:
        graph_path = path + '.graph.txt'
        with open(graph_path, 'w') as handle:
            handle.write(blur_graph(blur).replace('FPS', str(fps)))
        cmd += ['-i', mask_path, '-/filter_complex', graph_path, '-map', '[v]']
    else:
        cmd += ['-map', '0:v:0', '-vf', f'fps={fps}:start_time=0']
    cmd += ['-map', '0:a:0', '-frames:v', str(frame_count),
            '-c:v', 'libx265', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p10le',
            '-profile:v', 'main10', '-dolbyvision', '1',
            '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc',
            '-color_range', 'tv', '-x265-params', x265_params, '-tag:v', 'hvc1',
            '-af', audio_filter, '-c:a', 'alac', '-sample_fmt', 's32p', '-strict', 'unofficial', path]
    subprocess.run(cmd, check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cutlist', required=True)
    parser.add_argument('--out', required=True)
    parser.add_argument('--work', required=True)
    args = parser.parse_args()
    cutlist = json.load(open(args.cutlist))
    source = os.path.expanduser(cutlist['source'])
    fps = cutlist.get('fps', 60)
    blur = cutlist.get('background_blur')
    os.makedirs(args.work, exist_ok=True)
    parts = []
    for index, clip in enumerate(cutlist['clips']):
        path = os.path.join(args.work, f'clip-{index:02d}.mp4')
        print(f"[{index + 1}/{len(cutlist['clips'])}] {clip['in']:.3f}-{clip['out']:.3f} {clip['section']}", flush=True)
        if blur:
            mask_path = os.path.join(args.work, f'mask-{index:02d}.mkv')
            build_mask(source, clip, mask_path, fps)
            encode_clip(source, clip, path, fps, mask_path, blur)
        else:
            encode_clip(source, clip, path, fps)
        parts.append(path)
    list_path = os.path.join(args.work, 'concat.txt')
    with open(list_path, 'w') as handle:
        handle.writelines(f"file '{part}'\n" for part in parts)
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0',
                    '-i', list_path, '-c', 'copy', '-strict', 'unofficial', '-movflags', '+faststart',
                    os.path.abspath(args.out)], check=True)
    print('done', os.path.abspath(args.out))


if __name__ == '__main__':
    sys.exit(main())
