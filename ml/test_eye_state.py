"""python ml/test_eye_state.py"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shared.eye_state import ClosureTimer, EyeState  # noqa: E402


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

face = [(0.0, 0.0)] * 478
for i, x in ((33, 100), (133, 140), (362, 180), (263, 220)):
    face[i] = (float(x), 100.0)
grey = np.full((200, 320), 120, np.uint8)
m = EyeState()
assert m.closed(grey, face, 0.05, 0.9) > m.closed(grey, face, 0.32, 0.05), "shut signals score higher"
print("All passed")
