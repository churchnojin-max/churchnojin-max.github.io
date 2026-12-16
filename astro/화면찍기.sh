#!/usr/bin/env bash
# 새 판 다시 만들고 미리보기 사본 만든 뒤 화면 찍기.  bash 화면찍기.sh <폴더이름>
set -e
cd "$(dirname "$0")"
OUTD="D:/클코저장소/홈페이지업그레이드/${1:?폴더이름}"
npm run build >/dev/null 2>&1 || { echo 빌드실패; exit 1; }
python -X utf8 미리보기판_만들기.py >/dev/null 2>&1
P="D:/클코저장소/홈페이지업그레이드/미리보기판"
for f in index welcome; do sed 's#</head>#<style>.hero.hero-full{height:900px!important;min-height:0!important}</style></head>#' "$P/$f.html" > "$P/shot_$f.html"; done
E="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
mkdir -p "$OUTD"; rm -f "$OUTD"/*.png
for x in "index 1440,900 PC_첫화면" "index 1440,2600 PC_첫화면_긴" "index 500,3000 좁은화면_첫화면_긴" "welcome 500,4200 좁은화면_교회안내" "welcome 1440,3200 PC_교회안내"; do
  set -- $x
  "$E" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=9000 --screenshot="$OUTD/${3:?}.png" --window-size=$2 "file:///$P/shot_$1.html" >/dev/null 2>&1
done
ls "$OUTD"
