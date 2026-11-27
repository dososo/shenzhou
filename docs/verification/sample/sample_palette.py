# usage: python3 -I sample_palette.py <ref_dir>  -> prints median sRGB per box
import sys, json, statistics
from PIL import Image
ref = sys.argv[1]
BOXES = [
  # (name, file, (x0,y0,x1,y1), what)
  ("red",        "06_sz21_capsule_landed.jpg", (130, 250, 200, 360), "国旗旗面（搜救人员手持）"),
  ("mli_om",     "04_sz22_hall_hoist.png",     (424, 230, 444, 290), "轨道舱白色多层隔热（厂房灯光）"),
  ("mli_sm",     "04_sz22_hall_hoist.png",     (418, 470, 440, 530), "推进舱白色多层隔热（厂房灯光）"),
  ("rc_hi",      "04_sz22_hall_hoist.png",     (452, 330, 462, 360), "返回舱银色金属亮部"),
  ("rc_mid",     "04_sz22_hall_hoist.png",     (480, 330, 490, 370), "返回舱银色金属中间调"),
  ("rc_lo",      "04_sz22_hall_hoist.png",     (500, 335, 508, 375), "返回舱银色金属暗部"),
  ("space",      "02_sz24_live.png",           (20, 540, 300, 620), "在轨画面太空背景（大屏翻拍）"),
  ("sky_deep",   "09_sz12_capsule_landing.jpg",(40, 40, 300, 200), "开伞下降时天空（深）"),
  ("sky_low",    "09_sz12_capsule_landing.jpg",(40, 850, 300, 1000), "开伞下降时天空（低）"),
  ("sky_pale",   "08_sz22_capsule_chute_moon.jpg",(40, 40, 300, 200), "开伞下降时天空（浅）"),
  ("haze_dawn",  "06_sz21_capsule_landed.jpg", (300, 40, 700, 140), "着陆场晨间天空"),
  ("horizon",    "06_sz21_capsule_landed.jpg", (420, 230, 740, 255), "着陆场地平线雾带"),
  ("ground",     "06_sz21_capsule_landed.jpg", (380, 560, 760, 650), "着陆场戈壁地面"),
  ("char",       "06_sz21_capsule_landed.jpg", (470, 210, 560, 240), "返回舱烧蚀焦黑"),
  ("gold",       "06_sz21_capsule_landed.jpg", (380, 360, 430, 420), "返回舱烧蚀金色"),
  ("panel",      "05_css2023_flyaround.jpg",   (330, 40, 370, 60), "太阳电池板"),
  ("ocean",      "05_css2023_flyaround.jpg",   (60, 400, 200, 540), "海洋（空间站下方）"),
]
out = []
for name, f, box, what in BOXES:
    im = Image.open(f"{ref}/{f}").convert("RGB").crop(box)
    px = list(im.getdata())
    med = tuple(int(statistics.median(c[i] for c in px)) for i in range(3))
    lum = sorted(0.2126*r + 0.7152*g + 0.0722*b for r, g, b in px)
    out.append({"name": name, "file": f, "box": box, "what": what, "median": "#%02x%02x%02x" % med, "lum_p10": round(lum[len(lum)//10]), "lum_p90": round(lum[9*len(lum)//10]), "n": len(px)})
for o in out:
    print(f'{o["name"]:<10} {o["median"]}  lum p10/p90 {o["lum_p10"]:>3}/{o["lum_p90"]:<3}  {o["file"]} {o["box"]}  {o["what"]}')
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=1) if len(sys.argv) > 2 else None
