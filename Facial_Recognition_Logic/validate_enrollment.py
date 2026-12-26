"""One-off local enrollment validation runner.

The backend can spawn this after an enrollment upload so validation still
completes even when the live camera recognition process is not running. Claiming
the face_enrollments row in PostgreSQL prevents duplicate work when both the
camera worker and this runner are active.
"""

import os
import sys
import traceback
from datetime import datetime


def _log_error(message: str):
    try:
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'enrollment_validation.log')
        with open(path, 'a', encoding='utf-8') as handle:
            handle.write(f"[{datetime.now().isoformat()}] {message}\n")
    except Exception:
        pass


def main():
    subject_key = sys.argv[1] if len(sys.argv) > 1 else None
    try:
        from config import Config
        from enrollment_manager import EnrollmentManager
        from face_recognizer_v2 import FaceRecognizer
        from liveness_detector import LivenessDetector

        config = Config()
        recognizer = FaceRecognizer(config)
        liveness = LivenessDetector(
            model_dir=getattr(config, 'MODEL_PATH', 'models'),
            threshold=float(getattr(config, 'LIVENESS_THRESHOLD', 0.55)),
            scales=getattr(config, 'LIVENESS_SCALES', [2.7]),
            aggregate=getattr(config, 'LIVENESS_AGGREGATE', 'max'),
        )
        manager = EnrollmentManager(config, recognizer, liveness)
        changed = manager.process_pending()
        print(f"Enrollment validation complete for {subject_key or 'all pending'}: changed={changed}")
    except Exception as exc:
        _log_error(f"Enrollment validation failed for {subject_key}: {exc}\n{traceback.format_exc()}")
        print(f"Enrollment validation failed: {exc}", file=sys.stderr)
        raise


if __name__ == '__main__':
    main()
