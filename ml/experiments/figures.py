"""
Turns the recorded results into tables and figures to publish.      python ml/experiments/figures.py

Reads only `experiments/results/*.json`, so a figure can never disagree with the numbers in the results document.
Writes `experiments/figures/*.csv` and the same plots as SVG, PNG and PDF.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

HERE = Path(__file__).parent
RESULTS, OUT = HERE / "results", HERE / "figures"
INK, GRID = "#2c2a28", "#d9d4cd"
COLOURS = ["#4d6a7d", "#c2724f", "#7d8c62", "#9a7aa0", "#b5934a", "#7f7f7f"]

plt.rcParams.update({
    "figure.dpi": 150, "savefig.dpi": 300, "font.size": 9, "axes.labelsize": 9, "axes.titlesize": 10,
    "axes.edgecolor": GRID, "axes.labelcolor": INK, "text.color": INK, "xtick.color": INK, "ytick.color": INK,
    "axes.spines.top": False, "axes.spines.right": False, "figure.facecolor": "white", "savefig.bbox": "tight",
})


def load(name):
    path = RESULTS / f"{name}.json"
    return json.loads(path.read_text()) if path.exists() else None


def write_csv(name, header, rows):
    OUT.mkdir(exist_ok=True)
    with (OUT / f"{name}.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    print(f"wrote {name}.csv ({len(rows)} rows)")


def save(fig, name):
    OUT.mkdir(exist_ok=True)
    for kind in ("svg", "png", "pdf"):
        fig.savefig(OUT / f"{name}.{kind}")
    plt.close(fig)
    print(f"wrote {name}.svg, .png and .pdf")


def forecast_figures(d):
    horizons = list(d["horizons"])
    models = [m["model"] for m in d["horizons"][horizons[0]]]
    write_csv("forecast_models", ["horizon_s", "model", "roc_auc", "roc_auc_low", "roc_auc_high", "pr_auc", "brier", "calibration_error",
                                  "false_alarms_per_hour", "missed_rate", "median_lead_s", "redundant_per_event", "fit_seconds"],
              [[h.rstrip("s"), m["model"], m["roc_auc"], (m.get("roc_auc_across_folds") or [None, None])[0], (m.get("roc_auc_across_folds") or [None, None])[1],
                m["pr_auc"], m["brier"], m["ece"], m["alarms"]["false_alarms_per_hour"], m["alarms"]["missed_rate"],
                m["alarms"]["median_lead_s"], m["alarms"]["redundant_per_event"], m["fit_seconds"]]
               for h in horizons for m in d["horizons"][h]])

    real = [m for m in models if m != "Always the base rate"]
    fig, ax = plt.subplots(figsize=(6.4, 3.2))
    width = 0.8 / len(horizons)
    for i, h in enumerate(sorted(horizons, key=lambda x: int(x.rstrip("s")))):
        rows = {m["model"]: m for m in d["horizons"][h]}
        x = [j + i * width for j in range(len(real))]
        heights = [rows[m]["roc_auc"] for m in real]
        spread = [rows[m].get("roc_auc_across_folds") for m in real]
        ax.bar(x, heights, width * 0.9, label=f"{h.rstrip('s')} s ahead", color=COLOURS[i], zorder=3)
        for xi, m in zip(x, real):
            lo, hi = (rows[m].get("roc_auc_across_folds") or [None, None])
            if lo is not None:
                ax.plot([xi, xi], [lo, hi], color=INK, lw=1, zorder=4)
    ax.set_xticks([j + width * (len(horizons) - 1) / 2 for j in range(len(real))])
    ax.set_xticklabels([m.replace(" ", "\n", 1) for m in real], fontsize=8)
    ax.set_ylim(0.5, 1.0)
    ax.axhline(0.5, color=GRID, lw=1)
    ax.set_ylabel("ROC AUC on unseen drivers")
    ax.set_title("Seeing a microsleep coming: model families and how far ahead", loc="left")
    ax.grid(axis="y", color=GRID, lw=0.6, zorder=0)
    ax.legend(frameon=False, fontsize=8, ncol=3, loc="lower right")
    fig.text(0.01, -0.04, "Bars are the mean over five driver-grouped folds; the line is the spread across those folds. Simulated drivers.", fontsize=7, color="#6b6560")
    save(fig, "forecast_models")

    fig, ax = plt.subplots(figsize=(5.2, 3.6))
    for i, h in enumerate(sorted(horizons, key=lambda x: int(x.rstrip("s")))):
        rows = [m for m in d["horizons"][h] if m["model"] != "Always the base rate"]
        ax.scatter([m["alarms"]["false_alarms_per_hour"] for m in rows], [1 - m["alarms"]["missed_rate"] for m in rows],
                   s=34, color=COLOURS[i], label=f"{h.rstrip('s')} s ahead", zorder=3)
        for m in rows:
            ax.annotate(m["model"].split()[0], (m["alarms"]["false_alarms_per_hour"], 1 - m["alarms"]["missed_rate"]),
                        fontsize=6.5, xytext=(3, 3), textcoords="offset points", color="#6b6560")
    ax.set_xlabel("False alarms an hour")
    ax.set_ylabel("Share of microsleeps warned about")
    ax.set_title("What the driver actually lives with", loc="left")
    ax.grid(color=GRID, lw=0.6, zorder=0)
    ax.legend(frameon=False, fontsize=8)
    save(fig, "forecast_operating_point")


def policy_figure(d):
    rows = d["policies"]
    write_csv("alarm_policies", ["policy", "setting", "false_alarms_per_hour", "caught_share", "median_lead_s", "redundant_per_event", "alarms", "events", "hours"],
              [[p["policy"], p["setting"], p["false_alarms_per_hour"], p["caught_share"], p["median_lead_s"], p["redundant_per_event"], p["alarms"], p["events"], p["hours"]] for p in rows])
    fig, ax = plt.subplots(figsize=(5.6, 3.4))
    for i, p in enumerate(rows):
        ci = d["uncertainty"].get(p["policy"], {})
        x, y = p["false_alarms_per_hour"], p["caught_share"]
        lo, hi = ci.get("false_alarms_per_hour_95ci", [x, x])
        ax.plot([lo, hi], [y, y], color=COLOURS[i % len(COLOURS)], lw=1.2, alpha=0.7, zorder=3)
        ylo, yhi = ci.get("caught_share_95ci", [y, y])
        ax.plot([x, x], [ylo, yhi], color=COLOURS[i % len(COLOURS)], lw=1.2, alpha=0.7, zorder=3)
        ax.scatter([x], [y], s=46, color=COLOURS[i % len(COLOURS)], label=p["policy"], zorder=4)
    ax.axvline(d["data"]["budget_false_alarms_per_hour"], color=INK, ls=":", lw=1, zorder=2)
    ax.annotate("budget", (d["data"]["budget_false_alarms_per_hour"], ax.get_ylim()[1]), fontsize=7, color="#6b6560", xytext=(3, -9), textcoords="offset points")
    ax.set_xlabel("False alarms an hour")
    ax.set_ylabel("Share of microsleeps caught")
    ax.set_title("Alarm policies on drivers they were not tuned on", loc="left")
    ax.grid(color=GRID, lw=0.6, zorder=0)
    ax.legend(frameon=False, fontsize=7.5, loc="lower right")
    fig.text(0.01, -0.05, "Lines are 95% intervals from resampling the test drivers. Simulated drivers.", fontsize=7, color="#6b6560")
    save(fig, "alarm_policies")


def robustness_figure(d):
    write_csv("forecast_ablation", ["features", "count", "roc_auc", "pr_auc", "brier", "false_alarms_per_hour", "missed_rate", "median_lead_s"],
              [[a["features"], a["count"], a["roc_auc"], a["pr_auc"], a["brier"], a["false_alarms_per_hour"], a["missed_rate"], a["median_lead_s"]] for a in d["ablation"]])
    write_csv("forecast_robustness", ["condition", "window_seen", "features_missing", "roc_auc", "pr_auc", "false_alarms_per_hour", "missed_rate"],
              [[b["condition"], b.get("window_seen"), b.get("features_missing"), b["roc_auc"], b["pr_auc"], b["false_alarms_per_hour"], b["missed_rate"]] for b in d["robustness"]])
    if d.get("sufficiency"):
        write_csv("forecast_sufficiency", ["condition", "camera_features_unusable", "window_seen", "roc_auc_every_sensor", "pr_auc_every_sensor", "roc_auc_app_sensors", "pr_auc_app_sensors", "event_rate"],
                  [[x["condition"], x["camera_features_unusable"], x["window_seen"], x["roc_auc_every_sensor"], x["pr_auc_every_sensor"], x["roc_auc_app_sensors"], x["pr_auc_app_sensors"], x["event_rate"]] for x in d["sufficiency"]])
        fig, ax = plt.subplots(figsize=(5.6, 3.2))
        names = [x["condition"].replace(" of the time", "").replace("Camera ", "") for x in d["sufficiency"]]
        at = range(len(names))
        ax.bar([i - 0.19 for i in at], [x["roc_auc_every_sensor"] for x in d["sufficiency"]], 0.36, color=COLOURS[0], label="Every sensor, lane camera included", zorder=3)
        ax.bar([i + 0.19 for i in at], [x["roc_auc_app_sensors"] for x in d["sufficiency"]], 0.36, color=COLOURS[1], label="Only the sensors the app has", zorder=3)
        ax.axhline(0.5, color=INK, ls="--", lw=1.2, zorder=4)
        ax.annotate("no better than guessing", (len(names) - 0.55, 0.512), ha="right", fontsize=7, color=INK)
        ax.set_ylim(0.4, 1.0)
        ax.set_ylabel("ROC AUC")
        ax.set_xticks(list(at))
        ax.set_xticklabels(names, fontsize=8)
        ax.set_title("What losing the camera costs", loc="left")
        ax.grid(axis="y", color=GRID, lw=0.6, zorder=0)
        ax.legend(frameon=False, fontsize=7.5, loc="lower left")
        save(fig, "forecast_sufficiency")

    fig, ax = plt.subplots(figsize=(5.8, 3.0))
    names = [b["condition"] for b in d["robustness"]]
    ax.barh(range(len(names)), [b["roc_auc"] for b in d["robustness"]], 0.6, color=COLOURS[0], zorder=3)
    ax.set_yticks(range(len(names)))
    ax.set_yticklabels(names, fontsize=7.5)
    ax.invert_yaxis()
    ax.set_xlim(0.5, 0.95)
    ax.set_xlabel("ROC AUC")
    ax.set_title("One model, trained on clean readings, meeting broken sensors", loc="left")
    ax.grid(axis="x", color=GRID, lw=0.6, zorder=0)
    save(fig, "forecast_robustness")


def behaviour_table(d):
    kinds = d["data"]["unusual_kinds"]
    write_csv("driving_behaviour", ["detector", "roc_auc", "roc_auc_low", "roc_auc_high", "pr_auc"] + [f"caught_{k.replace(' ', '_')}" for k in kinds],
              [[b["detector"], b["roc_auc"], b["roc_auc_95ci"][0], b["roc_auc_95ci"][1], b["pr_auc"]] + [b["caught_at_1pct_false_alarms"][k] for k in kinds] for b in d["detectors"]])


if __name__ == "__main__":
    for name, fn in (("fatigue_forecast", forecast_figures), ("alarm_policy", policy_figure),
                     ("forecast_robustness", robustness_figure), ("driving_behaviour", behaviour_table)):
        d = load(name)
        if d:
            fn(d)
        else:
            print(f"skipping {name}: not run yet")
