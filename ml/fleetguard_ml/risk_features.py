"""The driver-risk inputs, shared by training and serving so the two can never drift apart."""
FEATURES = ["speed", "ear", "mar", "steer_rate", "lat_accel", "session_hours", "engine_temp", "hour_of_day", "cumulative_strain"]
DEFAULTS = {"speed": 70.0, "ear": 0.30, "mar": 0.15, "steer_rate": 2.0, "lat_accel": 0.04, "session_hours": 2.5, "engine_temp": 90.0, "hour_of_day": 14, "cumulative_strain": 0}
LABELS = {
    "speed": "Highway cruising speed", "ear": "Driver fatigue (eye openness)", "mar": "Yawning (mouth openness)",
    "steer_rate": "Steering manoeuvre", "lat_accel": "Cornering manoeuvre", "session_hours": "Shift duration",
    "engine_temp": "Engine temperature", "hour_of_day": "Night-time factor", "cumulative_strain": "Earlier fatigue events",
}
# Direction the risk may move as each input rises. engine_temp is a negative control: the simulator gives it no effect.
MONOTONE = {"speed": 1, "ear": -1, "mar": 1, "steer_rate": 1, "lat_accel": 1, "session_hours": 1, "engine_temp": 0, "hour_of_day": 0, "cumulative_strain": 1}


def formula(speed, ear, mar, steer_rate, lat_accel, session_hours, hour_of_day, cumulative_strain) -> float:
    """The hand-set risk formula. It generates the simulated labels and is the fallback when no model file is present."""
    clip = lambda v: min(1.0, max(0.0, v))  # noqa: E731
    fatigue, yawn, spd = clip((0.26 - ear) / 0.14), clip((mar - 0.35) / 0.30), clip(speed / 120.0)
    manoeuvre = min(1.0, (abs(steer_rate) / 35.0) * 0.6 + (abs(lat_accel) / 0.45) * 0.4)
    night = 1.0 if (hour_of_day >= 23 or hour_of_day <= 5) else 0.0
    total = (0.48 * fatigue + 0.14 * yawn + 0.10 * spd + 0.14 * manoeuvre + 0.09 * clip(session_hours / 10.0)
             + 0.04 * night + 0.03 * min(1.0, cumulative_strain * 0.15) + 0.14 * fatigue * spd)
    return float(total)
