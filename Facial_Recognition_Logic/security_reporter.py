"""Deterministic local security event reporter (no external AI service)."""

import json
import os
import queue
import threading
import time
from datetime import datetime
from typing import Dict, Optional

import cv2
import requests


class SecurityEventReporter:
    """Saves evidence frames locally and posts evidence-based alerts to the backend."""

    def __init__(self, config):
        self.config = config
        self.api_base_url = getattr(config, 'API_BASE_URL', 'http://localhost:3002/api')
        self.camera_api_key = getattr(config, 'CAMERA_API_KEY', '')
        self.image_dir = os.path.join(os.getcwd(), 'security_alerts')
        os.makedirs(self.image_dir, exist_ok=True)
        self.alert_cooldown = float(getattr(config, 'ALERT_COOLDOWN_SECONDS', 10.0))
        self._last_alert_by_key: Dict[str, float] = {}
        self._queue: "queue.Queue" = queue.Queue(maxsize=20)
        self._thread = threading.Thread(target=self._worker_loop, daemon=True)
        self._thread.start()
        print("[SecurityReporter] Deterministic local alert reporter ready")

    def report(self, event_type: str, frame, metadata: Optional[dict] = None, dedupe_key: Optional[str] = None):
        """Queue an alert if it is not rate-limited for the dedupe key."""
        if frame is None:
            return
        now = time.time()
        key = dedupe_key or event_type
        if now - self._last_alert_by_key.get(key, 0.0) < self.alert_cooldown:
            return
        self._last_alert_by_key[key] = now

        ok, encoded = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 82])
        if not ok:
            print("[SecurityReporter] Failed to encode evidence frame")
            return

        try:
            self._queue.put_nowait((encoded.tobytes(), event_type, metadata or {}))
        except queue.Full:
            print("[SecurityReporter] Alert queue full; dropping alert to protect inference")

    @staticmethod
    def build_analysis(event_type: str, metadata: dict) -> str:
        facts = []
        if metadata.get('mode'):
            facts.append(f"mode={metadata.get('mode')}")
        if metadata.get('liveness_score') is not None:
            facts.append(
                f"passive liveness={float(metadata.get('liveness_score')):.2f}"
                f" (threshold {float(metadata.get('liveness_threshold', 0.0)):.2f})"
            )
        if metadata.get('live_frames') is not None and metadata.get('window_size') is not None:
            facts.append(f"live frames={metadata.get('live_frames')}/{metadata.get('window_size')}")
        if metadata.get('challenge_prompt'):
            facts.append(f"challenge={metadata.get('challenge_prompt')}")
        if metadata.get('challenge_reason'):
            facts.append(f"challenge_failure={metadata.get('challenge_reason')}")
        if metadata.get('error'):
            facts.append(f"liveness_error={metadata.get('error')}")
        if metadata.get('linger_seconds') is not None:
            facts.append(f"linger={float(metadata.get('linger_seconds')):.1f}s")
        if metadata.get('track_id') is not None:
            facts.append(f"track={metadata.get('track_id')}")

        base = f"{event_type} detected on {str(metadata.get('attendance_type', 'camera')).upper()} camera"
        if facts:
            return base + ". Evidence: " + "; ".join(facts) + ". Attendance blocked pending manual review."
        return base + ". Attendance blocked pending manual review."

    def _save_alert_image(self, frame_bytes: bytes, event_type: str, camera_type: str) -> Optional[str]:
        try:
            timestamp = datetime.now().strftime('%Y%m%d_%H%M%S_%f')[:-3]
            filename = f"{event_type}_{camera_type}_{timestamp}.jpg"
            with open(os.path.join(self.image_dir, filename), 'wb') as handle:
                handle.write(frame_bytes)
            return filename
        except Exception as exc:
            print(f"[SecurityReporter] Error saving alert image: {exc}")
            return None

    def _send_to_backend(self, alert_data: dict) -> bool:
        try:
            response = requests.post(
                f"{self.api_base_url}/security-alerts/from-camera",
                json=alert_data,
                headers={
                    'Content-Type': 'application/json',
                    'X-Camera-Key': self.camera_api_key or '',
                },
                timeout=5,
            )
            if response.status_code in (200, 201):
                try:
                    alert_id = response.json().get('data', {}).get('id', 'N/A')
                except Exception:
                    alert_id = 'N/A'
                print(f"[SecurityReporter] Alert sent to backend (ID: {alert_id})")
                return True
            print(f"[SecurityReporter] Backend error {response.status_code}: {response.text[:200]}")
        except requests.RequestException as exc:
            print(f"[SecurityReporter] Failed to send alert: {exc}")
        except Exception as exc:
            print(f"[SecurityReporter] Error sending alert: {exc}")
        return False

    def _worker_loop(self):
        while True:
            try:
                frame_bytes, event_type, metadata = self._queue.get()
                camera_type = str(metadata.get('attendance_type', 'unknown')).lower()
                analysis = self.build_analysis(event_type, metadata)
                image_path = self._save_alert_image(frame_bytes, event_type, camera_type)
                evidence = {
                    'event_type': event_type,
                    'timestamp': datetime.now().isoformat(),
                    'analysis_generated_locally': True,
                    'metadata': metadata,
                }
                alert_data = {
                    'alert_type': event_type,
                    'camera_type': camera_type,
                    'analysis': analysis,
                    'ai_analysis': analysis,  # backwards-compatible field
                    'evidence': evidence,
                    'image_path': image_path,
                    'severity': 'high' if event_type == 'SPOOF' else 'medium',
                    'metadata': {**metadata, 'evidence': evidence},
                }
                print(f"[SecurityReporter] {analysis}")
                self._send_to_backend(alert_data)
            except Exception as exc:
                print(f"[SecurityReporter] Worker error: {exc}")
            finally:
                try:
                    self._queue.task_done()
                except ValueError:
                    pass
