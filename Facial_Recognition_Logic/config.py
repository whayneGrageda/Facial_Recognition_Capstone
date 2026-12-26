"""Configuration for the CPU-first Facial Recognition System."""

import os
from dotenv import load_dotenv

load_dotenv()


def _csv_floats(value: str, default):
    try:
        result = [float(v.strip()) for v in value.split(',') if v.strip()]
        return result or list(default)
    except Exception:
        return list(default)


class Config:
    """Configuration class for the facial recognition system."""

    # Camera settings
    TIMEIN_CAMERA_INDEX = int(os.getenv('TIMEIN_CAMERA_INDEX', '0'))
    TIMEOUT_CAMERA_INDEX = int(os.getenv('TIMEOUT_CAMERA_INDEX', '1'))
    CAMERA_WIDTH = int(os.getenv('CAMERA_WIDTH', '1280'))
    CAMERA_HEIGHT = int(os.getenv('CAMERA_HEIGHT', '720'))
    CAMERA_FPS = int(os.getenv('CAMERA_FPS', '30'))
    CAMERA_BACKEND = os.getenv('CAMERA_BACKEND', 'auto').lower()  # auto | msmf | dshow | any
    CAMERA_MIN_FPS = float(os.getenv('CAMERA_MIN_FPS', '12'))
    CAMERA_PROBE_SECONDS = float(os.getenv('CAMERA_PROBE_SECONDS', '0.65'))
    AUTO_ADJUST_BRIGHTNESS = os.getenv('AUTO_ADJUST_BRIGHTNESS', 'True').lower() == 'true'
    AUTO_BRIGHTNESS_TARGET = float(os.getenv('AUTO_BRIGHTNESS_TARGET', '140'))

    # Recognition settings
    KNOWN_FACES_PATH = os.getenv('KNOWN_FACES_PATH', 'known_faces')
    KNOWN_FACES_ACTIVE_PATH = os.path.join(KNOWN_FACES_PATH, 'is_active')
    KNOWN_FACES_INACTIVE_PATH = os.path.join(KNOWN_FACES_PATH, 'is_inactive')
    REGISTRY_ACTIVE_PATH = os.path.join(KNOWN_FACES_PATH, 'registry_active')
    REGISTRY_INACTIVE_PATH = os.path.join(KNOWN_FACES_PATH, 'registry_inactive')
    ENROLLMENT_INCOMING_PATH = os.path.join(KNOWN_FACES_PATH, 'incoming')
    MODEL_PATH = os.getenv('MODEL_PATH', 'models')
    CACHE_FILE = os.path.join(MODEL_PATH, 'face_encodings_cache_v2.pkl')

    # Recognition parameters
    SIMILARITY_THRESHOLD = float(os.getenv('SIMILARITY_THRESHOLD', '0.36'))
    MIN_CONFIDENCE = float(os.getenv('MIN_CONFIDENCE', '0.42'))
    MATCH_MIN_MARGIN = float(os.getenv('MATCH_MIN_MARGIN', '0.04'))
    MATCH_TOP_K = int(os.getenv('MATCH_TOP_K', '3'))
    IDENTITY_CONFIRM_COUNT = int(os.getenv('IDENTITY_CONFIRM_COUNT', '2'))
    IDENTITY_HISTORY_SIZE = int(os.getenv('IDENTITY_HISTORY_SIZE', '5'))
    MAX_FACES_PER_FRAME = int(os.getenv('MAX_FACES_PER_FRAME', '10'))
    PROCESS_EVERY_N_FRAMES = int(os.getenv('PROCESS_EVERY_N_FRAMES', '1'))
    RECOGNITION_COOLDOWN = int(os.getenv('RECOGNITION_COOLDOWN', '300'))
    DWELL_TIME_SECONDS = float(os.getenv('DWELL_TIME_SECONDS', '1.5'))
    MIN_FACE_SIZE_PX = int(os.getenv('MIN_FACE_SIZE_PX', '48'))

    # Real-time scheduling
    DETECTION_FPS = float(os.getenv('DETECTION_FPS', '12'))
    HEAVY_LOAD_TRACK_COUNT = int(os.getenv('HEAVY_LOAD_TRACK_COUNT', '7'))
    HEAVY_LOAD_DETECTION_FPS = float(os.getenv('HEAVY_LOAD_DETECTION_FPS', '8'))
    IDENTITY_CHECK_INTERVAL = float(os.getenv('IDENTITY_CHECK_INTERVAL', '0.10'))
    LIVENESS_CHECK_INTERVAL = float(os.getenv('LIVENESS_CHECK_INTERVAL', '0.10'))
    TRACK_MAX_AGE_SECONDS = float(os.getenv('TRACK_MAX_AGE_SECONDS', '0.28'))
    TRACK_IOU_THRESHOLD = float(os.getenv('TRACK_IOU_THRESHOLD', '0.20'))
    REGISTRY_RELOAD_INTERVAL = float(os.getenv('REGISTRY_RELOAD_INTERVAL', '2.0'))
    ROI_DETECTION_ENABLED = os.getenv('ROI_DETECTION_ENABLED', 'True').lower() == 'true'
    ROI_CROP_RATIO = float(os.getenv('ROI_CROP_RATIO', '0.82'))  # center crop ratio for small faces

    # Performance & stability settings
    BOX_PERSISTENCE_FRAMES = int(os.getenv('BOX_PERSISTENCE_FRAMES', '10'))
    USE_CLAHE = os.getenv('USE_CLAHE', 'True').lower() == 'true'
    QUEUE_SIZE = int(os.getenv('QUEUE_SIZE', '1'))

    # InsightFace v2 settings
    INSIGHTFACE_MODEL = os.getenv('INSIGHTFACE_MODEL', 'buffalo_sc')
    DET_SIZE_W = int(os.getenv('DET_SIZE_W', '640'))
    DET_SIZE_H = int(os.getenv('DET_SIZE_H', '640'))
    DET_THRESHOLD = float(os.getenv('DET_THRESHOLD', '0.45'))

    # Anti-spoofing (deterministic, local)
    ANTI_SPOOFING_DEFAULT_ENABLED = os.getenv('ANTI_SPOOFING_DEFAULT_ENABLED', 'False').lower() == 'true'
    ANTI_SPOOFING_DEFAULT_MODE = os.getenv('ANTI_SPOOFING_DEFAULT_MODE', 'adaptive').lower()
    ANTI_SPOOF_SETTINGS_POLL_SECONDS = float(os.getenv('ANTI_SPOOF_SETTINGS_POLL_SECONDS', '1.5'))

    LIVENESS_THRESHOLD = float(os.getenv('LIVENESS_THRESHOLD', '0.55'))
    LIVENESS_SCALES = _csv_floats(os.getenv('LIVENESS_SCALES', '2.7'), [2.7])
    LIVENESS_AGGREGATE = os.getenv('LIVENESS_AGGREGATE', 'max').lower()
    LIVENESS_TEMPORAL_WINDOW = int(os.getenv('LIVENESS_TEMPORAL_WINDOW', '3'))
    LIVENESS_CONFIRM_COUNT = int(os.getenv('LIVENESS_CONFIRM_COUNT', '2'))
    SPOOF_BLOCK_DURATION = float(os.getenv('SPOOF_BLOCK_DURATION', '10.0'))
    SPOOF_INSTANT_THRESHOLD = float(os.getenv('SPOOF_INSTANT_THRESHOLD', '0.20'))
    ALERT_COOLDOWN_SECONDS = float(os.getenv('ALERT_COOLDOWN_SECONDS', '10.0'))
    UNKNOWN_LINGER_SECONDS = float(os.getenv('UNKNOWN_LINGER_SECONDS', '10.0'))

    # Active challenge (gate)
    CHALLENGE_STEP_TIMEOUT_SECONDS = float(os.getenv('CHALLENGE_STEP_TIMEOUT_SECONDS', '4.0'))
    CHALLENGE_MAX_STEPS = int(os.getenv('CHALLENGE_MAX_STEPS', '2'))
    CHALLENGE_BORDERLINE_MARGIN = float(os.getenv('CHALLENGE_BORDERLINE_MARGIN', '0.12'))

    # Enrollment v2 validation
    ENROLLMENT_POLL_SECONDS = float(os.getenv('ENROLLMENT_POLL_SECONDS', '2.0'))
    ENROLLMENT_MIN_FACE_RATIO = float(os.getenv('ENROLLMENT_MIN_FACE_RATIO', '0.22'))
    ENROLLMENT_MIN_FACE_PX = int(os.getenv('ENROLLMENT_MIN_FACE_PX', '110'))
    ENROLLMENT_BLUR_THRESHOLD = float(os.getenv('ENROLLMENT_BLUR_THRESHOLD', '55.0'))
    ENROLLMENT_MIN_BRIGHTNESS = float(os.getenv('ENROLLMENT_MIN_BRIGHTNESS', '40.0'))
    ENROLLMENT_MAX_BRIGHTNESS = float(os.getenv('ENROLLMENT_MAX_BRIGHTNESS', '230.0'))
    ENROLLMENT_MIN_FRAMES = int(os.getenv('ENROLLMENT_MIN_FRAMES', '6'))
    ENROLLMENT_MIN_ACCEPTED = int(os.getenv('ENROLLMENT_MIN_ACCEPTED', '6'))
    ENROLLMENT_MAX_TEMPLATES = int(os.getenv('ENROLLMENT_MAX_TEMPLATES', '12'))
    ENROLLMENT_DEDUPE_COSINE = float(os.getenv('ENROLLMENT_DEDUPE_COSINE', '0.97'))
    ENROLLMENT_DUPLICATE_THRESHOLD = float(os.getenv('ENROLLMENT_DUPLICATE_THRESHOLD', '0.72'))
    ENROLLMENT_CENTER_YAW_MAX = float(os.getenv('ENROLLMENT_CENTER_YAW_MAX', '0.40'))
    ENROLLMENT_TURN_YAW_MIN = float(os.getenv('ENROLLMENT_TURN_YAW_MIN', '0.18'))
    ENROLLMENT_LIVENESS_PASS_RATIO = float(os.getenv('ENROLLMENT_LIVENESS_PASS_RATIO', '0.6'))
    ENROLLMENT_MIN_LIVE_FRAMES = int(os.getenv('ENROLLMENT_MIN_LIVE_FRAMES', '4'))

    # Database settings
    DB_HOST = os.getenv('DB_HOST', 'localhost')
    DB_PORT = int(os.getenv('DB_PORT', '5432'))
    DB_NAME = os.getenv('DB_NAME', 'facial_recognition')
    DB_USER = os.getenv('DB_USER', 'postgres')
    DB_PASSWORD = os.getenv('DB_PASSWORD', '')

    # Backend API settings
    API_BASE_URL = os.getenv('API_BASE_URL', 'http://localhost:3002/api')
    USE_API_FOR_ATTENDANCE = os.getenv('USE_API_FOR_ATTENDANCE', 'True').lower() == 'true'
    CAMERA_API_KEY = os.getenv('CAMERA_API_KEY', '')

    def __init__(self):
        """Initialize and validate configuration."""
        self._validate()

    def _validate(self):
        """Create required directories."""
        for path in (
            self.KNOWN_FACES_PATH,
            self.KNOWN_FACES_ACTIVE_PATH,
            self.KNOWN_FACES_INACTIVE_PATH,
            self.REGISTRY_ACTIVE_PATH,
            self.REGISTRY_INACTIVE_PATH,
            self.ENROLLMENT_INCOMING_PATH,
            self.MODEL_PATH,
        ):
            os.makedirs(path, exist_ok=True)
