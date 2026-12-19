"""Integration tests for the planner against a temporary database."""
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app import state


class PlannerTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "test.sqlite"
        self.now = datetime(2026, 12, 14, 9).timestamp()  # Monday
        self.data = {}
        self.call()

    def call(self, action="read", **options):
        self.data = state("practice", action, self.data.get("revision"), self.now,
                          self.path, options)

    def edit(self, operation, kind="habit", **options):
        if operation != "add":
            options["id"] = self.data["items"][0]["id"]
        self.call("item", operation=operation, kind=kind, **options)
        return self.data["items"][0]

    def test_weekly_distinct_dates(self):
        self.edit("add", title="Read", manual=True, schedule="weekly", times=2)
        for _ in range(2):
            row = self.edit("mark", date=self.data["today"], mark="done")
            self.assertEqual(row["weekCount"], 1)
        self.now += 86400
        row = self.edit("mark", date="2026-12-15", mark="done")
        self.assertEqual(row["streak"], 1)
        self.now += 6 * 86400
        self.call()
        row = self.data["items"][0]
        self.assertEqual((row["weekCount"], row["streak"]), (0, 1))

    def test_scheduled_days(self):
        self.edit("add", title="Review", manual=True, schedule="days", weekdays=[0, 2])
        self.edit("mark", date="2026-12-14", mark="done")
        self.now += 2 * 86400
        with self.assertRaises(ValueError):
            self.edit("mark", date="2026-12-15", mark="done")
        self.assertEqual(self.edit("mark", date="2026-12-16", mark="done")["streak"], 2)
        self.assertEqual(self.edit("mark", date="2026-12-16", mark="skip")["skipped"], ["2026-12-16"])
        self.assertFalse(self.edit("mark", date="2026-12-16", mark="undo")["skipped"])

    def test_logbook_retains_work(self):
        self.edit("add", "task", title="Calculus", inbox=True)
        self.edit("plan", "task")
        row = self.edit("sub", "task", text="Read notes")
        self.edit("checkSub", "task", sub=row["subs"][0]["id"])
        self.edit("pin", "task")
        self.call("start")
        self.now += 10
        self.call()
        self.assertTrue(self.edit("archive", "task")["archived"])
        self.assertFalse(self.data["task"])
        restored = self.edit("archive", "task")
        self.assertEqual(restored["seconds"], 10)
        self.assertTrue(restored["subs"][0]["done"])
        self.assertFalse(restored["inbox"])

    def test_paused_session_and_reminder(self):
        self.edit("add", title="Read", target=10)
        self.edit("pin")
        self.call("start")
        self.now += 4
        self.call("pause")
        self.now += 600
        self.call("start")
        self.now += 6
        self.call()
        recap = self.data["recap"]
        self.assertEqual((recap["same"], recap["seconds"], recap["title"]), ("09:00", 10, "Read"))
        self.assertEqual(self.data["items"][0]["streak"], 1)
        self.call("reminder", id=recap["id"], time="20:00")
        self.call()
        self.assertIsNone(self.data["recap"])
        self.assertEqual(self.data["reminder"], "2026-12-15T20:00")
        self.call("reminder", cancel=True)
        self.assertFalse(self.data["reminder"])

    def test_skip_and_invalid_time(self):
        self.call("start")
        self.now += 10
        self.call()
        key = self.data["recap"]["id"]
        with self.assertRaises(ValueError):
            self.call("reminder", id=key, time="25:00")
        self.call("reminder", id=key, time="")
        self.assertFalse(self.data["reminder"])
        self.assertIsNone(self.data["recap"])

