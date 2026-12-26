"""Recognition worker: tracking, scheduled identity/liveness checks, attendance."""

import os
import threading
import time
import traceback
from collections import Counter, deque
from queue import Empty

import cv2
import numpy as np

from challenge import ChallengeSession, face_height, yaw_proxy
from database_logger import DatabaseLogger
from frame_pipeline import SharedFrameReader
from enrollment_manager import EnrollmentManager
from face_recognizer_v2 import FaceRecognizer
from liveness_detector import LivenessDetector
from security_reporter import SecurityEventReporter
from settings_client import AntiSpoofSettingsClient
from tracker import ByteTrackLite, Detection


class _ProcConfig:
    def __init__(self, values: dict):
        for key, value in values.items():
            setattr(self, key, value)


def _median_score(history) -> float:
    if not history:
        return 0.0
    return float(np.median([item['score'] for item in history]))


def run_recognition_worker(frame_queue, results_queue, stop_event, attendance_type, config_dict, frame_buffer_name=None):
    config = _ProcConfig(config_dict)
    recognizer = None
    db_logger = None
    settings_client = None
    frame_reader = None
    try:
        frame_reader = SharedFrameReader(frame_buffer_name) if frame_buffer_name else None
        print(f"[{attendance_type.upper()}] Initializing recognition worker...")
        recognizer = FaceRecognizer(config)
        liveness = LivenessDetector(
            model_dir=getattr(config, 'MODEL_PATH', 'models'),
            threshold=float(getattr(config, 'LIVENESS_THRESHOLD', 0.55)),
            scales=getattr(config, 'LIVENESS_SCALES', [2.7]),
            aggregate=getattr(config, 'LIVENESS_AGGREGATE', 'max'),
        )
        settings_client = AntiSpoofSettingsClient(config)
        reporter = SecurityEventReporter(config)
        db_logger = DatabaseLogger(config)
        tracker = ByteTrackLite(
            max_tracks=int(getattr(config, 'MAX_FACES_PER_FRAME', 10)),
            high_thresh=float(getattr(config, 'DET_THRESHOLD', 0.5)),
            low_thresh=0.3,
            iou_threshold=float(getattr(config, 'TRACK_IOU_THRESHOLD', 0.25)),
            max_age_seconds=float(getattr(config, 'TRACK_MAX_AGE_SECONDS', 0.7)),
        )
        enrollment_manager = EnrollmentManager(config, recognizer, liveness)

        def enrollment_loop():
            while not stop_event.is_set():
                try:
                    enrollment_manager.process_pending_if_due()
                except Exception as exc:
                    print(f"[Enrollment] Background loop error: {exc}")
                stop_event.wait(1.0)

        threading.Thread(target=enrollment_loop, daemon=True).start()

        states = {}
        last_recognition_time = {}
        last_detection_at = 0.0
        window_size = max(2, int(getattr(config, 'LIVENESS_TEMPORAL_WINDOW', 3)))
        confirm_liveness = max(1, int(getattr(config, 'LIVENESS_CONFIRM_COUNT', 2)))
        identity_confirm_count = max(1, int(getattr(config, 'IDENTITY_CONFIRM_COUNT', 2)))
        identity_history_size = max(identity_confirm_count, int(getattr(config, 'IDENTITY_HISTORY_SIZE', 5)))
        min_face_px = int(getattr(config, 'MIN_FACE_SIZE_PX', 48))
        dwell_seconds = float(getattr(config, 'DWELL_TIME_SECONDS', 1.5))
        cooldown_seconds = float(getattr(config, 'RECOGNITION_COOLDOWN', 300))
        identity_interval = float(getattr(config, 'IDENTITY_CHECK_INTERVAL', 0.10))
        liveness_interval = float(getattr(config, 'LIVENESS_CHECK_INTERVAL', 0.10))
        detection_fps = max(1.0, float(getattr(config, 'DETECTION_FPS', 10)))
        heavy_fps = max(1.0, float(getattr(config, 'HEAVY_LOAD_DETECTION_FPS', 7)))
        heavy_count = int(getattr(config, 'HEAVY_LOAD_TRACK_COUNT', 7))
        unknown_linger = float(getattr(config, 'UNKNOWN_LINGER_SECONDS', 10.0))
        challenge_timeout = float(getattr(config, 'CHALLENGE_STEP_TIMEOUT_SECONDS', 4.0))
        challenge_steps = int(getattr(config, 'CHALLENGE_MAX_STEPS', 2))
        borderline_margin = float(getattr(config, 'CHALLENGE_BORDERLINE_MARGIN', 0.12))
        liveness_threshold = float(getattr(config, 'LIVENESS_THRESHOLD', 0.7))
        instant_threshold = float(getattr(config, 'SPOOF_INSTANT_THRESHOLD', 0.4))
        spoof_block = float(getattr(config, 'SPOOF_BLOCK_DURATION', 10.0))

        print(f"[{attendance_type.upper()}] Recognition worker started")

        def new_state(track, now):
            return {
                'first_seen': now,
                'first_detection': now,
                'identity_history': deque(maxlen=identity_history_size),
                'identity': None,
                'identity_display': None,
                'identity_confirmed': False,
                'identity_unknown': False,
                'last_identity_check': 0.0,
                'liveness_history': deque(maxlen=window_size),
                'liveness_passed': False,
                'liveness_median': 0.0,
                'last_liveness_check': 0.0,
                'last_liveness_score': None,
                'last_liveness_error': None,
                'spoof_flag': False,
                'spoof_reason': None,
                'spoof_flagged_at': 0.0,
                'low_liveness_streak': 0,
                'challenge': None,
                'challenge_ok': False,
                'challenge_prompt': None,
                'challenge_checked_after_live': False,
                'logged': False,
                'last_log_attempt': 0.0,
                'unknown_alerted': False,
                'too_far': False,
                'last_anti_enabled': None,
            }

        def flag_spoof(st, track, frame, now, reason, extra=None, ns=None):
            if st['spoof_flag']:
                return
            st['spoof_flag'] = True
            st['spoof_reason'] = reason
            st['spoof_flagged_at'] = now
            metadata = {
                'attendance_type': attendance_type,
                'track_id': track.track_id,
                'mode': (ns or {}).get('mode', 'unknown'),
                'liveness_score': extra.get('score') if extra else st.get('last_liveness_score'),
                'liveness_threshold': liveness_threshold,
                'live_frames': extra.get('live_frames') if extra else None,
                'window_size': window_size,
                'challenge_prompt': extra.get('challenge_prompt') if extra else st.get('challenge_prompt'),
                'challenge_reason': extra.get('challenge_reason') if extra else None,
                'error': extra.get('error') if extra else st.get('last_liveness_error'),
                'reason': reason,
                'anti_spoofing_enabled': True,
            }
            reporter.report(
                'SPOOF',
                frame,
                metadata,
                dedupe_key=f"{attendance_type}:SPOOF:{track.track_id}",
            )
            print(
                f"[{attendance_type.upper()}] SPOOF flagged track={track.track_id} "
                f"reason={reason} details={extra}"
            )

        while not stop_event.is_set():
            try:
                if frame_reader is not None:
                    frame = frame_reader.read_latest()
                    if frame is None:
                        stop_event.wait(0.004)
                        continue
                else:
                    try:
                        frame = frame_queue.get(timeout=0.05)
                    except Empty:
                        continue
                if frame is None:
                    continue

                now = time.time()
                h, w = frame.shape[:2]
                recognizer.maybe_reload()
                ns = settings_client.snapshot()

                current_fps = heavy_fps if len(tracker.tracks) >= heavy_count else detection_fps
                detection_due = (now - last_detection_at) >= (1.0 / current_fps)
                detections_for_debug = []
                cycle_start = time.perf_counter()

                if detection_due:
                    last_detection_at = now
                    raw = recognizer.detect_faces(frame)
                    detections = [
                        Detection(
                            bbox=np.asarray(item['bbox'], dtype=np.float32),
                            score=float(item['score']),
                            kps=item.get('kps'),
                        )
                        for item in raw
                    ]
                    detections_for_debug = detections
                    tracks, overflow = tracker.update(detections, now, frame_size=(w, h))
                    fresh_ids = set()
                    for track in tracks:
                        if abs(track.last_seen - now) < 1e-6:
                            fresh_ids.add(track.track_id)
                        if track.track_id not in states:
                            states[track.track_id] = new_state(track, now)
                    states = {tid: st for tid, st in states.items() if any(t.track_id == tid for t in tracks)}

                    for track in tracks:
                        st = states[track.track_id]
                        # Determine face size and freshness.
                        x1, y1, x2, y2 = [float(v) for v in track.bbox]
                        x1, y1 = max(0.0, x1), max(0.0, y1)
                        x2, y2 = min(float(w), x2), min(float(h), y2)
                        bw, bh = max(1.0, x2 - x1), max(1.0, y2 - y1)
                        bbox_xyxy = (x1, y1, x2, y2)
                        st['too_far'] = min(bw, bh) < min_face_px

                        if st['logged']:
                            continue

                        if st['last_anti_enabled'] is False and ns['enabled']:
                            # Policy turned ON mid-track: require a fresh N-of-M liveness decision.
                            st['liveness_passed'] = False
                            st['liveness_history'].clear()
                            st['liveness_median'] = 0.0
                            st['challenge'] = None
                            st['challenge_ok'] = False
                            st['challenge_prompt'] = None
                            st['challenge_checked_after_live'] = False
                            st['last_liveness_check'] = 0.0
                        st['last_anti_enabled'] = ns['enabled']

                        if not ns['enabled']:
                            # OFF bypasses liveness and active challenges.
                            st['liveness_passed'] = True
                            st['challenge_ok'] = True
                            st['challenge_prompt'] = None
                        elif st['spoof_flag']:
                            continue
                        elif not st['too_far'] and track.track_id in fresh_ids:
                            # --- Passive liveness across keyframes ---
                            if (now - st['last_liveness_check']) >= liveness_interval:
                                st['last_liveness_check'] = now
                                result = liveness.check(frame, bbox_xyxy)
                                st['last_liveness_score'] = result.get('score', 0.0)
                                st['last_liveness_error'] = result.get('error')
                                score = float(result.get('score', 0.0))
                                error = result.get('error')
                                if error or not liveness.is_ready:
                                    flag_spoof(
                                        st, track, frame, now, 'liveness_model_failure',
                                        extra={'score': score, 'error': error},
                                        ns=ns,
                                    )
                                    continue

                                st['liveness_history'].append({
                                    'live': bool(result.get('live')),
                                    'score': score,
                                    'time': now,
                                })
                                recent = list(st['liveness_history'])
                                live_frames = sum(1 for r in recent if r['live'])
                                median = _median_score(recent)
                                st['liveness_median'] = median

                                if score < instant_threshold:
                                    st['low_liveness_streak'] = st.get('low_liveness_streak', 0) + 1
                                    if st['low_liveness_streak'] >= 2:
                                        flag_spoof(
                                            st, track, frame, now, 'instant_low_liveness',
                                            extra={
                                                'score': score,
                                                'live_frames': live_frames,
                                                'error': None,
                                                'challenge_prompt': None,
                                            },
                                            ns=ns,
                                        )
                                        continue
                                else:
                                    st['low_liveness_streak'] = 0

                                if live_frames >= confirm_liveness and median >= liveness_threshold:
                                    st['liveness_passed'] = True
                                elif len(recent) >= window_size and live_frames < confirm_liveness:
                                    flag_spoof(
                                        st, track, frame, now, 'temporal_liveness_failed',
                                        extra={
                                            'score': score,
                                            'live_frames': live_frames,
                                            'error': None,
                                        },
                                        ns=ns,
                                    )
                                    continue

                                if st['liveness_passed'] and not st['challenge_checked_after_live']:
                                    st['challenge_checked_after_live'] = True
                                    borderline_band = max(0.015, borderline_margin * 0.15)
                                    borderline = median < (liveness_threshold + borderline_band)
                                    needs_challenge = ns['mode'] == 'strict' or borderline
                                    if needs_challenge:
                                        st['challenge'] = ChallengeSession(
                                            max_steps=challenge_steps,
                                            step_timeout=challenge_timeout,
                                        )
                                        st['challenge_prompt'] = st['challenge'].prompt
                                        print(
                                            f"[{attendance_type.upper()}] Challenge started "
                                            f"track={track.track_id} mode={ns['mode']} steps={st['challenge'].steps}"
                                        )
                                    else:
                                        st['challenge_ok'] = True

                            # --- Active challenge tracking on fresh keypoints ---
                            if st['challenge'] is not None:
                                session = st['challenge']
                                if session.status == 'pending' and track.kps is not None:
                                    yaw = yaw_proxy(track.kps)
                                    height = face_height(bbox_xyxy)
                                    status = session.update(yaw, height, now)
                                    st['challenge_prompt'] = session.prompt
                                    if status == 'passed':
                                        st['challenge_ok'] = True
                                        st['challenge_prompt'] = None
                                        print(f"[{attendance_type.upper()}] Challenge passed track={track.track_id}")
                                    elif status == 'failed':
                                        flag_spoof(
                                            st, track, frame, now, 'active_challenge_failed',
                                            extra={
                                                'score': st.get('last_liveness_score'),
                                                'challenge_prompt': session.prompt,
                                                'challenge_reason': session.failure_reason,
                                            },
                                            ns=ns,
                                        )



                        # --- Identity embedding after a live liveness observation ---
                        identity_allowed = (
                            not ns['enabled']
                            or st['liveness_passed']
                            or (st['liveness_history'] and st['liveness_history'][-1]['live'])
                        )
                        if (
                            not st['spoof_flag']
                            and not st['too_far']
                            and track.track_id in fresh_ids
                            and identity_allowed
                            and not st['identity_confirmed']
                            and (now - st['last_identity_check']) >= identity_interval
                            and track.kps is not None
                        ):
                            st['last_identity_check'] = now
                            feature = recognizer.embed_face(frame, track.kps)
                            if feature is not None:
                                match = recognizer.match_embedding(feature)
                                st['identity_history'].append(match)
                                if not match.matched:
                                    # Treat consistent Unknown decisions separately.
                                    history = list(st['identity_history'])
                                    unknown_count = sum(1 for m in history if not m.matched)
                                    if unknown_count >= identity_confirm_count:
                                        st['identity_unknown'] = True
                                        st['identity'] = None
                                        st['identity_display'] = None
                                    continue
                                # Show the name immediately on a strong live match; keep
                                # the multi-observation requirement for attendance logging.
                                if match.score >= float(getattr(config, 'MIN_CONFIDENCE', 0.42)):
                                    st['identity_display'] = match
                                candidates = [m.identity_key for m in st['identity_history'] if m.matched]
                                if candidates:
                                    top_key, count = Counter(candidates).most_common(1)[0]
                                    if count >= identity_confirm_count:
                                        matching = [
                                            m for m in st['identity_history']
                                            if m.matched and m.identity_key == top_key
                                        ]
                                        scores = sorted([m.score for m in matching], reverse=True)
                                        avg_score = float(np.mean(scores[:3]))
                                        chosen = matching[-1]
                                        chosen.score = avg_score
                                        st['identity'] = chosen
                                        st['identity_display'] = chosen
                                        st['identity_confirmed'] = True
                                        st['identity_unknown'] = False
                else:
                    tracker.predict(now)
                    states = {tid: st for tid, st in states.items() if any(t.track_id == tid for t in tracker.tracks)}
                    overflow = tracker.overflow_count

                # --- Attendance logging and alerts ---
                for track in tracker.tracks:
                    st = states.get(track.track_id)
                    if st is None:
                        continue
                    x1, y1, x2, y2 = [float(v) for v in track.bbox]
                    x1, y1 = max(0.0, x1), max(0.0, y1)
                    x2, y2 = min(float(w), x2), min(float(h), y2)
                    bbox_xyxy = (x1, y1, x2, y2)

                    if st['logged']:
                        continue

                    # Unknown lingering alert
                    if (
                        not st['identity_confirmed']
                        and not st['spoof_flag']
                        and not st['too_far']
                        and not st['unknown_alerted']
                        and (now - st['first_seen']) >= unknown_linger
                        and (not ns['enabled'] or st['liveness_passed'])
                    ):
                        st['unknown_alerted'] = True
                        reporter.report(
                            'UNKNOWN_LINGERING',
                            frame,
                            {
                                'attendance_type': attendance_type,
                                'track_id': track.track_id,
                                'linger_seconds': now - st['first_seen'],
                                'mode': ns['mode'],
                                'liveness_score': st.get('last_liveness_score'),
                                'anti_spoofing_enabled': ns['enabled'],
                            },
                            dedupe_key=f"{attendance_type}:UNKNOWN_LINGERING:{track.track_id}",
                        )

                    if st['too_far'] or st['spoof_flag']:
                        continue
                    if ns['enabled'] and not (st['liveness_passed'] and st['challenge_ok']):
                        continue
                    if not st['identity_confirmed'] or st['identity'] is None:
                        continue
                    if (now - st['first_seen']) < dwell_seconds:
                        continue

                    identity = st['identity']
                    identity_key = identity.identity_key
                    last_time = last_recognition_time.get(identity_key)
                    if last_time is not None and (now - last_time) < cooldown_seconds:
                        st['logged'] = True
                        continue
                    if (now - st['last_log_attempt']) < 1.5:
                        continue
                    st['last_log_attempt'] = now

                    success, reason = db_logger.log_attendance(
                        identity.name,
                        identity.score,
                        attendance_type,
                        subject_key=identity.subject_key,
                    )
                    if success:
                        st['logged'] = True
                        last_recognition_time[identity_key] = now
                        print(
                            f"[{attendance_type.upper()}] LOGGED {identity.name} "
                            f"({identity.subject_key or 'legacy'}) confidence={identity.score:.2%} "
                            f"track={track.track_id}"
                        )
                    elif reason.startswith('ALREADY_'):
                        st['logged'] = True
                        last_recognition_time[identity_key] = now
                        print(f"[{attendance_type.upper()}] Already logged today: {identity.name} ({reason})")
                    else:
                        print(f"[{attendance_type.upper()}] Log failed for {identity.name}: {reason}")

                # --- Build results for the camera UI ---
                result_tracks = []
                for track in tracker.tracks:
                    st = states.get(track.track_id)
                    if st is None:
                        continue
                    x1, y1, x2, y2 = [float(v) for v in track.bbox]
                    x1, y1 = max(0.0, x1), max(0.0, y1)
                    x2, y2 = min(float(w), x2), min(float(h), y2)

                    challenge_prompt = None
                    if ns['enabled'] and st['challenge'] is not None and st['challenge'].status == 'pending':
                        challenge_prompt = st['challenge'].prompt

                    if st['spoof_flag']:
                        display_name = 'SPOOF'
                        status = 'spoof'
                        confidence = 0.0
                    elif st['too_far']:
                        display_name = 'Too Far'
                        status = 'too_far'
                        confidence = 0.0
                    elif ns['enabled'] and not st['liveness_passed']:
                        display_name = 'Checking'
                        status = 'checking'
                        confidence = st['liveness_median']
                    elif st['identity_confirmed'] and st['identity'] is not None:
                        display_name = st['identity'].name
                        confidence = st['identity'].score
                        status = 'logged' if st['logged'] else 'confirmed'
                    elif st['identity_display'] is not None:
                        display_name = st['identity_display'].name
                        confidence = st['identity_display'].score
                        status = 'logged' if st['logged'] else 'confirmed'
                    else:
                        display_name = 'Unknown'
                        confidence = st.get('liveness_median', 0.0)
                        status = 'unknown'

                    result_tracks.append({
                        'track_id': track.track_id,
                        'bbox': [int(x1), int(y1), int(x2), int(y2)],
                        'name': display_name,
                        'confidence': float(confidence),
                        'status': status,
                        'logged': st['logged'],
                        'liveness_score': st.get('last_liveness_score'),
                        'liveness_passed': st['liveness_passed'],
                        'challenge_prompt': challenge_prompt,
                        'anti_spoofing_enabled': ns['enabled'],
                    })

                cycle_ms = (time.perf_counter() - cycle_start) * 1000.0
                result = {
                    'tracks': result_tracks,
                    'overflow_count': int(overflow),
                    'active_count': len(tracker.tracks),
                    'anti_spoofing': {
                        'enabled': ns['enabled'],
                        'mode': ns['mode'],
                        'last_success': ns.get('last_success', 0.0),
                        'last_error': ns.get('last_error'),
                    },
                    'cycle_ms': round(cycle_ms, 2),
                    'detections_ran': bool(detection_due),
                    'timestamp': time.time(),
                }
                try:
                    while True:
                        try:
                            results_queue.get_nowait()
                        except Empty:
                            break
                except Exception:
                    pass
                try:
                    results_queue.put_nowait(result)
                except Exception:
                    # Display updates are best-effort; never let IPC backpressure stop recognition.
                    pass

            except Exception as exc:
                error_type = type(exc).__name__
                details = repr(exc)
                formatted = traceback.format_exc()
                try:
                    log_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'worker_errors.log')
                    with open(log_path, 'a', encoding='utf-8') as handle:
                        handle.write(
                            f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] "
                            f"[{attendance_type.upper()}] {error_type}: {details}\n{formatted}\n"
                        )
                except Exception:
                    pass
                print(f"[{attendance_type.upper()}] Worker loop error: {error_type}: {details}")
                time.sleep(0.02)
    except Exception as exc:
        print(f"FATAL: Recognition worker ({attendance_type}) failed to start: {type(exc).__name__}: {exc!r}")
    finally:
        if frame_reader is not None:
            frame_reader.close()
        if settings_client:
            settings_client.stop()
        if db_logger:
            db_logger.close()
