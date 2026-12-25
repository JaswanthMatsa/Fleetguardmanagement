"""
ml/shared/feature_primitives.py
================================
Shared landmark → EAR / MAR / pose extraction primitives.

**Single source of truth** — imported by both:
  • temp_adas_inspection/adas_engine.py  (edge ADAS server)
  • ml/extract_features.py               (offline feature extractor / calibration)

Rule: NO frame data ever stored; only numeric features are returned.

Landmark index sets match MediaPipe 468-point Face Mesh (or FaceLandmarker Tasks).
"""

from __future__ import annotations

import math
from typing import List, Optional, Tuple, Sequence

import numpy as np

# ---------------------------------------------------------------------------
# Landmark index constants (identical to temp_adas_inspection/config.py and
# temp_adas_inspection/adas_engine.py)
# ---------------------------------------------------------------------------
LEFT_EYE   = [362, 385, 387, 263, 373, 380]   # 6-point EAR
RIGHT_EYE  = [33,  160, 158, 133, 153, 144]   # 6-point EAR
MOUTH_OUTER = [61, 291, 0, 17]                 # left, right, top, bottom  (MAR)
HEAD_TILT_POINTS = [33, 263]                   # ear-to-ear roll axis

# 3-D model points for solvePnP head-pose (canonical face, metres scaled)
_MODEL_3D = np.array([
    [0.0,     0.0,     0.0   ],   # Nose tip        (1)
    [0.0,    -330.0,  -65.0  ],   # Chin            (152)
    [-225.0,  170.0, -135.0  ],   # Left eye corner (263)
    [225.0,   170.0, -135.0  ],   # Right eye corner (33)
    [-150.0, -150.0, -125.0  ],   # Left mouth corner (291)
    [150.0,  -150.0, -125.0  ],   # Right mouth corner (61)
], dtype=np.float64)

_POSE_LANDMARK_IDX = [1, 152, 263, 33, 291, 61]   # indices into the 468-point set


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

Landmarks2D = List[Tuple[float, float]]


def ear(landmarks: Landmarks2D, eye_indices: Sequence[int]) -> float:
    """
    Eye Aspect Ratio for a 6-point eye landmark set.

    EAR = ( ||p2-p6|| + ||p3-p5|| ) / (2 * ||p1-p4||)

    Returns 0.0 on degenerate input (never raises).
    """
    try:
        pts = [np.array(landmarks[i]) for i in eye_indices]
        v1 = np.linalg.norm(pts[1] - pts[5])
        v2 = np.linalg.norm(pts[2] - pts[4])
        h  = np.linalg.norm(pts[0] - pts[3])
        return float((v1 + v2) / (2.0 * h)) if h > 1e-6 else 0.0
    except Exception:
        return 0.0


def bilateral_ear(landmarks: Landmarks2D) -> float:
    """Average of left and right EAR; falls back to whichever is non-zero."""
    l = ear(landmarks, LEFT_EYE)
    r = ear(landmarks, RIGHT_EYE)
    if l > 0 and r > 0:
        return (l + r) / 2.0
    return l or r or 0.0


def mar(landmarks: Landmarks2D, mouth_indices: Sequence[int] = MOUTH_OUTER) -> float:
    """
    Mouth Aspect Ratio:  vertical_opening / horizontal_width.

    Uses indices: [left_corner, right_corner, top_lip, bottom_lip].
    Returns 0.0 on degenerate input.
    """
    try:
        left   = np.array(landmarks[mouth_indices[0]])
        right  = np.array(landmarks[mouth_indices[1]])
        top    = np.array(landmarks[mouth_indices[2]])
        bottom = np.array(landmarks[mouth_indices[3]])
        vertical   = np.linalg.norm(top - bottom)
        horizontal = np.linalg.norm(left - right)
        return float(vertical / horizontal) if horizontal > 1e-6 else 0.0
    except Exception:
        return 0.0


def head_pose_euler(
    landmarks: Landmarks2D,
    image_w: int,
    image_h: int,
) -> Tuple[float, float, float]:
    """
    Estimate pitch, yaw, roll (degrees) via cv2.solvePnP.

    Pitch is 0 facing the camera, positive looking up, negative with the head dropped.
    Returns (pitch, yaw, roll) = (0, 0, 0) on failure.
    """
    try:
        import cv2
        image_pts = np.array(
            [landmarks[i] for i in _POSE_LANDMARK_IDX],
            dtype=np.float64,
        )
        focal = image_w
        cam_matrix = np.array([
            [focal, 0,     image_w / 2.0],
            [0,     focal, image_h / 2.0],
            [0,     0,     1.0           ],
        ], dtype=np.float64)
        dist_coeffs = np.zeros((4, 1))
        ok, rvec, tvec = cv2.solvePnP(
            _MODEL_3D, image_pts, cam_matrix, dist_coeffs,
            flags=cv2.SOLVEPNP_ITERATIVE,
        )
        if not ok:
            return 0.0, 0.0, 0.0
        rmat, _ = cv2.Rodrigues(rvec)
        proj_matrix = np.hstack([rmat, tvec])
        _, _, _, _, _, _, euler = cv2.decomposeProjectionMatrix(proj_matrix)
        # The face model has y up and the image y down, so OpenCV reports level as 180, where the sign flips.
        pitch = 180.0 - float(euler[0, 0]) % 360.0
        yaw   = float(euler[1, 0])
        roll  = float(euler[2, 0])
        return pitch, yaw, roll
    except Exception:
        return 0.0, 0.0, 0.0


def face_quality_score(landmarks: Landmarks2D, image_w: int, image_h: int) -> float:
    """
    Heuristic quality in [0, 1].

    Combines:
      • face bounding-box area ratio
      • |yaw| penalty (profile faces are low quality for EAR)
    """
    try:
        xs = [p[0] for p in landmarks]
        ys = [p[1] for p in landmarks]
        area_ratio = ((max(xs) - min(xs)) * (max(ys) - min(ys))) / (image_w * image_h)
        _, yaw, _ = head_pose_euler(landmarks, image_w, image_h)
        yaw_penalty = max(0.0, (abs(yaw) - 15.0) / 45.0)   # linear from 15° to 60°
        quality = float(np.clip(area_ratio * 10.0 - yaw_penalty, 0.0, 1.0))
        return quality
    except Exception:
        return 0.0
