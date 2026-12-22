"""Focus streak rules with pretend session counts."""
from datetime import date
import sqlite3
import unittest

import streaks
from streaks import walk


def rules(**changes):
    return {**streaks.defaults(), **changes}


class StreakRuleTests(unittest.TestCase):
    def test_freeze_covers_one_missed_day_per_month(self):
        counts = {"2026-03-02": 1, "2026-03-04": 1, "2026-03-06": 1}
        result = walk(counts, date(2026, 3, 7))
        self.assertEqual(result["days"]["2026-03-03"], "freeze")
        self.assertEqual(result["days"]["2026-03-05"], "missed")
        self.assertEqual((result["streak"], result["best"], result["freezesLeft"]), (1, 2, 0))

    def test_freeze_does_not_carry_over_and_resets_monthly(self):
        counts = {"2026-03-31": 1, "2026-04-02": 1}
        result = walk(counts, date(2026, 4, 2))
        self.assertEqual(result["days"]["2026-04-01"], "freeze")
        self.assertEqual(result["streak"], 2)
        self.assertEqual(result["freezesLeft"], 0)

    def test_mending_needs_two_sessions_next_day(self):
        counts = {"2026-03-01": 1, "2026-03-03": 1, "2026-03-05": 2}
        result = walk(counts, date(2026, 3, 5))
        self.assertEqual(result["days"]["2026-03-02"], "freeze")
        self.assertEqual(result["days"]["2026-03-04"], "mended")
        self.assertEqual((result["streak"], result["mendsLeft"]), (3, 0))

    def test_yesterday_can_still_be_mended_today(self):
        counts = {"2026-03-01": 1, "2026-03-03": 1, "2026-03-05": 1}
        result = walk(counts, date(2026, 3, 5))
        self.assertTrue(result["atRisk"])
        self.assertEqual(result["streak"], 3)
        counts["2026-03-05"] = 1
        later = walk(counts, date(2026, 3, 6))
        self.assertEqual(later["streak"], 1)

    def test_rest_days_and_away_never_grow_or_break(self):
        counts = {"2026-03-06": 1, "2026-03-09": 1}  # Friday and Monday.
        result = walk(counts, date(2026, 3, 9), rules(protect=False, restDays=[5, 6]))
        self.assertEqual(result["days"]["2026-03-07"], "rest")
        self.assertEqual(result["streak"], 2)
        away = walk({"2026-03-01": 1, "2026-03-12": 1}, date(2026, 3, 12),
                    rules(protect=False, away=[["2026-03-02", "2026-03-11"]]))
        self.assertEqual((away["streak"], away["days"]["2026-03-05"]), (2, "away"))

    def test_protection_never_lowers_a_streak(self):
        counts = {f"2026-03-{d:02d}": 1 for d in (1, 2, 3, 5, 6, 9, 10, 12, 20, 21)}
        for today in (date(2026, 3, 22), date(2026, 3, 25)):
            plain = walk(counts, today, rules(protect=False))
            protected = walk(counts, today)
            self.assertGreaterEqual(protected["streak"], plain["streak"])
            self.assertGreaterEqual(protected["best"], plain["best"])

    def test_settings_are_checked(self):
        for bad in (dict(restDays=[1, 2, 3]), dict(restDays=[7]), dict(protect="yes"),
                    dict(away=[["2026-01-01", "2026-02-15"]]),
                    dict(away=[["2026-01-01", "2026-01-10"], ["2026-01-05", "2026-01-12"]]),
                    dict(away=[["2026-01-01", "2026-01-30"], ["2026-03-01", "2026-03-30"],
                               ["2026-05-01", "2026-05-05"]])):
            with self.assertRaises(ValueError):
                streaks.validate(bad)
        db = sqlite3.connect(":memory:")
        saved = streaks.save(db, "study", dict(restDays=[6, 5], away=[["2026-02-01", "2026-02-03"]]))
        self.assertEqual(saved["restDays"], [5, 6])
        self.assertEqual(streaks.load(db, "study"), saved)
        self.assertEqual(streaks.load(db, "practice"), streaks.defaults())


if __name__ == "__main__":
    unittest.main()
