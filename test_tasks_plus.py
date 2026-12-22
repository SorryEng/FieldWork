"""Repeat options, subtask order and streak settings on top of the task panel."""
from datetime import date, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app import state
from organizer import next_due


class TaskFeatureTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "test.sqlite"
        self.now = datetime(2026, 12, 14, 9).timestamp()  # Monday
        self.data = state("study", "read", None, self.now, self.path)

    def send(self, action="item", **options):
        self.data = state("study", action, self.data["revision"], self.now, self.path, options)
        return self.data

    def task(self, title, done=False):
        return next(i for i in self.data["items"] if i["title"] == title and i["done"] == done)

    def add(self, title, **extra):
        self.send(operation="add", kind="task", title=title, target=25, **extra)
        return self.task(title)

    def test_due_alarm_independent_from_study_time(self):
        task = self.add("Quiz", deadline="2026-12-15", dueTime="00:05", remindBefore=15,
                        studyAt="2026-12-14T17:00", repeat="Daily")
        self.send(operation="toggle", kind="task", id=task["id"])
        next_task = self.task("Quiz")
        self.assertEqual((next_task["deadline"], next_task["dueTime"], next_task["remindBefore"]),
                         ("2026-12-16", "00:05", 15))
        self.send(operation="save", kind="task", id=next_task["id"], title="Quiz", deadline="")
        updated = self.task("Quiz")
        self.assertEqual((updated["dueTime"], updated["remindBefore"], updated["studyAt"]),
                         ("", None, "2026-12-15T17:00"))

    def test_timed_overdue_ranks_before_due_later_today(self):
        self.add("Later", deadline="2026-12-14", dueTime="11:00", priority="High")
        self.add("Earlier", deadline="2026-12-14", dueTime="08:55", priority="Low")
        self.assertLess(self.task("Earlier")["rank"], self.task("Later")["rank"])

    def test_invalid_due_alarm(self):
        for options in (dict(dueTime="24:15"), dict(dueTime="09:00", remindBefore=-1)):
            with self.assertRaises(ValueError):
                self.add("Invalid", deadline="2026-12-15", **options)

    def test_next_due_dates(self):
        self.assertEqual(next_due(date(2026, 12, 18), "Weekdays"), date(2026, 12, 21))
        self.assertEqual(next_due(date(2026, 1, 31), "Monthly"), date(2026, 2, 28))
        self.assertEqual(next_due(date(2026, 12, 31), "Monthly"), date(2027, 1, 31))
        self.assertEqual(next_due(date(2026, 12, 14), "Weekly"), date(2026, 12, 21))
        self.assertEqual(next_due(date(2026, 12, 14), "Daily"), date(2026, 12, 15))

    def test_weekday_and_monthly_repeats(self):
        friday = self.add("Standup", repeat="Weekdays", deadline="2026-12-18")
        self.send(operation="toggle", kind="task", id=friday["id"])
        self.assertEqual(self.task("Standup")["deadline"], "2026-12-21")
        rent = self.add("Budget", repeat="Monthly", deadline="2026-11-30", studyAt="2026-11-30T09:00")
        self.send(operation="toggle", kind="task", id=rent["id"])
        following = self.task("Budget")
        self.assertEqual((following["deadline"], following["studyAt"]), ("2026-12-30", "2026-12-30T09:00"))
        with self.assertRaises(ValueError):
            self.add("Bad", repeat="Yearly")

    def test_subtasks_can_move_anywhere(self):
        item = self.add("Lab")
        for text in ("A", "B", "C"):
            self.send(operation="sub", kind="task", id=item["id"], text=text)
        item = self.task("Lab")
        self.send(operation="moveSub", kind="task", id=item["id"], sub=item["subs"][0]["id"], index=2)
        self.assertEqual([s["title"] for s in self.task("Lab")["subs"]], ["B", "C", "A"])
        with self.assertRaises(ValueError):
            self.send(operation="moveSub", kind="task", id=item["id"], sub=item["subs"][0]["id"], index=3)

    def test_streak_settings_round_trip(self):
        data = state("study", "streak", self.data["revision"], self.now, self.path,
                     dict(restDays=[6], away=[], protect=True), streak=True)
        self.assertEqual(data["streakInfo"]["rules"]["restDays"], [6])
        self.assertEqual(data["focusStreak"], 0)
        self.assertIsNone(state("study", "read", None, self.now, self.path)["streakInfo"])
        with self.assertRaises(ValueError):
            state("study", "streak", data["revision"], self.now, self.path, dict(restDays=[1, 2, 3]))


if __name__ == "__main__":
    unittest.main()
