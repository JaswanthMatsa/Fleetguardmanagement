"""
Train and test the open/closed eye model on real people.

    pip install torch onnx onnxscript
    python ml/src/train_eyes.py

MRL (infrared, person ID on every photo) trains the network; every fourth person is kept for testing.
CEW (2,400 different faces) never trains the network. Its open and closed photos come from different
sources, so a network could learn the source instead of the eyes. It is the exam, and is used only
to weigh the three signals, scored on faces left out of that weighing.

Both datasets are for research use. They are downloaded from public copies and never committed.
Cite: MRL Eye Dataset (Fusek, 2018); CEW (Song, Tan, Liu, Chen, Pattern Recognition 2014).
"""
import glob
import json
import os
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np

ML = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ML))
from shared.eye_state import CORNERS, SIZE, EyeState, eye_crop, normalise, signals  # noqa: E402
from shared.feature_primitives import bilateral_ear  # noqa: E402

DATA = Path(os.environ.get("EYE_DATA", ML / "data" / "eyes"))
SOURCES = {
    "mrl": ("https://github.com/ORION-22/DRIVER_DROWSINESS_CNN_TNESORFLOW", "149fdf84b7939556e31e54084c4492cb8edf50f0"),
    "cew": ("https://github.com/2403A52213/DrowsiGuard", "278d155f4fcfbc9b3e9dc0cc5572bc3a10ddfb62"),
}
CEW = "data/raw/extracted/facial_images/dataset_B_FacialImages"
EPOCHS = 6
OLD_THRESHOLD = 0.22


def fetch(name):
    path, (url, commit) = DATA / name, SOURCES[name]
    if not path.exists():
        path.mkdir(parents=True)
        for cmd in (["init", "-q"], ["fetch", "-q", "--depth", "1", url, commit], ["checkout", "-q", "FETCH_HEAD"]):
            subprocess.run(["git", "-C", str(path), *cmd], check=True)
    return path


def load_mrl():
    files = sorted(glob.glob(str(fetch("mrl") / "eyedata" / "open_eye" / "*.png")) + glob.glob(str(fetch("mrl") / "eyedata" / "closed_eye" / "*.png")))
    # s0012_01234_0_1_1_2_0_01.png: person, photo, gender, glasses, open, reflections, light, sensor
    parts = [Path(f).name.split("_") for f in files]
    x = np.stack([cv2.resize(cv2.imread(f, cv2.IMREAD_GRAYSCALE), (SIZE + 8, SIZE + 8), interpolation=cv2.INTER_AREA) for f in files])
    return x, np.array([p[4] == "0" for p in parts], np.float32), np.array([int(p[0][1:]) for p in parts]), np.array([p[3] == "1" for p in parts])


def read_faces(files):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    tracker = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(ML / "models" / "face_landmarker.task")), num_faces=1,
        min_face_detection_confidence=0.4, min_face_presence_confidence=0.4, output_face_blendshapes=True))
    rows = []
    for f in files:
        img = cv2.resize(cv2.imread(f), (400, 400), interpolation=cv2.INTER_CUBIC)
        img = cv2.copyMakeBorder(img, 80, 80, 120, 120, cv2.BORDER_REPLICATE)
        res = tracker.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB)))
        if res.face_landmarks:
            h, w = img.shape[:2]
            pts = [(p.x * w, p.y * h) for p in res.face_landmarks[0]]
            shape = {c.category_name: c.score for c in res.face_blendshapes[0]}
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            rows.append(("ClosedFace" in f, bilateral_ear(pts), (shape["eyeBlinkLeft"] + shape["eyeBlinkRight"]) / 2, [eye_crop(gray, pts, c) for c in CORNERS]))
    return rows


def load_cew():
    root = fetch("cew") / CEW
    files = sorted(glob.glob(str(root / "*" / "*.jpg")))
    with ProcessPoolExecutor(4) as pool:
        rows = [r for part in pool.map(read_faces, [files[i::4] for i in range(4)]) for r in part]
    y, ear, blink, crops = zip(*rows)
    return np.array(y), np.array(ear), np.array(blink), np.array(crops), len(files)


def augment(batch, rng):
    out = np.empty((len(batch), SIZE, SIZE), np.float32)
    for i, img in enumerate(batch):
        c = (SIZE + 8) / 2
        m = cv2.getRotationMatrix2D((c, c), rng.uniform(-12, 12), rng.uniform(0.75, 1.15))
        m[:, 2] += SIZE / 2 - c + rng.uniform(-3, 3, 2)
        v = cv2.warpAffine(img, m, (SIZE, SIZE), borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
        if rng.random() < 0.5:
            v = v[:, ::-1]
        v = 255 * (v / 255) ** rng.uniform(0.5, 1.8)
        if rng.random() < 0.4:  # soft, low-resolution webcams
            n = int(rng.integers(10, 26))
            v = cv2.resize(cv2.resize(v, (n, n), interpolation=cv2.INTER_AREA), (SIZE, SIZE))
        out[i] = v + rng.normal(0, rng.uniform(0, 8), v.shape)
    return out


def train_network(x, y, person, seed=7):
    import torch
    from torch import nn
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)

    def block(a, b):
        return [nn.Conv2d(a, b, 3, padding=1, bias=False), nn.BatchNorm2d(b), nn.ReLU(), nn.MaxPool2d(2)]
    net = nn.Sequential(*block(1, 24), *block(24, 48), *block(48, 96), nn.Flatten(), nn.Dropout(0.3), nn.Linear(96 * 16, 64), nn.ReLU(), nn.Linear(64, 1))
    # People have from 50 to 9,000 photos; the square root keeps the big ones from taking over.
    _, inv, n = np.unique(person * 2 + y.astype(int), return_inverse=True, return_counts=True)
    p = 1 / np.sqrt(n[inv]); p /= p.sum()
    steps = EPOCHS * len(x) // 256
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-2)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 4e-3, total_steps=steps)
    for _ in range(steps):
        k = rng.choice(len(x), 256, p=p)
        loss = nn.functional.binary_cross_entropy_with_logits(net(torch.from_numpy(normalise(augment(x[k], rng)))).ravel(), torch.from_numpy(y[k] * 0.96 + 0.02))
        opt.zero_grad(); loss.backward(); opt.step(); sched.step()
    return net.eval()


def run(net, crops):
    import torch
    with torch.no_grad():
        return np.concatenate([net(torch.from_numpy(normalise(crops[i:i + 2048]))).numpy().ravel() for i in range(0, len(crops), 2048)])


def rates(y, closed, seed=1):
    """Accuracy is the average of the two rates, so it can't be raised by favouring one answer."""
    def r(i):
        a, b = closed[i][y[i]].mean(), (~closed[i])[~y[i]].mean()
        return a, b, (a + b) / 2
    rng = np.random.default_rng(seed)
    boot = [r(rng.integers(0, len(y), len(y)))[2] for _ in range(1000)]
    a, b, m = r(np.arange(len(y)))
    return {"closed_caught": round(float(a), 3), "open_correct": round(float(b), 3), "accuracy": round(float(m), 3), "accuracy_95ci": [round(float(v), 3) for v in np.percentile(boot, [2.5, 97.5])]}


def main():
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import StratifiedKFold

    x, y, person, glasses = load_mrl()
    test = person % 4 == 0
    net = train_network(x[~test], y[~test], person[~test])
    middle = x[:, 4:-4, 4:-4]
    p = run(net, middle[test]) > 0
    truth = y[test] > 0
    people = np.unique(person[test])
    mrl = {"people_trained": int(len(np.unique(person[~test]))), "people_tested": int(len(people)), "photos_tested": int(test.sum()), **rates(truth, p),
           "worst_person": round(float(min((p[person[test] == q] == truth[person[test] == q]).mean() for q in people)), 3),
           "with_glasses": rates(truth[glasses[test]], p[glasses[test]])["accuracy"]}
    mrl.pop("accuracy_95ci")  # photos of one person are not independent, so an interval over photos would be too narrow

    y2, ear, blink, crops, total = load_cew()
    looks = (run(net, crops[:, 0]) + run(net, crops[:, 1])) / 2
    s = signals(ear, blink, looks)
    pred, tuned = np.zeros(len(y2), bool), np.zeros(len(y2), bool)
    for tr, te in StratifiedKFold(5, shuffle=True, random_state=0).split(s, y2):
        pred[te] = LogisticRegression(class_weight="balanced").fit(s[tr], y2[tr]).predict(s[te])
        grid = np.arange(0.08, 0.3, 0.005)
        tuned[te] = ear[te] < grid[np.argmax([(ear[tr] < g)[y2[tr]].mean() + (ear[tr] >= g)[~y2[tr]].mean() for g in grid])]
    cew = {"faces": int(len(y2)), "face_not_found": int(total - len(y2)), "before_fixed_ear_0.22": rates(y2, ear < OLD_THRESHOLD), "ear_with_tuned_threshold": rates(y2, tuned),
           "network_alone": rates(y2, looks > 0), "final_combined": rates(y2, pred)}

    final = LogisticRegression(class_weight="balanced").fit(s, y2)
    out = ML / "models"
    import torch
    torch.onnx.export(net, (torch.zeros(2, 1, SIZE, SIZE),), str(out / "eye_state.onnx"), dynamo=False, opset_version=13, input_names=["eyes"], output_names=["closed"])
    (out / "eye_state.json").write_text(json.dumps({"weights": final.coef_[0].tolist(), "bias": float(final.intercept_[0])}, indent=2) + "\n")
    e = EyeState(out)
    e.net.setInput(normalise(crops[0]))
    assert np.allclose(e.net.forward().ravel(), run(net, crops[0]), atol=1e-3), "exported network differs"

    report = {"unseen_people_infrared_MRL": mrl, "unseen_faces_colour_CEW": cew,
              "limits": ["Tests whether eyes are open or closed, not whether someone is drowsy.", "Still photos, not video from a moving cab.",
                         "CEW open and closed photos come from different sources; only three weights were fitted on it, on other faces than those scored."]}
    (ML / "EYE_MODEL_RESULTS.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
