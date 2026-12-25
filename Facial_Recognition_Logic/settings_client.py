"""Background polling client for the backend anti-spoofing toggle."""

import threading
import time

import requests


class AntiSpoofSettingsClient:
    def __init__(self, config):
        self.config = config
        self._lock = threading.Lock()
        self._enabled = bool(getattr(config, 'ANTI_SPOOFING_DEFAULT_ENABLED', False))
        self._mode = str(getattr(config, 'ANTI_SPOOFING_DEFAULT_MODE', 'adaptive')).lower()
        if self._mode not in ('adaptive', 'strict'):
            self._mode = 'adaptive'
        self._last_success = 0.0
        self._last_error = None
        self._poll_seconds = max(1.0, float(getattr(config, 'ANTI_SPOOF_SETTINGS_POLL_SECONDS', 3.0)))
        self._url = f"{getattr(config, 'API_BASE_URL', 'http://localhost:3002/api')}/settings/anti-spoofing/camera"
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def _poll_once(self):
        try:
            response = requests.get(
                self._url,
                headers={'X-Camera-Key': getattr(self.config, 'CAMERA_API_KEY', '')},
                timeout=2.0,
            )
            if response.status_code == 200:
                data = response.json().get('data', {})
                if isinstance(data.get('enabled'), bool):
                    with self._lock:
                        self._enabled = data['enabled']
                        mode = str(data.get('mode', self._mode)).lower()
                        self._mode = mode if mode in ('adaptive', 'strict') else self._mode
                        self._last_success = time.time()
                        self._last_error = None
            else:
                with self._lock:
                    self._last_error = f"HTTP {response.status_code}"
        except Exception as exc:
            with self._lock:
                self._last_error = str(exc)

    def _loop(self):
        while not self._stop.is_set():
            self._poll_once()
            self._stop.wait(self._poll_seconds)

    def snapshot(self):
        with self._lock:
            return {
                'enabled': self._enabled,
                'mode': self._mode,
                'last_success': self._last_success,
                'last_error': self._last_error,
            }

    def stop(self):
        self._stop.set()
