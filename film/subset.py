#!/usr/bin/env python3
"""Subset one font to the characters in a text file, as woff2, under a new family name.

usage: python3 -I film/subset.py <source font> <output .ttf | .woff2> <text file> <family name> [wght]
A variable source keeps its axis unless wght is given, which pins it to that weight.
The family is renamed (name IDs 1, 4, 16, 21, and 6, 25 without spaces): Noto Sans SC's OFL
reserves the name "Source", and a unique name keeps the renderer from substituting a font it
knows by the original name.
"""
import sys
from pathlib import Path

from fontTools import subset
from fontTools.varLib import instancer

src, dst, text_file, family = sys.argv[1:5]
wght = float(sys.argv[5]) if len(sys.argv) > 5 else None
text = Path(text_file).read_text(encoding="utf-8")

opts = subset.Options()
# woff2 needs the brotli module; the film renders locally, so a plain .ttf/.otf is as good
opts.flavor = "woff2" if dst.endswith(".woff2") else None
opts.layout_features = ["*"]
opts.name_IDs = ["*"]
opts.name_languages = ["*"]
opts.notdef_outline = True
font = subset.load_font(src, opts)
if wght is not None and "fvar" in font:
    font = instancer.instantiateVariableFont(font, {"wght": wght})
sub = subset.Subsetter(opts)
sub.populate(text=text)
sub.subset(font)
for rec in font["name"].names:
    if rec.nameID in (1, 4, 16, 21):
        rec.string = family
    elif rec.nameID in (6, 25):
        rec.string = family.replace(" ", "")
tmp = Path(dst + ".tmp")
subset.save_font(font, str(tmp), opts)
tmp.rename(dst)
missing = sorted({c for c in text if not c.isspace() and ord(c) not in font.getBestCmap()})
print(f"{dst}\t{Path(dst).stat().st_size} bytes\t{len(set(text))} chars\tmissing {''.join(missing) or 'none'}")
sys.exit(1 if missing else 0)
