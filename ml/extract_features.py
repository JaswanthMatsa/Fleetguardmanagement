"""
ml/extract_features.py
=======================
Offline feature extractor for PASS 4 real-data calibration.

RULES
-----
• Imports shared feature primitives from ml/shared/feature_primitives.py
  — zero duplicate logic.
• NEVER stores video frames.
• Outputs per-video CSV: timestampMs, ear, mar, pitch, yaw, faceValid,
  quality, blinkDurationMs, plus dataset-specific label columns.

SUPPORTED DATASET ADAPTERS
---------------------------
  --dataset yawdd        YawDD (avi files, label from filename)
  --dataset rldd         UTA-RLDD (single fold or N-subject downsample)
  --dataset dmd          DMD  (microsleep / yawn JSON label sidecar)
  --dataset fixture      User-recorded metrics-only CSV fixture (passthrough)

USAGE
-----
  python ml/extract_features.py \
      --dataset yawdd \
      --data_root /data/YawDD \
      --out_dir   /data/features/yawdd \
      [--subjects 10]          # downsample for rldd/dmd
      [--fold 0]               # rldd fold index

The script is intentionally CPU-only friendly (OpenCV + MediaPipe CPU).
"""

from __future__ import annotations

import argparse
import csv
import json
import logging
import os
import sys
import time
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

import cv2
import numpy as np

# ---------------------------------------------------------------------------
# Shared primitive import (single source of truth)
# ---------------------------------------------------------------------------
_ML_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(_ML_ROOT))

from shared.feature_primitives import (
    bilateral_ear,
    face_quality_score,
    head_pose_euler,
    mar,
    LEFT_EYE,
    RIGHT_EYE,
    MOUTH_OUTER,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
log = logging.getLogger("extract_features")

# ---------------------------------------------------------------------------
# MediaPipe initialisation (shared with edge ADAS)
# ---------------------------------------------------------------------------
_LANDMARK_MODEL_PATH = str(_ML_ROOT.parent / "temp_adas_inspection" / "face_landmarker.task")

def _init_mediapipe():
    """Mirrors VisionWorker._init_mediapipe in adas_engine.py exactly."""
    try:
        import mediapipe as mp
        if (
            hasattr(mp, "tasks")
            and hasattr(mp.tasks, "vision")
            and os.path.exists(_LANDMARK_MODEL_PATH)
        ):
            from mediapipe.tasks import python as mp_python
            from mediapipe.tasks.python import vision

            opts = vision.FaceLandmarkerOptions(
                base_options=mp_python.BaseOptions(model_asset_path=_LANDMARK_MODEL_PATH),
                running_mode=vision.RunningMode.IMAGE,
                num_faces=1,
                min_face_detection_confidence=0.5,
                min_face_presence_confidence=0.5,
                min_tracking_confidence=0.5,
                output_face_blendshapes=False,
            )
            det = vision.FaceLandmarker.create_from_options(opts)
            log.info("MediaPipe FaceLandmarker Tasks API initialised.")
            return "TASKS", det
        elif hasattr(mp, "solutions") and hasattr(mp.solutions, "face_mesh"):
            mesh = mp.solutions.face_mesh.FaceMesh(
                # Match the edge worker's streaming FaceMesh configuration.
                static_image_mode=False,
                max_num_faces=1,
                refine_landmarks=True,
                min_detection_confidence=0.5,
                min_tracking_confidence=0.5,
            )
            log.info("MediaPipe FaceMesh Solutions API initialised.")
            return "SOLUTIONS", mesh
    except Exception as e:
        log.warning(f"MediaPipe init failed ({e}); EAR/MAR will be 0.0 for all frames.")
    return "NONE", None


def _detect_landmarks(frame: np.ndarray, api_type: str, model) -> Optional[List[Tuple[float, float]]]:
    """Returns 468 (x,y) pixel landmark list or None. Never stores frame."""
    h, w = frame.shape[:2]
    try:
        if api_type == "TASKS" and model is not None:
            import mediapipe as mp
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            result = model.detect(mp_img)
            if result.face_landmarks:
                face = result.face_landmarks[0]
                return [(lm.x * w, lm.y * h) for lm in face]
        elif api_type == "SOLUTIONS" and model is not None:
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            results = model.process(rgb)
            if results.multi_face_landmarks:
                face = results.multi_face_landmarks[0]
                return [(lm.x * w, lm.y * h) for lm in face.landmark]
    except Exception as e:
        log.debug(f"Landmark detection error: {e}")
    return None


# ---------------------------------------------------------------------------
# Blink tracker (stateful, per-video)
# ---------------------------------------------------------------------------
class _BlinkTracker:
    def __init__(self, ear_threshold: float = 0.22):
        self.threshold = ear_threshold
        self._closed_since: Optional[float] = None
        self._last_closed = False

    def update(self, ear_val: float, ts_ms: float) -> float:
        """
        Returns blink duration in ms when a blink *completes* (eyes re-open),
        else 0.0.  Also returns current closure duration if eyes still closed.
        """
        closed = ear_val < self.threshold
        blink_ms = 0.0
        if closed and not self._last_closed:
            self._closed_since = ts_ms
        elif not closed and self._last_closed and self._closed_since is not None:
            duration_ms = ts_ms - self._closed_since
            if 50 <= duration_ms <= 650:   # plausible blink window
                blink_ms = duration_ms
            self._closed_since = None
        self._last_closed = closed
        return blink_ms


# ---------------------------------------------------------------------------
# CSV column schema
# ---------------------------------------------------------------------------
_BASE_COLS = [
    "timestampMs",
    "ear",
    "mar",
    "pitch",
    "yaw",
    "faceValid",
    "quality",
    "blinkDurationMs",
]

# Dataset-specific label columns appended per adapter
_LABEL_COLS: Dict[str, List[str]] = {
    "yawdd":   ["label_yawn", "label_talking", "label_subject_id", "label_gender"],
    "rldd":    ["label_drowsy", "label_low_vigilance", "label_subject_id", "label_fold"],
    "dmd":     ["label_microsleep", "label_yawn", "label_timing_valid", "label_subject_id", "label_scenario"],
    "fixture": ["label_custom"],
}


def _dmd_interval_ms(event: Dict, edge: str) -> float:
    """Read explicit millisecond keys, otherwise interpret generic start/end as seconds."""
    for key in (f"{edge}Ms", f"{edge}_ms"):
        if key in event:
            return float(event[key])
    return float(event.get(edge, 0.0)) * 1000.0


# ---------------------------------------------------------------------------
# Dataset adapters — yield (video_path, label_dict) tuples
# ---------------------------------------------------------------------------

def _yawdd_adapter(root: Path, subjects: Optional[int]) -> Iterator[Tuple[Path, Dict]]:
    """
    YawDD structure: <root>/<subject>/<Normal|Yawning|Talking>/<file>.avi
    Label inferred from parent folder name.
    """
    count = 0
    for subj_dir in sorted(root.iterdir()):
        if not subj_dir.is_dir():
            continue
        gender = "M" if subj_dir.name.startswith("M") else "F"
        for cat_dir in sorted(subj_dir.iterdir()):
            if not cat_dir.is_dir():
                continue
            cat = cat_dir.name.lower()
            label_yawn = 1 if "yawn" in cat else 0
            label_talking = 1 if "talk" in cat else 0
            for vid in sorted(cat_dir.glob("*.avi")):
                labels = {
                    "label_yawn": label_yawn,
                    "label_talking": label_talking,
                    "label_subject_id": subj_dir.name,
                    "label_gender": gender,
                }
                yield vid, labels
                count += 1
                if subjects and count >= subjects:
                    return


def _rldd_adapter(root: Path, fold: int, subjects: Optional[int]) -> Iterator[Tuple[Path, Dict]]:
    """Recursive UTA-RLDD adapter with deterministic subject-disjoint folds.

    Accepts the common subject/class/video and class/video layouts. When no
    subject-fold manifest is supplied, subject IDs are sorted and assigned
    round-robin to five deterministic folds; the exact mapping is emitted in
    the labels and must be reported with results.
    """
    videos = sorted(p for p in root.rglob("*") if p.suffix.lower() in {".avi", ".mp4", ".mov", ".mkv"})
    class_names = {"alert", "alertness", "low vigilance", "low_vigilance", "low-vigilance", "drowsy"}
    records = []
    for vid in videos:
        rel_parts = list(vid.relative_to(root).parts[:-1])
        lower_parts = [part.lower().replace("-", " ") for part in rel_parts]
        category = next((p for p in reversed(lower_parts) if p in class_names), "")
        if not category:
            name = vid.stem.lower().replace("-", " ")
            category = next((c for c in ("low vigilance", "drowsy", "alertness", "alert") if c in name), "")
        if not category:
            continue
        class_idx = next((i for i in range(len(lower_parts) - 1, -1, -1) if lower_parts[i] in class_names), -1)
        subject = rel_parts[class_idx - 1] if class_idx > 0 else ""
        if not subject:
            import re
            match = re.search(r"(?:subject|participant|subj|p)[_ -]?(\d+)", vid.stem, re.I)
            subject = f"subject_{match.group(1)}" if match else vid.stem.split("_")[0]
        records.append((vid, category, subject))
    all_subjects = sorted({r[2] for r in records})
    if not all_subjects:
        log.warning("No labeled UTA-RLDD videos found under %s", root)
        return
    fold_map = {sid: i % 5 for i, sid in enumerate(all_subjects)}
    selected = [sid for sid in all_subjects if fold_map[sid] == fold]
    if subjects:
        selected = selected[:subjects]
    selected_set = set(selected)
    for vid, category, sid in records:
        if sid not in selected_set:
            continue
        normalized = category.replace("_", " ").replace("-", " ")
        low = "low vigilance" in normalized
        positive = "drowsy" in normalized
        labels = {
            "label_drowsy": int(positive),
            "label_low_vigilance": int(low),
            "label_subject_id": sid,
            "label_fold": fold,
        }
        yield vid, labels


def _dmd_adapter(root: Path, subjects: Optional[int]) -> Iterator[Tuple[Path, Dict]]:
    """
    DMD structure: <root>/<subject>/<scenario>/<video>.mp4 + <video>.json labels.
    JSON label sidecar expected at same path with .json extension.
    """
    count = 0
    for subj_dir in sorted(root.iterdir()):
        if not subj_dir.is_dir():
            continue
        for scenario_dir in sorted(subj_dir.iterdir()):
            if not scenario_dir.is_dir():
                continue
            for vid in sorted([*scenario_dir.glob("*.mp4"), *scenario_dir.glob("*.avi")]):
                label_json = vid.with_suffix(".json")
                if not label_json.exists():
                    log.warning("Skipping DMD video without an annotation sidecar: %s", vid)
                    continue
                label_microsleep = 0
                label_yawn = 0
                events = {"microsleep": [], "yawn": []}
                try:
                    with open(label_json, encoding="utf-8") as f:
                        meta = json.load(f)
                    for key in events:
                        raw_events = meta.get(key, meta.get(f"{key}_events", []))
                        if isinstance(raw_events, bool) or isinstance(raw_events, (int, float)):
                            if key == "microsleep":
                                label_microsleep = int(raw_events)
                            else:
                                label_yawn = int(raw_events)
                        elif isinstance(raw_events, dict):
                            events[key] = [(_dmd_interval_ms(raw_events, "start"), _dmd_interval_ms(raw_events, "end"))]
                        elif isinstance(raw_events, list):
                            events[key] = [
                                (_dmd_interval_ms(e, "start"), _dmd_interval_ms(e, "end"))
                                for e in raw_events if isinstance(e, dict)
                            ]
                except Exception:
                    log.exception("Invalid DMD sidecar: %s", label_json)
                    continue
                if not any(k in meta for k in ("microsleep", "microsleep_events", "yawn", "yawn_events")):
                    log.warning("Skipping DMD video with no supported labels: %s", vid)
                    continue
                labels = {
                    "label_microsleep": label_microsleep,
                    "label_yawn": label_yawn,
                    "label_timing_valid": int(bool(events["microsleep"])),
                    "label_subject_id": subj_dir.name,
                    "label_scenario": scenario_dir.name,
                    "_events": events,
                }
                yield vid, labels
                count += 1
                if subjects and count >= subjects:
                    return


def _fixture_adapter(root: Path, subjects: Optional[int]) -> Iterator[Tuple[Path, Dict]]:
    """
    User-recorded fixture: CSV files only (no video).
    Already contains feature columns; just label_custom added.
    """
    count = 0
    for csv_file in sorted(root.glob("*.csv")):
        yield csv_file, {"label_custom": csv_file.stem}
        count += 1
        if subjects and count >= subjects:
            return


# ---------------------------------------------------------------------------
# Core frame→row extractor
# ---------------------------------------------------------------------------

def extract_video(
    video_path: Path,
    labels: Dict,
    api_type: str,
    model,
    sample_every_n: int = 1,
    max_frames: int = 0,
) -> List[Dict]:
    """
    Read `video_path` frame by frame, run shared feature primitives,
    return list of row dicts. NEVER stores frames.

    sample_every_n: take 1 frame every N (reduces disk I/O for long videos).
    max_frames:     cap total rows (0 = unlimited).
    """
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        log.warning(f"Cannot open: {video_path}")
        return []

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    frame_ms = 1000.0 / fps
    tracker = _BlinkTracker()
    rows: List[Dict] = []
    frame_idx = 0
    row_count = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break
        frame_idx += 1
        if frame_idx % sample_every_n != 0:
            continue

        ts_ms = (frame_idx - 1) * frame_ms
        h, w = frame.shape[:2]

        landmarks = _detect_landmarks(frame, api_type, model)
        # Immediately discard frame reference — only process scalars
        frame = None   # allow GC; never stored

        face_valid = landmarks is not None
        ear_val = bilateral_ear(landmarks) if face_valid else 0.0
        mar_val = mar(landmarks) if face_valid else 0.0
        pitch, yaw, _ = head_pose_euler(landmarks, w, h) if face_valid else (0.0, 0.0, 0.0)
        quality = face_quality_score(landmarks, w, h) if face_valid else 0.0
        blink_ms = tracker.update(ear_val, ts_ms)

        row = {
            "timestampMs":    round(ts_ms, 1),
            "ear":            round(ear_val, 5),
            "mar":            round(mar_val, 5),
            "pitch":          round(pitch, 3),
            "yaw":            round(yaw, 3),
            "faceValid":      int(face_valid),
            "quality":        round(quality, 4),
            "blinkDurationMs": round(blink_ms, 1),
        }
        row_labels = {k: v for k, v in labels.items() if not k.startswith("_")}
        for kind, intervals in labels.get("_events", {}).items():
            if intervals:
                row_labels[f"label_{kind}"] = int(any(start <= ts_ms <= end for start, end in intervals))
        row.update(row_labels)
        rows.append(row)
        row_count += 1
        if max_frames and row_count >= max_frames:
            break

    cap.release()
    return rows


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    p = argparse.ArgumentParser(description="FleetGuard PASS 4 Feature Extractor")
    p.add_argument("--dataset", choices=["yawdd", "rldd", "dmd", "fixture"], required=True)
    p.add_argument("--data_root", required=True, help="Root directory of the dataset")
    p.add_argument("--out_dir",  required=True, help="Output directory for per-video CSVs")
    p.add_argument("--subjects", type=int, default=None, help="Max subjects/videos to process")
    p.add_argument("--fold",     type=int, default=0,    help="RLDD fold index (0-based)")
    p.add_argument("--sample_every_n", type=int, default=1, help="Frame stride (1=all frames)")
    p.add_argument("--max_frames",     type=int, default=0, help="Max rows per video (0=all)")
    args = p.parse_args()

    root = Path(args.data_root)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    dataset = args.dataset
    api_type, model = ("NONE", None) if dataset == "fixture" else _init_mediapipe()
    if dataset != "fixture" and api_type == "NONE":
        raise RuntimeError("MediaPipe FaceLandmarker is unavailable; refusing to emit fabricated zero-valued features.")
    if dataset == "yawdd":
        adapter = _yawdd_adapter(root, args.subjects)
        label_cols = _LABEL_COLS["yawdd"]
    elif dataset == "rldd":
        adapter = _rldd_adapter(root, args.fold, args.subjects)
        label_cols = _LABEL_COLS["rldd"]
    elif dataset == "dmd":
        adapter = _dmd_adapter(root, args.subjects)
        label_cols = _LABEL_COLS["dmd"]
    else:  # fixture
        adapter = _fixture_adapter(root, args.subjects)
        label_cols = _LABEL_COLS["fixture"]

    all_cols = _BASE_COLS + label_cols
    total_videos = 0
    total_rows = 0

    for vid_path, labels in adapter:
        total_videos += 1
        t0 = time.perf_counter()

        if dataset == "fixture" and vid_path.suffix == ".csv":
            # Passthrough: re-label existing CSV
            import csv as csv_mod
            with open(vid_path, newline="") as f:
                reader = csv_mod.DictReader(f)
                rows = [dict(r, **labels) for r in reader]
        else:
            rows = extract_video(
                vid_path, labels, api_type, model,
                sample_every_n=args.sample_every_n,
                max_frames=args.max_frames,
            )

        elapsed = time.perf_counter() - t0
        # Avoid collisions when different subjects/scenarios reuse a video basename.
        relative = vid_path.relative_to(root) if root in vid_path.parents else Path(vid_path.name)
        safe_stem = "__".join(relative.with_suffix("").parts).replace(" ", "_")
        out_csv = out_dir / (safe_stem + ".csv")

        if rows:
            with open(out_csv, "w", newline="") as f:
                writer = csv.DictWriter(f, fieldnames=all_cols, extrasaction="ignore")
                writer.writeheader()
                writer.writerows(rows)
            total_rows += len(rows)
            log.info(f"[{dataset}] {vid_path.name}: {len(rows)} rows → {out_csv.name} ({elapsed:.1f}s)")
        else:
            log.warning(f"[{dataset}] {vid_path.name}: 0 rows extracted.")

    log.info(f"Done. {total_videos} videos, {total_rows} total rows → {out_dir}")
    if model is not None and hasattr(model, "close"):
        model.close()


if __name__ == "__main__":
    main()
