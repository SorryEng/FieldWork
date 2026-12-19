"""Local, single-student Fieldwork website. Run with python app.py."""
from dataclasses import asdict
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
from pathlib import Path
import sqlite3
import threading
import time
import webbrowser

from timer import Timer, PRESETS, defaults
import tracker
import organizer
import insights
from copy import copy

ROOT = Path(__file__).resolve().parent
DB = ROOT / "study.sqlite"
ASSETS = {"/library.js": "library.js", "/library.css": "library.css","/settings.js": "settings.js", "/settings.css": "settings.css","/focus.js": "focus.js", "/focus.css": "focus.css", "/hub.js": "hub.js", "/hub.css": "hub.css","/": "index.html", "/style.css": "style.css", "/sunset.png": "sunset.png",
          "/calendar.js": "calendar.js", "/interface.css": "interface.css",
          "/planner.js": "planner.js", "/planner.css": "planner.css",
          "/room.js": "room.js", "/tools.js": "tools.js",
          "/client.js": "client.js", "/icon.svg": "icon.svg"}
TYPES = {".html": "text/html", ".css": "text/css", ".png": "image/png",
         ".js": "text/javascript", ".svg": "image/svg+xml"}


def state(mode, action="read", revision=None, now=None, path=None, options=None, visible=True,
          calendar=False, dashboard=False):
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
            durations = timer.durations(practice)
            watch = timer.settings["watch"] and timer.phase == "Focus"
            old = copy(timer)
            duration = durations[timer.phase]
            record = timer.change(action, now, durations, visible)
            applied = timer.revision != before and action not in ("configure", "item", "reminder", "tag", "phase")
            if timer.revision == before and action == "configure":
                timer.configure(options)
                durations = timer.durations(practice)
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
            if record:
                cursor = db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (mode, *record))
                db.execute("INSERT INTO credits VALUES (?, ?, ?, ?)",
                           (cursor.lastrowid, timer.task, timer.habit, "stopwatch" if watch else "countdown"))
                streak = tracker.calendar_history(db, mode, record[0])["streak"]
                organizer.save_recap(db, mode, timer, record, streak)
            if before != timer.revision:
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
            return dict(tag=timer.tag, tags=insights.TAGS,
                        report=insights.report(db, mode) if dashboard else None,
                        phase=timer.phase, status=timer.status, round=timer.round,
                        revision=timer.revision, duration=length, sessions=count,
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
                    or data.get("action") not in ("read", "start", "pause", "reset", "skip", "restart", "finish", "configure", "item", "reminder", "tag", "phase")):
                return self.send_error(400)
            result = state(data["mode"], data["action"], data.get("revision"),
                           options=data.get("options"), visible=data.get("visible") is True,
                           calendar=data.get("calendar") is True, dashboard=data.get("dashboard") is True)
            self.send(json.dumps(result).encode(), "application/json")
        except (ValueError, TypeError, KeyError):
            self.send_error(400)
        except sqlite3.Error:
            self.send_error(503, "Unable to access study records")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 5075), Website) as server:
        url = "http://127.0.0.1:5075/"
        print("Fieldwork is running at", url, flush=True)
        threading.Timer(0.4, webbrowser.open, args=(url,)).start()
        server.serve_forever()
