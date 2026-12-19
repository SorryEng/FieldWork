"""Small SQLite lists for tasks, daily habits and linked study credits."""
from datetime import datetime, timedelta
import organizer


def prepare(db):
    organizer.prepare(db)
    db.execute("""CREATE TABLE IF NOT EXISTS items(
        id TEXT PRIMARY KEY, mode TEXT, kind TEXT, title TEXT, target INTEGER, done INTEGER)""")
    db.execute("""CREATE TABLE IF NOT EXISTS credits(
        session INTEGER PRIMARY KEY, task TEXT, habit TEXT, method TEXT)""")
    db.execute("CREATE INDEX IF NOT EXISTS by_date ON sessions(mode, ended)")


def calendar_history(db, mode, now):
    """Group completed intervals by local date, skipping gaps for compact transfer."""
    query = """SELECT date(ended,'unixepoch','localtime'),SUM(seconds),COUNT(*)
               FROM sessions WHERE mode=? AND ended<=? GROUP BY 1 ORDER BY 1"""
    history = {}
    previous = None
    streak = best = 0
    today = datetime.fromtimestamp(now).date()
    for key, seconds, count in db.execute(query, (mode, now)):
        date = datetime.fromisoformat(key).date()
        streak = streak + 1 if previous and (date - previous).days == 1 else 1
        best = max(best, streak)
        previous = date
        history[key] = [seconds, count]
    if previous and (today - previous).days > 1:
        streak = 0
    return dict(today=today.isoformat(), history=history, streak=streak, best=best)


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
