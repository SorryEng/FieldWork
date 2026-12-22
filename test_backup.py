"""Daily database backups and malformed request handling."""
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
import sqlite3
import unittest

from app import backup, state


class BackupTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.db = self.root / "study.sqlite"
        self.now = datetime(2026, 12, 14, 9).timestamp()
        state("study", "read", None, self.now, self.db)

    def test_copy_keeps_sessions_and_runs_once_per_day(self):
        data = state("study", "read", None, self.now, self.db)
        state("study", "item", data["revision"], self.now, self.db,
              {"operation": "add", "kind": "task", "title": "Review", "target": 5})
        target = backup(self.db, self.root / "backups", today=datetime(2026, 12, 14))
        copy = sqlite3.connect(target)
        self.assertEqual(copy.execute("SELECT title FROM items").fetchone()[0], "Review")
        copy.close()
        self.assertEqual(backup(self.db, self.root / "backups", today=datetime(2026, 12, 14)), target)
        self.assertEqual(len(list((self.root / "backups").iterdir())), 1)

    def test_only_newest_copies_are_kept(self):
        folder = self.root / "backups"
        for day in range(1, 11):
            backup(self.db, folder, keep=3, today=datetime(2026, 12, day))
        names = sorted(p.name for p in folder.iterdir())
        self.assertEqual(names, ["study-2026-12-08.sqlite", "study-2026-12-09.sqlite",
                                 "study-2026-12-10.sqlite"])

    def test_missing_database_is_not_created(self):
        self.assertIsNone(backup(self.root / "none.sqlite", self.root / "backups"))
        self.assertFalse((self.root / "none.sqlite").exists())

    def test_item_id_must_be_text(self):
        data = state("study", "read", None, self.now, self.db)
        with self.assertRaises(ValueError):
            state("study", "item", data["revision"], self.now, self.db,
                  {"operation": "save", "kind": "task", "id": [], "title": "x"})


if __name__ == "__main__":
    unittest.main()
