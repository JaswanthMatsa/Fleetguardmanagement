"""Copies the eye model for the browser camera: the same trained weights, as plain numbers the page can read.

    python ml/src/export_eyes_web.py        after training eye_state.onnx
"""
import json
import shutil
from pathlib import Path

import numpy as np
import onnx
from onnx import numpy_helper

MODELS = Path(__file__).resolve().parent.parent / "models"
WEB = MODELS.parent.parent / "frontend" / "public" / "vision"


def main():
    graph = onnx.load(str(MODELS / "eye_state.onnx")).graph
    ops = [n.op_type for n in graph.node]
    assert ops == ["Conv", "Relu", "MaxPool"] * 3 + ["Flatten", "Gemm", "Relu", "Gemm"], f"eyes.ts expects another network: {ops}"
    weights = {i.name: numpy_helper.to_array(i).astype("<f4") for i in graph.initializer}
    order = [name for n in graph.node if n.op_type in ("Conv", "Gemm") for name in n.input[1:3]]
    WEB.mkdir(parents=True, exist_ok=True)
    (WEB / "eye_state.bin").write_bytes(np.concatenate([weights[n].ravel() for n in order]).tobytes())
    (WEB / "eye_state.json").write_text(json.dumps({**json.loads((MODELS / "eye_state.json").read_text()), "shapes": [list(weights[n].shape) for n in order]}))
    shutil.copy(MODELS / "face_landmarker.task", WEB / "face_landmarker.task")


if __name__ == "__main__":
    main()
