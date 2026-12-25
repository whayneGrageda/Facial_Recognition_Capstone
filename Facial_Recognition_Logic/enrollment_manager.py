"""Server-side enrollment validation for new subject-key profiles.

Watches known_faces/incoming/<folder>/ for uploads queued by the backend,
runs face count/size/blur/brightness/pose/passive-liveness checks, selects a
compact diverse template set, rejects duplicate faces, and writes accepted
profiles to known_faces/registry_active/.
"""

import json
import os
import re
import shutil
import time
from datetime import datetime
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
import psycopg2

from challenge import face_height, yaw_proxy


class EnrollmentManager:
    def __init__(self, config, recognizer, liveness_detector):
        self.config = config
        self.recognizer = recognizer
        self.liveness = liveness_detector
        self.incoming_path = getattr(config, 'ENROLLMENT_INCOMING_PATH', 'known_faces/incoming')
        self.registry_active_path = getattr(config, 'REGISTRY_ACTIVE_PATH', 'known_faces/registry_active')
        self.poll_seconds = float(getattr(config, 'ENROLLMENT_POLL_SECONDS', 2.0))
        self._last_poll = 0.0
        os.makedirs(self.incoming_path, exist_ok=True)
        os.makedirs(self.registry_active_path, exist_ok=True)

    # ------------------------------------------------------------------
    # Database helpers
    # ------------------------------------------------------------------
    def _db_connect(self):
        return psycopg2.connect(
            host=self.config.DB_HOST,
            port=self.config.DB_PORT,
            dbname=self.config.DB_NAME,
            user=self.config.DB_USER,
            password=self.config.DB_PASSWORD,
            connect_timeout=2,
        )

    def _claim(self, subject_key: str) -> bool:
        conn = None
        try:
            conn = self._db_connect()
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE face_enrollments
                    SET status = 'processing',
                        message = 'Running quality and liveness checks',
                        updated_at = NOW()
                    WHERE subject_key = %s
                      AND (
                        status = 'pending'
                        OR (status = 'processing' AND updated_at < NOW() - INTERVAL '90 seconds')
                      )
                    RETURNING subject_key
                    """,
                    (subject_key,),
                )
                claimed = cur.fetchone() is not None
            conn.commit()
            return claimed
        except Exception as exc:
            print(f"[Enrollment] Claim error for {subject_key}: {exc}")
            return False
        finally:
            if conn:
                conn.close()

    def _update_status(self, subject_key: str, status: str, message: str, template_count: int = 0):
        conn = None
        try:
            conn = self._db_connect()
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE face_enrollments
                    SET status = %s, message = %s, template_count = %s, updated_at = NOW()
                    WHERE subject_key = %s
                    """,
                    (status, message[:1000], int(template_count), subject_key),
                )
            conn.commit()
        except Exception as exc:
            print(f"[Enrollment] Status update error for {subject_key}: {exc}")
        finally:
            if conn:
                conn.close()

    # ------------------------------------------------------------------
    # Polling
    # ------------------------------------------------------------------
    def process_pending_if_due(self) -> bool:
        now = time.time()
        if (now - self._last_poll) < self.poll_seconds:
            return False
        self._last_poll = now
        return self.process_pending()

    def process_pending(self) -> bool:
        """Process pending incoming folders. Returns True if a profile changed."""
        changed = False
        if not os.path.isdir(self.incoming_path):
            return False
        for folder in sorted(os.listdir(self.incoming_path)):
            folder_path = os.path.join(self.incoming_path, folder)
            meta_path = os.path.join(folder_path, 'meta.json')
            if not os.path.isdir(folder_path) or not os.path.exists(meta_path):
                continue
            try:
                with open(meta_path, 'r', encoding='utf-8') as handle:
                    meta = json.load(handle)
                subject_key = meta.get('subject_key')
                if not subject_key:
                    continue
                if not self._claim(subject_key):
                    # Another worker claimed/processed it, or backend reset pending.
                    continue
                accepted, message, templates, template_meta = self._validate(folder_path, meta)
                if accepted:
                    self._write_profile(subject_key, meta, templates, template_meta)
                    self._archive_raw_images(meta, folder_path)
                    self._update_status(subject_key, 'accepted', message, len(templates))
                    changed = True
                    print(f"[Enrollment] ACCEPTED {subject_key}: {message}")
                else:
                    self._update_status(subject_key, 'rejected', message, 0)
                    print(f"[Enrollment] REJECTED {subject_key}: {message}")
                self._cleanup_incoming(folder_path)
            except Exception as exc:
                print(f"[Enrollment] Error processing {folder}: {exc}")
                subject_key = None
                try:
                    with open(meta_path, 'r', encoding='utf-8') as handle:
                        subject_key = json.load(handle).get('subject_key')
                except Exception:
                    pass
                if subject_key:
                    self._update_status(subject_key, 'rejected', f'Validation error: {exc}', 0)
                self._cleanup_incoming(folder_path)
        return changed

    @staticmethod
    def _cleanup_incoming(folder_path: str):
        try:
            if os.path.isdir(folder_path):
                shutil.rmtree(folder_path, ignore_errors=True)
        except Exception:
            pass

    # ------------------------------------------------------------------
    # Validation
    # ------------------------------------------------------------------
    def _validate(self, folder_path: str, meta: dict) -> Tuple[bool, str, List[np.ndarray], List[Dict]]:
        if not self.liveness.is_ready:
            return False, "Passive liveness model is unavailable (fail-closed).", [], []

        files = sorted(
            f for f in os.listdir(folder_path)
            if f.lower().endswith(('.jpg', '.jpeg', '.png'))
        )
        if len(files) < int(getattr(self.config, 'ENROLLMENT_MIN_FRAMES', 6)):
            return False, "Too few frames uploaded. Please capture the guided sequence again.", [], []

        pose_labels = meta.get('pose_labels') or []
        center_yaw_max = float(getattr(self.config, 'ENROLLMENT_CENTER_YAW_MAX', 0.35))
        turn_yaw_min = float(getattr(self.config, 'ENROLLMENT_TURN_YAW_MIN', 0.28))
        blur_threshold = float(getattr(self.config, 'ENROLLMENT_BLUR_THRESHOLD', 55.0))
        min_brightness = float(getattr(self.config, 'ENROLLMENT_MIN_BRIGHTNESS', 40.0))
        max_brightness = float(getattr(self.config, 'ENROLLMENT_MAX_BRIGHTNESS', 230.0))
        min_pass_ratio = float(getattr(self.config, 'ENROLLMENT_LIVENESS_PASS_RATIO', 0.6))
        min_live_frames = int(getattr(self.config, 'ENROLLMENT_MIN_LIVE_FRAMES', 4))
        min_accepted = int(getattr(self.config, 'ENROLLMENT_MIN_ACCEPTED', 6))

        candidates: List[Dict] = []
        qa_valid = 0
        live_passed = 0
        reasons: List[str] = []
        signs = []

        for idx, filename in enumerate(files):
            image_path = os.path.join(folder_path, filename)
            image = cv2.imread(image_path)
            if image is None:
                reasons.append(f"{filename}: unreadable")
                continue
            fh, fw = image.shape[:2]
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
            brightness = float(np.mean(gray))
            sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
            if brightness < min_brightness or brightness > max_brightness:
                reasons.append(f"{filename}: lighting out of range ({brightness:.0f})")
                continue
            if sharpness < blur_threshold:
                reasons.append(f"{filename}: too blurry ({sharpness:.0f})")
                continue

            detections = self.recognizer.detect_faces(image)
            if len(detections) != 1:
                reasons.append(f"{filename}: expected one face, found {len(detections)}")
                continue
            face = detections[0]
            x1, y1, x2, y2 = [float(v) for v in face['bbox']]
            bw, bh = max(1.0, x2 - x1), max(1.0, y2 - y1)
            required_px = max(90.0, float(min(fw, fh)) * float(getattr(self.config, 'ENROLLMENT_MIN_FACE_RATIO', 0.22)))
            if min(bw, bh) < required_px:
                reasons.append(f"{filename}: face too small ({bw:.0f}x{bh:.0f}, need {required_px:.0f})")
                continue

            kps = face.get('kps')
            yaw = yaw_proxy(kps)
            if yaw is None:
                reasons.append(f"{filename}: face landmarks unavailable")
                continue

            label = str(pose_labels[idx]) if idx < len(pose_labels) else ''
            if label == 'center' and abs(yaw) > center_yaw_max:
                reasons.append(f"{filename}: face not centered")
                continue
            if label in ('left', 'right') and abs(yaw) < turn_yaw_min * 0.75:
                reasons.append(f"{filename}: turn was not clear enough")
                continue

            qa_valid += 1
            liveness_result = self.liveness.check(image, (x1, y1, x2, y2))
            if not liveness_result.get('live'):
                reasons.append(f"{filename}: passive liveness failed ({liveness_result.get('score', 0):.2f})")
                continue
            live_passed += 1

            embedding = self.recognizer.embed_face(image, kps)
            if embedding is None:
                reasons.append(f"{filename}: embedding failed")
                continue

            quality = (
                min(1.0, sharpness / 150.0)
                * min(1.0, min(bw, bh) / 220.0 + 0.35)
                * float(liveness_result.get('score', 0.0))
                * max(0.45, 1.0 - abs(yaw) * 0.25)
            )
            if abs(yaw) >= turn_yaw_min:
                signs.append(1 if yaw > 0 else -1)
            candidates.append({
                'embedding': embedding,
                'quality': float(quality),
                'yaw': float(yaw),
                'sharpness': sharpness,
                'brightness': brightness,
                'score': float(face.get('score', 0.0)),
                'pose': 'turn' if abs(yaw) >= turn_yaw_min else 'center',
            })

        if qa_valid == 0:
            detail = "; ".join(reasons[:3])
            return False, f"No usable frames passed quality checks. {detail}", [], []

        live_ratio = live_passed / float(max(1, qa_valid))
        if live_passed < min_live_frames or live_ratio < min_pass_ratio:
            return (
                False,
                f"Liveness check failed: only {live_passed}/{qa_valid} valid frames passed passive liveness.",
                [],
                [],
            )

        if len(candidates) < min_accepted:
            detail = "; ".join(reasons[:3])
            return (
                False,
                f"Only {len(candidates)} usable live frames were found; at least {min_accepted} are required. {detail}",
                [],
                [],
            )

        # Guided pose diversity: require at least one centered frame and clear turns both ways.
        has_center = any(abs(item['yaw']) <= center_yaw_max for item in candidates)
        has_left = any(item['yaw'] <= -turn_yaw_min for item in candidates)
        has_right = any(item['yaw'] >= turn_yaw_min for item in candidates)
        if not (has_center and has_left and has_right):
            return (
                False,
                "Guided pose check failed. Keep your face centered, then turn clearly to both sides during capture.",
                [],
                [],
            )

        # Deduplicate and select best quality templates, while seeding at least one
        # strong left, right, and center view so one direction is never dropped.
        dedupe_cos = float(getattr(self.config, 'ENROLLMENT_DEDUPE_COSINE', 0.97))
        max_templates = int(getattr(self.config, 'ENROLLMENT_MAX_TEMPLATES', 12))
        ordered = sorted(candidates, key=lambda item: item['quality'], reverse=True)
        selected: List[Dict] = []

        def add_distinct(item: Dict) -> bool:
            for chosen in selected:
                if float(np.dot(item['embedding'], chosen['embedding'])) >= dedupe_cos:
                    return False
            selected.append(item)
            return True

        def best_from(predicate):
            for item in ordered:
                if predicate(item['yaw']):
                    return item
            return None

        for predicate in (
            lambda y: y <= -turn_yaw_min,
            lambda y: y >= turn_yaw_min,
            lambda y: abs(y) <= center_yaw_max,
        ):
            seed = best_from(predicate)
            if seed is not None:
                add_distinct(seed)

        for item in ordered:
            if len(selected) >= max_templates:
                break
            add_distinct(item)

        if len(selected) < min_accepted:
            return (
                False,
                f"Not enough distinct angles in the capture ({len(selected)} unique templates; need {min_accepted}).",
                [],
                [],
            )

        # Ensure the selected compact set still covers both turn directions.
        selected_yaws = [item['yaw'] for item in selected]
        if not (any(y <= -turn_yaw_min for y in selected_yaws) and any(y >= turn_yaw_min for y in selected_yaws)):
            return False, "Selected templates did not cover both head-turn directions.", [], []

        # Cross-account duplicate check against legacy + registry galleries.
        subject_key = meta.get('subject_key')
        duplicate_threshold = float(getattr(self.config, 'ENROLLMENT_DUPLICATE_THRESHOLD', 0.72))
        for item in selected:
            matched_key, score, matched_meta = self.recognizer.max_similarity_excluding(
                item['embedding'], exclude_identity=subject_key
            )
            if matched_key and score >= duplicate_threshold:
                matched_name = (matched_meta or {}).get('display_name', matched_key)
                return (
                    False,
                    f"This face is already enrolled to another profile ({matched_name}). Contact an administrator if this is an error.",
                    [],
                    [],
                )

        selected = sorted(selected, key=lambda item: item['yaw'])
        templates = [item['embedding'] for item in selected]
        template_meta = [
            {
                'quality': round(item['quality'], 4),
                'yaw': round(item['yaw'], 4),
                'pose': item['pose'],
                'sharpness': round(item['sharpness'], 2),
                'brightness': round(item['brightness'], 2),
                'detector_score': round(item['score'], 4),
            }
            for item in selected
        ]
        message = (
            f"Accepted {len(templates)} templates from {len(candidates)} valid live frames "
            f"({live_passed}/{qa_valid} frames passed liveness)."
        )
        return True, message, templates, template_meta

    def _archive_raw_images(self, meta: dict, source_folder: str):
        """Preserve captured pictures in known_faces/is_active/<Full Name>/.

        A .subject_key marker tells the recognizer that this folder is a new
        registry profile, so it is not loaded twice as a legacy name profile.
        """
        try:
            subject_key = str(meta.get('subject_key') or '')
            if not subject_key:
                return
            full_name = str(meta.get('full_name') or subject_key).strip()
            safe_name = re.sub(r'[<>:"/\\|?*]+', '_', full_name).strip(' .') or subject_key.replace(':', '_')
            active_root = getattr(
                self.config,
                'KNOWN_FACES_ACTIVE_PATH',
                os.path.join(getattr(self.config, 'KNOWN_FACES_PATH', 'known_faces'), 'is_active'),
            )
            os.makedirs(active_root, exist_ok=True)
            target = os.path.join(active_root, safe_name)
            marker_name = '.subject_key'
            marker_path = os.path.join(target, marker_name)

            if os.path.isdir(target):
                if os.path.exists(marker_path):
                    try:
                        with open(marker_path, 'r', encoding='utf-8') as handle:
                            existing = handle.read().strip()
                    except Exception:
                        existing = ''
                    if existing and existing != subject_key:
                        target = os.path.join(active_root, f"{safe_name} ({subject_key.replace(':', '_')})")
                else:
                    # Never overwrite an existing legacy name folder.
                    target = os.path.join(active_root, f"{safe_name} ({subject_key.replace(':', '_')})")

            temp_dir = target + '.tmp'
            if os.path.isdir(temp_dir):
                shutil.rmtree(temp_dir, ignore_errors=True)
            os.makedirs(temp_dir, exist_ok=True)
            copied = 0
            for filename in sorted(os.listdir(source_folder)):
                if not filename.lower().endswith(('.jpg', '.jpeg', '.png')):
                    continue
                src = os.path.join(source_folder, filename)
                if os.path.isfile(src):
                    shutil.copyfile(src, os.path.join(temp_dir, filename))
                    copied += 1
            with open(os.path.join(temp_dir, marker_name), 'w', encoding='utf-8') as handle:
                handle.write(subject_key + '\n')
            if os.path.isdir(target):
                shutil.rmtree(target, ignore_errors=True)
            os.replace(temp_dir, target)
            print(f"[Enrollment] Preserved {copied} captured images in is_active/{os.path.basename(target)}")
        except Exception as exc:
            print(f"[Enrollment] Warning: could not preserve raw images: {exc}")

    def _write_profile(self, subject_key: str, meta: dict, templates: List[np.ndarray], template_meta: List[Dict]):
        folder_name = subject_key.replace(':', '_')
        target_dir = os.path.join(self.registry_active_path, folder_name)
        temp_dir = target_dir + '.tmp'
        if os.path.isdir(temp_dir):
            shutil.rmtree(temp_dir, ignore_errors=True)
        os.makedirs(temp_dir, exist_ok=True)
        try:
            embeddings = np.vstack(templates).astype(np.float32)
            np.savez_compressed(
                os.path.join(temp_dir, 'templates.npz'),
                embeddings=embeddings,
                qualities=np.asarray([m['quality'] for m in template_meta], dtype=np.float32),
                yaws=np.asarray([m['yaw'] for m in template_meta], dtype=np.float32),
            )
            profile_meta = {
                'subject_key': subject_key,
                'user_type': meta.get('user_type'),
                'user_id': meta.get('user_id'),
                'full_name': meta.get('full_name'),
                'template_count': len(templates),
                'model': getattr(self.config, 'INSIGHTFACE_MODEL', 'buffalo_sc'),
                'accepted_at': datetime.now().isoformat(),
                'templates': template_meta,
            }
            with open(os.path.join(temp_dir, 'meta.json'), 'w', encoding='utf-8') as handle:
                json.dump(profile_meta, handle, indent=2)

            if os.path.isdir(target_dir):
                shutil.rmtree(target_dir, ignore_errors=True)
            os.replace(temp_dir, target_dir)
        except Exception:
            shutil.rmtree(temp_dir, ignore_errors=True)
            raise
