"""
FleetGuard AI - Edge ADAS Driver Monitoring Worker
===================================================
Real-Time Video Capture, Facial Kinematics, EAR/MAR Drowsiness Detection,
and High-Definition HUD Streamer running on Port 5050.

Interprets:
  - Eye Aspect Ratio (EAR) -> Micro-sleeps & eyelid closure
  - Mouth Aspect Ratio (MAR) -> Yawn detection & speech discrimination
  - Attention & Cognitive Load Scoring
  - Multi-tier Staged ADAS Warnings (Stage 0 -> Stage 1 -> Stage 2 -> Stage 3)
"""

import time
import math
import threading
import os
import sys
import tempfile
from pathlib import Path
from typing import Optional, Tuple

os.environ.setdefault("MPLCONFIGDIR", tempfile.gettempdir())

import cv2
import numpy as np
from fastapi import FastAPI, Response
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn

# Import shared MediaPipe feature primitives (single source of truth)
_ML_DIR = Path(__file__).resolve().parent.parent
if str(_ML_DIR) not in sys.path:
    sys.path.insert(0, str(_ML_DIR))

from shared.feature_primitives import (
    bilateral_ear,
    mar as compute_mar,
    head_pose_euler,
    LEFT_EYE,
    RIGHT_EYE,
    MOUTH_OUTER,
)
from shared.eye_state import BlinkMeter, ClosureTimer, EyeState

# Ensure utf-8 output on Windows
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

app = FastAPI(
    title="FleetGuard AI - Edge ADAS Driver Monitoring Engine",
    description="30 FPS Real-Time Facial Kinematics & Driver Safety State Worker",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

class DrowsinessInjectRequest(BaseModel):
    duration: float = 4.0

class CameraToggleRequest(BaseModel):
    enabled: Optional[bool] = None

class AdasConfigRequest(BaseModel):
    ear_threshold: Optional[float] = None
    closure_warning_sec: Optional[float] = None

class EdgeWorkerState:
    def __init__(self):
        self.lock = threading.Lock()
        self.camera_enabled = True
        self.camera_index = 0
        self.cap: Optional[cv2.VideoCapture] = None
        self.is_synthetic = False

        # Live telemetry
        self.ear = 0.32
        self.mar = 0.12
        self.pitch = 0.0
        self.yaw = 0.0
        self.roll = 0.0
        self.face_detected = True
        self.closure_duration = 0.0
        self.yawn_start_time: Optional[float] = None
        self.current_stage = 0
        self.stage_label = "STAGE 0: ATTENTIVE"
        self.state = "ATTENTIVE"
        self.fatigue_score = 8.0
        self.attention_score = 92.0
        self.fps = 30.0
        self.drowsiness_injected = False
        self.injected_until = 0.0
        self.ear_threshold = 0.22
        self.closure_warning_sec = 1.5
        self.closed_prob: Optional[float] = None  # from the eye model; None = fall back to EAR
        self.timer = ClosureTimer()
        self.blinks = BlinkMeter()

        # Frame buffers
        self.latest_frame: Optional[np.ndarray] = None
        self.latest_jpeg: Optional[bytes] = None
        self.frame_seq: int = 0
        self.running = True

state = EdgeWorkerState()

try:
    _EYES = EyeState(_ML_DIR / "models")
    print("[EdgeWorker] Eye model loaded")
except Exception as e:
    _EYES = None
    print(f"[EdgeWorker] Eye model unavailable, using the EAR threshold: {e}")


def eyes_closed() -> bool:
    if state.closed_prob is None:
        return state.ear < state.ear_threshold
    # The EAR slider in Settings still works: raising it makes the model quicker to say "closed".
    return state.closed_prob > min(0.85, max(0.15, 0.5 - (state.ear_threshold - 0.22) * 3))


# Initialize MediaPipe FaceLandmarker (478-point facial mesh) with Haar fallback
_MODEL_PATH = _ML_DIR / "models" / "face_landmarker.task"
_LANDMARKER = None

try:
    if _MODEL_PATH.exists():
        import mediapipe as mp
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision

        _opts = vision.FaceLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(_MODEL_PATH)),
            running_mode=vision.RunningMode.IMAGE,
            num_faces=1,
            min_face_detection_confidence=0.4,
            min_face_presence_confidence=0.4,
            min_tracking_confidence=0.4,
            output_face_blendshapes=True,
        )
        _LANDMARKER = vision.FaceLandmarker.create_from_options(_opts)
        print(f"[EdgeWorker] MediaPipe 478-Point FaceLandmarker initialized from {_MODEL_PATH}")
except Exception as e:
    print(f"[EdgeWorker] MediaPipe FaceLandmarker init notice: {e}")

# Fallback OpenCV cascades if model unavailable
FACE_CASCADE = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
EYE_CASCADE = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_eye.xml')

def init_camera(index=0):
    """Initializes hardware webcam with DirectShow for fast startup on Windows."""
    try:
        if sys.platform == "win32":
            cap = cv2.VideoCapture(index, cv2.CAP_DSHOW)
        else:
            cap = cv2.VideoCapture(index)

        if cap.isOpened():
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            cap.set(cv2.CAP_PROP_FPS, 30)
            ret, test_frame = cap.read()
            if ret and test_frame is not None:
                print(f"[EdgeWorker] Hardware webcam successfully bound on index {index} (640x480 @ 30FPS)")
                state.is_synthetic = False
                return cap
        cap.release()
    except Exception as e:
        print(f"[EdgeWorker] Hardware camera probe notice: {e}")

    print("[EdgeWorker] Hardware webcam unavailable or in use. Falling back to High-Fidelity Simulation Streamer.")
    state.is_synthetic = True
    return None

def generate_synthetic_driver_frame(t: float) -> np.ndarray:
    """Generates an authentic synthetic driver face when physical camera is unavailable."""
    w, h = 640, 480
    frame = np.zeros((h, w, 3), dtype=np.uint8)

    # Gradient dashboard cabin background
    for y in range(h):
        ratio = y / h
        frame[y, :] = (int(18 + 12 * ratio), int(22 + 18 * ratio), int(35 + 25 * ratio))

    # Truck windshield horizon view
    cv2.rectangle(frame, (40, 40), (600, 320), (12, 16, 28), -1)
    cv2.line(frame, (40, 220), (600, 220), (25, 35, 55), 1)

    # Road perspective lanes
    cv2.line(frame, (320, 220), (100, 320), (45, 60, 90), 2)
    cv2.line(frame, (320, 220), (540, 320), (45, 60, 90), 2)

    # Simulated driver head
    center_x = 320 + int(math.sin(t * 0.4) * 15)
    center_y = 200 + int(math.cos(t * 0.3) * 8)

    # Determine simulated blink/drowsiness
    is_drowsy_inject = state.drowsiness_injected
    periodic_blink = (math.sin(t * 2.0) > 0.94)

    is_eyes_closed = is_drowsy_inject or periodic_blink

    # Head oval
    cv2.ellipse(frame, (center_x, center_y), (65, 85), 0, 0, 360, (190, 165, 145), -1)
    cv2.ellipse(frame, (center_x, center_y), (65, 85), 0, 0, 360, (130, 110, 95), 2)

    # Eyes
    eye_offset_x = 24
    eye_y = center_y - 12
    if is_eyes_closed:
        # Closed eyes (line slit)
        cv2.line(frame, (center_x - eye_offset_x - 12, eye_y), (center_x - eye_offset_x + 12, eye_y), (40, 30, 25), 3)
        cv2.line(frame, (center_x + eye_offset_x - 12, eye_y), (center_x + eye_offset_x + 12, eye_y), (40, 30, 25), 3)
        sim_ear = 0.14 if not is_drowsy_inject else 0.11
    else:
        # Open eyes (ellipse with pupil)
        cv2.ellipse(frame, (center_x - eye_offset_x, eye_y), (14, 7), 0, 0, 360, (245, 245, 245), -1)
        cv2.circle(frame, (center_x - eye_offset_x, eye_y), 4, (35, 50, 80), -1)

        cv2.ellipse(frame, (center_x + eye_offset_x, eye_y), (14, 7), 0, 0, 360, (245, 245, 245), -1)
        cv2.circle(frame, (center_x + eye_offset_x, eye_y), 4, (35, 50, 80), -1)
        sim_ear = 0.32 + math.sin(t * 1.5) * 0.02

    # Mouth (Yawn check)
    is_yawn = (math.sin(t * 0.25) > 0.88) and not is_drowsy_inject
    mouth_y = center_y + 40
    if is_yawn:
        cv2.ellipse(frame, (center_x, mouth_y), (16, 20), 0, 0, 360, (40, 20, 20), -1)
        sim_mar = 0.52
    else:
        cv2.ellipse(frame, (center_x, mouth_y), (18, 4), 0, 0, 360, (140, 60, 60), -1)
        sim_mar = 0.12 + abs(math.sin(t * 0.8)) * 0.04

    # Update state numbers
    state.ear = float(sim_ear)
    state.mar = float(sim_mar)
    state.face_detected = True

    return frame

def draw_futuristic_hud(frame: np.ndarray) -> np.ndarray:
    """Renders professional ADAS Driver Monitoring HUD telemetry directly onto the video."""
    h, w = frame.shape[:2]
    out = frame.copy()

    # Dark telemetry banner at the top
    overlay = out.copy()
    cv2.rectangle(overlay, (0, 0), (w, 54), (10, 15, 26), -1)
    cv2.rectangle(overlay, (0, h - 38), (w, h), (10, 15, 26), -1)
    cv2.addWeighted(overlay, 0.75, out, 0.25, 0, out)

    # Stage Status Badge
    stage = state.current_stage
    if not state.face_detected and not state.drowsiness_injected and not state.is_synthetic:
        status_color = (148, 163, 184) # Slate Gray
        status_text = "STAGE 0: NO FACE DETECTED (POSITION FACE IN CAM)"
    elif stage == 0:
        status_color = (0, 220, 130)   # Emerald Green
        status_text = "STAGE 0: ATTENTIVE"
    elif stage == 1:
        status_color = (0, 190, 255)   # Amber Orange
        status_text = "STAGE 1: ADVISORY (YAWN / LOW REST)"
    elif stage == 2:
        status_color = (40, 70, 255)   # Red Warning
        status_text = "STAGE 2: DROWSINESS WARNING"
    else:
        status_color = (0, 0, 255)     # Severe Flashing Red
        status_text = "STAGE 3: CRITICAL MICRO-SLEEP COLLAPSE"

    # Pulse red border if in critical alert
    if stage >= 2:
        pulse = int((time.time() * 6) % 2)
        if pulse == 1:
            cv2.rectangle(out, (4, 4), (w - 4, h - 4), (0, 0, 255), 4)

    # Top Header Info
    cv2.putText(out, "FLEETGUARD AI | IN-CAB ADAS DMS SENSOR", (16, 24),
                cv2.FONT_HERSHEY_DUPLEX, 0.55, (220, 235, 250), 1, cv2.LINE_AA)

    # Status Pill Box
    pill_text = f"● {status_text}"
    (tw, th), _ = cv2.getTextSize(pill_text, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
    cv2.rectangle(out, (16, 30), (28 + tw, 50), (20, 30, 45), -1)
    cv2.rectangle(out, (16, 30), (28 + tw, 50), status_color, 1)
    cv2.putText(out, pill_text, (22, 45),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5, status_color, 1, cv2.LINE_AA)

    # FPS counter on top right
    mode_str = "HARDWARE WEBCAM" if not state.is_synthetic else "ACTIVE SIMULATOR"
    cv2.putText(out, f"{mode_str} | {state.fps:.1f} FPS", (w - 230, 24),
                cv2.FONT_HERSHEY_SIMPLEX, 0.45, (140, 160, 180), 1, cv2.LINE_AA)

    # Bottom Telemetry Dashboard Bar
    col1_x = 16
    col2_x = 180
    col3_x = 340
    col4_x = 480
    y_pos = h - 14

    # EAR Meter
    ear_color = (40, 70, 255) if eyes_closed() else (0, 220, 130)
    cv2.putText(out, f"EAR: {state.ear:.3f}", (col1_x, y_pos),
                cv2.FONT_HERSHEY_DUPLEX, 0.5, ear_color, 1, cv2.LINE_AA)

    # MAR Meter
    mar_color = (0, 190, 255) if state.mar >= 0.60 else (200, 215, 230)
    cv2.putText(out, f"MAR: {state.mar:.3f}", (col2_x, y_pos),
                cv2.FONT_HERSHEY_DUPLEX, 0.5, mar_color, 1, cv2.LINE_AA)

    # Closure Duration
    close_color = (40, 70, 255) if state.closure_duration > 1.2 else (200, 215, 230)
    cv2.putText(out, f"CLOSURE: {state.closure_duration:.1f}s", (col3_x, y_pos),
                cv2.FONT_HERSHEY_DUPLEX, 0.5, close_color, 1, cv2.LINE_AA)

    # Attention %
    cv2.putText(out, f"ATTENTION: {state.attention_score:.0f}%", (col4_x, y_pos),
                cv2.FONT_HERSHEY_DUPLEX, 0.5, (0, 220, 130), 1, cv2.LINE_AA)

    return out

def video_capture_loop():
    """Background thread continuously acquiring frames, computing biometrics & updating state."""
    state.cap = init_camera(state.camera_index)
    frame_count = 0
    start_time = time.time()

    while state.running:
        loop_start = time.time()

        # Handle drowsiness injection timeout
        if state.drowsiness_injected and time.time() > state.injected_until:
            state.drowsiness_injected = False

        if not state.camera_enabled:
            # Release hardware camera if still open so webcam LED turns off
            if state.cap is not None:
                try:
                    state.cap.release()
                except Exception:
                    pass
                state.cap = None
            # Reset all drowsiness / stage state while camera is off
            state.current_stage = 0
            state.stage_label = "STAGE 0: CAMERA STANDBY"
            state.state = "STANDBY"
            state.ear = 0.30
            state.mar = 0.14
            state.blinks.skip()
            state.closure_duration = 0.0
            state.face_detected = False
            state.drowsiness_injected = False
            state.fatigue_score = 0.0
            state.attention_score = 100.0

            blank = np.zeros((480, 640, 3), dtype=np.uint8)
            cv2.putText(blank, "CAMERA SENSOR PAUSED", (180, 240),
                        cv2.FONT_HERSHEY_DUPLEX, 0.8, (120, 140, 160), 2)
            state.latest_frame = blank
            ret_b, jpeg_b = cv2.imencode('.jpg', blank, [cv2.IMWRITE_JPEG_QUALITY, 75])
            if ret_b:
                state.latest_jpeg = jpeg_b.tobytes()
                state.frame_seq += 1
            time.sleep(0.08)
            continue

        # Re-bind hardware camera when toggled back ON
        if state.cap is None and not state.is_synthetic:
            state.cap = init_camera(state.camera_index)

        frame = None
        if state.cap is not None and state.cap.isOpened() and not state.is_synthetic:
            ret, cam_frame = state.cap.read()
            if ret and cam_frame is not None:
                frame = cv2.flip(cam_frame, 1)  # Mirror view
            else:
                state.cap = None
                state.is_synthetic = True

        if frame is None:
            # Generate synthetic simulation frame
            frame = generate_synthetic_driver_frame(time.time() - start_time)

        # Real MediaPipe 478-Point FaceLandmarker tracking (with Haar fallback)
        if not state.is_synthetic:
            detected_with_mp = False
            if _LANDMARKER is not None:
                try:
                    import mediapipe as mp
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                    mp_result = _LANDMARKER.detect(mp_img)
                    if mp_result.face_landmarks:
                        detected_with_mp = True
                        state.face_detected = True
                        fh, fw = frame.shape[:2]
                        landmarks = [(lm.x * fw, lm.y * fh) for lm in mp_result.face_landmarks[0]]

                        raw_ear = bilateral_ear(landmarks)
                        raw_mar = compute_mar(landmarks, MOUTH_OUTER)
                        if _EYES is not None and mp_result.face_blendshapes:
                            shapes = {c.category_name: c.score for c in mp_result.face_blendshapes[0]}
                            blink = (shapes.get("eyeBlinkLeft", 0.0) + shapes.get("eyeBlinkRight", 0.0)) / 2
                            state.closed_prob = _EYES.closed(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY), landmarks, raw_ear, blink)
                        else:
                            state.closed_prob = None
                        pitch, yaw, roll = head_pose_euler(landmarks, fw, fh)

                        # Responsive EMA so intentional eye closure crosses 0.22 immediately
                        state.ear = float(state.ear * 0.35 + raw_ear * 0.65)
                        state.mar = float(state.mar * 0.45 + raw_mar * 0.55)
                        state.pitch = float(pitch)
                        state.yaw = float(yaw)
                        state.roll = float(roll)

                        # Draw face bounding box from landmarks
                        xs = [int(p[0]) for p in landmarks]
                        ys = [int(p[1]) for p in landmarks]
                        x1, y1 = max(0, min(xs) - 10), max(0, min(ys) - 10)
                        x2, y2 = min(fw, max(xs) + 10), min(fh, max(ys) + 10)
                        box_color = (40, 70, 255) if eyes_closed() else (0, 220, 130)
                        cv2.rectangle(frame, (x1, y1), (x2, y2), box_color, 1)

                        # Corner accents
                        cl = 16
                        cv2.line(frame, (x1, y1), (x1 + cl, y1), box_color, 3)
                        cv2.line(frame, (x1, y1), (x1, y1 + cl), box_color, 3)
                        cv2.line(frame, (x2, y1), (x2 - cl, y1), box_color, 3)
                        cv2.line(frame, (x2, y1), (x2, y1 + cl), box_color, 3)

                        # Draw 6-point eye contours & mouth landmarks
                        eye_dot_color = (0, 60, 255) if eyes_closed() else (0, 255, 180)
                        for idx in LEFT_EYE + RIGHT_EYE:
                            px, py = int(landmarks[idx][0]), int(landmarks[idx][1])
                            cv2.circle(frame, (px, py), 2, eye_dot_color, -1)
                        for idx in MOUTH_OUTER:
                            px, py = int(landmarks[idx][0]), int(landmarks[idx][1])
                            cv2.circle(frame, (px, py), 2, (0, 190, 255), -1)
                except Exception:
                    detected_with_mp = False

            if not detected_with_mp:
                state.closed_prob = None
                if _LANDMARKER is not None:
                    # FaceLandmarker found no face in frame -> standby
                    state.face_detected = False
                    if not state.drowsiness_injected:
                        state.ear = 0.30
                        state.mar = 0.14
                        state.closure_duration = 0.0
                else:
                    # Cascade fallback only when FaceLandmarker model is absent
                    gray_full = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                    gray_small = cv2.resize(gray_full, (320, 240))
                    faces_small = FACE_CASCADE.detectMultiScale(gray_small, scaleFactor=1.15, minNeighbors=5, minSize=(50, 50))
                    if len(faces_small) > 0:
                        (sx, sy, sw, sh) = faces_small[0]
                        x, y, w, h = sx * 2, sy * 2, sw * 2, sh * 2
                        state.face_detected = True
                        cv2.rectangle(frame, (x, y), (x + w, y + h), (0, 220, 130), 2)
                        eye_y_start = y + int(h * 0.15)
                        eye_y_end = y + int(h * 0.55)
                        roi_eyes_gray = gray_full[eye_y_start : eye_y_end, x : x + w]
                        eyes = EYE_CASCADE.detectMultiScale(roi_eyes_gray, scaleFactor=1.12, minNeighbors=5, minSize=(20, 20))
                        target_ear = 0.32 if len(eyes) >= 2 else (0.25 if len(eyes) == 1 else 0.14)
                        state.ear = float(state.ear * 0.55 + target_ear * 0.45)
                    else:
                        state.face_detected = False
                        if not state.drowsiness_injected:
                            state.ear = 0.30
                            state.mar = 0.14
                            state.closure_duration = 0.0

        # Injected override
        if state.is_synthetic:
            state.closed_prob = None
        if state.drowsiness_injected:
            state.closed_prob = None
            state.ear = 0.11
            state.mar = 0.16

        # Evaluate Eyelid Closure Timing & ADAS Safety Stages
        now = time.time()
        if state.face_detected or state.is_synthetic or state.drowsiness_injected:
            state.closure_duration = state.timer.update(now, eyes_closed())
        else:
            state.timer.reset()
            state.closure_duration = 0.0

        if state.closed_prob is not None and state.face_detected:
            state.blinks.update(now, eyes_closed())
        else:
            state.blinks.skip()

        # Stage classification
        if state.drowsiness_injected:
            state.current_stage = 3
            state.stage_label = "STAGE 3: CRITICAL MICRO-SLEEP (INJECTED)"
            state.state = "CRITICAL_DROWSINESS"
            state.fatigue_score = 95.0
            state.attention_score = 5.0
        elif state.closure_duration >= (state.closure_warning_sec + 1.0):
            state.current_stage = 3
            state.stage_label = "STAGE 3: CRITICAL MICRO-SLEEP COLLAPSE"
            state.state = "MICRO_SLEEP"
            state.fatigue_score = 92.0
            state.attention_score = 8.0
        elif state.closure_duration >= state.closure_warning_sec:
            state.current_stage = 2
            state.stage_label = "STAGE 2: DROWSINESS WARNING"
            state.state = "DROWSY"
            state.fatigue_score = 75.0
            state.attention_score = 25.0
        elif state.mar >= 0.60:
            state.current_stage = 1
            state.stage_label = "STAGE 1: ADVISORY (YAWN DETECTED)"
            state.state = "YAWNING"
            state.fatigue_score = 45.0
            state.attention_score = 55.0
        else:
            state.current_stage = 0
            state.stage_label = "STAGE 0: ATTENTIVE"
            state.state = "ATTENTIVE"
            state.fatigue_score = 8.0
            state.attention_score = 92.0

        # Draw HUD overlays and encode JPEG once per frame
        hud_frame = draw_futuristic_hud(frame)
        state.latest_frame = hud_frame
        ret_jpg, encoded_jpg = cv2.imencode('.jpg', hud_frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
        if ret_jpg:
            state.latest_jpeg = encoded_jpg.tobytes()
            state.frame_seq += 1

        # FPS calculation
        frame_count += 1
        elapsed = time.time() - loop_start
        if elapsed < 0.033:
            time.sleep(0.033 - elapsed)
        state.fps = 1.0 / max(0.001, time.time() - loop_start)

# ---------------------------------------------------------------------------
# HTTP & MJPEG Streaming Endpoints
# ---------------------------------------------------------------------------

@app.get("/status")
def get_adas_status():
    """Returns comprehensive JSON driver biometric state for frontend & backend polling."""
    return {
        "camera_active": state.camera_enabled,
        "camera_enabled": state.camera_enabled,
        "camera_available": True,
        "edge_worker_status": "online",
        "camera_index": state.camera_index,
        "current_stage": state.current_stage,
        "stage_label": state.stage_label,
        "state": state.state,
        "ear": round(state.ear, 3),
        "eyes_closed_probability": None if state.closed_prob is None else round(state.closed_prob, 3),
        "blinks": {"total": state.blinks.total, "recent": list(state.blinks.recent)},
        "mar": round(state.mar, 3),
        "pitch": round(state.pitch, 1),
        "yaw": round(state.yaw, 1),
        "roll": round(state.roll, 1),
        "fps": round(state.fps, 1),
        "fatigue_score": round(state.fatigue_score, 1),
        "attention_score": round(state.attention_score, 1),
        "closure_duration": round(state.closure_duration, 2),
        "drowsiness_injected": state.drowsiness_injected,
        "force_sleep_demo": state.drowsiness_injected,
        "face_detected": state.face_detected,
        "metrics": {
            "faceDetected": state.face_detected,
            "ear": round(state.ear, 3),
            "earThreshold": state.ear_threshold,
            "closureWarningSec": state.closure_warning_sec,
            "fatigueScore": round(state.fatigue_score, 1),
            "attentionScore": round(state.attention_score, 1),
            "closureDuration": round(state.closure_duration, 2),
            "state": state.state,
            "adasStage": state.current_stage
        }
    }

@app.post("/config")
def update_config(body: AdasConfigRequest):
    if body.ear_threshold is not None:
        state.ear_threshold = max(0.10, min(0.35, float(body.ear_threshold)))
    if body.closure_warning_sec is not None:
        state.closure_warning_sec = max(0.4, min(5.0, float(body.closure_warning_sec)))
    return {
        "status": "ok",
        "ear_threshold": state.ear_threshold,
        "closure_warning_sec": state.closure_warning_sec
    }

@app.post("/toggle_camera")
@app.post("/camera/toggle")
def toggle_camera(body: CameraToggleRequest = CameraToggleRequest()):
    if body.enabled is not None:
        state.camera_enabled = body.enabled
    else:
        state.camera_enabled = not state.camera_enabled

    if not state.camera_enabled:
        state.current_stage = 0
        state.stage_label = "STAGE 0: CAMERA STANDBY"
        state.state = "STANDBY"
        state.closure_duration = 0.0
        state.drowsiness_injected = False
        state.face_detected = False
        state.fatigue_score = 0.0
        state.attention_score = 100.0
    else:
        state.is_synthetic = False

    return {
        "status": "ok",
        "camera_enabled": state.camera_enabled,
        "camera_active": state.camera_enabled
    }

@app.post("/inject_drowsiness")
@app.post("/drowsiness/inject")
@app.post("/trigger_drowsiness")
def inject_drowsiness(body: DrowsinessInjectRequest = DrowsinessInjectRequest()):
    duration = float(body.duration)
    state.drowsiness_injected = True
    state.injected_until = time.time() + duration
    return {
        "status": "ok",
        "injected": True,
        "duration": duration,
        "mode": "live_worker"
    }

@app.post("/reset_drowsiness")
def reset_drowsiness():
    state.drowsiness_injected = False
    state.injected_until = 0.0
    state.closure_duration = 0.0
    return {"status": "ok", "injected": False}

def mjpeg_frame_generator():
    """Streams pre-encoded JPEG frames whenever a new frame is ready (zero redundant encoding)."""
    last_seq = -1
    while state.running:
        if state.latest_jpeg is not None and state.frame_seq != last_seq:
            last_seq = state.frame_seq
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' + state.latest_jpeg + b'\r\n')
        time.sleep(0.02)

@app.get("/video_feed")
@app.get("/stream")
def video_feed():
    """MJPEG stream endpoint consumed by AdasCameraFeed.tsx."""
    return StreamingResponse(
        mjpeg_frame_generator(),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )

if __name__ == "__main__":
    # Start background capture thread
    thread = threading.Thread(target=video_capture_loop, daemon=True)
    thread.start()

    print("======================================================")
    print(" 👁️  FleetGuard AI - Edge ADAS DMS Worker Running")
    print(" 🚀 Port:        5050")
    print(" 🌐 Status:      http://localhost:5050/status")
    print(" 📹 Live Stream: http://localhost:5050/video_feed")
    print("======================================================")
    uvicorn.run(app, host="0.0.0.0", port=5050, log_level="warning")
