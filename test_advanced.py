from datetime import datetime
from pathlib import Path
import tempfile
import unittest

from app import state
from timer import defaults, validate, Timer, PRESETS, CLASSIC, FOCUS, SHORT, LONG


class AdvancedTimerTests(unittest.TestCase):
    def test_legacy_chime_volume(self):
        saved = dict(defaults(), volume=67)
        del saved["breakVolume"]
        timer = Timer(settings=saved)
        self.assertEqual(timer.settings["breakVolume"], 67)
        timer.configure(dict(timer.settings, breakVolume=20))
        self.assertEqual(timer.settings["volume"], 67)
        self.assertEqual(timer.settings["breakVolume"], 20)

    def test_invalid_break_sound(self):
        for volume in (-1, 101, True, 0.5):
            with self.assertRaises(ValueError):
                validate(dict(defaults(), breakVolume=volume))

    def test_presets_and_auto_stop(self):
        for name, (focus, short, long, rounds) in PRESETS.items():
            with self.subTest(name=name):
                t = Timer()
                t.configure(dict(defaults(), preset=name, autoBreak=True, autoFocus=True))
                d = t.durations(False)
                self.assertEqual([d[FOCUS], d[SHORT], d[LONG]], [focus*60, short*60, long*60])
                now = 0
                t.change("start", now, d)
                for i in range(rounds):
                    now += focus*60
                    self.assertEqual(t.change("read", now, d), (now, focus*60))
                    self.assertEqual(t.phase, LONG if i+1 == rounds else SHORT)
                    now += d[t.phase]
                    self.assertIsNone(t.change("read", now, d))
                self.assertEqual(t.status, "Complete")
                self.assertEqual(t.cycle_seconds, rounds*focus*60)

    def test_stopwatch_goal_and_limit(self):
        t = Timer()
        t.configure(dict(defaults(), watch=True))
        t.change("start", 0, CLASSIC)
        self.assertIsNone(t.change("finish", 299, CLASSIC))
        t.change("read", 1500, CLASSIC)
        t.change("read", 1501, CLASSIC)
        self.assertEqual((t.event_id, t.status), (1, "Running"))
        self.assertEqual(t.change("read", 13000, CLASSIC), (10800, 10800))
        self.assertEqual(t.phase, SHORT)

    def test_finish_while_paused_and_hidden_break(self):
        t = Timer()
        t.configure(dict(defaults(), watch=True, autoBreak=True, autoFocus=True))
        t.change("start", 0, CLASSIC)
        t.change("pause", 300, CLASSIC)
        self.assertEqual(t.change("finish", 600, CLASSIC), (600, 300))
        self.assertEqual(t.status, "Running")
        t.change("read", 1300, CLASSIC, visible=False)
        self.assertEqual((t.phase, t.round, t.status), (FOCUS, 2, "Ready"))

    def test_skip_restart(self):
        t = Timer()
        t.change("start", 1, CLASSIC)
        t.change("restart", 20, CLASSIC)
        self.assertEqual(t.active_seconds(30), 10)
        self.assertIsNone(t.change("skip", 31, CLASSIC))
        self.assertEqual(t.cycle_sessions, 0)
        t.change("skip", 35, CLASSIC)
        self.assertEqual(t.round, 2)

    def test_custom_bounds(self):
        for values in [[4, 1, 5, 2], [5, 61, 5, 2], [5, 1, 121, 2], [5, 1, 5, 9]]:
            with self.assertRaises(ValueError):
                validate(dict(defaults(), preset="Custom", values=values))
        self.assertEqual(validate(dict(defaults(), preset="Custom", values=[5,1,5,2]))["values"][3], 2)

    def test_two_sessions_single_credit(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'case.sqlite'
            start = datetime(2026,12,18,12).timestamp()
            data = state('study', now=start, path=path)

            def send(action, offset=0, **options):
                nonlocal data
                data = state('study', action, data['revision'], start + offset, path, options)

            for kind, target in [('task',25), ('habit',30)]:
                send('item', operation='add', kind=kind, title=kind, target=target)
                send('item', operation='pin', kind=kind, id=data['items'][0]['id'])
            send('start')
            send('read', 1500)
            send('start', 1500)
            send('read', 1800)
            send('start', 1800)
            send('read', 3300)
            send('read', 3301)
            self.assertEqual((data['sessions'], data['total']), (2,3000))
            self.assertEqual(sum(data['days'].values()), 3000)
            for item in data['items']:
                self.assertEqual(item['seconds'], 3000)
                self.assertFalse(item['done'])
