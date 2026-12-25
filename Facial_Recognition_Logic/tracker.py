"""Lightweight ByteTrack-inspired multi-object tracker.

Keeps up to MAX_FACES_PER_FRAME primary tracks alive at camera frame rate with
constant-velocity prediction between detections. High-score detections are
matched first, then low-score detections fill leftover tracks. No external
tracking dependency is required.
"""

from dataclasses import dataclass, field
from typing import List, Optional, Tuple

import numpy as np

try:
    from scipy.optimize import linear_sum_assignment
except Exception:  # pragma: no cover - fallback handles missing scipy
    linear_sum_assignment = None


def iou_xyxy(a, b) -> float:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    inter_x1 = max(ax1, bx1)
    inter_y1 = max(ay1, by1)
    inter_x2 = min(ax2, bx2)
    inter_y2 = min(ay2, by2)
    iw = max(0.0, inter_x2 - inter_x1)
    ih = max(0.0, inter_y2 - inter_y1)
    inter = iw * ih
    if inter <= 0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    denom = area_a + area_b - inter
    return float(inter / denom) if denom > 0 else 0.0


@dataclass
class Detection:
    bbox: np.ndarray  # x1, y1, x2, y2
    score: float
    kps: Optional[np.ndarray] = None


@dataclass
class Track:
    track_id: int
    bbox: np.ndarray
    score: float
    kps: Optional[np.ndarray]
    created_at: float
    last_seen: float
    last_prediction_at: float
    velocity: np.ndarray = field(default_factory=lambda: np.zeros(4, dtype=np.float32))
    hit_count: int = 1
    missing_since_detection: int = 0
    matched_this_cycle: bool = False

    def predict_to(self, now: float):
        dt = max(0.0, min(now - self.last_prediction_at, 0.5))
        if dt > 0 and np.any(self.velocity):
            self.bbox = self.bbox + self.velocity * dt
            self.bbox[0] = max(0.0, self.bbox[0])
            self.bbox[1] = max(0.0, self.bbox[1])
            self.bbox[2] = max(self.bbox[0] + 1.0, self.bbox[2])
            self.bbox[3] = max(self.bbox[1] + 1.0, self.bbox[3])
        self.last_prediction_at = now

    def update(self, det: Detection, now: float):
        old_bbox = self.bbox.copy()
        old_time = self.last_seen
        new_bbox = np.asarray(det.bbox, dtype=np.float32).copy()
        dt = max(1e-3, now - old_time)
        old_center = np.array([(old_bbox[0] + old_bbox[2]) / 2, (old_bbox[1] + old_bbox[3]) / 2])
        new_center = np.array([(new_bbox[0] + new_bbox[2]) / 2, (new_bbox[1] + new_bbox[3]) / 2])
        old_size = np.array([old_bbox[2] - old_bbox[0], old_bbox[3] - old_bbox[1]])
        new_size = np.array([new_bbox[2] - new_bbox[0], new_bbox[3] - new_bbox[1]])
        measured = np.array([
            (new_center[0] - old_center[0]) / dt,
            (new_center[1] - old_center[1]) / dt,
            (new_size[0] - old_size[0]) / dt,
            (new_size[1] - old_size[1]) / dt,
        ], dtype=np.float32)
        self.velocity = 0.5 * self.velocity + 0.5 * measured
        self.bbox = new_bbox
        self.score = float(det.score)
        self.kps = det.kps
        self.last_seen = now
        self.last_prediction_at = now
        self.hit_count += 1
        self.missing_since_detection = 0


class ByteTrackLite:
    """Small ByteTrack-style tracker with primary-track capacity."""

    def __init__(
        self,
        max_tracks: int = 10,
        high_thresh: float = 0.5,
        low_thresh: float = 0.3,
        iou_threshold: float = 0.25,
        max_age_seconds: float = 0.7,
    ):
        self.max_tracks = max(1, int(max_tracks))
        self.high_thresh = float(high_thresh)
        self.low_thresh = min(float(low_thresh), self.high_thresh)
        self.iou_threshold = float(iou_threshold)
        self.max_age_seconds = float(max_age_seconds)
        self.tracks: List[Track] = []
        self._next_id = 1
        self.overflow_count = 0

    @staticmethod
    def _match(tracks: List[Track], detections: List[Detection], threshold: float):
        if not tracks or not detections:
            return [], list(range(len(tracks))), list(range(len(detections)))
        valid = np.zeros((len(tracks), len(detections)), dtype=bool)
        similarity = np.zeros((len(tracks), len(detections)), dtype=np.float32)
        for ti, track in enumerate(tracks):
            tcx, tcy = (track.bbox[0] + track.bbox[2]) / 2.0, (track.bbox[1] + track.bbox[3]) / 2.0
            tdiag = max(1.0, float(np.hypot(track.bbox[2] - track.bbox[0], track.bbox[3] - track.bbox[1])))
            tarea = max(1.0, float((track.bbox[2] - track.bbox[0]) * (track.bbox[3] - track.bbox[1])))
            for di, det in enumerate(detections):
                overlap = iou_xyxy(track.bbox, det.bbox)
                if overlap >= threshold:
                    similarity[ti, di] = overlap
                    valid[ti, di] = True
                    continue
                # Fast-motion fallback: accept the predicted box if the face moved
                # a short distance and its apparent size stayed plausible.
                dcx = (det.bbox[0] + det.bbox[2]) / 2.0 - tcx
                dcy = (det.bbox[1] + det.bbox[3]) / 2.0 - tcy
                dist_norm = float(np.hypot(dcx, dcy)) / tdiag
                darea = max(1.0, float((det.bbox[2] - det.bbox[0]) * (det.bbox[3] - det.bbox[1])))
                size_ratio = min(tarea, darea) / max(tarea, darea)
                if dist_norm <= 1.9 and size_ratio >= 0.30:
                    similarity[ti, di] = threshold + 0.35 * (1.0 - dist_norm / 1.9)
                    valid[ti, di] = True

        matched_pairs = []
        if linear_sum_assignment is not None:
            cost = 1.0 - similarity
            row_ind, col_ind = linear_sum_assignment(cost)
            for r, c in zip(row_ind.tolist(), col_ind.tolist()):
                if valid[r, c]:
                    matched_pairs.append((r, c))
        else:
            flat_order = np.dstack(np.unravel_index(np.argsort(-similarity.ravel()), similarity.shape))[0]
            used_r, used_c = set(), set()
            for r, c in flat_order:
                if r in used_r or c in used_c or not valid[r, c]:
                    continue
                matched_pairs.append((int(r), int(c)))
                used_r.add(int(r))
                used_c.add(int(c))

        matched_r = {r for r, _ in matched_pairs}
        matched_c = {c for _, c in matched_pairs}
        unmatched_tracks = [i for i in range(len(tracks)) if i not in matched_r]
        unmatched_dets = [i for i in range(len(detections)) if i not in matched_c]
        return matched_pairs, unmatched_tracks, unmatched_dets

    def update(self, detections: List[Detection], now: float, frame_size: Optional[Tuple[int, int]] = None):
        for track in self.tracks:
            track.predict_to(now)
            track.matched_this_cycle = False

        high = [d for d in detections if d.score >= self.high_thresh]
        low = [d for d in detections if self.low_thresh <= d.score < self.high_thresh]

        matched, unmatched_track_idx, unmatched_high_idx = self._match(self.tracks, high, self.iou_threshold)
        for ti, di in matched:
            self.tracks[ti].update(high[di], now)
            self.tracks[ti].matched_this_cycle = True

        remaining_tracks = [self.tracks[i] for i in unmatched_track_idx]
        low_matched, _, _ = self._match(remaining_tracks, low, max(0.1, self.iou_threshold * 0.6))
        for ti, di in low_matched:
            remaining_tracks[ti].update(low[di], now)
            remaining_tracks[ti].matched_this_cycle = True

        # Age out stale tracks
        self.tracks = [
            t for t in self.tracks
            if (now - t.last_seen) <= self.max_age_seconds
        ]
        for t in self.tracks:
            if not t.matched_this_cycle:
                # tracks unmatched in this detection cycle count as briefly missing
                pass

        unmatched_high = [high[i] for i in unmatched_high_idx]

        # Prefer larger, more central faces if capacity is tight.
        def priority(det: Detection):
            x1, y1, x2, y2 = det.bbox
            area = max(0.0, x2 - x1) * max(0.0, y2 - y1)
            bonus = 1.0
            if frame_size:
                fw, fh = frame_size
                cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
                dist = np.sqrt(((cx - fw / 2.0) / max(fw, 1)) ** 2 + ((cy - fh / 2.0) / max(fh, 1)) ** 2)
                bonus = 1.0 + max(0.0, 0.6 - dist)
            return area * max(0.1, det.score) * bonus

        unmatched_high.sort(key=priority, reverse=True)
        overflow = 0
        for det in unmatched_high:
            if len(self.tracks) >= self.max_tracks:
                overflow += 1
                continue
            self.tracks.append(
                Track(
                    track_id=self._next_id,
                    bbox=np.asarray(det.bbox, dtype=np.float32).copy(),
                    score=float(det.score),
                    kps=det.kps,
                    created_at=now,
                    last_seen=now,
                    last_prediction_at=now,
                )
            )
            self._next_id += 1

        # Extra detections beyond detection result list vs capacity
        self.overflow_count = overflow + len(low_matched) * 0  # low detections never create tracks
        return self.tracks, self.overflow_count

    def predict(self, now: float) -> List[Track]:
        """Move existing boxes between detection cycles."""
        for track in self.tracks:
            track.predict_to(now)
            track.matched_this_cycle = False
        self.tracks = [t for t in self.tracks if (now - t.last_seen) <= self.max_age_seconds]
        return self.tracks
