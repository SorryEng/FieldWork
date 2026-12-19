"""Study intervals. All durations and timestamps are in seconds."""
from dataclasses import dataclass

FOCUS = "Focus"
SHORT = "Short break"
LONG = "Long break"
CLASSIC = {FOCUS: 25 * 60, SHORT: 5 * 60, LONG: 15 * 60}
PRACTICE = {FOCUS: 10, SHORT: 5, LONG: 8}


@dataclass
class Timer:
    phase: str = FOCUS
    round: int = 1
    status: str = "Ready"
    elapsed: float = 0
    started: float = 0
    revision: int = 0

    def active_seconds(self, now):
        """Only count time between Start and Pause."""
        if self.status == "Running":
            return self.elapsed + max(0, now - self.started)
        return self.elapsed

    def change(self, action, now, durations):
        """Apply one command. Return a study record only when focus ends."""
        active = self.active_seconds(now)
        length = durations[self.phase]
        record = None

        # A late request after sleep still credits only the scheduled interval.
        if self.status == "Running" and active >= length:
            if self.phase == FOCUS:
                record = (now - (active - length), length)
                self.phase = LONG if self.round == 4 else SHORT
            elif self.phase == SHORT:
                self.round += 1
                self.phase = FOCUS
            else:
                self.status = "Complete"
            if self.status != "Complete":
                self.status = "Ready"
            self.elapsed = self.started = 0
        elif action == "start" and self.status in ("Ready", "Paused"):
            self.started = now
            self.status = "Running"
        elif action == "pause" and self.status == "Running":
            self.elapsed = active
            self.status = "Paused"
        elif action == "reset":
            self.status, self.phase, self.round = "Ready", FOCUS, 1
            self.elapsed = self.started = 0
        else:
            return None

        self.revision += 1
        return record
