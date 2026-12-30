"""
What the running app can actually measure, and the model trained on just that.

The simulation produces sixteen channels. A truck with one camera and an engine bus has fewer: no lane camera, no
fuel meter. The served model is therefore trained on the smaller set, so that its measured quality is the quality
the app really has rather than one borrowed from sensors nobody fitted.
"""
from __future__ import annotations

import numpy as np

from .sim.features import NAMES, STATS
from .sim.sensors import CHANNELS

# Present in the app today: the camera's own readings, and what the engine bus and the simulator already send.
CAMERA_CHANNELS = ("blink_ms", "blink_rate", "perclos", "ear", "mar", "yawn_rate")
SERVED_CHANNELS = ("blink_ms", "blink_rate", "perclos", "ear", "mar", "yawn_rate", "steer_reversals", "steer_sd", "speed", "accel", "rpm", "engine_temp")


def served_columns() -> np.ndarray:
    """Positions in the full feature table that the app can fill in."""
    keep = {f"{c}_{s}" for c in SERVED_CHANNELS for s in STATS} | {"seen", "hours_driven", "hour_sin", "hour_cos"}
    return np.array([i for i, n in enumerate(NAMES) if n in keep])


def served_names() -> list[str]:
    return [NAMES[i] for i in served_columns()]
