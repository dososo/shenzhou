#!/usr/bin/env python3
"""Checks the two rendered cuts of the promo film and writes the evidence.

    python3 -I film/verify-render.py --intl <intl.mp4> --cn <cn.mp4> --out docs/verification/film

The international cut (also the X cut) ends on a line with the site's domain; the domestic cut is the same
film without it. Checks (each PASS or FAIL in results.json, raw output in <out>/evidence/):

  R1  streams     H.264 yuv420p 1920x1080, 30 fps, 2580 frames, 86 s; AAC 48 kHz stereo; both cuts
  R2  length      at most 90 s
  R3  loudness    the delivered audio: integrated -15 +/- 1 LUFS, true peak <= -1.0 dBTP (ffmpeg ebur128)
  R4  black       every black stretch (ffmpeg blackdetect) lies inside the film's one planned black, the cut
                  before the last shot (73.05-73.85 s), or in the first or last 0.5 s
  R5  cuts agree  the two cuts decode to the same picture until the domain line fades in (81.7 s), and
                  differ after it
  R6  first frame the intl cut's first frame is the cover (not black): X shows it before playback
  R7  no address  no visible text in the compositions carries a URL scheme, "www." or a domain, except the
                  one domain line, which shows only when the root variable domain is 1
Also written: contact sheets of each cut (2 frames a second, 24 s a sheet), the intl cut's first frame, and the\nend card of both.
Nothing is fetched; every write is tmp-then-rename.
"""
import argparse
import hashlib
import html
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone

import numpy as np

FPS, FRAMES, DURATION = 30, 2580, 86.0
BLACK_PLANNED = (73.05, 73.85)
DOMAIN_AT = 81.7
ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
BJ = timezone(timedelta(hours=8))


def now():
    return datetime.now(BJ).strftime('%Y-%m-%d %H:%M:%S 北京时间')


def write(path, data, mode='w'):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, mode, **({} if 'b' in mode else {'encoding': 'utf-8'})) as f:
        f.write(data)
    os.replace(tmp, path)


def run(args):
    return subprocess.run(args, capture_output=True, text=True, check=False)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def probe(path):
    r = run(['ffprobe', '-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', path])
    if r.returncode != 0:
        raise SystemExit(f'ffprobe failed on {path}: {r.stderr}')
    return json.loads(r.stdout)


def loudness(path):
    r = run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    text = r.stderr[r.stderr.rfind('Summary:'):]
    grab = lambda k: float(re.search(rf'{k}:\s+(-?[\d.]+)', text).group(1))
    return {'I_lufs': grab('I'), 'LRA_lu': grab('LRA'), 'true_peak_dbtp': grab('Peak')}, text


def blacks(path):
    r = run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-vf', 'blackdetect=d=0.05:pix_th=0.06', '-an', '-f', 'null', '-'])
    spans = [(float(a), float(b)) for a, b in re.findall(r'black_start:([\d.]+) black_end:([\d.]+)', r.stderr)]
    return spans, '\n'.join(l for l in r.stderr.splitlines() if 'blackdetect' in l)


def gray_frames(path, w=192, h=108):
    """every frame, downscaled to w x h luma, as a uint8 array (frames, h, w)"""
    r = subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-i', path, '-vf', f'scale={w}:{h}:flags=area,format=gray', '-f', 'rawvideo', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.uint8).reshape(-1, h, w)


def still(path, t, out, scale=None):
    vf = ['-vf', f'scale={scale}'] if scale else []
    subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-y', '-ss', f'{t:.3f}', '-i', path, '-frames:v', '1', *vf, out + '.tmp.png'], check=True)
    os.replace(out + '.tmp.png', out)


SHEETS = [(0, 24), (24, 48), (48, 72), (72, 86)]


def sheet(path, out, t0, t1):
    """2 frames a second from t0 to t1, 6 across, 320 px wide each"""
    subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-y', '-ss', str(t0), '-t', str(t1 - t0), '-i', path, '-vf', 'fps=2,scale=320:-1,tile=6x8:padding=4:margin=4', '-frames:v', '1', out + '.tmp.png'], check=True)
    os.replace(out + '.tmp.png', out)


def visible_text(markup):
    """the text a viewer can see: scripts, styles and tags removed, entities decoded"""
    markup = re.sub(r'<(script|style)\b.*?</\1>', ' ', markup, flags=re.S | re.I)
    markup = re.sub(r'<template\b[^>]*>', ' ', markup, flags=re.I)
    return html.unescape(re.sub(r'<[^>]+>', ' ', markup))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--intl', required=True)
    ap.add_argument('--cn', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    out = os.path.realpath(a.out)
    ev = os.path.join(out, 'evidence')
    cuts = {'intl': os.path.realpath(a.intl), 'cn': os.path.realpath(a.cn)}
    checks, files, logs = [], {}, {}

    def check(cid, name, ok, detail):
        checks.append({'id': cid, 'name': name, 'status': 'PASS' if ok else 'FAIL', 'detail': detail})

    # R1, R2
    r1, r2 = [], []
    for k, p in cuts.items():
        d = probe(p)
        v = next(s for s in d['streams'] if s['codec_type'] == 'video')
        au = next((s for s in d['streams'] if s['codec_type'] == 'audio'), None)
        dur = float(d['format']['duration'])
        files[k] = {'file': os.path.basename(p), 'bytes': os.path.getsize(p), 'sha256': sha256(p), 'duration_s': round(dur, 3),
                    'video': {'codec': v['codec_name'], 'profile': v.get('profile'), 'pix_fmt': v['pix_fmt'], 'size': [v['width'], v['height']], 'fps': v['r_frame_rate'], 'frames': int(v.get('nb_read_frames') or 0), 'bit_rate': int(v.get('bit_rate') or 0)},
                    'audio': None if au is None else {'codec': au['codec_name'], 'sample_rate': int(au['sample_rate']), 'channels': au['channels'], 'bit_rate': int(au.get('bit_rate') or 0)}}
        # the evidence is public: record the cut's path from the repo root, never the local absolute path
        d['format']['filename'] = os.path.relpath(p, ROOT) if p.startswith(ROOT + os.sep) else os.path.basename(p)
        logs[f'ffprobe-{k}.json'] = json.dumps(d, ensure_ascii=False, indent=2)
        f = files[k]
        ok = (f['video']['codec'] == 'h264' and f['video']['pix_fmt'] == 'yuv420p' and f['video']['size'] == [1920, 1080] and f['video']['fps'] == f'{FPS}/1'
              and f['video']['frames'] == FRAMES and abs(dur - DURATION) < 0.05 and f['audio'] is not None and f['audio']['codec'] == 'aac'
              and f['audio']['sample_rate'] == 48000 and f['audio']['channels'] == 2)
        r1.append((k, ok, f"{f['video']['codec']} {f['video']['profile']} {f['video']['pix_fmt']} {f['video']['size'][0]}x{f['video']['size'][1]} {f['video']['fps']} fps {f['video']['frames']} frames {dur:.3f} s; "
                   + ('no audio' if f['audio'] is None else f"{f['audio']['codec']} {f['audio']['sample_rate']} Hz {f['audio']['channels']} ch")))
        r2.append((k, dur <= 90.0, f'{dur:.3f} s'))
    check('R1', 'streams', all(o for _, o, _ in r1), {k: d for k, _, d in r1})
    check('R2', 'length <= 90 s', all(o for _, o, _ in r2), {k: d for k, _, d in r2})

    # R3
    r3 = {}
    for k, p in cuts.items():
        m, text = loudness(p)
        r3[k] = m
        logs[f'loudness-{k}.log'] = text
    check('R3', 'loudness', all(-16 <= m['I_lufs'] <= -14 and m['true_peak_dbtp'] <= -1.0 for m in r3.values()), r3)

    # R4
    r4 = {}
    ok4 = True
    for k, p in cuts.items():
        spans, text = blacks(p)
        logs[f'blackdetect-{k}.log'] = text or '(no black stretch found)'
        planned = lambda s: (s[0] >= BLACK_PLANNED[0] - 0.04 and s[1] <= BLACK_PLANNED[1] + 0.04) or s[1] <= 0.5 or s[0] >= DURATION - 0.5
        bad = [s for s in spans if not planned(s)]
        ok4 &= not bad
        r4[k] = {'spans': [[round(x, 3) for x in s] for s in spans], 'outside_plan': [[round(x, 3) for x in s] for s in bad]}
    check('R4', 'black only where planned', ok4, {'planned': list(BLACK_PLANNED), **r4})

    # R5
    gi, gc = gray_frames(cuts['intl']), gray_frames(cuts['cn'])
    n = min(len(gi), len(gc))
    diff = np.abs(gi[:n].astype(np.int16) - gc[:n].astype(np.int16)).reshape(n, -1)
    mean = diff.mean(axis=1)
    peak = diff.max(axis=1)
    dom = int(DOMAIN_AT * FPS)
    first = next((i for i in range(n) if peak[i] > 12), None)
    before_max = float(peak[:dom].max()) if dom > 0 else 0.0
    after = float(mean[dom + 15:].mean()) if n > dom + 15 else 0.0
    check('R5', 'the cuts differ only from the domain line on', first is not None and first >= dom and before_max <= 12 and after > 0.05,
          {'frames_compared': n, 'max_pixel_diff_before_81.7s': before_max, 'first_frame_differing': first, 'first_differing_s': None if first is None else round(first / FPS, 3), 'mean_diff_after': round(after, 3)})
    logs['cuts-diff.log'] = '\n'.join(f'{i}\t{i / FPS:.3f}\t{mean[i]:.4f}\t{int(peak[i])}' for i in range(n) if peak[i] > 0 or i % 300 == 0)

    # R6
    first_png = os.path.join(ev, 'first-frame-intl.png')
    still(cuts['intl'], 0, first_png)
    f0 = gi[0].astype(np.float32)
    check('R6', 'first frame is the cover', float(f0.mean()) > 8 and float(f0.max()) > 120, {'mean_luma': round(float(f0.mean()), 2), 'max_luma': int(f0.max()), 'png': 'evidence/first-frame-intl.png'})

    # R7
    hits, domain_lines = [], []
    pat = re.compile(r'https?:|://|www\.|\b[a-z0-9-]+\.(?:win|com|cn|net|org|io|gov)\b', re.I)
    srcs = [os.path.join(ROOT, 'film/hf/index.html')] + sorted(os.path.join(ROOT, 'film/hf/compositions', x) for x in os.listdir(os.path.join(ROOT, 'film/hf/compositions')) if x.endswith('.html'))
    for s in srcs:
        raw = open(s, encoding='utf-8').read()
        for m in pat.finditer(visible_text(raw)):
            (domain_lines if m.group(0) == 'shenzhou.win' and s.endswith('index.html') else hits).append({'file': os.path.relpath(s, ROOT), 'text': m.group(0)})
    gated = 'opacity: var(--domain, 1)' in open(srcs[0], encoding='utf-8').read()
    check('R7', 'no address on screen but the gated domain line', not hits and len(domain_lines) == 1 and gated,
          {'other_hits': hits, 'domain_lines': domain_lines, 'domain_line_gated_by_variable': gated, 'files_scanned': [os.path.relpath(s, ROOT) for s in srcs]})

    # stills and sheets
    for k, p in cuts.items():
        for t0, t1 in SHEETS:
            sheet(p, os.path.join(ev, f'contact-{k}-{t0:02d}-{t1:02d}s.png'), t0, t1)
        still(p, 84.0, os.path.join(ev, f'endcard-{k}.png'), '960:-1')

    for name, text in logs.items():
        write(os.path.join(ev, name), text if text.endswith('\n') else text + '\n')
    status = 'PASS' if all(c['status'] == 'PASS' for c in checks) else 'FAIL'
    res = {'schema_version': 1, 'generated': now(), 'tool': 'film/verify-render.py', 'status': status, 'files': files, 'checks': checks}
    write(os.path.join(out, 'results.json'), json.dumps(res, ensure_ascii=False, indent=2) + '\n')
    for c in checks:
        print(f"{c['status']}  {c['id']}  {c['name']}")
    print(status)
    sys.exit(0 if status == 'PASS' else 1)


if __name__ == '__main__':
    main()
