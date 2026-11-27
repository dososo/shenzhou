"""Pixel comparison of two folders of snapshot PNGs with the same names."""
import json, sys, pathlib
import numpy as np
from PIL import Image
a_dir, b_dir = map(pathlib.Path, sys.argv[1:3])
rows = []
for pa in sorted(a_dir.glob('frame-*.png')):
    pb = b_dir / pa.name
    A = np.asarray(Image.open(pa).convert('RGB'), np.int16)
    B = np.asarray(Image.open(pb).convert('RGB'), np.int16)
    d = np.abs(A - B).max(axis=2)
    rows.append({'still': pa.name, 'size': list(A.shape[1::-1]), 'bytes_equal': pa.read_bytes() == pb.read_bytes(),
                 'max': int(d.max()), 'px_nonzero': int((d > 0).sum()), 'px_over_8': int((d > 8).sum())})
print(json.dumps(rows, ensure_ascii=False))
