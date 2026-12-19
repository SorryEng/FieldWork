"""Task and habit metadata. Existing item and session rows stay unchanged."""
from datetime import date, datetime, timedelta
import json
from uuid import uuid4


def prepare(db):
    db.execute("CREATE TABLE IF NOT EXISTS details(id TEXT PRIMARY KEY, data TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS recap(mode TEXT PRIMARY KEY, data TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS reminders(mode TEXT PRIMARY KEY, due TEXT NOT NULL)")


def clean(value, limit, required=False):
    if not isinstance(value, str) or len(value.strip()) > limit or (required and not value.strip()):
        raise ValueError("Invalid text")
    return value.strip()


def number(value, maximum, minimum=1):
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError("Invalid number")
    return value


def time_value(value):
    value = clean(value, 5)
    if value and datetime.strptime(value, "%H:%M").strftime("%H:%M") != value:
        raise ValueError("Invalid time")
    return value


def meta(raw):
    return dict(dict(inbox=False, archived=False, subs=[], notes="", icon=0, manual=False,
                     schedule="daily", weekdays=list(range(7)), times=3, cue="", reminder="",
                     marks={}, since=""), **json.loads(raw or "{}"))


def scheduled(info, day):
    if info["since"] and day.isoformat() < info["since"]:
        return False
    return info["schedule"] != "days" or day.weekday() in info["weekdays"]


def edit(db, mode, timer, data, now):
    if not isinstance(data, dict) or data.get("kind") not in ("task", "habit"):
        raise ValueError()
    kind = data["kind"]
    op = data.get("operation")
    today = datetime.fromtimestamp(now).date()
    key = data.get("id", "")
    if op == "pin" and key == "":
        setattr(timer, kind, "")
        timer.revision += 1
        return
    if op == "add":
        key = uuid4().hex
        info = meta(None)
        info["since"] = today.isoformat()
        done = False
    else:
        row = db.execute("""SELECT i.done,d.data FROM items i LEFT JOIN details d USING(id)
                            WHERE i.id=? AND i.mode=? AND i.kind=?""", (key, mode, kind)).fetchone()
        if not row:
            raise ValueError()
        done, raw = row
        info = meta(raw)

    if op in ("add", "save"):
        title = clean(data.get("title"), 50 if kind == "habit" else 80, True)
        target = number(data.get("target", 1), 1440)
        if kind == "task":
            info.update(inbox=data.get("inbox") is True, notes=clean(data.get("notes", ""), 500))
        else:
            days = data.get("weekdays", list(range(7)))
            schedule = data.get("schedule", "daily")
            if schedule not in ("daily", "days", "weekly") or not isinstance(days, list):
                raise ValueError()
            if schedule == "days" and not days:
                raise ValueError()
            info.update(icon=number(data.get("icon", 0), 27, 0),
                        manual=data.get("manual") is True, schedule=schedule,
                        weekdays=sorted(set(number(d, 6, 0) for d in days)),
                        times=number(data.get("times", 3), 7),
                        cue=clean(data.get("cue", ""), 160),
                        reminder=time_value(data.get("reminder", "")))
        if op == "add":
            db.execute("INSERT INTO items VALUES(?,?,?,?,?,0)", (key, mode, kind, title, target))
        else:
            db.execute("UPDATE items SET title=?,target=? WHERE id=?", (title, target, key))
    elif op == "toggle":
        done = not done
        db.execute("UPDATE items SET done=? WHERE id=?", (done, key))
    elif op == "pin" and not done and not info["archived"] and not info["manual"]:
        if kind == "habit" and not scheduled(info, today):
            raise ValueError()
        setattr(timer, kind, key)
    elif op == "archive" and kind == "task":
        info["archived"] = not info["archived"]
    elif op == "plan" and kind == "task":
        info["inbox"] = False
    elif op == "sub" and kind == "task":
        info["subs"].append(dict(id=uuid4().hex, title=clean(data.get("text"), 100, True), done=False))
    elif op in ("checkSub","removeSub","editSub","up") and kind == "task":
        subs = info["subs"]
        i = next((i for i, sub in enumerate(subs) if sub["id"] == data.get("sub")), None)
        if i is None:
            raise ValueError()
        if op == "checkSub":
            subs[i]["done"] = not subs[i]["done"]
        elif op == "removeSub":
            subs.pop(i)
        elif op == "editSub":
            subs[i]["title"] = clean(data.get("text"), 100, True)
        elif i:
            subs[i], subs[i-1] = subs[i-1], subs[i]
    elif op == "mark" and kind == "habit" and not done:
        day = date.fromisoformat(data["date"])
        mark = data.get("mark")
        if day > today or not scheduled(info, day) or mark not in ("done", "skip", "undo"):
            raise ValueError()
        if mark == "undo":
            info["marks"].pop(day.isoformat(), None)
        else:
            info["marks"][day.isoformat()] = mark
    else:
        raise ValueError()
    if getattr(timer, kind) == key and (done or info["archived"] or info["manual"]
                                        or not scheduled(info, today)):
        setattr(timer, kind, "")
    db.execute("INSERT OR REPLACE INTO details VALUES(?,?)", (key, json.dumps(info)))
    timer.revision += 1


def habit_history(info, seconds, target, today):
    """Daily streaks count eligible dates. Weekly streaks count target weeks."""
    hits = {k for k, value in seconds.items() if not info["manual"] and value >= target}
    hits.update(k for k, mark in info["marks"].items() if mark == "done")
    skipped = {k for k, mark in info["marks"].items() if mark == "skip"}
    hits = {k for k in hits - skipped if scheduled(info, date.fromisoformat(k))}
    week = today - timedelta(days=today.weekday())
    counts = {}
    for key in hits:
        day = date.fromisoformat(key)
        start = day - timedelta(days=day.weekday())
        counts[start] = counts.get(start, 0) + 1
    streak = 0
    if info["schedule"] == "weekly":
        cursor = week
        if counts.get(cursor, 0) < info["times"]:
            cursor -= timedelta(days=7)
        while counts.get(cursor, 0) >= info["times"]:
            streak += 1
            cursor -= timedelta(days=7)
    elif hits:
        cursor = today
        first = date.fromisoformat(min(hits))
        while cursor >= first:
            key = cursor.isoformat()
            if key in hits:
                streak += 1
            elif scheduled(info, cursor) and key not in skipped and cursor != today:
                break
            cursor -= timedelta(days=1)
    return dict(hits=sorted(hits), skipped=sorted(skipped), streak=streak,
                weekCount=counts.get(week, 0), history=seconds)


def save_recap(db, mode, timer, record, streak):
    ended, seconds = record
    started = timer.interval_start if timer.interval_start is not None else ended - seconds
    row = db.execute("SELECT title FROM items WHERE id IN (?,?) ORDER BY kind DESC LIMIT 1",
                     (timer.task, timer.habit)).fetchone()
    count = db.execute("SELECT COUNT(*) FROM sessions WHERE mode=?", (mode,)).fetchone()[0]
    result = dict(id=uuid4().hex, seconds=seconds, title=row[0] if row else "Focus",
                  first=count == 1, streak=streak,
                  same=datetime.fromtimestamp(started).strftime("%H:%M"))
    db.execute("INSERT OR REPLACE INTO recap VALUES(?,?)", (mode, json.dumps(result)))


def reminder(db, mode, timer, data, now):
    if not isinstance(data, dict):
        raise ValueError()
    if data.get("cancel") is True:
        db.execute("DELETE FROM reminders WHERE mode=?", (mode,))
    else:
        saved = db.execute("SELECT data FROM recap WHERE mode=?", (mode,)).fetchone()
        if not saved or json.loads(saved[0])["id"] != data.get("id"):
            raise ValueError()
        chosen = time_value(data.get("time", ""))
        if chosen:
            tomorrow = datetime.fromtimestamp(now).date() + timedelta(days=1)
            db.execute("INSERT OR REPLACE INTO reminders VALUES(?,?)",
                       (mode, tomorrow.isoformat() + "T" + chosen))
        db.execute("DELETE FROM recap WHERE mode=?", (mode,))
    timer.revision += 1


def extras(db, mode, now, items):
    local = datetime.fromtimestamp(now)
    today = local.date()
    details = dict(db.execute("SELECT id,data FROM details JOIN items USING(id) WHERE mode=?", (mode,)))
    usage = {}
    query = """SELECT c.habit,date(s.ended,'unixepoch','localtime'),SUM(s.seconds)
               FROM credits c JOIN sessions s ON s.rowid=c.session
               WHERE s.mode=? AND c.habit!='' GROUP BY 1,2"""
    for key, day, seconds in db.execute(query, (mode,)):
        usage.setdefault(key, {})[day] = seconds
    for item in items:
        info = meta(details.get(item["id"]))
        if item["kind"] == "habit":
            target = item["target"] * (1 if mode == "practice" else 60)
            info.update(habit_history(info, usage.get(item["id"], {}), target, today))
        item.update(info)
    saved = db.execute("SELECT data FROM recap WHERE mode=?", (mode,)).fetchone()
    due = db.execute("SELECT due FROM reminders WHERE mode=?", (mode,)).fetchone()
    return dict(today=today.isoformat(), local=local.strftime("%H:%M"),
                recap=json.loads(saved[0]) if saved else None,
                reminder=due[0] if due and due[0][:10] >= today.isoformat() else "")
