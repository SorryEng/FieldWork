# Fieldwork Python | Advanced timer

Open Fieldwork-Python.code-workspace in VS Code, select app.py and press F5. Alternatively, run `python app.py` from this folder. The browser opens http://127.0.0.1:5075/ automatically. Stop with Shift+F5 or Ctrl+C in the terminal. Requires Python 3.10+ and a modern browser. No pip packages are needed.

## Team setup

Install Git and Python 3.10 or newer. Run these commands once from the folder where you keep projects.

```sh
git clone https://github.com/SorryEng/FieldWork.git
cd FieldWork
python -m unittest -q
python app.py
```

Open the cloned FieldWork folder in VS Code. Each computer runs its own local study database. Press Ctrl+C in the terminal to stop the server.

### Make a change

Start with a clean working folder. Choose a new branch name for each change.

```sh
git switch main
git pull --ff-only
git switch -c improve-timer
```

Edit the code, run `python -m unittest -q`, and try the app. Check `git status` and stage only the files you meant to share. For example, if you edited timer.py, run the following.

```sh
git add timer.py
git commit -m "Improve timer behavior"
git push -u origin improve-timer
```

On GitHub, open a pull request into main and ask a teammate to review it. This repository is public. Keep credentials and personal data out of commits.

## First experiment

1. Choose Try practice mode. Click Start, wait two seconds, pause and refresh. The paused countdown should survive.
2. Resume. After ten active seconds, choose a reminder or Skip on the recap. The short break is ready. Click Start to begin the break. Four rounds lead to a long break and a stopped cycle.
3. Return to Classic. Practice records are separate. Classic uses 25, 5 and 15 minutes. Reset removes unfinished time and keeps completed records.

## Read the code in this order

- timer.py holds a Timer object. Its phase tells you what you are doing. Its status tells you whether the clock is moving. active_seconds adds earlier active time to the current running segment.
- app.py receives each click, reads the timer from SQLite, calls change and saves the result. Each revision number identifies a version of the clock. Stale clicks are ignored.
- static/index.html contains the controls. static/style.css draws the layout. static/client.js sends clicks to Python and displays the response. Browser updates poll once per second while the page is visible.
- test_timer.py checks the logic with pretend timestamps. Run `python -m unittest -v` from this directory.

This is a local, single-student first milestone. All browsers connected to this server share one student. A completed interval is recorded on the next request, even after the page was closed. Daily totals use the completion date on the server. The original JavaScript project and database are separate. No study history is imported. Shared study rooms and accounts are future milestones.

## Sunset study room

Choose Play at the bottom to hear an original synthesized melody. Switch between Sunset notes and Moonlit keys, or move the volume slider. Playback starts only on request. Click the little cat on the timer to change its fur and bow. This changes the companion icon, not the painted cat in the background. The browser stores appearance, track and volume preferences locally.

The illustration is an original AI-generated anime-style background. The companion SVG and melodies are built into the project. Inspiration for the timer concept comes from Kaizen: Focus & Study Timer. No external assets or music services are required.

## Using the sidebar

Choose the menu at the upper left to open Tasks, Habits, Statistics, Music or Settings. The timer keeps running during navigation. Study Room is labeled Coming soon. This version is local and single-user. GitHub access does not create shared study sessions.

Choose a preset or change any duration to create a custom timer. Save settings to persist them in SQLite. Changing the timing or mode resets the current cycle after confirmation. Classic, Quick, Extended and Long focus use 25, 15, 50 and 90 minutes respectively. Start breaks and next rounds independently. Automatic focus starts require a visible, focused page at the end of the break. Otherwise choose Start when you return. The browser checks time every second when active. A suspended tab may deliver chimes late. Use Test beside a volume slider to preview the chime. Press Escape to leave full screen.

Stopwatch counts up. The goal chime plays once if enabled. Finish after at least five minutes, or let the timer save at three hours. Practice uses a three-second minimum and a one-minute cap. Completing the final break ends the cycle. Skipped and restarted intervals do not earn credit.

## Linked time example

1. Open practice mode. Add a task with a 60-second estimate and a Focus time habit with a 15-second daily goal. Choose Pin to timer for each.
2. Start a focus round, take a short break and run one more focus round. With default practice settings that takes 25 seconds of active time across all three intervals.
3. Expect the task to show 20 seconds of 60 and stay open. The habit is met. Statistics includes 20 seconds, not 40. Study and practice records are separate.
4. For normal study, estimates and targets are in minutes. Each completed interval credits the pinned items selected at the moment of completion. Reset keeps finished records.

## Design and verification

timer.py implements timer states, preset validation and transitions. app.py updates the clock, study record and linked credits in one SQLite transaction. tracker.py joins credit IDs to sessions, sums all-time task time and today's habit time, and builds a date-keyed dictionary for seven days. Older sessions still count toward statistics even if they had no linked items. static/tools.js implements the sidebar and settings. Run python -m unittest -v to exercise the full test suite, including duplicate requests, four presets, stopwatch thresholds, hidden-tab behavior and linked totals.

## Calendar and navigation

On desktop the floating sidebar opens each panel directly. On smaller screens use the menu at the top left. Use Statistics in the sidebar for your calendar. Today, 7 days and 30 days end on the current local date. Month shows a calendar month and lets you go back. Select a date to see the exact duration and number of sessions. Bars compare focus time with the busiest visible day. The weekly calendar keeps surrounding dates for context. Only the chosen period contributes to the headline and session count.

A day with at least one completed focus session counts toward the streak. Yesterday's streak remains current until today ends. Practice is counted separately. Calendar history is requested only while Statistics is open. The browser's reduced motion preference disables button, panel and tab transitions. The visual rules live in static/interface.css and the date rendering and click feedback live in static/calendar.js.

## Planner

- Tasks has an Inbox for ideas, To Do for planned work, Completed for finished tasks and Logbook for archived items. Select a task to edit its notes, manage subtasks or pin it. Restore a task to keep using its existing records.
- In Habits, choose New habit. Check-off habits use the circle in Today. Focus time habits use completed sessions pinned to that habit. Manage includes archived habits. Select a habit to review its history, skip a date or undo a check-off.
- Daily and Set days streaks count scheduled days. Skips preserve a streak without earning a day. Per week counts distinct completed days from Monday through Sunday. The streak counts weeks that met the target.
- After focus, pick a reminder for tomorrow or Skip. The timer shows the scheduled time. Select it to cancel. Each mode has one pending focus reminder. Habit reminders have their own times. Keep the site running in the relevant mode for alerts. A sleeping browser may delay them. Optional browser notifications are under Settings. There is no phone push service.
- organizer.py stores extra details and reminders in the same SQLite database. The planner controls and layout live in static/planner.js and static/planner.css. Keep your existing study.sqlite when updating. The download excludes personal records.


## Settings and profile

Open Settings in the main menu or planner to edit the local profile, change the accent, import a background or song, and manage alerts. The timer gear still opens duration and chime settings directly. Automatic uses Moonlight for dark devices and Sunset gold for light devices. English and Filipino are available for the main Settings and My profile labels. Some supporting text and the original timer and planner remain in English.

Profile details, preferences and the first profile month are local to this browser. An email is optional and unverified. The privacy switch hides the profile summary for presentations. It does not prevent someone using this device from opening the editor. Optional diagnostics count JavaScript errors locally. No data is sent to an analytics service. There are no subscriptions, login providers or social accounts.

## Offline media

Theme includes the original Sunset study scene plus four photos and three silent looping videos from the team. Filter by category or format, select a tile, and adjust Overlay darkness. Music includes An Evening In, two different Nature music recordings, and two built-in melodies. Tap a track to play it. You can seek in the recordings, adjust the volume and mute playback during breaks. Your selection is saved in this browser. After reloading, press Play to resume listening. Keep the static/media folder with the app. Chrome or Edge supports the supplied WebM audio and MP4 video.

You can also import one background (PNG, JPEG, WebP, MP4 or WebM) and one browser-supported audio track, each up to 50 MB. These files are copied into IndexedDB. Replacing or clearing a copy leaves the original file and the study database unchanged. Reminders require the site to be running in the relevant mode and may be delayed in background tabs.

## Reading your dashboard

Choose a tag below the timer. Open My profile to see summary, trend, hourly and weekday charts, session mix, tag totals and individual sessions. Each card has its own range. Select a bar or point for its value. Change a recorded focus tag in Sessions. Streak opens the existing calendar.

The completion date determines the period. Hourly distribution uses the starting hour. Only completed intervals contribute time. Interrupted attempts with elapsed time or pauses are listed separately and count toward attempts. The pause metric counts focus pauses. Sessions before this update retain focus time, with estimated start times, no known pause counts and no recovered breaks. Study and practice histories are separate.

insights.py records intervals inside the same transaction as timer changes. static/hub.js renders reports and handles local preferences. Run python -m unittest discover from this folder to test with temporary databases. Preserve study.sqlite when updating an existing installation.

## Focus screen

Use Focus, Short break or Long break above the timer. Switching during an active interval asks for confirmation and discards unfinished time. A manually chosen long break ends the cycle when it finishes. Restart repeats the interval, Skip advances and Reset all resets just the current cycle. The timer gear contains Pomodoro and Stopwatch.

Open the tag menu to choose a category or No tag. Add task lists open To Do tasks. Add habit lists active focus time habits scheduled for today. Select a linked item again to unpin it. Use New task or Manage habits to open the planner. In the sidebar use Music for the track and volume controls, Theme for appearance, and Profile for the dashboard. Use the small sidebar icon to collapse or restore it. Small screens use the menu button.

The new layout and menu interactions are in static/focus.css and static/focus.js.

## Customizing the clock

Click the clock or the timer gear. In Study mode, select Custom to reveal the four duration controls. Drag a slider, use the plus and minus buttons, or type a value in the badge. Work sessions range from 5 to 180 minutes, short breaks from 1 to 60 minutes, long breaks from 5 to 120 minutes, and rounds from 2 to 8. Long focus remains available above the preset cards. Choose Save to apply. Closing the panel discards changes. Timing or mode changes during a cycle require confirmation. Practice mode keeps its fixed demo durations. Reset to defaults prepares a draft and does not erase study records.

The timer face, hidden buttons, collapsed navigation and session notification preference are local to this browser. Full screen applies only to the current visit. The clock remains clickable with navigation hidden. Browser notifications require permission and an open site. The two volume sliders apply to focus and break endings respectively. Existing installations initially use their previous sound level for both.

## Backups and shortcuts

Each time Fieldwork starts, it copies study.sqlite to the backups folder once per day, as backups/study-YYYY-MM-DD.sqlite. The newest seven copies are kept and older copies in that folder are removed. To restore a day, stop Fieldwork, keep a copy of the current study.sqlite, then copy the backup over study.sqlite. Backups stay on this computer and are excluded from Git.

Press Space to start or pause the timer when no panel is open. The browser tab shows the time, the interval and a pause mark, so you can check the timer from another tab. Chimes stay silent until you have clicked somewhere on the page, because browsers block sound until then. The Test buttons in Timer settings report when sound is unavailable.

## Focus Streak

Open the streak from the 🔥 button on My profile, or select Current streak in Statistics. The page shows your current and best streak, this month's freeze and mending, and a year of history. Each day you finish a focus session adds a day. The other rules keep a streak going without adding days:

- Freezes: one freeze a month covers a missed day automatically. An unused freeze does not carry over.
- Mending: with no freeze left, two focus sessions the next day repair the gap, once a month. When yesterday can still be mended, the page says so.
- Rest days: choose up to two weekdays to take off.
- Away: add date ranges for holidays, illness or exams, up to 30 days at a time and 60 days a year.

Turn off Freezes and mending under Protection to count only consecutive days. Study and practice keep separate streaks and settings. The rules live in streaks.py, and the page lives in static/streak.js and static/streak.css.

## Task details

Type in the Add a task bar and press Enter to add a task to To Do, or choose + for all the options. Select a task to see its details. The chips set priority, due date (Today, Tomorrow, Next week or a picked date), reminder (the task's study time), repeat, focus tag and estimate. Drag a subtask onto another to move it there, or use the up arrow. The subtask field stays ready for the next one after you add a subtask.

Each task in the list shows its focus tag, time worked against its estimate, repeat, subtask count, next unfinished subtask and a thin progress line. A repeating task (Daily, Weekdays, Weekly or Monthly) creates its next copy when you complete it. The copy keeps the notes, priority, labels, tag and subtasks, with subtasks unchecked. Reopening the task removes the copy if no time has been credited to it. Starting a task with a focus tag sets the timer's tag.

My profile compares today's focus with yesterday at the same time of day, offers a Year range, and groups sessions under day headings. Point at a row in Session mix to highlight its slice.

## Smart To Do

Open Tasks and choose To Do. Set a priority, optional deadline and estimated time. Focus next ranks overdue work first, then work due today, then other tasks. Within each group, higher priority comes first, then earlier deadlines, then older tasks. The default is Medium with no deadline. Search checks titles, notes and subtasks in the To Do list. Sorting changes the display order without changing the recommendation.

Start Focus pins the task and starts a ready focus interval. Countdown mode subtracts already credited time from the estimate. Stopwatch mode still counts up. Reaching the estimate removes a task from recommendations. Mark it complete or increase the estimate to plan more time. A manually pinned task with no remaining estimate uses the regular preset for additional sessions.

The Python planner builds a heap with heapq and pops the tasks in suggested order. Ranking takes O(n log n) time and O(n) space. Dictionaries associate task IDs with credited seconds. The browser keeps a stack of up to 20 recent completion and archive changes per tab. Undo checks the saved task version before reversing the most recent change. Refreshing clears the undo stack.
