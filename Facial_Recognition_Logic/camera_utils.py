"""Small camera image-quality helpers (auto brightness normalization)."""

import cv2
import numpy as np


def compute_brightness_gain(mean_luma: float, target: float = 140.0, clipped_fraction: float = 0.0) -> float:
    """Return a gentle gain to compensate over- or under-exposed frames.

    Overexposed frames (high mean or clipped highlights) are darkened toward
    the target (limited to 0.60x). Underexposed frames are lifted (limited to
    1.60x to avoid amplifying noise). Normal frames are left untouched.
    """
    if mean_luma <= 1.0:
        return 1.0
    if mean_luma > 170.0:
        gain = max(0.60, min(1.0, target / mean_luma))
    elif mean_luma < 70.0:
        return float(min(1.60, max(1.0, 120.0 / mean_luma)))
    else:
        gain = 1.0
    if clipped_fraction > 0.12:
        clipped_limit = max(0.68, 1.0 - (clipped_fraction - 0.12) * 0.75)
        gain = min(gain, clipped_limit)
    return float(gain)


def apply_brightness_gain(frame: np.ndarray, gain: float) -> np.ndarray:
    """Apply a fast linear lookup-table gain to a BGR frame."""
    if frame is None or abs(gain - 1.0) < 0.015:
        return frame
    table = np.clip(np.arange(256, dtype=np.float32) * float(gain), 0, 255).astype(np.uint8)
    return cv2.LUT(frame, table)


def measure_frame_stats(frame: np.ndarray):
    """Fast average luma and clipped-highlight fraction on a downscaled copy."""
    if frame is None or frame.size == 0:
        return 0.0, 0.0
    small = cv2.resize(frame, (160, 90), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    return float(gray.mean()), float(np.mean(gray >= 245))


def measure_luma(frame: np.ndarray) -> float:
    """Fast average luma measurement on a downscaled copy."""
    return measure_frame_stats(frame)[0]
