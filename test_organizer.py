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

    def test_estimate_applies_in_minutes_and_preserves_preset(self):
        def send(action, **options):
            self.data = state("study", action, self.data["revision"], self.now,
                              self.path, options)

        send("item", operation="add", kind="task", title="Review", target=4)
        key = self.data["task"]
        self.assertEqual(self.data["remaining"], 240)
        send("item", operation="save", kind="task", id=key, title="Review", target=7)
        self.assertEqual(self.data["remaining"], 420)
        send("item", operation="pin", kind="task", id="")
        self.assertEqual(self.data["remaining"], 1500)
        send("item", operation="pin", kind="task", id=key)
        self.assertEqual(self.data["remaining"], 420)
        send("item", operation="toggle", kind="task", id=key)
        self.assertEqual(self.data["remaining"], 1500)

    def test_edited_estimate_waits_until_next_round(self):
        self.edit("add", "task", title="Review", target=8)
        self.call("start")
        self.now += 3
        self.edit("save", "task", title="Review", target=2)
        self.assertEqual(self.data["remaining"], 5)
        self.call("pause")
        self.edit("save", "task", title="Review", target=14)
        self.assertEqual(self.data["remaining"], 5)
        self.call("start")
        self.now += 5
        self.call()
        self.assertEqual(self.data["items"][0]["seconds"], 8)
        self.assertEqual(self.data["remaining"], 5)
        self.call("skip")
        self.assertEqual(self.data["remaining"], 6)

    def test_recommendations_and_start_focus(self):
        due = self.edit("add", "task", title="Write", deadline="2026-12-14", priority="High")
        late = self.edit("add", "task", title="Read", deadline="2026-12-13", priority="Low", target=18)
        self.edit("add", "task", title="Idea", deadline="2026-12-01", inbox=True)
        ranks = {i["id"]: i.get("rank") for i in self.data["items"]}
        self.assertEqual((ranks[late["id"]], ranks[due["id"]]), (0, 1))
        self.assertIsNone(self.data["items"][0].get("rank"))
        self.call("item", kind="task", operation="focus", id=late["id"])
        self.assertEqual((self.data["status"], self.data["remaining"]), ("Running", 18))
        with self.assertRaises(ValueError):
            self.call("item", kind="task", operation="focus", id=due["id"])
        self.now += 18
        self.call()
        self.assertEqual(next(i for i in self.data["items"] if i.get("rank") == 0)["id"], due["id"])

    def test_task_validation_and_priority(self):
        for bad in [dict(deadline="2026-02-30"), dict(priority="Urgent")]:
            with self.assertRaises(ValueError):
                self.edit("add", "task", title="Bad", **bad)
        self.edit("add", "task", title="Read", priority="Low")
        self.edit("add", "task", title="Write", priority="High")
        self.edit("add", "task", title="Draw", priority="Medium")
        ordered = sorted(self.data["items"], key=lambda item: item["rank"])
        self.assertEqual([i["title"] for i in ordered], ["Write", "Draw", "Read"])

    def test_active_credit_stays_with_original_task(self):
        other = self.edit("add", "task", title="Other", target=30)
        first = self.edit("add", "task", title="Review", target=10)
        self.call("start")
        self.now += 8
        self.call("pause")
        self.call("item", operation="pin", kind="task", id=other["id"])
        self.call("start")
        self.now += 2
        self.call()
        self.assertEqual(self.data["recap"]["title"], "Review")
        totals = {i["id"]: i["seconds"] for i in self.data["items"]}
        self.assertEqual(totals, {first["id"]: 10, other["id"]: 0})
        self.call("skip")
        self.assertEqual(self.data["remaining"], 30)

    def test_early_task_completion_keeps_credit(self):
        self.edit("add", "task", title="Write", target=8)
        self.call("start")
        self.now += 4
        self.edit("toggle", "task")
        self.now += 4
        self.call()
        self.assertEqual(self.data["items"][0]["seconds"], 8)
        self.assertFalse(self.data["task"])

    def test_auto_break_remembers_focus_start(self):
        self.call("configure", **dict(self.data["settings"], autoBreak=True))
        self.edit("add", "task", title="Sketch", target=90)
        self.call("start")
        self.now += 90
        self.call()
        self.assertEqual(self.data["status"], "Running")
        self.assertEqual(self.data["recap"]["same"], "09:00")

    def test_plan_and_notes(self):
        self.edit("add", "task", title="Inbox", inbox=True, target=15)
        self.edit("plan", "task")
        self.assertEqual(self.data["remaining"], 15)
        self.call("item", operation="pin", kind="task", id="")
        self.edit("save", "task", title="Inbox", target=15, notes="Read")
        self.assertFalse(self.data["task"])

    def test_stale_editor_cannot_overwrite_saved_title(self):
        item = self.edit("add", "task", title="Draft", target=15)
        self.edit("save", "task", title="New", target=15, version=item["version"])
        with self.assertRaises(ValueError):
            self.edit("save", "task", title="Draft", target=15, version=item["version"])
        self.call()
        self.assertEqual(self.data["items"][0]["title"], "New")

    def test_priority_change_preserves_backlog_and_labels(self):
        task = self.edit("add", "task", title="Circuits", target=25,
                         stage="Backlog", labels="EE, Study", priority="Low")
        self.assertNotIn("rank", task)
        self.assertFalse(self.data["task"])
        self.edit("priority", "task", priority="High", version=task["version"])
        self.call()
        saved = self.data["items"][0]
        self.assertEqual((saved["priority"], saved["stage"], saved["labels"]),
                         ("High", "Backlog", "EE, Study"))
        with self.assertRaises(ValueError):
            self.edit("add", "task", title="Invalid", target=5, stage="Unknown")

    def test_clear_closed_keeps_open_tasks_and_focus_history(self):
        self.edit("add", "task", title="Review", target=10)
        self.call("start")
        self.now += 10
        self.call()
        self.edit("toggle", "task")
        self.edit("add", "task", title="Next", target=15)
        with self.assertRaises(ValueError):
            self.call("item", kind="task", operation="deleteClosed", count=2)
        self.call("item", kind="task", operation="deleteClosed", count=1)
        self.assertEqual([i["title"] for i in self.data["items"]], ["Next"])
        self.assertEqual((self.data["sessions"], self.data["total"]), (1, 10))

    def test_study_time_is_separate_from_deadline_and_duration(self):
        task = self.edit("add", "task", title="EE", target=25,
                         studyAt="2026-12-14T12:00", deadline="2026-12-18")
        self.assertEqual(task["studyAt"], "2026-12-14T12:00")
        self.edit("save", "task", title="EE", target=25, studyAt="2026-12-15T00:00")
        self.call()
        saved = self.data["items"][0]
        self.assertEqual((saved["studyAt"], saved["deadline"], saved["target"]),
                         ("2026-12-15T00:00", "2026-12-18", 25))
        with self.assertRaises(ValueError):
            self.edit("save", "task", title="EE", target=25, studyAt="2026-12-15T25:00")
        self.assertEqual(self.edit("save", "task", title="EE", target=25, studyAt="")["studyAt"], "")

    def test_repeating_task_and_undo(self):
        task = self.edit("add", "task", title="Review", target=25, repeat="Weekly",
                         deadline="2026-12-15", studyAt="2026-12-14T19:00", focusTag="Study")
        key = task["id"]
        self.edit("sub", "task", text="Check notes")
        self.call("item", kind="task", operation="toggle", id=key)
        following, = [i for i in self.data["items"] if not i["done"]]
        self.assertEqual(following["deadline"], "2026-12-22")
        self.assertEqual(following["studyAt"], "2026-12-21T19:00")
        self.assertEqual(following["subs"][0]["title"], "Check notes")
        self.call("item", kind="task", operation="toggle", id=key)
        self.assertEqual(len(self.data["items"]), 1)
        self.call("item", kind="task", operation="focus", id=key)
        self.assertEqual(self.data["tag"], "Study")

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

