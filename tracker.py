"""Small SQLite lists for tasks, daily habits and linked study credits."""
from datetime import datetime, timedelta
import organizer
import streaks


def prepare(db):
    organizer.prepare(db)
    db.execute("""CREATE TABLE IF NOT EXISTS items(
        id TEXT PRIMARY KEY, mode TEXT, kind TEXT, title TEXT, target INTEGER, done INTEGER)""")
    db.execute("""CREATE TABLE IF NOT EXISTS credits(
        session INTEGER PRIMARY KEY, task TEXT, habit TEXT, method TEXT)""")
    db.execute("CREATE INDEX IF NOT EXISTS by_date ON sessions(mode, ended)")


def calendar_history(db, mode, now, rules=None):
    """Group completed intervals by local date, skipping gaps for compact transfer.

    The streak follows the Focus Streak rules in streaks.py (freezes, mending, rest days, away).
    """
    query = """SELECT date(ended,'unixepoch','localtime'),SUM(seconds),COUNT(*)
               FROM sessions WHERE mode=? AND ended<=? GROUP BY 1 ORDER BY 1"""
    today = datetime.fromtimestamp(now).date()
    history = {key: [seconds, count] for key, seconds, count in db.execute(query, (mode, now))}
    result = streaks.walk({k: v[1] for k, v in history.items()}, today,
                          streaks.load(db, mode) if rules is None else rules)
    return dict(today=today.isoformat(), history=history, streak=result["streak"], best=result["best"])


def summary(db, mode, now):
    today = datetime.fromtimestamp(now).replace(hour=0, minute=0, second=0, microsecond=0)
    days = {(today - timedelta(days=i)).date().isoformat(): 0 for i in range(6, -1, -1)}
    query = """SELECT date(ended,'unixepoch','localtime'),SUM(seconds)
               FROM sessions WHERE mode=? AND ended BETWEEN ? AND ? GROUP BY 1"""
    for day, seconds in db.execute(query, (mode, (today - timedelta(days=6)).timestamp(), now)):
        days[day] = seconds
    tasks = dict(db.execute("""SELECT c.task,SUM(s.seconds) FROM credits c
        JOIN sessions s ON c.session=s.rowid WHERE s.mode=? AND c.task!='' GROUP BY c.task""", (mode,)))
    habits = dict(db.execute("""SELECT c.habit,SUM(s.seconds) FROM credits c
        JOIN sessions s ON c.session=s.rowid WHERE s.mode=? AND c.habit!=''
        AND s.ended BETWEEN ? AND ? GROUP BY c.habit""", (mode, today.timestamp(), now)))
    items = []
    for key, kind, title, target, done in db.execute(
            "SELECT id,kind,title,target,done FROM items WHERE mode=? ORDER BY done, rowid DESC", (mode,)):
        totals = tasks if kind == "task" else habits
        items.append(dict(id=key, kind=kind, title=title, target=target,
                          done=bool(done), seconds=totals.get(key, 0)))
    return dict(items=items, days=days, **organizer.extras(db, mode, now, items))
