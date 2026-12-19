from datetime import datetime
import tempfile
import unittest
from pathlib import Path
from app import state
from timer import Timer, CLASSIC, PRACTICE, SHORT, LONG


class TimerTests(unittest.TestCase):
    def test_pause_excludes_idle_time(self):
        timer = Timer()
        timer.change("start", 100, CLASSIC)
        timer.change("pause", 105, CLASSIC)
        timer.change("start", 500, CLASSIC)
        self.assertEqual(timer.active_seconds(505), 10)

    def test_four_rounds(self):
        timer = Timer()
        now = 0
        for i in range(4):
            timer.change("start", now, CLASSIC)
            now += 1500
            self.assertEqual(timer.change("read", now, CLASSIC), (now, 1500))
            self.assertEqual(timer.phase, LONG if i == 3 else SHORT)
            timer.change("start", now, CLASSIC)
            now += 900 if i == 3 else 300
            self.assertIsNone(timer.change("read", now, CLASSIC))
        self.assertEqual(timer.status, "Complete")

    def test_reload_duplicate_request_and_separate_history(self):
        with tempfile.TemporaryDirectory() as folder:
            noon = datetime(2026, 12, 18, 12).timestamp()
            path = Path(folder) / "test.sqlite"
            state("practice", "start", 0, noon + 100, path)
            state("practice", "pause", 1, noon + 103, path)
            self.assertEqual(state("practice", now=noon + 200, path=path)["remaining"], 7)
            state("practice", "start", 2, noon + 200, path)
            state("practice", now=noon + 208, path=path)
            check = state("practice", "start", 3, noon + 208, path)
            self.assertEqual((check["sessions"], check["total"], check["status"]), (1, 10, "Ready"))
            self.assertEqual(state("study", now=noon + 208, path=path)["total"], 0)

    def test_reset_discards_unfinished_focus(self):
        timer = Timer()
        timer.change("start", 0, PRACTICE)
        self.assertIsNone(timer.change("reset", 5, PRACTICE))
        self.assertEqual(timer.active_seconds(6), 0)
