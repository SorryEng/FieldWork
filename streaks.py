"""Focus streak rules: freezes, mending, rest days and away periods.

A day with a completed focus session grows the streak. The other rules only keep a
streak alive; they never add days to it and never shorten it.
- Freeze: one per calendar month covers a missed day automatically. It does not carry over.
- Mending: a missed day with no freeze left is repaired by two focus sessions the next day,
  once per calendar month.
- Rest days: up to two weekdays that never count against the streak.
- Away: date ranges of up to 30 days, at most 60 days per calendar year.
"""
from datetime import date, datetime, timedelta
import json

MAX_REST = 2
MAX_AWAY_RUN = 30
MAX_AWAY_YEAR = 60
MEND_SESSIONS = 2


def defaults():
    return dict(protect=True, restDays=[], away=[])


def prepare(db):
    db.execute("CREATE TABLE IF NOT EXISTS streak_prefs(mode TEXT PRIMARY KEY, data TEXT NOT NULL)")


def load(db, mode):
    prepare(db)
    row = db.execute("SELECT data FROM streak_prefs WHERE mode=?", (mode,)).fetchone()
    return {**defaults(), **json.loads(row[0])} if row else defaults()


def validate(data):
    if not isinstance(data, dict):
        raise ValueError("Invalid streak settings")
    rules = {**defaults(), **{k: data[k] for k in defaults() if k in data}}
    if type(rules["protect"]) is not bool:
        raise ValueError("Invalid protection setting")
    rest = rules["restDays"]
    if (not isinstance(rest, list) or len(rest) > MAX_REST or len(set(rest)) != len(rest)
            or any(type(d) is not int or not 0 <= d <= 6 for d in rest)):
        raise ValueError(f"Choose up to {MAX_REST} rest days")
    periods = []
    for period in rules["away"]:
        if not isinstance(period, list) or len(period) != 2 or not all(isinstance(p, str) for p in period):
            raise ValueError("Invalid away dates")
        start, end = (date.fromisoformat(p) for p in period)
        if end < start or (end - start).days + 1 > MAX_AWAY_RUN:
            raise ValueError(f"Away periods last 1 to {MAX_AWAY_RUN} days")
        periods.append((start, end))
    periods.sort()
    for (_, end), (start, _) in zip(periods, periods[1:]):
        if start <= end:
            raise ValueError("Away periods cannot overlap")
    per_year = {}
    for start, end in periods:
        day = start
        while day <= end:
            per_year[day.year] = per_year.get(day.year, 0) + 1
            day += timedelta(days=1)
    if any(count > MAX_AWAY_YEAR for count in per_year.values()):
        raise ValueError(f"Away covers at most {MAX_AWAY_YEAR} days a year")
    return dict(protect=rules["protect"], restDays=sorted(rest),
                away=[[s.isoformat(), e.isoformat()] for s, e in periods])


def save(db, mode, data):
    rules = validate(data)
    prepare(db)
    db.execute("INSERT OR REPLACE INTO streak_prefs VALUES(?,?)", (mode, json.dumps(rules)))
    return rules


def walk(counts, today, rules=None):
    """counts maps ISO dates to completed focus sessions. Returns the streak and each day's status."""
    rules = rules or defaults()
    days, streak, best = {}, 0, 0
    frozen, mended = set(), set()
    away = [(date.fromisoformat(s), date.fromisoformat(e)) for s, e in rules["away"]]
    rest = set(rules["restDays"])
    focused = sorted(k for k, n in counts.items() if n > 0 and k <= today.isoformat())
    at_risk = False
    if focused:
        day = date.fromisoformat(focused[0])
        while day <= today:
            key = day.isoformat()
            month = key[:7]
            following = day + timedelta(days=1)
            if counts.get(key, 0) > 0:
                streak += 1
                days[key] = "focused"
            elif any(s <= day <= e for s, e in away):
                days[key] = "away"
            elif day.weekday() in rest:
                days[key] = "rest"
            elif day == today:
                pass  # Today can still count.
            elif streak and rules["protect"] and month not in frozen:
                frozen.add(month)
                days[key] = "freeze"
            elif (streak and rules["protect"] and month not in mended
                  and counts.get(following.isoformat(), 0) >= MEND_SESSIONS):
                mended.add(month)
                days[key] = "mended"
            elif streak and rules["protect"] and month not in mended and following == today:
                at_risk = True  # Two sessions today still mend yesterday.
                days[key] = "missed"
            else:
                if streak:
                    days[key] = "missed"
                streak = 0
            best = max(best, streak)
            day = following
    this_month = today.isoformat()[:7]
    protect = rules["protect"]
    return dict(streak=streak, best=best, days=days, atRisk=at_risk,
                freezesLeft=int(protect and this_month not in frozen),
                mendsLeft=int(protect and this_month not in mended),
                todayDone=counts.get(today.isoformat(), 0) > 0,
                todaySessions=counts.get(today.isoformat(), 0))


def details(db, mode, now):
    today = datetime.fromtimestamp(now).date()
    counts = dict(db.execute("""SELECT date(ended,'unixepoch','localtime'),COUNT(*)
                                FROM sessions WHERE mode=? AND ended<=? GROUP BY 1""", (mode, now)))
    rules = load(db, mode)
    return dict(walk(counts, today, rules), rules=rules, today=today.isoformat(),
                limits=dict(rest=MAX_REST, awayRun=MAX_AWAY_RUN, awayYear=MAX_AWAY_YEAR,
                            mend=MEND_SESSIONS))
