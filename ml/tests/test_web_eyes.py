"""The browser camera must judge eyes exactly as the in-cab camera does."""
import json
import shutil
import subprocess
from pathlib import Path

import cv2
import numpy as np
import pytest

from shared.eye_state import CORNERS, EyeState
from shared.feature_primitives import bilateral_ear, mar

ROOT = Path(__file__).resolve().parents[2]
NODE = shutil.which("node")
SCRIPT = """
import { readFileSync } from 'node:fs';
const [eyes, vision, folder] = process.argv.slice(1);
const m = await import(eyes);
const model = m.readModel(JSON.parse(readFileSync(vision + '/eye_state.json', 'utf8')), new Uint8Array(readFileSync(vision + '/eye_state.bin')).buffer);
const out = JSON.parse(readFileSync(folder + '/cases.json', 'utf8')).map(({ file, width, height, points, blink }) => {
  const rgb = readFileSync(folder + '/' + file), p = points.map(([x, y]) => ({ x, y })), b = m.eyesBox(p, width, height);
  const data = new Uint8ClampedArray(b.width * b.height * 4);
  for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) for (let c = 0; c < 3; c++) data[(y * b.width + x) * 4 + c] = rgb[((y + b.top) * width + x + b.left) * 3 + c];
  const gray = m.toGray({ data, width: b.width, height: b.height }, b.left, b.top);
  return { ear: m.earOf(p), mar: m.marOf(p), closed: m.closedChance(model, gray, p, m.earOf(p), blink) };
});
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(not NODE, reason="needs Node 22.18 or newer")
def test_browser_matches_python(tmp_path):
    rng = np.random.default_rng(7)
    model, cases, want = EyeState(), [], []
    for i in range(40):
        noise = cv2.GaussianBlur(rng.integers(0, 256, (480, 640, 3), np.uint8), (0, 0), float(rng.uniform(1, 9)))
        rgb = cv2.normalize(noise, None, 0, 255, cv2.NORM_MINMAX)
        points = rng.uniform((200, 150), (440, 330), (478, 2))
        angle, half = rng.uniform(-0.5, 0.5), rng.uniform(12, 32)
        for (a, b), x in zip(CORNERS, (rng.uniform(180, 280), rng.uniform(360, 460))):
            c, d = np.array([x, rng.uniform(160, 300)]), half * np.array([np.cos(angle), np.sin(angle)])
            points[a], points[b] = c - d, c + d
        points = points.round(3)
        gray, landmarks, blink = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY), [tuple(p) for p in points], float(rng.uniform())
        want.append((bilateral_ear(landmarks), mar(landmarks), model.closed(gray, landmarks, bilateral_ear(landmarks), blink)))
        (tmp_path / f"{i}.rgb").write_bytes(rgb.tobytes())
        cases.append({"file": f"{i}.rgb", "width": 640, "height": 480, "points": points.tolist(), "blink": blink})
    (tmp_path / "cases.json").write_text(json.dumps(cases))
    run = subprocess.run([NODE, "--input-type=module", "-e", SCRIPT, (ROOT / "frontend/src/vision/eyes.ts").as_uri(), str(ROOT / "frontend/public/vision"), str(tmp_path)], capture_output=True, text=True)
    if "ERR_UNKNOWN_FILE_EXTENSION" in run.stderr:
        pytest.skip("needs Node 22.18 or newer")
    assert run.returncode == 0, run.stderr
    got = np.array([[r["ear"], r["mar"], r["closed"]] for r in json.loads(run.stdout)])
    want = np.array(want)
    assert np.allclose(got[:, :2], want[:, :2], atol=1e-4)
    assert want[:, 2].std() > 0.1  # the cases cover open and closed
    assert np.abs(got[:, 2] - want[:, 2]).max() < 0.03, np.abs(got[:, 2] - want[:, 2]).round(3)


def test_web_copy_is_current():
    """Retrained the eyes? Run ml/src/export_eyes_web.py."""
    web, models = ROOT / "frontend/public/vision", ROOT / "ml/models"
    assert (web / "face_landmarker.task").read_bytes() == (models / "face_landmarker.task").read_bytes()
    assert {k: json.loads((web / "eye_state.json").read_text())[k] for k in ("weights", "bias")} == json.loads((models / "eye_state.json").read_text())
    onnx = (models / "eye_state.onnx").read_bytes()
    data = (web / "eye_state.bin").read_bytes()
    assert data[:864] in onnx and data[-260:-4] in onnx  # first and last layers, as stored in the trained file
