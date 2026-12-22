"""Pure timer state machine. Durations are seconds, including practice."""
from dataclasses import dataclass, field

FOCUS, SHORT, LONG = "Focus", "Short break", "Long break"
PRESETS = {
    "Classic": [25, 5, 15, 4],
    "Quick": [15, 3, 10, 4],
    "Extended": [50, 10, 30, 4],
    "Long focus": [90, 15, 30, 2],
}
CLASSIC = {FOCUS: 1500, SHORT: 300, LONG: 900}
PRACTICE = {FOCUS: 10, SHORT: 5, LONG: 8}
BOUNDS = [(5, 180), (1, 60), (5, 120), (2, 8)]


def defaults():
    return dict(preset="Classic", values=PRESETS["Classic"].copy(), watch=False,
                autoBreak=False, autoFocus=False, sound=True, volume=50, breakVolume=30)


def validate(settings):
    if not isinstance(settings, dict) or settings.keys() != defaults().keys():
        raise ValueError("Missing settings")
    if any(type(settings[k]) is not bool for k in ("watch", "autoBreak", "autoFocus", "sound")):
        raise ValueError("Invalid option")
    if any(type(settings[key]) is not int or not 0 <= settings[key] <= 100
           for key in ("volume", "breakVolume")):
        raise ValueError("Invalid volume")
    preset = settings["preset"]
    if preset not in [*PRESETS, "Custom"]:
        raise ValueError("Unknown preset")
    values = PRESETS.get(preset, settings["values"])
    if not isinstance(values, list) or len(values) != 4 or any(
        type(n) is not int or not low <= n <= high
        for n, (low, high) in zip(values, BOUNDS)
    ):
        raise ValueError("Check the duration limits")
    return {**settings, "values": values.copy()}


@dataclass
class Timer:
    phase: str = FOCUS
    round: int = 1
    status: str = "Ready"
    elapsed: float = 0
    started: float = 0
    revision: int = 0
    settings: dict = field(default_factory=defaults)
    goal_sent: bool = False
    cycle_seconds: int = 0
    cycle_sessions: int = 0
    event: str = ""
    event_id: int = 0
    task: str = ""
    habit: str = ""
    tag: str = "Other"
    pauses: int = 0
    interval_start: float | None = None
    focus_length: int | None = None
    # None marks an older clock with no saved assignment. Empty strings mean unassigned.
    focus_task: str | None = None
    focus_habit: str | None = None

    def __post_init__(self):
        # Older databases used the same slider for both end sounds.
        self.settings.setdefault("breakVolume", self.settings["volume"])
        if self.phase == FOCUS and self.status in ("Running", "Paused") and self.focus_task is None:
            self.focus_task, self.focus_habit = self.task, self.habit

    def durations(self, practice):
        if practice:
            return PRACTICE
        return dict(zip((FOCUS, SHORT, LONG), (n * 60 for n in self.settings["values"])))

    def active_seconds(self, now):
        if self.status == "Running":
            return self.elapsed + max(0, now - self.started)
        return self.elapsed

    def notify(self, message):
        self.event = message
        self.event_id += 1

    def reset(self):
        self.pauses = 0
        self.status, self.phase, self.round = "Ready", FOCUS, 1
        self.elapsed = self.started = self.cycle_seconds = self.cycle_sessions = 0
        self.goal_sent = False

    def select_phase(self, phase):
        """Manual phase selection never credits unfinished time."""
        if self.status == "Complete":
            self.reset()
        elif self.phase == SHORT and phase == FOCUS:
            self.round = min(self.round + 1, self.settings["values"][3])
        self.phase = phase
        self.status = "Ready"
        self.started = self.elapsed = self.pauses = 0
        self.interval_start = None
        self.goal_sent = False
        self.revision += 1

    def configure(self, options):
        new = validate(options)
        if any(self.settings[k] != new[k] for k in ("watch", "values")):
            self.reset()
        self.settings = new
        self.revision += 1

    def change(self, action, now, durations, visible=True):
        """One transition at most. A delayed request never fabricates focus rounds."""
        active = self.active_seconds(now)
        length = durations[self.phase]
        focus = self.phase == FOCUS
        watch = focus and self.settings["watch"]
        practice = durations[SHORT] == PRACTICE[SHORT]
        limit = (60 if practice else 10800) if watch else length
        expired = self.status == "Running" and active >= limit
        finish = (action == "finish" and watch and self.status in ("Running", "Paused")
                  and active >= (3 if practice else 300))
        record = None
        if expired or finish or (action == "skip" and self.status != "Complete"):
            success = expired or finish
            end = now - (active - limit) if expired else now
            if focus:
                if success:
                    credit = limit if expired else int(active)
                    record = (end, credit)
                    self.cycle_seconds += credit
                    self.cycle_sessions += 1
                    self.notify("Focus saved")
                self.phase = LONG if self.round == self.settings["values"][3] else SHORT
            elif self.phase == SHORT:
                self.round += 1
                self.phase = FOCUS
                if success:
                    self.notify("Break finished")
            else:
                self.status = "Complete"
                if success:
                    self.notify("Cycle complete")
            self.pauses = 0
            self.elapsed = self.started = 0
            self.goal_sent = False
            if self.status != "Complete":
                auto = self.settings["autoBreak"] if focus else self.settings["autoFocus"] and visible
                self.status = "Running" if success and auto else "Ready"
                if self.status == "Running":
                    self.started = end if focus else now
                    self.interval_start = self.started
        elif action == "start" and self.status in ("Ready", "Paused"):
            if self.status == "Ready":
                self.interval_start = now
            self.started = now
            self.status = "Running"
        elif action == "pause" and self.status == "Running":
            self.pauses += 1
            self.elapsed = active
            self.status = "Paused"
        elif action == "reset":
            self.reset()
        elif action == "restart" and self.status != "Complete":
            self.interval_start = now
            self.pauses = 0
            self.started, self.elapsed, self.status = now, 0, "Running"
            self.goal_sent = False
        elif watch and active >= length and not self.goal_sent and self.status == "Running":
            self.goal_sent = True
            self.notify("Goal reached · stopwatch still running")
        else:
            return None
        self.revision += 1
        return record
