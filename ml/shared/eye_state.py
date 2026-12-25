"""
Are the eyes closed? One probability from three views of the same face:
the eye aspect ratio, the face tracker's own blink score, and a small network that looks at the eye itself.

Needs only OpenCV at run time. Trained and tested by ml/src/train_eyes.py.
"""
import json
import math
from pathlib import Path

import cv2
import numpy as np

SIZE = 32
CORNERS = ((33, 133), (362, 263))  # outer/inner corner of each eye, MediaPipe numbering
MODELS = Path(__file__).resolve().parent.parent / "models"


def eye_crop(gray, points, corners, scale=1.7):
    """The eye, turned level and scaled so its corners always land in the same place."""
    a, b = np.float32(points[corners[0]]), np.float32(points[corners[1]])
    centre, d = (a + b) / 2, b - a
    angle = math.degrees(math.atan2(d[1], d[0]))
    m = cv2.getRotationMatrix2D((float(centre[0]), float(centre[1])), angle, SIZE / max(float(np.hypot(*d)) * scale, 1.0))
    m[:, 2] += SIZE / 2 - centre
    return cv2.warpAffine(gray, m, (SIZE, SIZE), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)


def normalise(crops):
    """Same average brightness and contrast for every crop, so day, night and infrared look alike."""
    x = np.asarray(crops, np.float32)
    return ((x - x.mean((1, 2), keepdims=True)) / (x.std((1, 2), keepdims=True) + 4.0))[:, None]


def signals(ear, blink, looks):
    """Columns for the final step. `looks` is the network's raw score, averaged over both eyes."""
    return np.column_stack([np.log(np.clip(ear, 0.01, 1)), np.clip(blink, 0, 1), np.clip(looks, -8, 8)])


class EyeState:
    def __init__(self, folder=MODELS):
        self.net = cv2.dnn.readNetFromONNX(str(Path(folder) / "eye_state.onnx"))
        cfg = json.loads((Path(folder) / "eye_state.json").read_text())
        self.weights, self.bias = np.array(cfg["weights"]), cfg["bias"]

    def closed(self, gray, points, ear, blink):
        """Probability from 0 (open) to 1 (closed)."""
        self.net.setInput(normalise([eye_crop(gray, points, c) for c in CORNERS]))
        looks = float(self.net.forward().mean())
        z = float((signals([ear], [blink], [looks]) @ self.weights)[0] + self.bias)
        return 1 / (1 + math.exp(-max(-30.0, min(30.0, z))))


class ClosureTimer:
    """How long the eyes have been shut. One misread frame neither starts nor resets it."""
    REOPEN_SEC = 0.2

    def __init__(self):
        self.started = self.last_closed = None

    def update(self, now, closed):
        if closed:
            # A gap between frames long enough to hide an open eye is not proof of one long closure.
            if self.started is None or now - self.last_closed > 1.0:
                self.started = now
            self.last_closed = now
        elif self.started is not None and now - self.last_closed > self.REOPEN_SEC:
            self.reset()
        return 0.0 if self.started is None else self.last_closed - self.started

    def reset(self):
        self.started = self.last_closed = None
