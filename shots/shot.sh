#!/bin/sh
# usage: shots/shot.sh OUT.png "query" [height=760]  -> 360 px wide phone screenshot of this checkout's UI
D=$(cd "$(dirname "$0")" && pwd); H=${3:-760}
/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --allow-file-access-from-files --virtual-time-budget=7000 --window-size=360,$H --screenshot="$1" "file://$D/../app/src/main/assets/ui/index.html?$2" >/dev/null 2>&1
