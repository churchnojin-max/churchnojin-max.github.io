# -*- coding: utf-8 -*-
"""Astro 새 판 준비 (2026-12-15)
지금 홈페이지(저장소 맨 위 html·css)에서 새 판이 쓸 재료를 뽑아 astro 폴더에 넣는다.
  1) refresh.css 에서 외부 글꼴 @import 한 줄을 뺀 사본 → public/css/refresh.nj.css
  2) 옛 글꼴(IBM Plex·Noto Sans·Noto Serif·Cormorant)을 쓰던 선택자를 새 두 글꼴로 돌리는 덮어쓰기 → src/styles/font-map.css
  3) 첫 화면 두 사람 그림(407px)을 두 배로 키워 선명하게 → src/assets/
  4) welcome.html 본문을 칸별로 잘라 → src/fragments/welcome-*.html (내용은 그대로, ○○교회 같은 남은 자리표시만 고침)
지금 홈페이지 내용을 고친 뒤에는 이 파일을 다시 돌리고 npm run build 하면 새 판에 반영된다.
"""
import re, os
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent      # D:\노진교회홈페이지
A = Path(__file__).resolve().parent                # D:\노진교회홈페이지\astro
(A / "public/css").mkdir(parents=True, exist_ok=True)
(A / "src/styles").mkdir(parents=True, exist_ok=True)
(A / "src/assets").mkdir(parents=True, exist_ok=True)
(A / "src/fragments").mkdir(parents=True, exist_ok=True)

# 1) refresh.css 사본 (url(../images/..) 는 /css/ 아래에 두므로 그대로 맞는다)
rf = (ROOT / "css/refresh.css").read_text(encoding="utf-8")
rf = re.sub(r'^@import url\([^)]*pretendard[^)]*\);[^\n]*\n', '', rf, flags=re.M)
(A / "public/css/refresh.nj.css").write_text(rf, encoding="utf-8")

# 2) 글꼴 덮어쓰기
SANS = ("IBM Plex Sans KR", "Noto Sans KR")
SERIF = ("Cormorant Garamond", "Noto Serif KR", "Nanum Pen Script")
out = ["/* 준비.py 가 만든 파일 — 직접 고치지 말 것. 옛 글꼴을 쓰던 곳을 새 두 글꼴로 돌린다 */"]
seen = set()
for name in ("style.css", "refresh.css"):
    css = (ROOT / "css" / name).read_text(encoding="utf-8")
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    for m in re.finditer(r"([^{}@;]+)\{([^{}]*)\}", css):
        sel, body = m.group(1).strip(), m.group(2)
        fm = re.search(r"font-family\s*:\s*([^;]+)", body)
        if not fm or not sel or sel.startswith(("from", "to")) or re.fullmatch(r"[\d.%,\s]+", sel):
            continue
        fam = fm.group(1)
        first = fam.split(",")[0].strip().strip('"\'')
        if first in SANS:
            v = "var(--nj-sans)"
        elif first in SERIF:
            v = "var(--nj-serif)"
        else:
            continue
        key = (sel, v)
        if key in seen:
            continue
        seen.add(key)
        out.append(f"{sel}{{font-family:{v}}}")
(A / "src/styles/font-map.css").write_text("\n".join(out) + "\n", encoding="utf-8")

# 3) 두 사람 그림 두 배 (연필 선 그림이라 LANCZOS + 약한 선명하게가 잘 맞는다)
for nm in ("down", "up"):
    im = Image.open(ROOT / f"images/hero-pair-{nm}.webp").convert("RGBA")
    big = im.resize((im.width * 2, im.height * 2), Image.LANCZOS)
    r, g, b, a = big.split()
    rgb = Image.merge("RGB", (r, g, b)).filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))
    Image.merge("RGBA", (*rgb.split(), a)).save(A / f"src/assets/hero-pair-{nm}@2x.png")

# 4) welcome.html 칸 나누기
w = (ROOT / "welcome.html").read_text(encoding="utf-8")
body = w.split("<body>", 1)[1].split("<script", 1)[0]
body = re.sub(r"<!--.*?-->", "", body, flags=re.S)            # 주석(감춘 연혁 포함)은 뺀다
body = body.replace("○○교회 위치", "노진교회 위치").replace("○○교회", "노진교회")
body = body.replace('placeholder="070-4355-1598"', 'placeholder="010-0000-0000"')
body = body.replace("예: 이번 주일 2부", "예: 이번 주일 낮 예배")
body = re.sub(r'<span class="(?:eyebrow2?|cta-eyebrow)">[A-Z][A-Z \'&]*</span>\s*', '', body)   # 영어 꼬리표(ABOUT US 등) 빼기

def cut(start_pat, end_pat="</section>"):
    i = body.index(start_pat)
    j = body.index(end_pat, i) + len(end_pat)
    return body[i:j]

parts = {
    "about": cut('<section id="about"'),
    "believe": cut('<section id="believe"'),
    "newfamily": cut('<section id="newfamily"'),
    "cta": cut('<section class="block">\n<div class="container">\n<div class="cta-flow">') if '<div class="cta-flow">' in body and '<section class="block">\n<div class="container">\n<div class="cta-flow">' in body else "",
    "hcmodal": body[body.index('<div class="modal" id="hcModal"'):],
}
if not parts["cta"]:
    i = body.index('<div class="cta-flow">'); s = body.rindex("<section", 0, i)
    parts["cta"] = body[s: body.index("</section>", i) + 10]
for k, v in parts.items():
    v = "\n".join(l.strip() for l in v.splitlines() if l.strip())
    (A / f"src/fragments/welcome-{k}.html").write_text(v + "\n", encoding="utf-8")
print("준비 끝:", {k: len(v) for k, v in parts.items()}, "글꼴 덮어쓰기", len(seen), "줄")

# 5) 고운바탕 나누기 (2026-12-15): 한 덩어리 한글(약 470KB)을 자주 쓰는 한글 2,350자(KS X 1001) 묶음과 나머지로 나눈다.
#    브라우저는 화면 글자가 든 묶음만 받으므로 보통 앞 묶음 하나(약 100KB)만 받는다.
from fontTools.ttLib import TTFont
from fontTools import subset as fsub
FS = A / "node_modules/@fontsource/gowun-batang/files"
OUT = A / "public/fonts"; OUT.mkdir(parents=True, exist_ok=True)
common = [cp for cp in range(0xAC00, 0xD7A4) if len(chr(cp).encode("euc-kr", "ignore")) == 2]
def ranges(cps):
    cps = sorted(set(cps)); out = []; s = p = cps[0]
    for c in cps[1:]:
        if c == p + 1: p = c; continue
        out.append((s, p)); s = p = c
    out.append((s, p))
    return ",".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in out)
css = ["/* 준비.py 가 만든 파일 — 고운바탕(OFL) 나눠 받기 */"]
# 2026-12-16 3바퀴: 고운바탕은 700 한 굵기만 받는다(400 요청도 700 파일로, 가짜 굵게 없음)
for w in (700,):
    src = FS / f"gowun-batang-korean-{w}-normal.woff2"
    f = TTFont(src); allcp = set(f.getBestCmap().keys()); f.close()
    a = [c for c in allcp if c in set(common) or c < 0x3000 or 0x3000 <= c <= 0x33FF]
    b = [c for c in allcp if c not in set(a)]
    for tag, cps in (("a", a), ("b", b)):
        if not cps: continue
        opts = fsub.Options(); opts.flavor = "woff2"; opts.layout_features = ["*"]; opts.name_IDs = ["*"]
        ft = TTFont(src); s = fsub.Subsetter(opts); s.populate(unicodes=cps); s.subset(ft)
        fn = f"gowun-{w}-{tag}.woff2"; ft.flavor = "woff2"; ft.save(OUT / fn)
        css.append(f"@font-face{{font-family:'Gowun Batang';font-style:normal;font-weight:400 700;font-display:swap;src:url(/fonts/{fn}) format('woff2');unicode-range:{ranges(cps)}}}")
    lat = FS / f"gowun-batang-latin-{w}-normal.woff2"
    (OUT / f"gowun-{w}-latin.woff2").write_bytes(lat.read_bytes())
    css.append(f"@font-face{{font-family:'Gowun Batang';font-style:normal;font-weight:400 700;font-display:swap;src:url(/fonts/gowun-{w}-latin.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}}")
(A / "src/styles/gowun.css").write_text("\n".join(css) + "\n", encoding="utf-8")
print("고운바탕 나누기 끝:", sorted((p.name, p.stat().st_size // 1024) for p in OUT.glob("gowun-*")))
