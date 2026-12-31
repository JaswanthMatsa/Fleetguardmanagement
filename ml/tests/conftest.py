"""Lets the tests import the package whichever folder they are started from, and in any order."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
