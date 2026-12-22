"""Supplement existing completed focus records with break, tag and pause history."""
from datetime import datetime
from timer import FOCUS

TAGS = ("No tag", "Work", "Study", "Personal", "Writing", "Exercise", "Reading", "Chores", "Other")


def prepare(db):
    db.execute("""CREATE TABLE IF NOT EXISTS intervals(
        id INTEGER PRIMARY KEY, mode TEXT, phase TEXT, started REAL, ended REAL,
        seconds INTEGER, target INTEGER, pauses INTEGER, tag TEXT, completed INTEGER,
        focus_id INTEGER UNIQUE)""")
    db.execute("CREATE INDEX IF NOT EXISTS timeline ON intervals(mode, ended)")


def log(db, mode, old, timer, now, duration, record, session):
    """Log once when leaving an interval. Skips and resets never earn credit."""
    if old.status not in ("Paused", "Running"):
        return
    ended_phase = timer.phase != old.phase or timer.status == "Complete"
    reset = timer.status == "Ready" or (timer.status == "Running" and
            timer.elapsed == 0 and timer.interval_start != old.interval_start)
    if not ended_phase and not reset:
        return
    elapsed = old.active_seconds(now)
    complete = bool(record) or (old.phase != FOCUS and elapsed >= duration and ended_phase)
    if record:
        end, seconds = record
    elif complete:
        end, seconds = now - (elapsed - duration), duration
    else:
        end, seconds = now, int(elapsed)
    if seconds or old.pauses:
        db.execute("INSERT INTO intervals VALUES(NULL,?,?,?,?,?,?,?,?,?,?)",
                   (mode, old.phase, old.interval_start if old.interval_start is not None
                    else end - seconds, end, seconds, duration, old.pauses,
                    old.tag if old.phase == FOCUS else "", complete, session))


def report(db, mode):
    # Older focus sessions have no tag or pause metadata. Preserve their totals.
    rows = db.execute("""SELECT id,phase,started,ended,seconds,target,pauses,tag,completed
      FROM intervals WHERE mode=?
      UNION ALL
      SELECT -s.rowid,'Focus',s.ended-s.seconds,s.ended,s.seconds,s.seconds,NULL,'Other',1
      FROM sessions s LEFT JOIN intervals i ON i.focus_id=s.rowid
      WHERE s.mode=? AND i.id IS NULL ORDER BY 4 DESC""", (mode, mode))
    return [dict(id=i, phase=phase, day=datetime.fromtimestamp(end).date().isoformat(),
                 start=datetime.fromtimestamp(start).strftime("%Y-%m-%dT%H:%M"),
                 end=datetime.fromtimestamp(end).strftime("%H:%M"),
                 seconds=seconds, target=target, pauses=pauses, tag=tag, done=bool(done))
            for i, phase, start, end, seconds, target, pauses, tag, done in rows]


def tag_session(db, mode, timer, data):
    tag = data["tag"]
    if tag not in TAGS:
        raise ValueError()
    if "id" not in data:
        timer.tag = tag
    else:
        key = data["id"]
        if type(key) is not int:
            raise ValueError()
        if key < 0:
            result = db.execute("""INSERT OR IGNORE INTO intervals
              SELECT NULL,mode,'Focus',ended-seconds,ended,seconds,seconds,NULL,?,1,rowid
              FROM sessions WHERE rowid=? AND mode=?""", (tag, -key, mode))
        else:
            result = db.execute("UPDATE intervals SET tag=? WHERE id=? AND mode=? AND phase='Focus'",
                                (tag, key, mode))
        if not result.rowcount:
            raise ValueError()
    timer.revision += 1
