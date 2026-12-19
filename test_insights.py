"""Check historical compatibility and recording at timer boundaries."""
import sqlite3
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from app import state


class InsightTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "test.sqlite"
        self.first = 1797650000
        self.data = {}
        self.step(0)

    def step(self, seconds, action="read", **options):
        self.data = state("practice", action, self.data.get("revision"), self.first + seconds,
                          self.path, options, dashboard=True)
        return self.data["report"]

    def test_pause_and_delayed_break(self):
        self.step(0, "tag", tag="Study")
        self.step(1, "start")
        self.step(5, "pause")
        self.step(20, "start")
        focus, = self.step(26)
        self.assertEqual((focus["pauses"], focus["seconds"], focus["tag"]), (1, 10, "Study"))
        self.step(30, "start")
        rest, saved = self.step(100)
        self.assertEqual(saved, focus)
        self.assertEqual((rest["seconds"], rest["phase"], rest["done"]), (5, "Short break", True))
        self.assertEqual(len(self.step(101)), 2)
        self.assertEqual(state("study", path=self.path, dashboard=True)["report"], [])
        self.assertIsNone(state("practice", path=self.path)["report"])

    def test_interrupted_never_credits(self):
        self.step(0, "start")
        self.step(4, "restart")
        rows = self.step(9, "reset")
        self.assertEqual([r["seconds"] for r in rows], [5, 4])
        self.assertFalse(any(r["done"] for r in rows))
        self.assertEqual(self.data["total"], 0)

    def test_legacy_focus_can_be_tagged_once(self):
        with sqlite3.connect(self.path) as db:
            db.execute("INSERT INTO sessions VALUES('practice',?,10)", (self.first,))
        db.close()
        legacy, = self.step(1)
        self.assertIsNone(legacy["pauses"])
        updated, = self.step(2, "tag", id=legacy["id"], tag="Reading")
        self.assertEqual(updated["tag"], "Reading")
        self.assertEqual(self.data["total"], 10)
        with self.assertRaises(ValueError):
            self.step(3, "tag", id=updated["id"], tag="invalid")

    def test_automatic_break_and_new_round(self):
        config = dict(self.data["settings"], autoFocus=True, autoBreak=True)
        self.step(0, "configure", **config)
        self.step(1, "start")
        self.step(11)
        self.step(16)
        rows = self.step(26)
        self.assertEqual([r["seconds"] for r in rows], [10, 5, 10])
        self.assertEqual(self.data["total"], 20)

    def test_manual_phase_switch_does_not_credit_unfinished_time(self):
        self.step(0, "start")
        row, = self.step(4, "phase", phase="Short break")
        self.assertFalse(row["done"])
        self.assertEqual(self.data["total"], 0)
        self.assertEqual(self.data["remaining"], 5)
        self.step(5, "phase", phase="Long break")
        self.assertEqual(self.data["remaining"], 8)
        self.step(6, "phase", phase="Focus")
        self.assertEqual(self.data["remaining"], 10)
        with self.assertRaises(ValueError):
            self.step(7, "phase", phase="invalid")
