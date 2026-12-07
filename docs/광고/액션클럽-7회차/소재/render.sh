#!/bin/zsh
# 소재 HTML 을 정확한 픽셀 크기의 PNG 로 뽑습니다.
# 쓰는 법: ./render.sh        (전부 다시 뽑기)
set -e
cd "$(dirname "$0")"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT=".."
shoot() {  # shoot <이름> <가로> <세로>
  "$CHROME" --headless --disable-gpu --hide-scrollbars \
    --force-device-scale-factor=1 --default-background-color=FFFFFFFF \
    --virtual-time-budget=4000 \
    --window-size="$2,$3" --screenshot="$OUT/$1.png" "$PWD/$1.html" 2>/dev/null
  echo "$1.png  $(sips -g pixelWidth -g pixelHeight "$OUT/$1.png" | tail -2 | tr -d ' \n')"
}
shoot feed-1 1080 1080
shoot feed-2 1080 1080
shoot feed-3 1080 1080
shoot feed-4 1080 1080
shoot feed-5 1080 1080
shoot feed-6 1080 1080
shoot story-1 1080 1920
shoot story-2 1080 1920
shoot story-3 1080 1920
shoot story-4 1080 1920
