"""Synthetic tests for the monthly publisher. No private prices or network needed."""
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

refresh = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/refresh-default-portfolio.py"))


class DefaultRefresh(unittest.TestCase):
    def test_calendar_requires_complete_month_and_no_missing_sessions(self):
        dates = np.array(["2026-10-28", "2026-10-29", "2026-10-30", "2026-11-02", "2026-11-03"])
        data = pd.DataFrame({"RF": np.zeros(len(dates))}, index=dates)
        complete = refresh["complete_months"]
        self.assertEqual(complete(dates[0], dates, data), ["2026-10-30"])
        self.assertEqual(complete(dates[0], dates[:-2], data), [])
        self.assertEqual(complete(dates[2], dates, data), [])
        with self.assertRaisesRegex(ValueError, "calendars"):
            complete(dates[0], dates, data.drop(dates[1]))
        data.iloc[1, 0] = -.9999
        with self.assertRaisesRegex(ValueError, "Missing factor"):
            complete(dates[0], dates, data)

    def test_diversification_handles_different_volatilities_and_binding_bounds(self):
        solve = refresh["diversification"]
        np.testing.assert_allclose(solve(np.diag([1., 4.])), [2/3, 1/3])
        corr = np.array([[1., .7, .7], [.7, 1., .1], [.7, .1, 1.]])
        np.testing.assert_allclose(solve(corr), [0, .5, .5], atol=1e-10)

    def test_week_end_and_holiday_execution(self):
        week = refresh["next_week"]
        self.assertTrue(week("2026-10-30", "2026-11-02"))
        self.assertTrue(week("2026-07-02", "2026-07-06"))
        self.assertFalse(week("2026-09-30", "2026-10-01"))
        self.assertFalse(week("2020-12-31", "2021-01-01"))

    def test_reviewed_action_keeps_cash_and_publishes_only_standard_fields(self):
        days = np.array(["2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"])
        ledger = pd.DataFrame(dict(permno=[1], strict=[True], REIT_sensitivity_pool=[True],
                                   identity_block=[False], chosen_symbol=["A"]))
        account = dict(tickers=["A"], rows=[[days[0], 1., [[0, 1.]], False, 0.]])
        daily = np.array([[0.], [.10], [0.], [-.10], [np.nan]])
        extend = refresh["continue_account"]
        with patch.dict(extend.__globals__, estimate=lambda *args: (np.array([1.]), 50)):
            extend(account, days, daily, ledger, {"A": {"effective": days[3]}},
                   pd.DataFrame({"RF": [0.]}), days[3])
        self.assertEqual(set(account), {"tickers", "rows", "valuation"})
        self.assertAlmostEqual(account["valuation"]["cash"], 990000.)

    def test_existing_positions_earn_next_close_and_later_mark_never_seeds_history(self):
        days = np.array(["2026-10-30", "2026-11-02", "2026-11-03", "2026-11-04"])
        ledger = pd.DataFrame(dict(permno=[1, 2], strict=[True]*2, REIT_sensitivity_pool=[True]*2,
                                   identity_block=[False]*2, chosen_symbol=["A", "B"]))
        account = dict(tickers=["A", "B"], rows=[[days[0], 1., [[0, 1.]], False, 0.]],
                       valuation={"date": days[-1], "cash": 99_000_000})
        daily = np.array([[0, 0], [.1, -.5], [0, .2], [0, -.2]])
        extend = refresh["continue_account"]
        with patch.dict(extend.__globals__, estimate=lambda *args: (np.array([0., 1.]), 50)):
            orders = extend(account, days, daily, ledger, {}, pd.DataFrame({"RF": [0.]}), days[2])
        self.assertEqual([o["execution"] for o in orders], [days[1]])
        fee = .001 / 1.0005
        self.assertAlmostEqual(account["rows"][1][4], fee)
        self.assertAlmostEqual(account["rows"][-1][1], 1.1*(1-fee)*1.2)
        self.assertEqual(account["rows"][-1][0], days[2])
        self.assertAlmostEqual(account["valuation"]["positions"][0][1], 1.1*(1-fee)*1.2*.8*1e6, places=5)

    def test_cash_event_has_one_terminal_return_and_no_repeat_or_fake_sale(self):
        advance = refresh["advance"]
        stock = np.array([72.99, 50.])
        dollars, cash = advance(stock, 5., np.array([73/72.99-1, .1]), np.array([True, False]),
                                ["A", "B"], "2026-12-02", stock > 0)
        np.testing.assert_allclose(dollars, [0., 55.])
        self.assertAlmostEqual(cash, 78.)
        after, cash = advance(dollars, cash, np.array([np.nan, 0]), np.zeros(2, bool),
                              ["A", "B"], "2026-12-03", dollars > 0)
        self.assertAlmostEqual(cash, 78.)
        np.testing.assert_allclose(after, dollars)
        with self.assertRaisesRegex(ValueError, "Missing required returns"):
            advance(stock, cash, np.array([np.nan, 0]), np.zeros(2, bool),
                    ["A", "B"], "2026-12-01", stock > 0)

    def test_estimate_reads_only_the_decision_window(self):
        dates = pd.bdate_range("2020-01-01", "2024-06-03").strftime("%Y-%m-%d").to_numpy()
        rng = np.random.default_rng(42)
        panel = rng.normal(0, .01, (len(dates), 45))
        factors = pd.DataFrame(rng.normal(0, .01, (len(dates), 3)), index=dates, columns=["RF","M","S"])
        at = len(dates)-6
        def estimate():
            return refresh["estimate"](dates, panel, np.ones(45, bool), [0, 1, 2], factors, at)
        before, count = estimate()
        panel[at+1:] = np.nan
        factors.iloc[at+1:] = 999
        after, count2 = estimate()
        self.assertEqual(count, count2)
        np.testing.assert_allclose(before, after)


if __name__ == "__main__":
    unittest.main()
