#!/bin/sh
# All UI tests for this checkout: render fuzz, chart maths, chart indicators, integration (headless Chrome).
D=$(cd "$(dirname "$0")" && pwd); cd "$D"
node fuzz-render.js 120 2>&1 | tail -1
node chartmath-test.js 2>&1 | tail -1
node chartind-test.js 2>&1 | tail -1
sh run-itest.sh
