#!/bin/sh
# usage: shots/run-itest.sh  -> prints failures and the RESULT line from itest.html (headless Chrome), for the repo this script lives in
D=$(cd "$(dirname "$0")" && pwd); T=$(mktemp)
/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --allow-file-access-from-files --virtual-time-budget=240000 --dump-dom "file://$D/itest.html" 2>/dev/null > "$T"
sed -n '/<pre/,/<\/pre>/p' "$T" | grep -v "^ok" | sed 's/<[^>]*>//g'; rm -f "$T"
