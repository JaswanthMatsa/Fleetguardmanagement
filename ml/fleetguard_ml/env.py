"""Reads the project's .env, so that one file configures both services. Real environment variables win."""
import os
from pathlib import Path


def load_env(path: Path = Path(__file__).resolve().parents[2] / ".env") -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        key, eq, value = line.partition("=")
        key, value = key.strip(), value.strip()
        if not eq or not key or key.startswith("#"):
            continue
        quoted = len(value) > 1 and value[0] == value[-1] and value[0] in "\"'"
        os.environ.setdefault(key, value[1:-1] if quoted else value.split(" #")[0].strip())
