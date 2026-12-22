"""Task and habit metadata. Existing item and session rows stay unchanged."""
from datetime import date, datetime, timedelta
import heapq
import json
from uuid import uuid4
from insights import TAGS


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
                     marks={}, since="", version=0, priority="Medium", deadline="",
                     dueTime="", remindBefore=None, stage="To Do", labels="", studyAt="", repeat="", focusTag=""), **json.loads(raw or "{}"))


PRIORITIES = ("High", "Medium", "Low")


def rank_tasks(items, today, local):
    """Pop actionable tasks first, using creation order to resolve ties."""
    queue = []
    for index, item in enumerate(items):
        if item["kind"] != "task" or item["inbox"] or item["done"] or item["archived"] or item["stage"]=="Backlog":
            continue
        due = item["deadline"]
        late = due and (due < today or (due == today and item["dueTime"] and item["dueTime"] < local))
        urgency = 0 if late else 1 if due == today else 2
        queue.append((item["remaining"] == 0, urgency, PRIORITIES.index(item["priority"]),
                      due or "9999-12-31", item.get("dueTime") or "24:00", -index, item))
    heapq.heapify(queue)
    for rank in range(len(queue)):
        heapq.heappop(queue)[-1]["rank"] = rank


def scheduled(info, day):
    if info["since"] and day.isoformat() < info["since"]:
        return False
    return info["schedule"] != "days" or day.weekday() in info["weekdays"]


REPEATS = ("", "Daily", "Weekdays", "Weekly", "Monthly")


def next_due(day, repeat):
    """The next date after day for a repeating task."""
    if repeat == "Daily":
        return day + timedelta(days=1)
    if repeat == "Weekdays":
        day += timedelta(days=1)
        while day.weekday() > 4:
            day += timedelta(days=1)
        return day
    if repeat == "Weekly":
        return day + timedelta(days=7)
    year, month = day.year + (day.month == 12), day.month % 12 + 1
    for last in (31, 30, 29, 28):  # Jan 31 is followed by the last day of February.
        try:
            return date(year, month, min(day.day, last))
        except ValueError:
            continue


def repeat_task(db, mode, key, info, today):
    """Create one fresh occurrence without carrying over focus credits."""
    base = date.fromisoformat(info["deadline"] or info["studyAt"][:10] or today.isoformat())
    try:
        due = next_due(base, info["repeat"])
        while due <= today:  # Skip occurrences that are already past.
            due = next_due(due, info["repeat"])
    except OverflowError:
        raise ValueError("Repeat date is out of range") from None
    delta = due - base
    following = dict(info, since=today.isoformat(), stage="To Do", version=0,
                     subs=[dict(id=uuid4().hex, title=sub["title"], done=False) for sub in info["subs"]])
    try:
        following["deadline"] = (base + delta).isoformat()
        if info["studyAt"]:
            following["studyAt"] = (datetime.fromisoformat(info["studyAt"]) + delta).isoformat(timespec="minutes")
    except OverflowError:
        raise ValueError("Repeat date is out of range") from None
    new_id = uuid4().hex
    db.execute("INSERT INTO items SELECT ?,mode,kind,title,target,0 FROM items WHERE id=?", (new_id, key))
    db.execute("INSERT INTO details VALUES(?,?)", (new_id, json.dumps(following)))
    info["following"] = new_id
    info["generated"] = following


def edit(db, mode, timer, data, now):
    if not isinstance(data, dict) or data.get("kind") not in ("task", "habit"):
        raise ValueError()
    kind = data["kind"]
    op = data.get("operation")
    today = datetime.fromtimestamp(now).date()
    key = data.get("id", "")
    if not isinstance(key, str):
        raise ValueError("Invalid item")
    if op == "deleteClosed" and kind == "task":
        rows = db.execute("""SELECT i.id,d.data FROM items i LEFT JOIN details d USING(id)
                             WHERE mode=? AND kind='task' AND done=1""", (mode,))
        keys = [k for k, raw in rows if not meta(raw)["archived"]]
        if not keys or len(keys) != data.get("count") or timer.focus_task in keys:
            raise ValueError("Check closed tasks and active timer")
        db.executemany("DELETE FROM details WHERE id=?", [(k,) for k in keys])
        db.executemany("DELETE FROM items WHERE id=?", [(k,) for k in keys])
        timer.revision += 1
        return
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
        row = db.execute("""SELECT i.done,d.data,i.target FROM items i LEFT JOIN details d USING(id)
                            WHERE i.id=? AND i.mode=? AND i.kind=?""", (key, mode, kind)).fetchone()
        if not row:
            raise ValueError()
        done, raw, original_target = row
        info = meta(raw)
        if data.get("version", info["version"]) != info["version"]:
            raise ValueError("This item changed in another tab")

    if op in ("add", "save"):
        title = clean(data.get("title"), 50 if kind == "habit" else 80, True)
        default_target = (10 if mode == "practice" else timer.settings["values"][0]) if kind == "task" else 1
        target = number(data.get("target", default_target), 1440)
        if kind == "task":
            priority = data.get("priority", info["priority"])
            deadline = clean(data.get("deadline", info["deadline"]), 10)
            if priority not in PRIORITIES or (deadline and date.fromisoformat(deadline).isoformat() != deadline):
                raise ValueError("Check priority and deadline")
            due_time = time_value(data.get("dueTime", info["dueTime"])) if deadline else ""
            lead = data.get("remindBefore", info["remindBefore"]) if due_time else None
            if lead is not None:
                number(lead, 1440, 0)
                if lead not in (0, 5, 10, 15, 30, 60, 1440):
                    raise ValueError("Invalid reminder interval")
            info.update(dueTime=due_time, remindBefore=lead)
            stage = data.get("stage", info["stage"])
            if stage not in ("Backlog", "To Do", "In progress"):
                raise ValueError("Invalid task status")
            study_at = clean(data.get("studyAt", info["studyAt"]), 16)
            if study_at and datetime.fromisoformat(study_at).isoformat(timespec="minutes") != study_at:
                raise ValueError("Invalid study time")
            info.update(priority=priority, deadline=deadline, stage=stage, studyAt=study_at,
                        labels=clean(data.get("labels", info["labels"]), 100))
            info.update(repeat=data.get("repeat", info["repeat"]), focusTag=data.get("focusTag", info["focusTag"]))
            if info["repeat"] not in REPEATS or info["focusTag"] not in ("", *TAGS):
                raise ValueError("Invalid repeat or focus tag")
            changed_plan = op == "add" or info["inbox"] or target != original_target
            info.update(inbox=data.get("inbox") is True, notes=clean(data.get("notes", ""), 500))
            if info["inbox"] or stage == "Backlog":
                if timer.task == key:
                    timer.task = ""
            elif (changed_plan and not info["inbox"] and not done and not info["archived"]
                  and (timer.phase != "Focus" or timer.status == "Ready")):
                timer.task = key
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
    elif op == "moveSub" and kind == "task":
        # Drag and drop: place a subtask at any position.
        subs = info["subs"]
        i = next((i for i, sub in enumerate(subs) if sub["id"] == data.get("sub")), None)
        to = data.get("index")
        if i is None or type(to) is not int or not 0 <= to < len(subs):
            raise ValueError()
        subs.insert(to, subs.pop(i))
    elif op == "priority" and kind == "task" and data.get("priority") in PRIORITIES:
        info["priority"] = data["priority"]
    elif op == "toggle":
        done = not done
        if kind == "task" and info["repeat"] and not info["inbox"]:
            following = info.get("following")
            if done and not following:
                repeat_task(db, mode, key, info, today)
            elif not done and following and following not in (timer.task, timer.focus_task):
                # Undo only untouched occurrences. Never discard subsequent work.
                row = db.execute("""SELECT d.data FROM details d JOIN items i USING(id)
                                    WHERE i.mode=? AND i.id=? AND i.done=0 AND
                                    NOT EXISTS(SELECT 1 FROM credits WHERE task=i.id)""", (mode, following)).fetchone()
                if row and json.loads(row[0]) == info.get("generated"):
                    db.execute("DELETE FROM items WHERE id=?", (following,))
                    db.execute("DELETE FROM details WHERE id=?", (following,))
                    info.pop("following")
                    info.pop("generated")
        db.execute("UPDATE items SET done=? WHERE id=?", (done, key))
    elif op in ("pin", "focus") and not done and not info["archived"] and not info["manual"] and not info["inbox"]:
        if op == "focus":
            if kind != "task" or timer.status != "Ready" or timer.phase != "Focus":
                raise ValueError("Finish the current interval first")
            if info["focusTag"]:
                timer.tag = info["focusTag"]
            timer.change("start", now, timer.durations(mode == "practice"))
        if kind == "habit" and not scheduled(info, today):
            raise ValueError()
        setattr(timer, kind, key)
    elif op == "archive" and kind == "task":
        info["archived"] = not info["archived"]
    elif op == "plan" and kind == "task" and info["inbox"] and not done and not info["archived"]:
        info["inbox"] = False
        if info["stage"] != "Backlog" and (timer.phase != "Focus" or timer.status == "Ready"):
            timer.task = key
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
    if op in ("save", "plan", "archive", "toggle", "priority"):
        info["version"] += 1
    db.execute("INSERT OR REPLACE INTO details VALUES(?,?)", (key, json.dumps(info)))
    if op != "focus":  # Starting the timer already advances its revision.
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
                     (timer.focus_task, timer.focus_habit)).fetchone()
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
        else:
            item["remaining"] = max(0, item["target"] * (1 if mode == "practice" else 60) - item["seconds"])
        item.update(info)
    rank_tasks(items, today.isoformat(), local.strftime("%H:%M"))
    saved = db.execute("SELECT data FROM recap WHERE mode=?", (mode,)).fetchone()
    due = db.execute("SELECT due FROM reminders WHERE mode=?", (mode,)).fetchone()
    return dict(today=today.isoformat(), local=local.strftime("%H:%M"),
                recap=json.loads(saved[0]) if saved else None,
                reminder=due[0] if due and due[0][:10] >= today.isoformat() else "")
