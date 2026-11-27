#!/usr/bin/env python3
"""Subset the self-hosted fonts to the characters actually used under src/.

Usage (from the repo root), with the pinned fontTools and brotli (WOFF2 needs brotli):
    python3 -m venv .venv-fonts && .venv-fonts/bin/pip install -r scripts/requirements-fonts.txt
    .venv-fonts/bin/python -I scripts/subset-fonts.py
Inputs:  vendor/fonts/{noto,barlow,jetbrains}/*  (originals, see vendor/fonts/SOURCES.md)
Outputs: public/fonts/*.woff2, public/fonts/LICENSES/*-OFL.txt, and a size report on stdout.

Noto Sans SC's OFL declares the Reserved Font Name "Source"; the subset is renamed to
"SZ Sans SC" so no modified version carries an original or reserved family name.
"""
import pathlib
import shutil

from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
VENDOR = ROOT / "vendor" / "fonts"
OUT = ROOT / "public" / "fonts"

ASCII = "".join(chr(c) for c in range(0x20, 0x7F))
PUNCT = "「」『』、。，：；！？—…·−–×°′″《》（）【】％～＋→←↑↓"
# the no-break space the page puts between numbers and Chinese (src/components/Twin.astro, nb());
# str.isprintable() is False for it, so it is added by hand
NBSP = "\u00a0"
TEXT_SUFFIXES = {".astro", ".ts", ".json", ".css", ".md", ".mjs"}


def used_chars() -> str:
    chars = set(ASCII + PUNCT)
    for p in SRC.rglob("*"):
        if p.is_file() and p.suffix in TEXT_SUFFIXES:
            chars.update(p.read_text(encoding="utf-8"))
    return "".join(sorted(c for c in chars if c.isprintable())) + NBSP


def make(src: pathlib.Path, dst: pathlib.Path, text: str, rename: str | None = None) -> int:
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    font = subset.load_font(str(src), opts)
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(font)
    if rename:
        for rec in font["name"].names:
            if rec.nameID in (1, 4, 16, 21):
                rec.string = rename
            elif rec.nameID in (6, 25):
                rec.string = rename.replace(" ", "")
    subset.save_font(font, str(dst), opts)
    return dst.stat().st_size


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "LICENSES").mkdir(exist_ok=True)
    text = used_chars()
    latin = ASCII + "−·°′″×→←"
    jobs = [
        (VENDOR / "noto" / "NotoSansSC[wght].ttf", OUT / "sz-sans-sc.woff2", text, "SZ Sans SC"),
        (VENDOR / "jetbrains" / "JetBrainsMono[wght].ttf", OUT / "jetbrains-mono.woff2", latin, None),
    ]
    for w, name in [(100, "Thin"), (200, "ExtraLight"), (300, "Light"), (400, "Regular"), (500, "Medium")]:
        jobs.append((VENDOR / "barlow" / f"BarlowCondensed-{name}.ttf", OUT / f"barlow-condensed-{w}.woff2", latin, None))
    for src, dst, t, rename in jobs:
        size = make(src, dst, t, rename)
        print(f"{dst.relative_to(ROOT)}\t{size}\tbytes")
    for d, label in [("noto", "NotoSansSC"), ("barlow", "BarlowCondensed"), ("jetbrains", "JetBrainsMono")]:
        shutil.copyfile(VENDOR / d / "OFL.txt", OUT / "LICENSES" / f"{label}-OFL.txt")
    han = sum(1 for c in text if "一" <= c <= "鿿")
    print(f"glyph text: {len(text)} chars ({han} CJK)")


if __name__ == "__main__":
    main()
