"""python ml/test_eye_state.py"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shared.eye_state import BlinkMeter, ClosureTimer, EyeState  # noqa: E402


def play(frames, fps=30):
    t = ClosureTimer()
    return [t.update(100 + i / fps, c) for i, c in enumerate(frames)]


C, O = True, False
assert abs(play([C] * 61)[-1] - 2.0) < 1e-6, "two seconds shut"
assert max(play([O] * 90)) == 0, "open eyes never count"
assert max(play(([C] * 5 + [O] * 60) * 5)) < 0.2, "normal blinks stay short"
assert play([C] * 30 + [O] * 3 + [C] * 30)[-1] > 1.9, "three misread frames do not reset it"
assert play([C] * 30 + [O] * 15)[-1] == 0, "opening the eyes clears it"
t = ClosureTimer(); t.update(0, True)
assert t.update(5, True) == 0, "a frozen camera is not a long closure"

b = BlinkMeter()
clock = [100 + i / 30 for i in range(300)]
for i, at in enumerate(clock):
    b.update(at, i % 60 in range(10, 16) or i % 60 == 40)  # a 0.2 s blink and a one-frame misread every 2 s
assert b.total == 5 and all(abs(ms - 200) <= 2 for ms in b.recent), "times blinks, ignores single frames"
b = BlinkMeter()
for i in range(90):
    b.update(i / 30, i >= 10 and i < 80)
assert b.total == 0, "a long closure is not a blink"
for i in range(20):
    b.update(10 + i / 5, i % 2 == 0)
assert b.total == 0, "a slow camera does not guess"

face = [(0.0, 0.0)] * 478
for i, x in ((33, 100), (133, 140), (362, 180), (263, 220)):
    face[i] = (float(x), 100.0)
grey = np.full((200, 320), 120, np.uint8)
m = EyeState()
assert m.closed(grey, face, 0.05, 0.9) > m.closed(grey, face, 0.32, 0.05), "shut signals score higher"
print("All passed")
