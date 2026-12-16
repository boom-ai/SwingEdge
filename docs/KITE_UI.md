# SwingEdge UI overhaul — Kite-style brief (Dec 2026)

Goal: feel like Zerodha Kite: calm, fast, obvious. Fewer words, fewer boxes, one clear number per thing.
The user hates clutter and anything that looks AI-made. Phone width 360–412 px, dark theme.

## Look
- Palette (CSS variables in app.css keep their names; only values change):
  --bg #101113 · --surface #18191c · --raised #222327 · --line #26282c · --line-2 #33363b
  --text #e8e9eb · --text-2 #a9adb3 · --muted #7d828a · --accent #4184f3 (Kite blue) · --green #4caf50 · --red #e5534b
- Typography: system sans (Roboto). Numbers use `font-variant-numeric: tabular-nums` in the sans font — NOT monospace.
- Labels in sentence case, muted grey, 12–13 px. No amber, no ALL-CAPS section headers, no letter-spaced caps.
- Separate rows with 1 px hairlines; avoid boxes inside boxes. Cards only where grouping really helps.
- Green / red only for price direction and P&L. Blue only for actions and the selected tab.
- Touch targets ≥ 44 px. Rows ~56–64 px: name + small grey sub-line on the left, price + change on the right (Kite watchlist row).

## Stock page (sheet "stock")
Top → bottom:
1. Header: symbol (bold), exchange tag + full name (grey), LTP large, change ₹ and % in colour, live dot + time.
2. **Summary card** (the first thing under the price): verdict word (Buy / Hold / Sell / Avoid / Watch) + one plain sentence why,
   entry · target · stop in one row when there is a call, factor rating (0–100, rank) as a small pill. Max ~5 lines.
3. Action row: Add to watchlist · Set target/alert · (In portfolio state). Two or three buttons, not more.
4. Chart (clean, see below) with range chips and an expand button.
5. Key stats grid (2 columns, label grey / value white): Open, High, Low, Prev close, 52W high, 52W low, Volume, Avg volume,
   Day range bar, 52W range bar.
6. Collapsible sections (closed by default): Technicals (EMAs, RSI, levels, Darvas), Factor rating breakdown, Setups/history, About.
No long paragraphs visible by default. Everything that exists today must still be reachable (moved into sections, not deleted).

## Charts
- Default = candles + volume + EMA 20/50 only. Everything else (Darvas, patterns, Supertrend, trendlines, baseline, levels, RSI)
  off by default and switched on from an Indicators sheet. Remember the user's choices (localStorage, bump the key).
- Range chips: 1M 3M 6M 1Y 3Y All (use what data allows). Chart type: Candle / Line.
- Clean axis labels, few gridlines, last price tag on the right axis, empty space right of the last candle (keep).
- Crosshair readout as a compact OHLC strip at the top of the chart, not a floating box.
- Full-screen chart: same clean default; toolbar = ranges + type + Indicators. No legend stack over the candles.

## Rules for every worker
- Work only in your own git worktree/branch. Keep the existing data flow (SE.* render functions, data-c commands, bridge actions).
- Never delete a feature; move it behind a section/toggle if it is clutter.
- Run `sh shots/test-ui.sh` before you finish; every test must pass. If a test asserted old layout/text, update the test to the new
  behaviour (keep its intent), never delete coverage.
- Screenshot with `sh shots/shot.sh OUT.png "sheet=stock&sym=RELIANCE"` (other queries: tab=today|setups|markets|portfolio,
  sheet=chartfull&sym=X, &sheetscroll=N, &scroll=N) and look at your result before finishing.
- Commit on your branch with a clear message ending with:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01USFLjEUh35ZVNyCHKJfkom
