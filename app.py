"""Local, single-student Fieldwork website. Run with python app.py."""
from dataclasses import asdict
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
import threading
import time
import webbrowser

from timer import Timer, CLASSIC, PRACTICE

ROOT = Path(__file__).resolve().parent
DB = ROOT / "study.sqlite"
ASSETS = {"/": "index.html", "/style.css": "style.css", "/sunset.png": "sunset.png",
          "/room.js": "room.js",
          "/client.js": "client.js", "/icon.svg": "icon.svg"}
TYPES = {".html": "text/html", ".css": "text/css", ".png": "image/png",
         ".js": "text/javascript", ".svg": "image/svg+xml"}


def state(mode, action="read", revision=None, now=None, path=None):
    """Update the timer and its completed session in one transaction."""
    durations = PRACTICE if mode == "practice" else CLASSIC
    db = sqlite3.connect(DB if path is None else path)
    try:
        with db:
            # Only one browser tab can advance the timer at a time.
            db.execute("BEGIN IMMEDIATE")
            db.execute("CREATE TABLE IF NOT EXISTS clocks(mode TEXT PRIMARY KEY, data TEXT)")
            db.execute("CREATE TABLE IF NOT EXISTS sessions(mode TEXT, ended REAL, seconds INTEGER)")
            row = db.execute("SELECT data FROM clocks WHERE mode=?", (mode,)).fetchone()
            timer = Timer(**json.loads(row[0])) if row else Timer()
            now = time.time() if now is None else now
            before = timer.revision
            if revision != before:
                action = "read"  # Ignore commands from outdated tabs.
            record = timer.change(action, now, durations)
            if record:
                db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (mode, *record))
            if before != timer.revision:
                db.execute("INSERT OR REPLACE INTO clocks VALUES (?, ?)",
                           (mode, json.dumps(asdict(timer))))

            start = datetime.fromtimestamp(now).replace(hour=0, minute=0, second=0, microsecond=0)
            count, total = db.execute(
                "SELECT COUNT(*), COALESCE(SUM(seconds), 0) FROM sessions "
                "WHERE mode=? AND ended >= ? AND ended <= ?",
                (mode, start.timestamp(), now)).fetchone()
            length = durations[timer.phase]
            return dict(phase=timer.phase, status=timer.status, round=timer.round,
                        revision=timer.revision, duration=length, sessions=count,
                        total=total, remaining=length - timer.active_seconds(now))
    finally:
        db.close()


class Website(BaseHTTPRequestHandler):
    def send(self, data, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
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
            if not 0 < size <= 512:
                return self.send_error(400)
            data = json.loads(self.rfile.read(size))
            if (not isinstance(data, dict) or data.get("mode") not in ("study", "practice")
                    or data.get("action") not in ("read", "start", "pause", "reset")):
                return self.send_error(400)
            result = state(data["mode"], data["action"], data.get("revision"))
            self.send(json.dumps(result).encode(), "application/json")
        except (ValueError, TypeError):
            self.send_error(400)
        except sqlite3.Error:
            self.send_error(503, "Unable to access study records")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 5075), Website) as server:
        url = "http://127.0.0.1:5075/"
        print("Fieldwork is running at", url, flush=True)
        threading.Timer(0.4, webbrowser.open, args=(url,)).start()
        server.serve_forever()
