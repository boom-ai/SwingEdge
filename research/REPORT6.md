# Algorithm audit, 22 Dec 2026

Data: NSE daily prices Jun 2010 - 21 Dec 2026, 2,307 stocks including delisted ones, own split adjustment; real hourly bars
(2 years) and 5-minute bars (60 days) for 893 stocks. Costs: 0.25% swing, 0.15% intraday. A stop counts first when a bar touched both levels.

## What was wrong
- Intraday rules were scored on daily bars, which do not show whether the high or the low came first. The guess flattered every
  breakout rule. On the same ~96,000 trades, NR7 went from +0.17R (daily guess) to between -0.45R and 0.00R (real bars).
- The rating picked the best of four formulas on one year. Over 2012-2026 its top 10 beat the average stock by 0.05-0.16% per 10 days (t 0.3).
- Most swing types (breakouts, volume surge, pullback to the 20-day average) made nothing or lost money over 14 years.
- "High conviction" came from searching for traits on one year of trades.

## Rules in use (buy next open, stop 5 ATR, target 8 ATR, max 20 days)
| Rule | Trades | Won | Average | Before 2020 | From 2020 |
|---|---|---|---|---|---|
| Market sell-off dip | 1,968 | 65% | +4.09% | +4.00% | +4.24% |
| Sharp market dip | 2,816 | 56% | +2.03% | +1.86% | +2.24% |
| Leader on a dip | 11,023 | 54% | +1.69% | +1.64% | +1.76% |
| Random uptrend stock, same exits | | | +0.80% | +0.25% | +1.05% |

Account of 5 positions since 2012, 15 runs with random skips: median about 19% a year (9-30%), 13% a year for 2024-26, worst fall about 50%.
The old rating in the same test: about 10% a year.

## Limits
The rules and their exits were chosen on this same history, so live results should be expected to be weaker. Slippage at the open on
smaller stocks is not modelled beyond the 0.25%. data/swing_log.csv follows every published call.

## Intraday
tools/intraproof.py replays every rule on real bars each Saturday (data/intraday_proof.csv). A rule makes calls only while its worst
case is positive in both halves of the hourly history and on 5-minute bars. None passes today.
