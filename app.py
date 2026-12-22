"""Local, single-student Fieldwork website. Run with python app.py."""
from dataclasses import asdict
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
from pathlib import Path
import sqlite3
import threading
import time
import traceback
import webbrowser

from timer import Timer, PRESETS, defaults
import tracker
import organizer
import insights
import streaks
from copy import copy

ROOT = Path(__file__).resolve().parent
# Raise with any change the page depends on. The page asks for a restart when they differ.
VERSION = "2026-12-20.2"
DB = ROOT / "study.sqlite"
ASSETS = {"/library.js": "library.js", "/library.css": "library.css","/settings.js": "settings.js", "/settings.css": "settings.css","/focus.js": "focus.js", "/focus.css": "focus.css", "/hub.js": "hub.js", "/hub.css": "hub.css","/": "index.html", "/style.css": "style.css", "/sunset.png": "sunset.png",
          "/calendar.js": "calendar.js", "/interface.css": "interface.css",
          "/planner.js": "planner.js", "/planner.css": "planner.css",
          "/room.js": "room.js", "/tools.js": "tools.js",
          "/client.js": "client.js", "/icon.svg": "icon.svg",
          "/streak.js": "streak.js", "/streak.css": "streak.css"}
TYPES = {".html": "text/html", ".css": "text/css", ".png": "image/png",
         ".js": "text/javascript", ".svg": "image/svg+xml"}


def session_lengths(db, mode, timer):
    """Use the pinned estimate without replacing the user's saved preset."""
    practice = mode == "practice"
    lengths = timer.durations(practice).copy()
    if timer.settings["watch"]:
        return lengths
    if timer.focus_length is not None:
        lengths["Focus"] = timer.focus_length
    elif timer.task:
        row = db.execute("""SELECT i.target, COALESCE(SUM(s.seconds),0)
                         FROM items i LEFT JOIN credits c ON c.task=i.id
                         LEFT JOIN sessions s ON s.rowid=c.session AND s.mode=i.mode
                         WHERE i.mode=? AND i.id=? AND i.kind='task' AND i.done=0 GROUP BY i.id""",
                         (mode, timer.task)).fetchone()
        if row:
            remaining = row[0] * (1 if practice else 60) - row[1]
            if remaining > 0:
                lengths["Focus"] = remaining
    return lengths


def state(mode, action="read", revision=None, now=None, path=None, options=None, visible=True,
          calendar=False, dashboard=False, streak=False):
    """Update the timer and its completed session in one transaction."""
    practice = mode == "practice"
    db = sqlite3.connect(DB if path is None else path)
    try:
        with db:
            # Only one browser tab can advance the timer at a time.
            db.execute("BEGIN IMMEDIATE")
            db.execute("CREATE TABLE IF NOT EXISTS clocks(mode TEXT PRIMARY KEY, data TEXT)")
            db.execute("CREATE TABLE IF NOT EXISTS sessions(mode TEXT, ended REAL, seconds INTEGER)")
            tracker.prepare(db)
            insights.prepare(db)
            row = db.execute("SELECT data FROM clocks WHERE mode=?", (mode,)).fetchone()
            timer = Timer(**json.loads(row[0])) if row else Timer()
            now = time.time() if now is None else now
            before = timer.revision
            if revision != before:
                action = "read"  # Ignore commands from outdated tabs.
            durations = session_lengths(db, mode, timer)
            watch = timer.settings["watch"] and timer.phase == "Focus"
            old = copy(timer)
            duration = durations[timer.phase]
            record = timer.change(action, now, durations, visible)
            applied = timer.revision != before and action not in ("configure", "item", "reminder", "tag", "phase", "streak")
            if timer.revision == before and action == "configure":
                timer.configure(options)
                applied = True
            elif timer.revision == before and action == "item":
                organizer.edit(db, mode, timer, options, now)
                applied = True
            elif timer.revision == before and action == "reminder":
                organizer.reminder(db, mode, timer, options, now)
                applied = True
            elif timer.revision == before and action == "phase":
                phase = options["phase"]
                if phase not in durations:
                    raise ValueError()
                if phase != timer.phase or timer.status == "Complete":
                    timer.select_phase(phase)
                    applied = True
            elif timer.revision == before and action == "tag":
                insights.tag_session(db, mode, timer, options)
                applied = True
            elif timer.revision == before and action == "streak":
                streaks.save(db, mode, options)
                timer.revision += 1
                applied = True
            if record:
                cursor = db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (mode, *record))
                db.execute("INSERT INTO credits VALUES (?, ?, ?, ?)",
                           (cursor.lastrowid, old.focus_task, old.focus_habit, "stopwatch" if watch else "countdown"))
                days = tracker.calendar_history(db, mode, record[0])["streak"]
                organizer.save_recap(db, mode, old, record, days)
            if before != timer.revision:
                # Keep the original assignment through pauses, edits and completion.
                if timer.phase != "Focus" or timer.status == "Ready":
                    timer.focus_task = timer.focus_habit = None
                    timer.focus_length = None
                elif old.focus_task is None or action == "restart":
                    timer.focus_task, timer.focus_habit = timer.task, timer.habit
                    timer.focus_length = None
                    if not timer.settings["watch"]:
                        timer.focus_length = session_lengths(db, mode, timer)["Focus"]
                durations = session_lengths(db, mode, timer)
                insights.log(db, mode, old, timer, now, duration, record,
                             cursor.lastrowid if record else None)
                db.execute("INSERT OR REPLACE INTO clocks VALUES (?, ?)",
                           (mode, json.dumps(asdict(timer))))

            start = datetime.fromtimestamp(now).replace(hour=0, minute=0, second=0, microsecond=0)
            count, total = db.execute(
                "SELECT COUNT(*), COALESCE(SUM(seconds), 0) FROM sessions "
                "WHERE mode=? AND ended >= ? AND ended <= ?",
                (mode, start.timestamp(), now)).fetchone()
            length = durations[timer.phase]
            streak_info = streaks.details(db, mode, now)
            return dict(version=VERSION, focusStreak=streak_info["streak"], streakInfo=streak_info if streak else None,
                        tag=timer.tag, tags=insights.TAGS,
                        focusTask=timer.focus_task, focusHabit=timer.focus_habit,
                        report=insights.report(db, mode) if dashboard else None,
                        phase=timer.phase, status=timer.status, round=timer.round,
                        revision=timer.revision, duration=length, focusDuration=durations["Focus"], sessions=count,
                        total=total, remaining=max(0, length - timer.active_seconds(now)),
                        elapsed=timer.active_seconds(now), settings=timer.settings, presets=PRESETS, defaults=defaults(),
                        cycleSeconds=timer.cycle_seconds, cycleSessions=timer.cycle_sessions,
                        event=timer.event, eventId=timer.event_id, task=timer.task, habit=timer.habit,
                        applied=applied, **tracker.summary(db, mode, now),
                        calendar=tracker.calendar_history(db, mode, now) if calendar else None)
    finally:
        db.close()


MEDIA_TYPES = {".jpg": "image/jpeg", ".mp4": "video/mp4",
               ".webm": "audio/webm", ".mp3": "audio/mpeg"}
MEDIA = {"/media/" + f.name: f for f in (ROOT / "static" / "media").glob("*")
         if f.is_file() and f.suffix in MEDIA_TYPES}


def media_range(header, size):
    """Return the inclusive byte range for a single browser seek."""
    if not header:
        return 0, size - 1
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", header)
    if not match or not any(match.groups()):
        raise ValueError()
    left, right = match.groups()
    start = int(left) if left else max(0, size - int(right))
    end = min(int(right), size - 1) if left and right else size - 1
    if start > end:
        raise ValueError()
    return start, end


class Website(BaseHTTPRequestHandler):
    def send(self, data, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def serve_media(self, path):
        size = path.stat().st_size
        header = self.headers.get("Range")
        try:
            start, end = media_range(header, size)
        except ValueError:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.end_headers()
            return
        self.send_response(206 if header else 200)
        self.send_header("Content-Type", MEDIA_TYPES[path.suffix])
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        if header:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            with path.open("rb") as stream:
                stream.seek(start)
                remaining = end - start + 1
                while remaining:
                    chunk = stream.read(min(remaining, 128 * 1024))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except ConnectionError:
            pass  # Switching tracks cancels a request in progress.

    def do_HEAD(self):
        path = MEDIA.get(self.path.split("?")[0])
        return self.serve_media(path) if path else self.send_error(404)

    def do_GET(self):
        # Keep the timer API and browser preferences on one local origin.
        if self.headers.get("Host", "").lower() == f"localhost:{self.server.server_port}":
            self.send_response(302)
            self.send_header("Location", f"http://127.0.0.1:{self.server.server_port}{self.path}")
            self.end_headers()
            return
        media = MEDIA.get(self.path.split("?")[0])
        if media:
            return self.serve_media(media)
        name = ASSETS.get(self.path.split("?")[0])
        if not name:
            return self.send_error(404)
        path = ROOT / "static" / name
        self.send(path.read_bytes(), TYPES[path.suffix])

    def do_POST(self):
        host = f"127.0.0.1:{self.server.server_port}"
        if (self.path != "/timer" or self.headers.get("Host") != host
                or self.headers.get("Origin") != "http://" + host
                or self.headers.get_content_type() != "application/json"):
            return self.send_error(403)
        try:
            size = int(self.headers["Content-Length"])
            if not 0 < size <= 8192:
                return self.send_error(400)
            data = json.loads(self.rfile.read(size))
            if (not isinstance(data, dict) or data.get("mode") not in ("study", "practice")
                    or data.get("action") not in ("read", "start", "pause", "reset", "skip", "restart", "finish", "configure", "item", "reminder", "tag", "phase", "streak")):
                return self.send_error(400)
            result = state(data["mode"], data["action"], data.get("revision"),
                           options=data.get("options"), visible=data.get("visible") is True,
                           calendar=data.get("calendar") is True, dashboard=data.get("dashboard") is True,
                           streak=data.get("streak") is True)
            self.send(json.dumps(result).encode(), "application/json")
        except (ValueError, TypeError, KeyError):
            self.send_error(400)
        except sqlite3.Error:
            self.send_error(503, "Unable to access study records")
        except Exception:
            # Answer instead of dropping the connection, which the page reports as "Connection lost".
            traceback.print_exc()
            self.send_error(500, "Unexpected error. Your saved records are unchanged.")


def backup(source=DB, folder=ROOT / "backups", keep=7, today=None):
    """Copy the study database once per day and keep the newest copies.

    Uses SQLite's online backup, so a copy is consistent even if another tab is writing.
    Returns the backup path, or None when there is nothing to copy yet.
    """
    source, folder = Path(source), Path(folder)
    if not source.exists():
        return None
    folder.mkdir(exist_ok=True)
    day = (today or datetime.now()).strftime("%Y-%m-%d")
    target = folder / f"study-{day}.sqlite"
    if not target.exists():
        partial = target.with_name(target.name + ".part")
        reader = sqlite3.connect(source)
        writer = sqlite3.connect(partial)
        try:
            reader.backup(writer)
        finally:
            writer.close()
            reader.close()
        partial.replace(target)
    for old in sorted(folder.glob("study-????-??-??.sqlite"))[:-keep]:
        old.unlink()
    return target


class FieldworkServer(ThreadingHTTPServer):
    # Windows can bind two HTTP servers to one port if SO_REUSEADDR is on.
    # Elsewhere the option only lets a restart reuse a port that is still closing.
    allow_reuse_address = os.name != "nt"


def main():
    url = "http://127.0.0.1:5075/"
    try:
        server = FieldworkServer(("127.0.0.1", 5075), Website)
    except OSError as error:
        import errno
        from http.client import HTTPConnection
        if error.errno not in (errno.EADDRINUSE, 10048):
            raise
        existing = HTTPConnection("127.0.0.1", 5075, timeout=3)
        try:
            existing.request("GET", "/")
            page = existing.getresponse().read(65536)
        except OSError:
            raise SystemExit("Port 5075 is still closing. Wait a few seconds and start Fieldwork again.")
        finally:
            existing.close()
        if b"<title>Fieldwork</title>" not in page:
            raise SystemExit("Another application is using port 5075. Close it and try again.")
        print("Fieldwork is already running at", url)
        webbrowser.open(url)
        return
    try:
        saved = backup()
        if saved:
            print("Daily backup:", saved.relative_to(ROOT), flush=True)
    except (OSError, sqlite3.Error) as error:
        print("Warning: could not back up study.sqlite:", error, flush=True)
    with server:
        print("Fieldwork is running at", url, flush=True)
        print("Keep this window open. Press Ctrl+C to stop Fieldwork.", flush=True)
        threading.Timer(0.4, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
