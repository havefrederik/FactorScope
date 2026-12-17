"""Append complete strategy months and stage a separate no-trade valuation.

Run with --state /private/path (NumPy, pandas and the site's Node dependencies).
The state directory holds the admission ledger, price manifest, verified cash
actions and dated research checkpoints. Only the two files in staged/ are public.
Use --offline YYYY-MM-DD to replay a saved feed without network access.
"""
import argparse
import datetime as dt
import hashlib
import io
import json
from pathlib import Path
import runpy
import subprocess
from urllib.parse import quote
import zipfile

import numpy as np
import pandas as pd

SITE = Path(__file__).resolve().parents[1]
ACCOUNT = Path("public/data/portfolio-18.json")
ROSTER = Path("lib/diversification-roster.json")
FRENCH = "https://factor-scope.vercel.app/api/academic-factors"
INDUSTRIES = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/49_Industry_Portfolios_daily_CSV.zip"
audit_returns = runpy.run_path(str(SITE / "scripts/append-statistical-yahoo.py"))["audit_returns"]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text())


def write(path, obj, pretty=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    fmt = dict(indent=2, ensure_ascii=False) if pretty else dict(separators=(",", ":"))
    path.write_text(json.dumps(obj, allow_nan=False, **fmt) + ("\n" if pretty else ""))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fetch(url, path):
    data = subprocess.check_output(["curl", "-fsSL", "--retry", "3", url])
    path.write_bytes(data)


def published_factors(folder):
    feed = read(folder / "french.json")
    rows = feed["rows"]
    factors = pd.DataFrame([r["values"] + [r["rf"]] for r in rows],
                           columns=["Mkt-RF", "SMB", "HML", "RMW", "CMA", "MOM", "RF"],
                           index=[r["date"] for r in rows])
    require(factors.index[-1] == feed["through"], "Inconsistent French endpoint")
    with zipfile.ZipFile(folder / "industries.zip") as archive:
        text = archive.read(archive.namelist()[0]).decode("latin1").replace("\r", "")
    table = text.split("Average Value Weighted Returns -- Daily", 1)[1].strip().split("\n\n", 1)[0]
    industry = pd.read_csv(io.StringIO(table), index_col=0)
    industry.index = pd.to_datetime(industry.index.astype(str), format="%Y%m%d").strftime("%Y-%m-%d")
    industry.columns = ["IND_" + name.strip() for name in industry.columns]
    require(len(set(industry.columns)) == 49, "Expected 49 value-weighted industry series")
    for frame in [industry, factors]:
        require(frame.index.is_unique and frame.index.is_monotonic_increasing, "Invalid factor dates")
    return factors.join(industry / 100, how="inner")


def stock_panel(checkpoint, folder, ledger, actions, through, run_date):
    old = np.load(checkpoint / "panel.npz", allow_pickle=False)
    require(np.array_equal(ledger.permno, old["permnos"]), "Stock identities changed")
    old_days = old["dates"].astype("datetime64[D]").astype(str)
    prior = old["returns"]
    prices = folder / "prices"
    spy = read(prices / "SPY.json")
    require(spy["requestEnd"] == run_date and spy["symbol"] == "SPY", "Stale market calendar")
    calendar = [p["date"] for p in spy["points"] if (p["adjusted"] or 0) > 0]
    require(calendar == sorted(set(calendar)) and calendar[-1] < run_date, "Invalid or incomplete session")
    require(through in calendar and old_days[-1] in calendar, "Missing anchor session")
    require([d for d in calendar if d <= old_days[-1]] == old_days[old_days >= calendar[0]].tolist(),
            "SPY calendar changed within the overlap")
    days = np.array(calendar)
    future = days > old_days[-1]
    require(future.any(), "Missing price extension")
    _, oi, ni = np.intersect1d(old_days, days, return_indices=True)
    extra = np.full((future.sum(), len(ledger)), np.nan)
    rejected = []
    for j, row in enumerate(ledger.itertuples()):
        symbol = row.chosen_symbol
        if not isinstance(symbol, str):
            continue
        action = actions.get(symbol)
        if action:
            require(row.permno == action["permno"] and action["source"], "Verify action identity")
            if action["effective"] <= old_days[-1]:
                continue
            lookup = action["adjusted"]
            require(max(lookup) < action["effective"] and lookup[max(lookup)] == action["close"]
                    and action["proceeds"] > 0, "Invalid cash action")
            lookup = {**lookup, action["effective"]: action["proceeds"]}
        else:
            path = prices / (quote(symbol, safe="~()*!.'-") + ".json")
            if not path.exists():
                continue
            data = read(path)
            meta = data["meta"]
            if (data["requestEnd"] != run_date or meta.get("currency") != "USD"
                    or meta.get("instrumentType") != "EQUITY"
                    or meta.get("symbol", "").replace(".", "-") != symbol.replace(".", "-")):
                rejected.append(symbol)
                continue
            lookup = {p["date"]: p["adjusted"] for p in data["points"]}
            require(len(lookup) == len(data["points"]), f"Duplicate quote for {symbol}")
        level = np.array([lookup.get(d) or np.nan for d in calendar], dtype=float)
        level[level <= 0] = np.nan
        daily = np.r_[np.nan, level[1:] / level[:-1] - 1]
        ok, metrics = audit_returns(prior[oi, j], daily[ni])
        if not ok:
            rejected.append(symbol)
            if action:
                raise ValueError(f"{symbol} action overlap failed {metrics}")
            continue
        extra[:, j] = np.where(np.abs(daily[future]) <= 1, daily[future], np.nan)
    return np.r_[old_days, days[future]], np.vstack([prior, extra]), rejected


def complete_months(previous, calendar, fresh):
    # A subsequent close in the next month confirms the final trading day.
    ends = [a for a, b in zip(calendar, calendar[1:])
            if previous < a <= fresh.index[-1] and a[:7] != b[:7]]
    if not ends:
        return []
    expected = calendar[(calendar > previous) & (calendar <= ends[-1])]
    added = fresh.loc[(fresh.index > previous) & (fresh.index <= ends[-1])]
    require(added.index.tolist() == expected.tolist(), "Market and French calendars differ")
    require(np.isfinite(added.values).all() and added.values.min() > -.9999,
            "Missing factor or industry return")
    return ends


def diversification(cov):
    """Solve min x'Corr x / 2 - sum(x), x >= 0. Convert risk units to dollars."""
    sd = np.sqrt(np.diag(cov))
    corr = cov / np.outer(sd, sd)
    x = np.zeros_like(sd)
    active = np.zeros(len(x), dtype=bool)
    for _ in range(10 * len(x)):
        gap = 1 - corr @ x
        if gap.max() <= 1e-11:
            break
        active[np.argmax(gap)] = True
        while True:
            trial = np.zeros_like(x)
            trial[active] = np.linalg.solve(corr[np.ix_(active, active)], np.ones(active.sum()))
            drop = active & (trial <= 0)
            if not drop.any():
                x = trial
                break
            step = np.min(x[drop] / (x[drop] - trial[drop]))
            x += step * (trial - x)
            active &= x > 1e-13
            x[~active] = 0
    z = x / x.sum()
    gradient = 2 * corr @ z
    require(np.min(z) >= 0 and z @ gradient - gradient.min() < 4e-10,
            "Diversification optimum failed its first-order check")
    return (x / sd) / (x / sd).sum()


def estimate(days, returns, eligible, stocks, factors, at):
    day = days[at]
    cutoff = (pd.Timestamp(str(day)) - pd.DateOffset(years=4)).date().isoformat()
    require(at >= 249 and days[0] <= cutoff, "Insufficient estimation history")
    trailing = returns[np.searchsorted(days, cutoff, side="right"):at+1]
    donors = eligible & np.isfinite(trailing).all(0) & (np.max(abs(trailing), axis=0) <= 1)
    window = returns[at-249:at+1]
    centered = window[:, donors].astype(float)
    centered -= centered.mean(0)
    basis = np.linalg.eigh(centered @ centered.T)[1][:, -20:]
    var = np.mean((centered - basis @ (basis.T @ centered)) ** 2, axis=0)
    z = centered / np.sqrt(np.maximum(var, max(np.median(var)*1e-6, 1e-12)))
    f2 = np.linalg.eigh(z @ z.T)[1][:, -2]
    train = factors.loc[days[at-249:at+1]]
    y = window[:, stocks] - train.RF.to_numpy()[:, None]
    x = np.column_stack([train.drop(columns="RF").to_numpy(), f2])
    x -= x.mean(0)
    y -= y.mean(0)
    fit = x @ np.linalg.lstsq(x, y, rcond=1e-10)[0]
    cov = fit.T @ fit / len(y) + np.diag(np.maximum(np.mean((y-fit)**2, axis=0), 1e-12))
    return diversification(cov), int(donors.sum())

def holdings(row, n):
    w = np.zeros(n)
    for j, weight in row[2]:
        w[j] = weight
    cash = row[5] if len(row) > 5 else 0
    require(abs(w.sum() + cash - 1) < 1e-6 and min(w) >= 0 and cash >= 0, "Invalid account weights")
    return w * ((1-cash)/w.sum()) if w.sum() else w


def advance(dollars, cash, daily, retire, tickers, date, required):
    missing = [tickers[j] for j in np.flatnonzero(required & ~np.isfinite(daily))]
    require(not missing, f"Missing required returns on {date} for {missing}")
    require(not np.any((dollars != 0) & ~required), f"Invalid retired holding on {date}")
    marked = dollars.copy()
    marked[required] *= 1 + daily[required]
    cash += marked[retire].sum()
    marked[retire] = 0
    return marked, cash


def trade(w, target):
    fee = 0.
    for _ in range(30):
        fee = .0005 * np.abs(target * (1-fee) - w).sum()
    return float(fee)


def next_week(day, following):
    return dt.date.fromisoformat(day).isocalendar()[:2] != dt.date.fromisoformat(following).isocalendar()[:2]


def continue_account(account, days, returns, ledger, actions, factors, end):
    rows, names = account["rows"], account["tickers"]
    stocks = np.array([ledger.index[ledger.chosen_symbol.eq(name)].item() for name in names])
    eligible = (ledger.strict & ledger.REIT_sensitivity_pool & ~ledger.identity_block
                & ~ledger.permno.isin([21298, 19803, 18215])).to_numpy()
    exits = np.array([actions.get(name, {}).get("effective", "9999-12-31") for name in names])
    for event in exits[exits <= days[-1]]:
        require(event in days, "Settlement must be on the market calendar")
    first = np.flatnonzero(days == rows[-1][0]).item()
    last = np.flatnonzero(days == end).item()
    w = holdings(rows[-1], len(names))
    nav = rows[-1][1]
    industries = factors.filter(regex="^IND_").columns
    train = factors.copy()
    train[industries] = factors[industries].sub(factors.RF, axis=0)
    # Recompute the checkpoint close from its frozen inputs if execution
    # falls in a new month. An order belongs only to the next trading close.
    decisions = []
    for i in range(first, last):
        date = days[i+1]
        execute = next_week(days[i], date)
        if execute:
            live = exits > days[i]
            target = np.zeros_like(w)
            target[live], donors = estimate(days, returns, eligible, stocks[live], train, i)
            decisions.append(dict(decision=days[i], execution=date, donors=donors, target=target.tolist()))
            target[exits == date] = 0  # an unfillable order stays in cash
        dollars, cash = advance(w, 1-w.sum(), returns[i+1, stocks], exits == date, names, date, exits >= date)
        growth = dollars.sum() + cash
        require(np.isfinite(growth) and growth > 0, "Invalid account growth")
        w = dollars / growth
        fee = 0.
        if execute:
            fee = trade(w, target)
            w = target
        nav *= growth * (1-fee)
        rounded = np.round(w, 8)
        row = [date, round(float(nav), 12), [[int(j), float(rounded[j])] for j in np.flatnonzero(rounded)],
               execute, round(fee, 12)]
        if 1-w.sum() > 1e-12:
            row.append(round(float(1-w.sum()), 12))
        rows.append(row)
    # Rebase from the public closing weights. Never pass the mark into a later strategy update.
    w = holdings(rows[-1], len(names))
    capital = rows[-1][1] * 1_000_000
    dollars, cash = w * capital, max(0., 1-w.sum()) * capital
    for i in range(last+1, len(days)):
        dollars, cash = advance(dollars, cash, returns[i, stocks], exits == days[i], names, days[i], dollars > 0)
    account["valuation"] = dict(start=end, date=days[-1], cash=round(float(cash), 6),
                                positions=[[int(j), round(float(dollars[j]), 6)] for j in np.flatnonzero(dollars)])
    return decisions


def refresh(state, offline=None):
    require(not state.resolve().is_relative_to(SITE), "Keep research inputs outside the checkout")
    account = read(SITE / ACCOUNT)
    roster = read(SITE / ROSTER)
    require(account["tickers"] == [r["ticker"] for r in roster], "Unexpected roster change")
    previous = account["rows"][-1][0]
    checkpoint = state / previous
    date = offline or dt.datetime.now(dt.timezone.utc).date().isoformat()
    folder = state / "feeds" / date
    if not offline:
        folder.mkdir(parents=True, exist_ok=True)
        fetch(FRENCH, folder / "french.json")
        fetch(INDUSTRIES, folder / "industries.zip")
    fresh = published_factors(folder)
    if fresh.index[-1] <= previous:
        print("No new shared factor month. History through", previous)
        return
    if not offline:
        manifest = read(state / "manifest.json")
        manifest["start"] = (dt.date.fromisoformat(previous) - dt.timedelta(days=90)).isoformat()
        write(folder / "manifest.json", manifest)
        subprocess.run(["node", SITE / "scripts/fetch-statistical-yahoo.mjs", folder / "manifest.json",
                        folder / "prices"], check=True)
    ledger = pd.read_csv(state / "ledger.csv")
    actions = read(state / "actions.json")
    days, returns, rejected = stock_panel(checkpoint, folder, ledger, actions, previous, date)
    ends = complete_months(previous, days, fresh)
    if not ends:
        print("No new complete month. History through", previous)
        return
    end = ends[-1]
    frozen = pd.read_csv(checkpoint / "factors.csv", index_col="date", float_precision="round_trip")
    require(frozen.index[-1] == previous and set(fresh.columns) == set(frozen.columns), "Wrong factor checkpoint")
    extra = fresh.loc[(fresh.index > previous) & (fresh.index <= end), frozen.columns]
    factors = pd.concat([frozen, extra]).rename_axis("date")
    decisions = continue_account(account, days, returns, ledger, actions, factors, end)
    # Operational guard against a provider outage. Never substitute a different model.
    baseline = read(checkpoint / "audit.json")["donors"]
    counts = [d["donors"] for d in decisions]
    require(counts and min(counts) >= .95 * baseline, f"Review statistical universe coverage {counts}")
    marked = account["valuation"]
    require(marked["date"] > end and marked["date"] >= read(SITE / ACCOUNT).get("valuation", {}).get("date", ""),
            "Stale valuation")
    weights = holdings(account["rows"][-1], len(roster))
    for item, weight in zip(roster, weights):
        item["value"] = round(float(weight) * account["rows"][-1][1] * 1_000_000, 2)
    out = state / end
    out.mkdir(exist_ok=True)
    if (out / "audit.json").exists():
        require(read(out / "audit.json")["previous"] == previous, "Existing checkpoint has a different parent")
    mask = days <= end
    np.savez_compressed(out / "panel.npz", dates=days[mask].astype("datetime64[D]"),
                        returns=returns[mask], permnos=ledger.permno.to_numpy())
    factors.to_csv(out / "factors.csv")
    staged = folder / "staged"
    write(staged / ACCOUNT, account)
    write(staged / ROSTER, roster, True)
    summary = dict(previous=previous, through=end, feed=date, sessions=len(extra), donors=counts[-1],
                   capital=account["rows"][-1][1]*1_000_000, valuationDate=marked["date"],
                   valuation=sum(v for _, v in marked["positions"]) + marked["cash"], cash=marked["cash"])
    inputs = [SITE / ACCOUNT, checkpoint / "panel.npz", checkpoint / "factors.csv", state / "ledger.csv",
              state / "actions.json", folder / "french.json", folder / "industries.zip"]
    write(out / "audit.json", dict(**summary, decisions=decisions, rejected=rejected,
                                    inputHashes={p.name: digest(p) for p in inputs},
                                    stagedAccount=digest(staged / ACCOUNT)), True)
    print(json.dumps(summary, indent=2))
    print("Staged in", staged)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--offline", type=dt.date.fromisoformat, help="Reuse a dated feed (YYYY-MM-DD)")
    args = parser.parse_args()
    refresh(args.state.resolve(), args.offline.isoformat() if args.offline else None)
