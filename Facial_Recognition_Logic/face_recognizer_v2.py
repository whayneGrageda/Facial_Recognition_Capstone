"""Face recognition engine v2 - InsightFace (SCRFD + ArcFace) with registry support.

- Legacy gallery: known_faces/is_active/<full name>/*.jpg (read-only, not migrated)
- New gallery: known_faces/registry_active/<subject folder>/templates.npz + meta.json
- Detection can run at reduced cadence; embeddings are extracted on demand for
  scheduled tracks through embed_face().
- Hot reload picks up new/archived/deleted registry profiles without restart.
"""

import hashlib
import json
import os
import pickle
import time
from collections import defaultdict
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from insightface.app import FaceAnalysis
from insightface.utils import face_align


@dataclass
class MatchResult:
    name: str
    score: float
    margin: float
    second_score: float
    subject_key: Optional[str]
    source: str  # legacy | registry | unknown
    identity_key: str
    matched: bool


class FaceRecognizer:
    """InsightFace detector/recognizer with combined legacy + registry matching."""

    def __init__(self, config):
        self.config = config
        self.known_face_names: List[str] = []
        self.known_face_encodings: List[np.ndarray] = []
        self.known_encodings_numpy: Optional[np.ndarray] = None
        self.accounts: List[Dict] = []
        self.identity_groups: Dict[str, List[int]] = {}
        self._identity_meta: Dict[str, Dict] = {}
        self.faiss_index = None
        self.use_faiss = False

        model_name = getattr(config, 'INSIGHTFACE_MODEL', 'buffalo_sc')
        providers = self._get_providers()
        print(f"[v2] Initializing InsightFace ({model_name}) with {providers[0]}...")
        self.app = FaceAnalysis(name=model_name, providers=providers)
        det_size = (
            getattr(config, 'DET_SIZE_W', 640),
            getattr(config, 'DET_SIZE_H', 640),
        )
        det_thresh = getattr(config, 'DET_THRESHOLD', 0.5)
        self.app.prepare(ctx_id=0, det_thresh=det_thresh, det_size=det_size)
        self.rec_model = self.app.models.get('recognition')

        self.similarity_threshold = float(getattr(config, 'SIMILARITY_THRESHOLD', 0.36))
        self.min_confidence = float(getattr(config, 'MIN_CONFIDENCE', 0.45))
        self.match_margin = float(getattr(config, 'MATCH_MIN_MARGIN', 0.05))
        self.match_top_k = max(1, int(getattr(config, 'MATCH_TOP_K', 3)))
        self.max_faces = int(getattr(config, 'MAX_FACES_PER_FRAME', 10))
        self.roi_enabled = bool(getattr(config, 'ROI_DETECTION_ENABLED', True))
        self.roi_ratio = float(getattr(config, 'ROI_CROP_RATIO', 0.82))
        self.min_face_size_px = int(getattr(config, 'MIN_FACE_SIZE_PX', 48))

        cache_dir = getattr(config, 'MODEL_PATH', 'models')
        self.cache_file = os.path.join(cache_dir, 'face_encodings_cache_v2.pkl')
        self.cache_version = 'insightface_v2'

        self.active_path = getattr(
            config,
            'KNOWN_FACES_ACTIVE_PATH',
            os.path.join(getattr(config, 'KNOWN_FACES_PATH', 'known_faces'), 'is_active'),
        )
        self.registry_active_path = getattr(
            config,
            'REGISTRY_ACTIVE_PATH',
            os.path.join(getattr(config, 'KNOWN_FACES_PATH', 'known_faces'), 'registry_active'),
        )
        self.reload_interval = float(getattr(config, 'REGISTRY_RELOAD_INTERVAL', 2.0))

        self._loaded_registry_hash: str = ''
        self._loaded_legacy_hash: str = ''
        self._last_reload_check = 0.0

        self.load_known_faces()

    # ------------------------------------------------------------------
    # Providers and loading
    # ------------------------------------------------------------------
    def _get_providers(self) -> list:
        try:
            import onnxruntime
            available = onnxruntime.get_available_providers()
            if 'CUDAExecutionProvider' in available:
                print("[v2] GPU (CUDA) detected - using GPU acceleration")
                return ['CUDAExecutionProvider', 'CPUExecutionProvider']
        except ImportError:
            pass
        print("[v2] Using CPU execution")
        return ['CPUExecutionProvider']

    def load_known_faces(self):
        """Load legacy gallery (cache-aware) plus new registry templates."""
        self.known_face_names = []
        self.known_face_encodings = []
        self.accounts = []

        loaded_legacy_from_cache = self._load_from_cache()
        if not loaded_legacy_from_cache:
            self._load_legacy_from_disk()
            self._save_to_cache()

        self._loaded_legacy_hash = self._compute_content_hash(self.active_path)
        self._append_registry_templates()
        self._loaded_registry_hash = self._compute_registry_hash()
        self._rebuild_arrays()

        legacy_people = len({a['identity_key'] for a in self.accounts if a['source'] == 'legacy'})
        registry_people = len({a['identity_key'] for a in self.accounts if a['source'] == 'registry'})
        print(
            f"[v2] Loaded {len(self.known_face_encodings)} templates "
            f"({legacy_people} legacy people, {registry_people} registered subjects)"
        )

    def _load_legacy_from_disk(self):
        path = self.active_path
        print(f"[v2] Loading legacy faces from {path}...")
        if not os.path.exists(path):
            os.makedirs(path, exist_ok=True)
            return
        for person_name in sorted(os.listdir(path)):
            person_dir = os.path.join(path, person_name)
            if not os.path.isdir(person_dir):
                continue
            # New registry profiles keep a marked raw-image copy in is_active for
            # inspection/backups; their matchable templates come from registry_active.
            if os.path.exists(os.path.join(person_dir, '.subject_key')):
                continue
            count = 0
            for filename in sorted(os.listdir(person_dir)):
                if not filename.lower().endswith(('.jpg', '.jpeg', '.png')):
                    continue
                filepath = os.path.join(person_dir, filename)
                try:
                    img = cv2.imread(filepath)
                    if img is None:
                        continue
                    faces = self.app.get(img)
                    if not faces:
                        continue
                    face = max(
                        faces,
                        key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]),
                    )
                    embedding = face.normed_embedding
                    if embedding is not None:
                        self.known_face_encodings.append(
                            np.asarray(embedding, dtype=np.float32).reshape(-1)
                        )
                        self.known_face_names.append(person_name)
                        self.accounts.append({
                            'identity_key': f'legacy:{person_name}',
                            'display_name': person_name,
                            'subject_key': None,
                            'source': 'legacy',
                            'user_type': None,
                            'user_id': None,
                        })
                        count += 1
                except Exception as exc:
                    print(f"[v2] Error loading {filepath}: {exc}")
            if count:
                print(f"  Loaded {count} images for {person_name}")

    def _append_registry_templates(self):
        """Load accepted subject templates generated by enrollment validation."""
        path = self.registry_active_path
        if not os.path.isdir(path):
            return
        for folder in sorted(os.listdir(path)):
            folder_path = os.path.join(path, folder)
            if not os.path.isdir(folder_path):
                continue
            npz_path = os.path.join(folder_path, 'templates.npz')
            meta_path = os.path.join(folder_path, 'meta.json')
            if not (os.path.exists(npz_path) and os.path.exists(meta_path)):
                continue
            try:
                with open(meta_path, 'r', encoding='utf-8') as handle:
                    meta = json.load(handle)
                data = np.load(npz_path)
                embeddings = np.asarray(data['embeddings'], dtype=np.float32)
                if embeddings.ndim == 1:
                    embeddings = embeddings.reshape(1, -1)
                subject_key = meta.get('subject_key')
                if not subject_key:
                    continue
                display_name = meta.get('full_name') or subject_key
                for row in embeddings:
                    norm = float(np.linalg.norm(row))
                    if norm < 1e-6:
                        continue
                    self.known_face_encodings.append((row / norm).astype(np.float32))
                    self.known_face_names.append(display_name)
                    self.accounts.append({
                        'identity_key': subject_key,
                        'display_name': display_name,
                        'subject_key': subject_key,
                        'source': 'registry',
                        'user_type': meta.get('user_type'),
                        'user_id': meta.get('user_id'),
                    })
            except Exception as exc:
                print(f"[v2] Failed loading registry profile {folder}: {exc}")

    def _rebuild_arrays(self):
        if not self.known_face_encodings:
            self.known_encodings_numpy = None
            self.identity_groups = {}
            self._identity_meta = {}
            return
        stacked = []
        for enc in self.known_face_encodings:
            vec = np.asarray(enc, dtype=np.float32).reshape(-1)
            norm = float(np.linalg.norm(vec))
            if norm > 1e-6:
                stacked.append(vec / norm)
            else:
                stacked.append(vec)
        self.known_encodings_numpy = np.vstack(stacked).astype(np.float32)

        groups = defaultdict(list)
        meta = {}
        for index, account in enumerate(self.accounts):
            key = account['identity_key']
            groups[key].append(index)
            if key not in meta:
                meta[key] = account
        self.identity_groups = dict(groups)
        self._identity_meta = meta

    # ------------------------------------------------------------------
    # Cache (legacy gallery only)
    # ------------------------------------------------------------------
    def _load_from_cache(self) -> bool:
        try:
            if not os.path.exists(self.cache_file):
                return False
            with open(self.cache_file, 'rb') as handle:
                data = pickle.load(handle)
            if data.get('version') != self.cache_version:
                return False
            encodings = [np.asarray(enc, dtype=np.float32) for enc in data.get('encodings', [])]
            names = data.get('names', [])
            if len(encodings) != len(names):
                return False
            current_hash = self._compute_content_hash(self.active_path)
            cached_hash = data.get('content_hash', '')
            if cached_hash and current_hash != cached_hash:
                return False
            for enc, name in zip(encodings, names):
                self.known_face_encodings.append(enc)
                self.known_face_names.append(name)
                self.accounts.append({
                    'identity_key': f'legacy:{name}',
                    'display_name': name,
                    'subject_key': None,
                    'source': 'legacy',
                    'user_type': None,
                    'user_id': None,
                })
            print(f"[v2] Loaded {len(names)} legacy templates from cache")
            return True
        except Exception as exc:
            print(f"[v2] Cache load failed: {exc}")
            return False

    def _save_to_cache(self):
        try:
            os.makedirs(os.path.dirname(self.cache_file) or '.', exist_ok=True)
            data = {
                'version': self.cache_version,
                'encodings': [enc.astype(np.float32) for enc in self.known_face_encodings],
                'names': list(self.known_face_names),
                'content_hash': self._compute_content_hash(self.active_path),
            }
            with open(self.cache_file, 'wb') as handle:
                pickle.dump(data, handle)
        except Exception as exc:
            print(f"[v2] Cache save failed: {exc}")

    def _compute_content_hash(self, directory: str) -> str:
        hasher = hashlib.md5()
        try:
            if not os.path.isdir(directory):
                return ''
            for person_name in sorted(os.listdir(directory)):
                person_dir = os.path.join(directory, person_name)
                if not os.path.isdir(person_dir):
                    continue
                if os.path.exists(os.path.join(person_dir, '.subject_key')):
                    continue
                hasher.update(person_name.encode())
                for fname in sorted(os.listdir(person_dir)):
                    if fname.lower().endswith(('.jpg', '.jpeg', '.png')):
                        fpath = os.path.join(person_dir, fname)
                        stat = os.stat(fpath)
                        hasher.update(f"{fname}:{stat.st_size}:{stat.st_mtime_ns}".encode())
        except Exception:
            return ''
        return hasher.hexdigest()

    def _compute_registry_hash(self) -> str:
        hasher = hashlib.md5()
        try:
            if not os.path.isdir(self.registry_active_path):
                return ''
            for folder in sorted(os.listdir(self.registry_active_path)):
                folder_path = os.path.join(self.registry_active_path, folder)
                if not os.path.isdir(folder_path):
                    continue
                hasher.update(folder.encode())
                for fname in ('templates.npz', 'meta.json'):
                    fpath = os.path.join(folder_path, fname)
                    if os.path.exists(fpath):
                        stat = os.stat(fpath)
                        hasher.update(f"{fname}:{stat.st_size}:{stat.st_mtime_ns}".encode())
        except Exception:
            return ''
        return hasher.hexdigest()

    def maybe_reload(self, force: bool = False) -> bool:
        """Hot-reload registry or legacy gallery if files changed."""
        now = time.time()
        if not force and (now - self._last_reload_check) < self.reload_interval:
            return False
        self._last_reload_check = now

        legacy_hash = self._compute_content_hash(self.active_path)
        registry_hash = self._compute_registry_hash()
        if not force and legacy_hash == self._loaded_legacy_hash and registry_hash == self._loaded_registry_hash:
            return False

        print("[v2] Gallery change detected - hot reloading...")
        self.load_known_faces()
        return True

    def reload_faces(self):
        if os.path.exists(self.cache_file):
            try:
                os.remove(self.cache_file)
            except Exception as exc:
                print(f"[v2] Failed to delete cache: {exc}")
        self.load_known_faces()

    # ------------------------------------------------------------------
    # Detection / embedding
    # ------------------------------------------------------------------
    def _raw_detect(self, image: np.ndarray):
        bboxes, kpss = self.app.det_model.detect(image, max_num=0, metric='default')
        results = []
        if bboxes is None or len(bboxes) == 0:
            return results
        for index in range(len(bboxes)):
            row = bboxes[index]
            kps = kpss[index] if kpss is not None else None
            results.append({
                'bbox': np.asarray(row[:4], dtype=np.float32),
                'score': float(row[4]),
                'kps': None if kps is None else np.asarray(kps, dtype=np.float32),
            })
        return results

    @staticmethod
    def _nms_detections(detections: List[dict], iou_threshold: float = 0.4) -> List[dict]:
        def iou(a, b):
            x1, y1 = max(a[0], b[0]), max(a[1], b[1])
            x2, y2 = min(a[2], b[2]), min(a[3], b[3])
            inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
            if inter <= 0:
                return 0.0
            aa = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
            bb = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
            denom = aa + bb - inter
            return float(inter / denom) if denom > 0 else 0.0

        ordered = sorted(detections, key=lambda d: d['score'], reverse=True)
        kept = []
        for det in ordered:
            if any(iou(det['bbox'], existing['bbox']) > iou_threshold for existing in kept):
                continue
            kept.append(det)
        return kept

    def detect_faces(self, frame: np.ndarray) -> List[dict]:
        """Detect faces with optional center-ROI zoom for small faces."""
        detections = self._raw_detect(frame)
        fh, fw = frame.shape[:2]
        # Only run the extra center-ROI pass when there is no already-large face.
        # This keeps normal recognition fast while still helping small/distant faces.
        has_large_face = any(
            min(float(det['bbox'][2] - det['bbox'][0]), float(det['bbox'][3] - det['bbox'][1])) >= 120.0
            for det in detections
        )
        if (
            self.roi_enabled
            and not has_large_face
            and self.roi_ratio < 0.99
            and fw >= 480
            and fh >= 320
        ):
            crop_w = int(fw * self.roi_ratio)
            crop_h = int(fh * self.roi_ratio)
            x0 = max(0, (fw - crop_w) // 2)
            y0 = max(0, (fh - crop_h) // 2)
            roi = frame[y0:y0 + crop_h, x0:x0 + crop_w]
            roi_dets = self._raw_detect(roi)
            for det in roi_dets:
                det['bbox'] = det['bbox'] + np.array([x0, y0, x0, y0], dtype=np.float32)
                if det['kps'] is not None:
                    det['kps'] = det['kps'] + np.array([x0, y0], dtype=np.float32)
            detections.extend(roi_dets)

        detections = self._nms_detections(detections)
        # Keep a small sorted candidate set; tracker enforces primary capacity.
        detections.sort(key=lambda d: d['score'], reverse=True)
        return detections[: max(self.max_faces * 2, self.max_faces)]

    def embed_face(self, frame: np.ndarray, kps: np.ndarray) -> Optional[np.ndarray]:
        """Extract a normalized embedding for a detected face keypoint set."""
        if kps is None:
            return None
        try:
            aligned = face_align.norm_crop(frame, landmark=kps, image_size=112)
            rec_model = self.rec_model or self.app.models.get('recognition')
            if rec_model is None:
                return None
            feature = rec_model.get_feat(aligned).flatten()
            feature = np.asarray(feature, dtype=np.float32)
            norm = float(np.linalg.norm(feature))
            if norm < 1e-6:
                return None
            return feature / norm
        except Exception as exc:
            print(f"[v2] Embedding error: {exc}")
            return None

    # ------------------------------------------------------------------
    # Matching
    # ------------------------------------------------------------------
    def match_embedding(self, feature: np.ndarray) -> MatchResult:
        if self.known_encodings_numpy is None or not self.identity_groups or feature is None:
            return MatchResult('Unknown', 0.0, 0.0, 0.0, None, 'unknown', '', False)

        feature = np.asarray(feature, dtype=np.float32).reshape(-1)
        norm = float(np.linalg.norm(feature))
        if norm > 1e-6:
            feature = feature / norm

        similarities = self.known_encodings_numpy @ feature
        identity_scores = []
        for identity_key, indices in self.identity_groups.items():
            values = np.sort(similarities[indices])[::-1]
            top_values = values[: self.match_top_k]
            score = float(np.mean(top_values))
            identity_scores.append((identity_key, score))

        identity_scores.sort(key=lambda item: item[1], reverse=True)
        best_key, best_score = identity_scores[0]
        second_score = identity_scores[1][1] if len(identity_scores) > 1 else 0.0
        margin = best_score - second_score
        meta = self._identity_meta.get(best_key, {})
        threshold = max(self.similarity_threshold, self.min_confidence)
        matched = bool(best_score >= threshold and (len(identity_scores) == 1 or margin >= self.match_margin))

        return MatchResult(
            name=meta.get('display_name', 'Unknown') if matched else 'Unknown',
            score=best_score,
            margin=margin,
            second_score=second_score,
            subject_key=meta.get('subject_key') if matched else None,
            source=meta.get('source', 'unknown') if matched else 'unknown',
            identity_key=best_key if matched else '',
            matched=matched,
        )

    def max_similarity_excluding(self, feature: np.ndarray, exclude_identity: Optional[str] = None) -> Tuple[str, float, Optional[dict]]:
        """Return best single-template similarity for duplicate-account checks."""
        if self.known_encodings_numpy is None:
            return '', 0.0, None
        feature = np.asarray(feature, dtype=np.float32).reshape(-1)
        norm = float(np.linalg.norm(feature))
        if norm > 1e-6:
            feature = feature / norm
        similarities = self.known_encodings_numpy @ feature
        best_key, best_score = '', -1.0
        for identity_key, indices in self.identity_groups.items():
            if exclude_identity and identity_key == exclude_identity:
                continue
            score = float(np.max(similarities[indices]))
            if score > best_score:
                best_key, best_score = identity_key, score
        return best_key, best_score, self._identity_meta.get(best_key)

    # ------------------------------------------------------------------
    # Backward-compatible full-frame API
    # ------------------------------------------------------------------
    def recognize_faces(self, frame: np.ndarray) -> Tuple[List[Tuple[int, int, int, int]], List[str], List[float]]:
        detections = self.detect_faces(frame)
        locations, names, confidences = [], [], []
        for det in detections[: self.max_faces]:
            x1, y1, x2, y2 = det['bbox']
            h, w = frame.shape[:2]
            top = max(0, int(y1))
            left = max(0, int(x1))
            right = min(w - 1, int(x2))
            bottom = min(h - 1, int(y2))
            if (bottom - top) < self.min_face_size_px or (right - left) < self.min_face_size_px:
                locations.append((top, right, bottom, left))
                names.append('Too Far')
                confidences.append(0.0)
                continue
            feature = self.embed_face(frame, det['kps'])
            match = self.match_embedding(feature) if feature is not None else MatchResult(
                'Unknown', 0.0, 0.0, 0.0, None, 'unknown', '', False
            )
            locations.append((top, right, bottom, left))
            names.append(match.name)
            confidences.append(match.score)
        return locations, names, confidences

    def get_known_faces_count(self) -> int:
        return len(self.identity_groups)
