"""
FleetGuard AI - Edge Worker Launcher
"""
import os
import sys

# Add ml/src and root to sys.path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "ml", "src"))

from ml.src.edge_worker import app
import uvicorn
import threading
from ml.src.edge_worker import video_capture_loop

if __name__ == "__main__":
    capture_thread = threading.Thread(target=video_capture_loop, daemon=True)
    capture_thread.start()

    print("======================================================")
    print(" 👁️  FleetGuard AI - Edge ADAS DMS Worker Running")
    print(" 🚀 Port:        5050")
    print(" 🌐 Status:      http://localhost:5050/status")
    print(" 📹 Live Stream: http://localhost:5050/video_feed")
    print("======================================================")
    uvicorn.run(app, host="0.0.0.0", port=5050, log_level="warning")
