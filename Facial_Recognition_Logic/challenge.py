"""Landmark-based randomized active liveness challenges for the gate."""

import secrets
from typing import Dict, List, Optional, Tuple

import numpy as np

CHALLENGE_STEPS = {
    'turn_left': 'TURN HEAD LEFT',
    'turn_right': 'TURN HEAD RIGHT',
    'move_closer': 'MOVE CLOSER',
    'move_away': 'STEP BACK',
}


def yaw_proxy(kps) -> Optional[float]:
    """Estimate horizontal head yaw from 5-point InsightFace keypoints.

    Positive means nose shifted toward image-right relative to the eye line.
    """
    if kps is None:
        return None
    pts = np.asarray(kps, dtype=np.float32)
    if pts.shape[0] < 3:
        return None
    left_eye, right_eye, nose = pts[0], pts[1], pts[2]
    eye_mid = (left_eye + right_eye) / 2.0
    eye_dist = float(np.linalg.norm(right_eye - left_eye))
    if eye_dist < 1e-3:
        return None
    return float((nose[0] - eye_mid[0]) / eye_dist)


def face_height(bbox) -> float:
    return float(max(1.0, bbox[3] - bbox[1]))


class ChallengeSession:
    """Two-step randomized prompt verified with keypoint geometry and face size."""

    def __init__(self, max_steps: int = 2, step_timeout: float = 4.0):
        pool = list(CHALLENGE_STEPS.keys())
        count = max(1, min(int(max_steps), len(pool)))
        self.steps: List[str] = []
        while len(self.steps) < count:
            choice = secrets.choice(pool)
            if choice not in self.steps:
                self.steps.append(choice)
        self.step_timeout = float(step_timeout)
        self.step_index = 0
        self.step_started_at: Optional[float] = None
        self.baseline_yaw: Optional[float] = None
        self.baseline_height: Optional[float] = None
        self.streak = 0
        self.status = 'pending'  # pending | passed | failed
        self.failure_reason: Optional[str] = None

    @property
    def prompt(self) -> str:
        if self.status == 'passed':
            return 'LIVENESS PASSED'
        if self.status == 'failed':
            return 'CHALLENGE FAILED'
        return CHALLENGE_STEPS.get(self.steps[self.step_index], 'HOLD STILL')

    @property
    def current_step(self) -> Optional[str]:
        if self.status != 'pending' or self.step_index >= len(self.steps):
            return None
        return self.steps[self.step_index]

    def update(self, yaw: Optional[float], height: float, now: float) -> str:
        if self.status != 'pending':
            return self.status
        if self.step_started_at is None:
            self.step_started_at = now
            self.baseline_yaw = yaw
            self.baseline_height = height
        if (now - self.step_started_at) > self.step_timeout:
            self.status = 'failed'
            self.failure_reason = f'timeout_on_{self.steps[self.step_index]}'
            return self.status

        step = self.steps[self.step_index]
        matched = False
        if step == 'turn_left' and yaw is not None and self.baseline_yaw is not None:
            matched = (yaw - self.baseline_yaw) <= -0.32
        elif step == 'turn_right' and yaw is not None and self.baseline_yaw is not None:
            matched = (yaw - self.baseline_yaw) >= 0.32
        elif step == 'move_closer' and self.baseline_height:
            matched = height >= self.baseline_height * 1.14
        elif step == 'move_away' and self.baseline_height:
            matched = height <= self.baseline_height * 0.88

        if matched:
            self.streak += 1
        else:
            self.streak = 0
            # Slowly follow baseline for turn steps so a person can complete
            # left-then-right without needing to re-center first.
            if step.startswith('turn_') and yaw is not None and self.baseline_yaw is not None:
                pass

        if self.streak >= 2:
            self.step_index += 1
            self.streak = 0
            self.step_started_at = now
            if self.step_index >= len(self.steps):
                self.status = 'passed'
            else:
                # Update turn baseline at the start of the next step so an
                # opposite turn is measured from the current head pose.
                if self.steps[self.step_index].startswith('turn_') and yaw is not None:
                    self.baseline_yaw = yaw
                self.baseline_height = height
        return self.status
