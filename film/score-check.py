#!/usr/bin/env python3
"""Two checks on the mastered score, against the mix that went into the limiter.

usage: python3 -I film/score-check.py <pre.wav> <master.wav> <gain dB>
  pre.wav     the trimmed, ducked, faded mix (before gain and limiting)
  master.wav  the delivered score
  gain dB     the gain applied before the limiter in the delivered pass

1. sync: the limiter looks ahead; with its delay compensated the master must line up with the mix to
   the sample, or the sound would trail the picture. Cross-correlation of the mono mixes, first 20 s.
2. limiting: per 10 ms window, how far the master's peak sits under the gained mix's peak (the gain
   reduction the limiter applied there). Windows quieter than -40 dBFS are left out.
Exit 1 when the lag is not 0 samples.
"""
import subprocess
import sys

import numpy as np

SR = 48000


def read(path: str) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype="<f4").reshape(-1, 2).astype(np.float64)


pre, out = read(sys.argv[1]), read(sys.argv[2])
gain = 10 ** (float(sys.argv[3]) / 20)
n = min(len(pre), len(out))
pre, out = pre[:n] * gain, out[:n]
print(f"samples: mix {n} · master {len(out)} · {n / SR:.3f} s")

# 1. sync
a, b = pre[: SR * 20].mean(1), out[: SR * 20].mean(1)
size = 1 << int(np.ceil(np.log2(len(a) + len(b))))
corr = np.fft.irfft(np.fft.rfft(a, size) * np.conj(np.fft.rfft(b, size)), size)
lag = int(np.argmax(corr))
lag = lag - size if lag > size // 2 else lag
print(f"sync: master lags the mix by {-lag} samples ({-lag / SR * 1000:.3f} ms)")

# 2. limiting
w = SR // 100
m = n // w
pk_in = np.abs(pre[: m * w]).reshape(m, w * 2).max(1)
pk_out = np.abs(out[: m * w]).reshape(m, w * 2).max(1)
keep = pk_in > 10 ** (-40 / 20)
gr = 20 * np.log10(pk_in[keep] / np.maximum(pk_out[keep], 1e-12))
t = (np.nonzero(keep)[0] * w) / SR
print(f"limiting over {keep.sum()} windows of 10 ms: max {gr.max():.2f} dB · 99th percentile {np.percentile(gr, 99):.2f} dB · "
      f"over 0.5 dB {np.mean(gr > 0.5) * 100:.2f} % · over 1 dB {np.mean(gr > 1) * 100:.2f} % · over 3 dB {np.mean(gr > 3) * 100:.2f} %")
top = np.argsort(gr)[::-1][:8]
print("hardest windows (s, dB): " + ", ".join(f"{t[i]:.2f} {gr[i]:.2f}" for i in sorted(top, key=lambda i: t[i])))
sys.exit(0 if lag == 0 else 1)
