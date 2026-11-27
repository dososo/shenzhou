"""Per-frame difference of two cuts, two ways:
   full: full-resolution luma, ffmpeg blend=difference + signalstats (YMAX = largest pixel difference, YAVG = mean)
   r5:   192x108 area-downscaled luma, the metric film/verify-render.py uses for R5
(signalstats prints small values in e-notation: the patterns read it.)
Prints JSON: the maxima per film-time range, and the values at the keyframes (every 60th frame)."""
import json, re, subprocess, sys
import numpy as np
a, b, label = sys.argv[1], sys.argv[2], sys.argv[3]
FPS = 30
cmd = ['ffmpeg', '-hide_banner', '-nostats', '-i', a, '-i', b, '-filter_complex',
       '[0:v][1:v]blend=all_mode=difference,signalstats,metadata=print:file=-', '-f', 'null', '-']
out = subprocess.run(cmd, capture_output=True, text=True, check=True).stdout
ymax = [float(v) for v in re.findall(r'lavfi\.signalstats\.YMAX=([0-9.eE+-]+)', out)]
yavg = [float(v) for v in re.findall(r'lavfi\.signalstats\.YAVG=([0-9.eE+-]+)', out)]
def gray(p, w=192, h=108):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-i', p, '-vf', f'scale={w}:{h}:flags=area,format=gray',
                        '-f', 'rawvideo', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, h, w).astype(np.int16)
ga, gb = gray(a), gray(b)
n = min(len(ymax), len(ga), len(gb))
r5 = np.abs(ga[:n] - gb[:n]).reshape(n, -1).max(axis=1)
ranges = {'0-13.2s': (0, 396), '13.2-15.8s (the Shenzhou-5 insert)': (396, 474), '15.8-81.733s': (474, 2452), '81.733-86s (domain line)': (2452, n)}
res = {'pair': label, 'a': a, 'b': b, 'frames': n, 'ranges': {}}
for k, (i0, i1) in ranges.items():
    if i1 <= i0: continue
    res['ranges'][k] = {'full_max': max(ymax[i0:i1]), 'full_mean_max': round(max(yavg[i0:i1]), 3),
                        'full_mean_avg': round(float(np.mean(yavg[i0:i1])), 4), 'r5_max': int(r5[i0:i1].max()),
                        'frames_full_over_8': int(sum(v > 8 for v in ymax[i0:i1]))}
kf = list(range(0, n, 60))
res['keyframes'] = {'count': len(kf), 'full_max_at_keyframes': max(ymax[i] for i in kf),
                    'full_max_at_keyframes_outside_insert': max(ymax[i] for i in kf if not 396 <= i < 474),
                    'keyframes_not_identical_s': [round(i / FPS, 3) for i in kf if ymax[i] > 0]}
print(json.dumps(res, ensure_ascii=False))
