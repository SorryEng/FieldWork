"""Use isolated sessions so the calendar tests never touch the student's history."""
from datetime import datetime
import sqlite3
import unittest

from tracker import calendar_history


class CalendarTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("CREATE TABLE sessions(mode TEXT, ended REAL, seconds INTEGER)")
        self.now = datetime(2026, 1, 2, 14).timestamp()

    def add(self, date, mode="study", seconds=1500):
        ended = datetime.fromisoformat(date + "T12:00").timestamp()
        self.db.execute("INSERT INTO sessions VALUES(?,?,?)", (mode, ended, seconds))

    def report(self, rules=None):
        return calendar_history(self.db, "study", self.now, rules)

    def test_empty_and_isolated(self):
        self.add("2026-01-02", "practice", 10)
        self.add("2026-01-03")
        self.assertEqual(self.report(), dict(today="2026-01-02", history={}, streak=0, best=0))

    def test_cross_year_and_same_day_totals(self):
        for date in ["2025-12-31", "2026-01-01", "2026-01-02", "2026-01-02"]:
            self.add(date)
        result = self.report()
        self.assertEqual(result["history"]["2026-01-02"], [3000, 2])
        self.assertEqual((result["streak"], result["best"]), (3, 3))

    def test_missing_day_breaks_streak_but_today_can_still_qualify(self):
        for date in ["2025-12-28", "2025-12-29", "2025-12-30"]:
            self.add(date)
        plain = dict(protect=False, restDays=[], away=[])  # Freezes off: the original rule.
        self.assertEqual(self.report(plain)["streak"], 0)
        self.add("2026-01-01")
        result = self.report(plain)
        self.assertEqual((result["streak"], result["best"]), (1, 3))
