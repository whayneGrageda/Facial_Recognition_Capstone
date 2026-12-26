"""Deterministic local face anti-spoofing using MiniFASNet ONNX.

Fail-closed behavior:
- Missing/unreadable model or any inference error returns not-live and records
  the error so callers can block attendance and raise an alert.
- Preprocessing matches the reference MiniFASNetV2 ONNX pipeline: BGR float32
  0-255 crop, scale-limited face context, no channel swap or external scaling.
"""

import os
import urllib.request
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np


def aggregate_scores(scores: List[float], method: str = 'max') -> float:
    """Aggregate augmented-view liveness probabilities."""
    if not scores:
        return 0.0
    if method == 'mean':
        return float(np.mean(scores))
    if method == 'median':
        return float(np.median(scores))
    return float(np.max(scores))


class LivenessDetector:
    """Passive multi-crop / flip test-time-augmented MiniFASNet detector."""

    def __init__(
        self,
        model_dir: str = 'models',
        threshold: float = 0.7,
        scales: Optional[List[float]] = None,
        aggregate: str = 'max',
    ):
        self.model_dir = model_dir
        self.threshold = float(threshold)
        self.scales = list(scales) if scales else [2.7]
        self.aggregate = aggregate if aggregate in ('max', 'mean', 'median') else 'max'
        self.model_path = os.path.join(model_dir, 'MiniFASNetV2.onnx')
        self.session = None
        self.is_ready = False
        self.load_error: Optional[str] = None
        self.input_name = None
        self.output_name = None
        self.input_size = (80, 80)

        self._ensure_model_exists()

        try:
            import onnxruntime as ort

            available = ort.get_available_providers()
            providers = []
            if 'CUDAExecutionProvider' in available:
                providers.append('CUDAExecutionProvider')
            providers.append('CPUExecutionProvider')
            self.session = ort.InferenceSession(self.model_path, providers=providers)
            input_cfg = self.session.get_inputs()[0]
            self.input_name = input_cfg.name
            self.output_name = self.session.get_outputs()[0].name
            shape = input_cfg.shape
            if len(shape) >= 4 and isinstance(shape[2], int) and isinstance(shape[3], int):
                self.input_size = (shape[3], shape[2])  # (width, height)
            self.is_ready = True
            print(f"[Liveness] MiniFASNetV2 ready on {self.session.get_providers()[0]} ({self.model_path})")
        except Exception as exc:  # fail closed
            self.load_error = f"{type(exc).__name__}: {exc}"
            print(f"[Liveness] FAIL-CLOSED: model could not be loaded: {self.load_error}")

    def _ensure_model_exists(self):
        """Download the ONNX model if missing; failure keeps detector not ready."""
        if os.path.exists(self.model_path):
            return
        print(f"[Liveness] Downloading MiniFASNetV2.onnx to {self.model_path}...")
        os.makedirs(self.model_dir, exist_ok=True)
        url = "https://github.com/yakhyo/face-anti-spoofing/releases/download/weights/MiniFASNetV2.onnx"
        try:
            urllib.request.urlretrieve(url, self.model_path)
            print("[Liveness] Download complete.")
        except Exception as exc:
            print(f"[Liveness] Download failed: {exc}")

    @staticmethod
    def _xyxy_to_xywh(bbox) -> Tuple[int, int, int, int]:
        x1, y1, x2, y2 = [float(v) for v in bbox]
        return int(x1), int(y1), int(max(1, x2 - x1)), int(max(1, y2 - y1))

    def get_crop(self, frame: np.ndarray, bbox, scale: float = 2.7) -> np.ndarray:
        """Crop face with context using xyxy bbox. Scale is capped by frame bounds."""
        src_h, src_w = frame.shape[:2]
        x, y, box_w, box_h = self._xyxy_to_xywh(bbox)
        capped_scale = min((src_h - 1) / box_h, (src_w - 1) / box_w, float(scale))
        new_w = max(1.0, box_w * capped_scale)
        new_h = max(1.0, box_h * capped_scale)
        center_x = x + box_w / 2.0
        center_y = y + box_h / 2.0
        x1 = max(0, int(center_x - new_w / 2.0))
        y1 = max(0, int(center_y - new_h / 2.0))
        x2 = min(src_w - 1, int(center_x + new_w / 2.0))
        y2 = min(src_h - 1, int(center_y + new_h / 2.0))
        crop = frame[y1:y2 + 1, x1:x2 + 1]
        if crop.size == 0:
            return np.empty((0, 0, 3), dtype=np.uint8)
        return cv2.resize(crop, self.input_size)

    def _preprocess(self, face: np.ndarray) -> np.ndarray:
        face = face.astype(np.float32)
        face = np.transpose(face, (2, 0, 1))
        face = np.expand_dims(face, axis=0)
        return face

    @staticmethod
    def _softmax(logits: np.ndarray) -> np.ndarray:
        shifted = logits - np.max(logits, axis=1, keepdims=True)
        exp = np.exp(shifted)
        return exp / np.sum(exp, axis=1, keepdims=True)

    def check(self, frame: np.ndarray, bbox_xyxy) -> Dict:
        """Return liveness details for a face bbox in x1,y1,x2,y2 format."""
        if not self.is_ready or self.session is None:
            return {
                'live': False,
                'score': 0.0,
                'threshold': self.threshold,
                'error': self.load_error or 'model_not_ready',
                'scores': [],
            }

        try:
            x1, y1, x2, y2 = [int(v) for v in bbox_xyxy]
            h, w = frame.shape[:2]
            if x2 <= x1 or y2 <= y1 or x1 < 0 or y1 < 0 or x2 > w or y2 > h:
                return {
                    'live': False,
                    'score': 0.0,
                    'threshold': self.threshold,
                    'error': 'invalid_bbox',
                    'scores': [],
                }

            crop_bbox = (x1, y1, x2, y2)
            scores: List[float] = []
            for scale in self.scales:
                crop = self.get_crop(frame, crop_bbox, scale=scale)
                if crop.size == 0:
                    continue
                # Normalize strongly over/under-exposed crops before classification.
                gray_crop = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
                mean = float(gray_crop.mean())
                clipped = float(np.mean(gray_crop >= 245))
                if mean > 165.0 or clipped > 0.12 or (0.0 < mean < 55.0):
                    if mean > 165.0:
                        gain = max(0.60, min(1.0, 135.0 / mean))
                    elif mean < 55.0:
                        gain = max(1.0, min(1.75, 135.0 / max(mean, 20.0)))
                    else:
                        gain = 1.0
                    if clipped > 0.12:
                        gain = min(gain, max(0.66, 1.0 - (clipped - 0.12) * 0.75))
                    table = np.clip(np.arange(256, dtype=np.float32) * gain, 0, 255).astype(np.uint8)
                    crop = cv2.LUT(crop, table)
                for flip in (False, True):
                    if flip:
                        crop = cv2.flip(crop, 1)
                    tensor = self._preprocess(crop)
                    outputs = self.session.run([self.output_name], {self.input_name: tensor})
                    probs = self._softmax(np.asarray(outputs[0]))
                    # Binary [fake, real] or 3-class [fake-print, real, fake-replay]
                    real_index = 1 if probs.shape[1] > 1 else 0
                    scores.append(float(probs[0, real_index]))

            if not scores:
                return {
                    'live': False,
                    'score': 0.0,
                    'threshold': self.threshold,
                    'error': 'empty_crop',
                    'scores': [],
                }

            # MiniFASNetV2 is trained around the 2.7x crop scale. The aggregation
            # method is configurable for calibration ('max' default, or mean/median).
            # A single view can be unstable for genuine faces; both views of a
            # screen/print should remain low. Evaluate on attack data before changing.
            score = aggregate_scores(scores, self.aggregate)
            return {
                'live': score >= self.threshold,
                'score': score,
                'aggregate': self.aggregate,
                'mean_score': float(np.mean(scores)),
                'median_score': float(np.median(scores)),
                'min_score': float(np.min(scores)),
                'max_score': float(np.max(scores)),
                'threshold': self.threshold,
                'error': None,
                'scores': [round(s, 4) for s in scores],
            }
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"
            print(f"[Liveness] Inference error (fail closed): {error}")
            return {
                'live': False,
                'score': 0.0,
                'threshold': self.threshold,
                'error': error,
                'scores': [],
            }

    def is_live(self, frame: np.ndarray, bbox: tuple) -> Tuple[bool, float]:
        """Compatibility wrapper. bbox is expected in x1,y1,x2,y2 format."""
        result = self.check(frame, bbox)
        return bool(result['live']), float(result['score'])
