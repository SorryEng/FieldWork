# Fieldwork Python | Lesson 1

Open Fieldwork-Python.code-workspace in VS Code, select app.py and press F5. Alternatively, run `python app.py` from this folder. The browser opens http://127.0.0.1:5075/ automatically. Stop with Shift+F5 or Ctrl+C in the terminal. Requires Python 3.10+ and a modern browser. No pip packages are needed.

## First experiment

1. Choose Try practice mode. Click Start, wait two seconds, pause and refresh. The paused countdown should survive.
2. Resume. After ten active seconds, the short break is ready. Click Start to begin the break. Four rounds lead to a long break and a stopped cycle.
3. Return to Classic. Practice records are separate. Classic uses 25, 5 and 15 minutes. Reset removes unfinished time and keeps completed records.

## Read the code in this order

- timer.py holds a Timer object. Its phase tells you what you are doing. Its status tells you whether the clock is moving. active_seconds adds earlier active time to the current running segment.
- app.py receives each click, reads the timer from SQLite, calls change and saves the result. Each revision number identifies a version of the clock. Stale clicks are ignored.
- static/index.html contains the controls. static/style.css draws the layout. static/client.js sends clicks to Python and displays the response. Browser updates poll once per second while the page is visible.
- test_timer.py checks the logic with pretend timestamps. Run `python -m unittest -v` from this directory.

This is a local, single-student first milestone. All browsers connected to this server share one student. A completed interval is recorded on the next request, even after the page was closed. Daily totals use the completion date on the server. The original JavaScript project and database are separate. No study history is imported. Tasks, habits and accounts are future milestones.

## Sunset study room

Choose Play at the bottom to hear an original synthesized melody. Switch between Sunset notes and Moonlit keys, or move the volume slider. Playback starts only on request. Click the little cat on the timer to change its fur and bow. This changes the companion icon, not the painted cat in the background. The browser stores appearance, track and volume preferences locally.

The illustration is an original AI-generated anime-style background. The companion SVG and melodies are built into the project. Inspiration for the timer concept comes from Kaizen: Focus & Study Timer. No external assets or music services are required.
