# Facial Recognition Logic — Python Service

Local, CPU-first face recognition and anti-spoofing service for FaceTrack. It opens the Time-In and Time-Out cameras, tracks up to 10 faces per camera, recognizes registered users, runs deterministic local liveness checks, and logs attendance.

## What Runs Here

- `main.py` — camera capture threads + shared-memory frame transport + UI HUD
- `recognition_worker.py` — tracking, scheduled identity/liveness checks, challenges, attendance
- `face_recognizer_v2.py` — InsightFace `buffalo_sc` detection/embeddings, legacy + registry matching, hot reload
- `tracker.py` — ByteTrack-style multi-object tracker with a 10-face primary capacity
- `liveness_detector.py` — local MiniFASNetV2 anti-spoofing (2.7x crop + flip TTA), fail-closed
- `enrollment_manager.py` / `validate_enrollment.py` — enrollment quality/pose/liveness validation and template creation
- `security_reporter.py` — local alert evidence reporting (no external AI)
- `settings_client.py` ? polls the shared camera-window anti-spoofing toggle/mode
- `known_faces/` — face images and registry profiles

## Setup

```bash
cd Facial_Recognition_Logic
python -m pip install -r requirements.txt
```

Copy `.env.example` to `.env` if needed, then configure database credentials and camera settings:

```env
TIMEIN_CAMERA_INDEX=0
TIMEOUT_CAMERA_INDEX=1
CAMERA_WIDTH=1280
CAMERA_HEIGHT=720
CAMERA_FPS=30
CAMERA_BACKEND=auto
CAMERA_MIN_FPS=12
AUTO_ADJUST_BRIGHTNESS=True
AUTO_BRIGHTNESS_TARGET=140
MAX_FACES_PER_FRAME=10
MIN_FACE_SIZE_PX=48
LIVENESS_THRESHOLD=0.55
LIVENESS_SCALES=2.7
SPOOF_INSTANT_THRESHOLD=0.20
DB_HOST=localhost
DB_PORT=5432
DB_NAME=facial_recognition
DB_USER=postgres
DB_PASSWORD=your_password
API_BASE_URL=http://localhost:3002/api
CAMERA_API_KEY=your_camera_key
```

## Run

Normally start everything from the repository root with `start_all.bat`. To run only this service:

```bash
python main.py
```

Press `q` in either camera window to quit.

## Camera Behavior

- `CAMERA_BACKEND=auto` prefers Windows Media Foundation (MSMF), then falls back to DirectShow.
- If high resolution cannot sustain `CAMERA_MIN_FPS`, lower resolutions are probed automatically.
- Each camera has its own capture thread, so the two feeds do not block each other.
- Frames are auto-corrected when over/under-exposed; HUD shows `FPS`, `Cycle`, `Luma`, `Gain`, face count `/10`, and anti-spoof mode.
- A face smaller than `MIN_FACE_SIZE_PX` is labelled `Too Far` instead of being guessed.

## Attendance Flow

1. Faces are tracked at camera frame rate and detected at roughly 8–12 Hz (7 Hz under heavy load).
2. Identity embeddings are extracted on selected keyframes; matching uses top-k similarity + margin.
3. When anti-spoofing is ON, passive liveness must pass before an identity can log; borderline/strict scans get a turn/approach challenge.
4. Attendance is logged only after track confirmation and dwell time, with per-subject cooldown and atomic DB checks.
5. Alerts and attendance writes run off the inference path.

## Enrollment Validation

The backend calls `validate_enrollment.py` after a new registration upload, and the live camera worker also processes the same `known_faces/incoming/` queue. A PostgreSQL claim prevents duplicate validation.

Validation checks:

- exactly one face per frame
- minimum face size, blur, brightness
- guided center/left/right pose coverage
- passive liveness on valid frames
- template deduplication and cross-account duplicate face rejection
- selects 6–12 diverse templates

Accepted profiles go to `known_faces/registry_active/`. Raw captured pictures are preserved under `known_faces/is_active/<Full Name>/` with a `.subject_key` marker; the recognizer skips marked folders when loading legacy data so the same person is not matched twice.

Legacy folders in `known_faces/is_active` were not re-enrolled or migrated.

## Anti-Spoofing Toggle

Pressing **A** in either camera window controls:
- master ON/OFF
- Adaptive mode (passive liveness everywhere, challenge when borderline/strict)
- Strict mode (challenge every attendance event)

The Python service polls `GET /api/settings/anti-spoofing/camera`; pressing **A** in a camera window calls `POST /api/settings/anti-spoofing/camera/toggle`. Anti-spoofing defaults to OFF. It falls back to the last known state if the backend is temporarily unreachable. Model errors fail closed (block + alert).

## Tests

```bash
python -m unittest test_recognition_pipeline.py
```

Tests cover tracker capacity/prediction, shared-memory frames, liveness fail-closed/preprocessing, pose challenge logic, enrollment profile writing, raw-image preservation, brightness gain limits, and subject key parsing.

## Evaluation and CPU Benchmark

Accuracy and spoof-rejection percentages must be measured on a labeled dataset; do not use subjective estimates as accuracy.

```bash
# Recognition: dataset/enroll/<identity>/, dataset/test/<identity>/, optional dataset/unknown/
python evaluate_recognition.py recognition --dataset ../eval_data --thresholds 0.38,0.42,0.46 --json ../reports/recognition.json

# Liveness aggregation comparison: live/ and spoof/ image folders
python evaluate_recognition.py liveness --live-dir ../eval_data/live --spoof-dir ../eval_data/spoof --aggregates max,mean,median --json ../reports/liveness.json

# Synthetic worker benchmark (no camera/attendance writes)
python benchmark_pipeline.py --faces 1 --seconds 5
python benchmark_pipeline.py --faces 10 --seconds 5
python benchmark_pipeline.py --faces 10 --liveness --seconds 5
```

`LIVENESS_AGGREGATE` supports `max`, `mean`, or `median`; the current default is `max`. Evaluate live and attack acceptance before changing it.

## Troubleshooting

- **Low FPS:** keep `CAMERA_BACKEND=auto`; make sure no old camera window/app is holding the camera; check startup log for selected backend/FPS.
- **Overexposed view:** verify the real `.env` has `AUTO_ADJUST_BRIGHTNESS=True`; startup HUD should show a gain below 1.0 for bright scenes.
- **Models missing:** InsightFace downloads `buffalo_sc` to `~/.insightface/models` on first run. `models/MiniFASNetV2.onnx` is required for anti-spoofing; missing model blocks attendance (fail-closed).
- **Enrollment stalls:** check `enrollment_validation.log` in this folder and confirm Python can run `validate_enrollment.py`.
- **Legacy users:** folders under `known_faces/is_active` without `.subject_key` are treated as legacy name-based identities; archive/restore still uses `is_inactive`.
