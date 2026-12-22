#!/usr/bin/env python3
"""Real intraday bars for liquid NSE stocks (Yahoo chart API) so intraday rules are tested on what actually happened inside the day.

usage: intrabars.py SCAN_CSV OUT_DIR [MIN_TURNOVER_CR=10] [INTERVALS=60m:730d,5m:60d]
Writes OUT_DIR/bars_<interval>.csv.gz with rows  SYM,epoch_seconds,o,h,l,c,v  (exchange prices as Yahoo gives them; regular session only)
"""
import sys, csv, gzip, json, os, time, urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
HOSTS = ["query1", "query2"]

def fetch(sym, interval, rng):
    q = urllib.parse.quote(sym + ".NS" if not sym.startswith("^") else sym, safe="")
    for k in range(5):
        u = "https://%s.finance.yahoo.com/v8/finance/chart/%s?range=%s&interval=%s&includePrePost=false" % (HOSTS[k % 2], q, rng, interval)
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=40) as r:
                j = json.load(r)
            res = j["chart"]["result"][0]
            ts = res.get("timestamp") or []
            z = res["indicators"]["quote"][0]
            out = []
            for i, t in enumerate(ts):
                o, h, l, c, v = z["open"][i], z["high"][i], z["low"][i], z["close"][i], z["volume"][i]
                if None in (o, h, l, c): continue
                out.append("%s,%d,%.2f,%.2f,%.2f,%.2f,%d" % (sym, t, o, h, l, c, v or 0))
            return out
        except urllib.error.HTTPError as e:
            if e.code in (404, 400, 422): return []
            time.sleep(3 * (k + 1))
        except Exception:
            time.sleep(2 * (k + 1))
    return None

def main():
    scan, out = sys.argv[1], sys.argv[2]
    mint = float(sys.argv[3]) if len(sys.argv) > 3 else 10.0
    ivs = [x.split(":") for x in (sys.argv[4] if len(sys.argv) > 4 else "60m:730d,5m:60d").split(",")]
    rows = csv.DictReader(l for l in open(scan) if not l.startswith("#"))
    syms = []
    for r in rows:
        try:
            if r["EXCH"] == "NSE" and float(r["TO20"] or 0) >= mint and float(r["CLOSE"]) >= 30: syms.append((float(r["TO20"]), r["SYMBOL"]))
        except ValueError: pass
    syms = ["^NSEI"] + [s for _, s in sorted(syms, reverse=True)]
    os.makedirs(out, exist_ok=True)
    print("symbols", len(syms), flush=True)
    for iv, rng in ivs:
        t0 = time.time(); ok = bad = n = 0
        with gzip.open(os.path.join(out, "bars_%s.csv.gz" % iv), "wt", compresslevel=6) as f, ThreadPoolExecutor(6) as ex:
            for s, b in zip(syms, ex.map(lambda s: fetch(s, iv, rng), syms)):
                if b: ok += 1; n += len(b); f.write("\n".join(b) + "\n")
                else: bad += 1
        print("%s: %d stocks, %d without data, %d bars, %.0f s" % (iv, ok, bad, n, time.time() - t0), flush=True)

if __name__ == "__main__": main()
