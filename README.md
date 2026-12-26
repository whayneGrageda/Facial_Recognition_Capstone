# FaceTrack — Facial Recognition Attendance System

FaceTrack is a dual-camera attendance system with a React dashboard, Node.js/TypeScript backend, PostgreSQL database, and a local CPU-first Python recognition engine.

## Current System Features

- **Dual cameras:** Time-In and Time-Out capture run in separate threads/workers with shared-memory frames.
- **CPU-first real-time pipeline:** 1280×720 capture target, automatic OpenCV camera backend selection (Media Foundation/MSMF preferred on Windows), per-camera capture threads, ByteTrack-style tracking, scheduled detection, up to **10 active faces per camera**, and overflow warnings.
- **Recognition:** InsightFace `buffalo_sc` (SCRFD detector + MobileFaceNet/ArcFace embeddings), ROI detection for small faces, minimum face-size enforcement, top-k similarity with identity margin, and track-level confirmation.
- **New enrollment system:** guided 30-frame capture with live left/right/center pose detection, server-side quality/liveness/pose checks, duplicate-account rejection, 6–12 compact templates, and hot reload.
- **Anti-spoofing:** deterministic local MiniFASNetV2 liveness checks (2.7x crop scale + flip TTA), temporal gating, randomized turn/approach challenges, fail-closed model errors, local evidence alerts, and a keyboard **A** key toggle in each camera window (default OFF).
- **No Gemini dependency:** security alerts and PDF behavioral insights are generated locally from measured data.
- **Legacy gallery preserved:** existing enrollment images in `known_faces/is_active` and `is_inactive` remain usable without re-enrollment.
- **Atomic attendance logging:** camera attendance checks and writes are serialized per user/date to prevent duplicate Time-In/Time-Out races.

## Prerequisites

- Node.js 18+ and npm
- Python 3.9+ (tested on Python 3.9)
- PostgreSQL 12+ running locally
- Webcam(s) for the camera logic service
- Optional NVIDIA/CUDA GPU for acceleration (CPU is the supported baseline)

## 1. Install Dependencies

### PostgreSQL
Create a database named `facial_recognition` (or update `DB_NAME` in both `.env` files).

### Backend
```bash
cd Facial_Recognition_Backend
npm install
```

### Frontend
```bash
cd Facial_Recognition_Frontend
npm install
```

### Python Logic
```bash
cd Facial_Recognition_Logic
python -m pip install -r requirements.txt
```

> `onnxruntime` is the CPU baseline. GPU is optional. The Python service uses `requests`, `psycopg2-binary`, OpenCV, InsightFace, and ONNX Runtime.

## 2. Environment Files

Both real `.env` files and `.env.example` files are present. Configure:

### `Facial_Recognition_Logic/.env`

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

KNOWN_FACES_PATH=known_faces
SIMILARITY_THRESHOLD=0.35
MIN_CONFIDENCE=0.45
MAX_FACES_PER_FRAME=10
MIN_FACE_SIZE_PX=48

LIVENESS_THRESHOLD=0.55
LIVENESS_SCALES=2.7
SPOOF_INSTANT_THRESHOLD=0.20
SPOOF_BLOCK_DURATION=10.0

DB_HOST=localhost
DB_PORT=5432
DB_NAME=facial_recognition
DB_USER=postgres
DB_PASSWORD=your_password
API_BASE_URL=http://localhost:3002/api
CAMERA_API_KEY=your_camera_key
```

`CAMERA_BACKEND=auto` tries Media Foundation (MSMF) first on Windows, then DirectShow, and automatically falls back to a lower resolution if the camera cannot sustain the minimum FPS. Brightness is auto-corrected in software and the HUD shows live FPS, luma, gain, face count, and anti-spoof state.

### `Facial_Recognition_Backend/.env`

```env
BACKEND_PORT=3002
DB_HOST=localhost
DB_PORT=5432
DB_NAME=facial_recognition
DB_USER=postgres
DB_PASSWORD=your_password
JWT_SECRET=your_jwt_secret
CAMERA_API_KEY=your_camera_key
KNOWN_FACES_PATH=../Facial_Recognition_Logic/known_faces
```

### `Facial_Recognition_Frontend/.env`

```env
VITE_API_URL=http://localhost:3002/api
```

## 3. Run Everything

### One command

From the repository root, double-click or run:

```bat
start_all.bat
```

The launcher:
1. Checks `node`, `npm`, `python`, `node_modules`, `.env` files, pose assets, and anti-spoof model presence.
2. Starts the backend and waits for `http://localhost:3002/health` to respond.
3. Starts the frontend at `http://localhost:5173`.
4. Starts the Python recognition logic and opens the Time-In/Time-Out camera windows.

Close any old service windows first if ports 3002 or 5173 are already in use.

### Manual startup (three terminals)

```bash
# Terminal 1
cd Facial_Recognition_Backend
npm run dev

# Terminal 2
cd Facial_Recognition_Frontend
npm run dev

# Terminal 3
cd Facial_Recognition_Logic
python main.py
```

## What to Verify After Startup

1. **Backend health**
   - Open `http://localhost:3002/health` → should return `200` with `status: healthy`.
   - Startup automatically runs database migrations `001`–`014`.

2. **Frontend**
   - Open `http://localhost:5173`.
   - Sign in as admin.

3. **Camera anti-spoofing key**
   - Press **A** in either the Time-In or Time-Out camera window to toggle anti-spoofing.
   - Pressing **A** toggles the shared backend setting for both cameras and is audited as `Camera window`. Anti-spoofing defaults to OFF; press A to enable it.
   - The HUD shows the current mode (Adaptive/Strict); the camera view updates within about 1?2 seconds.

4. **Camera logic**
   - The Time-In and Time-Out windows should open at 1280×720 with a smooth preview.
   - HUD should show approx. **20–30 FPS** (varies by camera/lighting), `Luma`, `Gain`, `Faces: x/10`, and `ANTI-SPOOF ON (adaptive)`.
   - Camera backend selection is logged on startup, e.g. `Camera 0 selected MSMF 1280x720 @ ~30 FPS`.

5. **Registration**
   - Open `http://localhost:5173/register`.
   - Complete steps 1–4 and start guided face capture on step 5.
   - Prompts go: center → turn left → turn right → center.
   - **Frames are only captured while the live pose detector confirms the requested direction.** If you are not turned left, the counter will not advance.
   - After clicking **Complete registration**, a blurred progress modal shows percentage and status, then an animated check (auto-route to login) or animated X with a friendly error and retry/capture action.
   - Registration validation runs automatically through the backend-spawned `validate_enrollment.py`, so it still completes even if the live camera logic process is not running.

6. **Storage check**
   - Existing legacy images remain in `Facial_Recognition_Logic/known_faces/is_active/<Full Name>/`.
   - New accepted registrations preserve their raw captured pictures in `known_faces/is_active/<Full Name>/` with a `.subject_key` marker, and store matchable templates under `known_faces/registry_active/`.
   - The marker prevents the same face from being treated twice as both legacy and registry identity.

7. **Attendance test**
   - With the camera logic window running, stand in front of Time-In, wait for the box to show your name, and check the dashboard attendance log.
   - Time-Out uses the same person/date state validation.

## How Enrollment Validation Works

1. Frontend captures 30 pose-gated frames (center/left/right/center).
2. Backend queues frames in `known_faces/incoming/` and marks the subject `pending` in `face_enrollments`.
3. Backend starts `Facial_Recognition_Logic/validate_enrollment.py` in the background. The live camera worker also watches for pending enrollments; a DB claim ensures only one validates.
4. Validator checks: one face, face size, blur, brightness, center/left/right pose, passive liveness on valid frames, frame dedupe, cross-account duplicate face, and selects up to 12 templates.
5. Result is written to `face_enrollments` as `accepted` or `rejected` with a human-readable reason.
6. Accepted profiles are hot-reloaded by the recognizer.

## Face Storage Layout

```text
Facial_Recognition_Logic/known_faces/
├── is_active/
│   ├── <Legacy Full Name>/frame_001.jpg ...   # existing users, not migrated
│   └── <New Full Name>/
│       ├── frame_001.jpg ...
│       └── .subject_key                       # e.g. college:42
├── is_inactive/                               # archived legacy profiles
├── registry_active/
│   └── college_42/
│       ├── templates.npz                      # accepted embeddings
│       └── meta.json                          # subject + quality metadata
├── registry_inactive/                         # archived new profiles
└── incoming/                                  # temporary upload queue (auto-cleared)
```

## Testing

```bash
# Python recognition, tracker, liveness, camera and enrollment tests
cd Facial_Recognition_Logic
python -m unittest test_recognition_pipeline.py

# Backend build
cd ../Facial_Recognition_Backend
npm run build

# Frontend build
cd ../Facial_Recognition_Frontend
npm run build
```

The backend Jest suite has older legacy test cases with known pre-existing setup issues; the new deterministic insights tests can be run with:

```bash
cd Facial_Recognition_Backend
npx jest src/__tests__/services/aiInsightsService.test.ts --runInBand
```

## Reproducible Evaluation and Benchmarking

No accuracy percentage should be reported without running an evaluation on your own labeled data.

Recognition dataset layout:

```text
eval_data/
  enroll/<identity>/*.jpg
  test/<identity>/*.jpg
  unknown/*.jpg
```

Run threshold comparison:

```bash
cd Facial_Recognition_Logic
python evaluate_recognition.py recognition --dataset ../eval_data --thresholds 0.38,0.42,0.46 --json ../reports/recognition.json
```

Compare liveness aggregation methods on live vs attack images:

```bash
python evaluate_recognition.py liveness --live-dir ../eval_data/live --spoof-dir ../eval_data/spoof --aggregates max,mean,median --json ../reports/liveness.json
```

Benchmark the real worker with synthetic frames (no attendance writes, no camera):

```bash
python benchmark_pipeline.py --faces 1 --seconds 5
python benchmark_pipeline.py --faces 10 --seconds 5
python benchmark_pipeline.py --faces 10 --liveness --seconds 5
```

Keep enrollment, calibration, and held-out test captures in separate sessions. Benchmark output reports cycles/latency, active tracks, and statuses; it is not an accuracy score.

## Troubleshooting

### Low camera FPS or washed-out image
- Keep `CAMERA_BACKEND=auto`; the logic service prefers MSMF and rejects backends below `CAMERA_MIN_FPS`.
- Startup logs show the chosen backend, resolution and measured FPS.
- `AUTO_ADJUST_BRIGHTNESS=True` applies a smoothed 0.6×–1.6× gain when frames are over/under-exposed.
- Close other apps using the cameras.

### Camera window does not open
- Check `TIMEIN_CAMERA_INDEX` and `TIMEOUT_CAMERA_INDEX` in `Facial_Recognition_Logic/.env`.
- Release cameras held by other applications or old logic windows.

### Registration says “recognition station did not start”
- The backend now spawns `validate_enrollment.py` automatically after upload.
- If it still times out, check the backend window for `Started background enrollment validator` and confirm `python validate_enrollment.py` works from `Facial_Recognition_Logic`.
- Confirm `face_enrollments` row isn't stuck `processing` for more than 90 seconds; it can be reclaimed.

### Pose detection does not load in registration
- Confirm these files exist:
  - `Facial_Recognition_Frontend/public/models/face_landmarker.task`
  - `Facial_Recognition_Frontend/public/mediapipe/wasm/vision_wasm_internal.js`
  - `Facial_Recognition_Frontend/public/mediapipe/wasm/vision_wasm_internal.wasm`
- Refresh the page; the pose detector loads only when step 5 opens.

### “Pictures are not in is_active”
- Legacy folders are untouched at `known_faces/is_active`.
- New accepted registrations are copied there with `.subject_key` marker; rejected captures are discarded.
- If an existing legacy folder has the same full name, the new raw folder is suffixed with `(college_id)` to avoid overwriting legacy data.

### Ports already in use
Close old Backend/Frontend windows, or run:
```bat
start_all.bat
```
after stopping the previous instances.

## Main Project Structure

```text
FacialRecognitionCapstone/
├── start_all.bat
├── Facial_Recognition_Backend/        # Express + PostgreSQL API
│   └── src/
│       ├── controllers/ services/ models/ routes/
│       ├── migrations/scripts/        # 001-014 SQL migrations
│       └── seeds/scripts/             # 003_auto_users.sql is regenerated on user changes
├── Facial_Recognition_Frontend/       # React + Vite dashboard
│   ├── public/models/face_landmarker.task
│   ├── public/mediapipe/wasm/
│   └── src/utils/facePose.ts
└── Facial_Recognition_Logic/          # Python camera + recognition service
    ├── main.py
    ├── recognition_worker.py
    ├── face_recognizer_v2.py
    ├── tracker.py
    ├── liveness_detector.py
    ├── enrollment_manager.py
    ├── validate_enrollment.py
    ├── security_reporter.py
    └── known_faces/
```
