# -*- coding: utf-8 -*-
r"""새 판을 서버 없이 파일로 바로 열 수 있게 사본을 만든다 (2026-12-16)
dist 의 /_astro/·/fonts/ 같은 맨 앞 / 주소를 상대 주소로 바꾸고, 저장소의 js·images 는 연결(junction)으로 붙인다.
결과: D:\클코저장소\홈페이지업그레이드\미리보기판\index.html (더블클릭하면 열림)
"""
import re, shutil, subprocess
from pathlib import Path
A = Path(__file__).resolve().parent; ROOT = A.parent; DIST = A / "dist"
OUT = Path(r"D:\클코저장소\홈페이지업그레이드\미리보기판")
if OUT.exists():
    for j in ("js", "images"):
        p = OUT / j
        if p.exists(): subprocess.run(["cmd", "/c", "rmdir", str(p)], check=True)   # 연결만 끊음(원본 그대로)
    shutil.rmtree(OUT)
OUT.mkdir(parents=True)
shutil.copytree(DIST / "_astro", OUT / "_astro")
shutil.copytree(DIST / "fonts", OUT / "fonts")
shutil.copytree(ROOT / "css", OUT / "css")
shutil.copy2(DIST / "css/legacy.nj.css", OUT / "css/legacy.nj.css")
for f in ("manifest.json",):
    if (ROOT / f).exists(): shutil.copy2(ROOT / f, OUT / f)
for j in ("js", "images"):
    subprocess.run(["cmd", "/c", "mklink", "/J", str(OUT / j), str(ROOT / j)], check=True, capture_output=True)
for h in DIST.glob("*.html"):
    s = h.read_text(encoding="utf-8").replace('/_astro/', '_astro/').replace('"/fonts/', '"fonts/')
    (OUT / h.name).write_text(s, encoding="utf-8")
for c in (OUT / "_astro").glob("*.css"):
    s = c.read_text(encoding="utf-8")
    s = s.replace("url(/_astro/", "url(./").replace("url(/fonts/", "url(../fonts/")
    c.write_text(s, encoding="utf-8")
# 다른 화면(word.html 등)으로 가는 링크는 라이브 주소로
for h in OUT.glob("*.html"):
    s = h.read_text(encoding="utf-8")
    s = re.sub(r'href="((?!index|welcome)[a-z\-]+\.html[^"]*)"', r'href="https://nojin.kr/\1"', s)
    h.write_text(s, encoding="utf-8")
print("미리보기판:", OUT)
