"""Standalone Facial Recognition Attendance System.

CPU-first, latest-frame-wins pipeline:
- Capture runs at camera frame rate (30 FPS target, 720p default).
- The worker runs detection at 6-12 Hz, tracks up to 10 faces per camera at
  full camera rate, and schedules identity/liveness checks only when needed.
- The camera view renders tracked boxes without waiting for JPEG IPC.
"""

import os
import time
import threading
import multiprocessing
from queue import Empty

import cv2
import requests

from camera_utils import apply_brightness_gain, compute_brightness_gain, measure_frame_stats, measure_luma
from config import Config
from database_logger import DatabaseLogger
from frame_pipeline import SharedFrameWriter
from recognition_worker import run_recognition_worker

_global_systems = []


class CameraSystem:
    """Individual camera system with a dedicated recognition worker process."""

    def __init__(self, camera_index, attendance_type, config):
        self.camera_index = camera_index
        self.attendance_type = attendance_type
        self.config = config
        self.window_name = f"{attendance_type.upper()} Camera"

        # Lock-free shared-memory latest-frame transport (no JPEG encode/decode or pipe copies).
        self.frame_writer = None
        self.results_queue = multiprocessing.Queue(maxsize=1)
        self.stop_event = multiprocessing.Event()

        self.tracked_results = {
            'tracks': [],
            'overflow_count': 0,
            'active_count': 0,
            'anti_spoofing': {
                'enabled': bool(getattr(config, 'ANTI_SPOOFING_DEFAULT_ENABLED', False)),
                'mode': getattr(config, 'ANTI_SPOOFING_DEFAULT_MODE', 'adaptive'),
                'last_error': None,
            },
            'cycle_ms': 0.0,
            'timestamp': 0.0,
        }

        self.fps = 0.0
        self.frame_count = 0
        self.fps_time = time.time()
        self.fps_update_interval = 15

        self.camera = None
        self.capture_backend_name = None
        self.capture_resolution = None
        self._capture_thread = None
        self._frame_lock = threading.Lock()
        self._latest_frame = None
        self._latest_frame_time = 0.0
        self._latest_seq = 0
        self._last_display_seq = 0
        self._brightness_gain = 1.0
        self._last_luma = 0.0
        self._last_clipped = 0.0
        self._anti_toggle_inflight = False
        self._anti_toggle_lock = threading.Lock()
        self._manual_anti = None
        self._init_camera()
        self._init_frame_buffer()
        self._start_recognition_worker()
        self._start_capture_thread()

    @staticmethod
    def _silence_opencv_probe():
        try:
            cv2.setLogLevel(0)
        except Exception:
            pass

    def _camera_backend_candidates(self):
        mapping = {
            'msmf': ('MSMF', cv2.CAP_MSMF),
            'dshow': ('DSHOW', cv2.CAP_DSHOW),
            'any': ('ANY', cv2.CAP_ANY),
        }
        configured = str(getattr(self.config, 'CAMERA_BACKEND', 'auto')).lower()
        if configured in mapping:
            return [mapping[configured]]
        # Windows: Media Foundation is generally much better at 720p/30fps than DSHOW.
        if os.name == 'nt':
            return [('MSMF', cv2.CAP_MSMF), ('DSHOW', cv2.CAP_DSHOW)]
        return [('ANY', cv2.CAP_ANY)]

    def _resolution_candidates(self):
        requested = (int(self.config.CAMERA_WIDTH), int(self.config.CAMERA_HEIGHT))
        candidates = [requested, (960, 540), (800, 600), (640, 480)]
        seen = set()
        result = []
        for size in candidates:
            if size not in seen:
                seen.add(size)
                result.append(size)
        return result

    def _probe_camera(self, cap, width, height):
        """Configure a candidate capture and measure real FPS + frame validity."""
        try:
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
            cap.set(cv2.CAP_PROP_FPS, self.config.CAMERA_FPS)
            cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        except Exception:
            pass
        # Keep the camera's own auto exposure/white balance enabled when supported.
        try:
            cap.set(cv2.CAP_PROP_AUTO_WB, 1.0)
        except Exception:
            pass
        time.sleep(0.22)
        last_frame = None
        for _ in range(3):
            try:
                ok, frame = cap.read()
            except Exception:
                return None
            if not ok or frame is None:
                continue
            last_frame = frame

        if last_frame is None:
            return None

        start = time.perf_counter()
        probe_seconds = max(0.35, float(getattr(self.config, 'CAMERA_PROBE_SECONDS', 0.65)))
        frames = 0
        non_black = 0
        while (time.perf_counter() - start) < probe_seconds:
            try:
                ok, frame = cap.read()
            except Exception:
                break
            if not ok or frame is None:
                break
            frames += 1
            last_frame = frame
            if float(frame.mean()) > 2.0:
                non_black += 1
        elapsed = max(1e-3, time.perf_counter() - start)
        fps = frames / elapsed
        if frames < 3 or non_black == 0:
            return None
        actual_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or width
        actual_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or height
        return {
            'fps': fps,
            'actual_w': actual_w,
            'actual_h': actual_h,
            'luma': measure_luma(last_frame),
            'non_black': non_black,
        }

    def _open_best_camera(self):
        """Try backends/resolutions and choose the first that reaches the FPS floor.

        On this machine DSHOW 720p can drop to ~3.6 FPS and overexpose, while
        MSMF reaches ~29 FPS at the same resolution. If no profile reaches the
        floor, the fastest valid profile is used.
        """
        min_fps = float(getattr(self.config, 'CAMERA_MIN_FPS', 12.0))
        best = None
        self._silence_opencv_probe()
        for width, height in self._resolution_candidates():
            for backend_name, backend in self._camera_backend_candidates():
                cap = cv2.VideoCapture(self.camera_index, backend)
                if not cap.isOpened():
                    cap.release()
                    continue
                info = self._probe_camera(cap, width, height)
                if info and info['fps'] >= min_fps:
                    print(
                        f"[{self.attendance_type.upper()}] Camera {self.camera_index} selected "
                        f"{backend_name} {info['actual_w']}x{info['actual_h']} "
                        f"@ ~{info['fps']:.1f} FPS (luma {info['luma']:.0f})"
                    )
                    return cap, backend_name, (info['actual_w'], info['actual_h']), info['fps']
                if info and (best is None or info['fps'] > best['fps']):
                    best = {**info, 'backend': backend_name, 'width': width, 'height': height}
                if cap is not None:
                    try:
                        cap.release()
                    except Exception:
                        pass

        if best:
            info = best
            backend_map = {name: backend for name, backend in self._camera_backend_candidates()}
            backend = backend_map.get(info['backend'], 0)
            cap = cv2.VideoCapture(self.camera_index, backend)
            if cap.isOpened():
                print(
                    f"[{self.attendance_type.upper()}] Camera {self.camera_index} using best available "
                    f"{info['backend']} {info['actual_w']}x{info['actual_h']} "
                    f"@ ~{info['fps']:.1f} FPS (below target, luma {info['luma']:.0f})"
                )
                return cap, info['backend'], (info['actual_w'], info['actual_h']), info['fps']
            cap.release()

        # Last resort: a plain open (may work with a non-standard backend).
        cap = cv2.VideoCapture(self.camera_index)
        if not cap.isOpened():
            cap.release()
            raise RuntimeError(f"Cannot open camera {self.camera_index}")
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.config.CAMERA_WIDTH)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.config.CAMERA_HEIGHT)
        cap.set(cv2.CAP_PROP_FPS, self.config.CAMERA_FPS)
        return cap, 'DEFAULT', (self.config.CAMERA_WIDTH, self.config.CAMERA_HEIGHT), 0.0

    def _init_camera(self):
        started = time.perf_counter()
        cap, backend_name, resolution, measured_fps = self._open_best_camera()
        self.camera = cap
        self.capture_backend_name = backend_name
        self.capture_resolution = resolution
        actual_w, actual_h = resolution
        print(
            f"[{self.attendance_type.upper()}] Camera {self.camera_index} ready: "
            f"{backend_name} {actual_w}x{actual_h} (measured ~{measured_fps:.1f} FPS, "
            f"setup {time.perf_counter() - started:.1f}s)"
        )

    def _init_frame_buffer(self):
        actual_w, actual_h = self.capture_resolution or (
            int(self.camera.get(cv2.CAP_PROP_FRAME_WIDTH)) or self.config.CAMERA_WIDTH,
            int(self.camera.get(cv2.CAP_PROP_FRAME_HEIGHT)) or self.config.CAMERA_HEIGHT,
        )
        alloc_w = max(int(actual_w), 640)
        alloc_h = max(int(actual_h), 480)
        self.frame_writer = SharedFrameWriter(alloc_w, alloc_h)

    def _start_capture_thread(self):
        self._capture_thread = threading.Thread(target=self._capture_loop, daemon=True)
        self._capture_thread.start()

    def _normalize_brightness(self, frame):
        if not getattr(self.config, 'AUTO_ADJUST_BRIGHTNESS', True):
            return frame
        luma, clipped = measure_frame_stats(frame)
        self._last_luma = luma
        self._last_clipped = clipped
        target = float(getattr(self.config, 'AUTO_BRIGHTNESS_TARGET', 140.0))
        desired = compute_brightness_gain(luma, target=target, clipped_fraction=clipped)
        # Smooth gain changes so the view does not flicker.
        self._brightness_gain = 0.82 * self._brightness_gain + 0.18 * desired
        if abs(self._brightness_gain - 1.0) < 0.015:
            return frame
        return apply_brightness_gain(frame, self._brightness_gain)

    def _capture_loop(self):
        while not self.stop_event.is_set():
            try:
                ok, frame = self.camera.read()
            except Exception:
                ok = False
                frame = None
            if not ok or frame is None:
                time.sleep(0.006)
                continue

            frame = cv2.flip(frame, 1)
            frame = self._normalize_brightness(frame)

            now = time.time()
            self.frame_count += 1
            if self.frame_count % self.fps_update_interval == 0:
                elapsed = now - self.fps_time
                self.fps = self.fps_update_interval / elapsed if elapsed > 0 else 0.0
                self.fps_time = now

            with self._frame_lock:
                self._latest_frame = frame
                self._latest_frame_time = now
                self._latest_seq += 1

            if self.frame_writer is not None:
                self.frame_writer.write(frame)

    def _start_recognition_worker(self):
        config_dict = {
            key: getattr(self.config, key)
            for key in dir(self.config)
            if key.isupper()
        }
        self.process = multiprocessing.Process(
            target=run_recognition_worker,
            args=(
                None,
                self.results_queue,
                self.stop_event,
                self.attendance_type,
                config_dict,
                self.frame_writer.name,
            ),
            daemon=True,
        )
        self.process.start()

    @staticmethod
    def _clamp_bbox(bbox, width, height):
        x1, y1, x2, y2 = [int(v) for v in bbox]
        x1 = max(0, min(width - 1, x1))
        y1 = max(0, min(height - 1, y1))
        x2 = max(x1 + 1, min(width - 1, x2))
        y2 = max(y1 + 1, min(height - 1, y2))
        return x1, y1, x2, y2

    def get_latest_frame(self):
        if self.stop_event.is_set():
            return None

        with self._frame_lock:
            if self._latest_frame is None or self._latest_seq == self._last_display_seq:
                return None
            frame = self._latest_frame.copy()
            display_seq = self._latest_seq
        self._last_display_seq = display_seq

        # Read newest worker result (non-blocking).
        try:
            while True:
                self.tracked_results = self.results_queue.get_nowait()
        except Empty:
            pass

        display_h, display_w = frame.shape[:2]
        results_age = time.time() - self.tracked_results.get('timestamp', 0.0)
        if results_age < 0.45:
            for track in self.tracked_results.get('tracks', []):
                x1, y1, x2, y2 = self._clamp_bbox(track['bbox'], display_w, display_h)
                status = track.get('status', 'unknown')
                prompt = track.get('challenge_prompt')
                name = track.get('name', 'Unknown')
                if status == 'spoof':
                    color = (0, 0, 255)
                elif status == 'too_far':
                    color = (170, 170, 170)
                elif status == 'checking':
                    color = (0, 215, 255)
                elif status == 'logged':
                    color = (0, 200, 0)
                elif status == 'confirmed':
                    color = (0, 255, 0) if self.attendance_type == 'time-in' else (255, 165, 0)
                elif status == 'unknown':
                    color = (0, 140, 255)
                else:
                    color = (0, 0, 255)
                label = name
                if prompt:
                    label = f"{name} | {prompt}"
                    color = (0, 215, 255)
                self._draw_pretty_box(frame, (x1, y1, x2, y2), label, color)

        self._draw_status_hud(frame)
        return frame

    @staticmethod
    def _draw_pretty_box(img, bbox, label, color):
        x1, y1, x2, y2 = bbox
        cv2.rectangle(img, (x1, y1), (x2, y2), color, 2)
        font = cv2.FONT_HERSHEY_SIMPLEX
        scale = 0.55
        thickness = 2
        (text_w, text_h), _ = cv2.getTextSize(label, font, scale, thickness)
        text_x = x1
        text_y = y1 - 8 if y1 > text_h + 12 else y2 + text_h + 8
        cv2.rectangle(
            img,
            (max(0, text_x - 3), max(0, text_y - text_h - 5)),
            (min(img.shape[1] - 1, text_x + text_w + 4), min(img.shape[0] - 1, text_y + 4)),
            (0, 0, 0),
            -1,
        )
        cv2.putText(img, label, (text_x, text_y), font, scale, color, thickness, cv2.LINE_AA)

    def _effective_anti_state(self):
        base = dict(self.tracked_results.get('anti_spoofing', {}))
        base.setdefault('enabled', bool(getattr(self.config, 'ANTI_SPOOFING_DEFAULT_ENABLED', False)))
        base.setdefault('mode', getattr(self.config, 'ANTI_SPOOFING_DEFAULT_MODE', 'adaptive'))
        manual = self._manual_anti
        if not manual:
            return base
        if base.get('enabled') == manual.get('enabled') and base.get('mode') == manual.get('mode'):
            self._manual_anti = None
            return base
        if (time.time() - manual.get('at', 0.0)) < 5.0:
            base['enabled'] = manual['enabled']
            base['mode'] = manual.get('mode', base.get('mode', 'adaptive'))
            return base
        self._manual_anti = None
        return base

    def request_anti_spoof_toggle(self):
        with self._anti_toggle_lock:
            if self._anti_toggle_inflight:
                return
            self._anti_toggle_inflight = True
        threading.Thread(target=self._toggle_anti_spoof_from_button, daemon=True).start()

    def _toggle_anti_spoof_from_button(self):
        try:
            url = f"{getattr(self.config, 'API_BASE_URL', 'http://localhost:3002/api')}/settings/anti-spoofing/camera/toggle"
            response = requests.post(
                url,
                headers={'X-Camera-Key': getattr(self.config, 'CAMERA_API_KEY', '')},
                timeout=2.5,
            )
            if response.status_code == 200:
                data = response.json().get('data', {})
                if isinstance(data.get('enabled'), bool):
                    current_mode = self._effective_anti_state().get('mode', 'adaptive')
                    self._manual_anti = {
                        'enabled': data['enabled'],
                        'mode': data.get('mode', current_mode),
                        'at': time.time(),
                    }
                    print(
                        f"[{self.attendance_type.upper()}] Anti-spoof toggled "
                        f"{'ON' if data['enabled'] else 'OFF'} from camera control (A key/button) "
                        f"(mode: {self._manual_anti['mode']})"
                    )
            else:
                print(f"[{self.attendance_type.upper()}] Anti-spoof toggle failed: HTTP {response.status_code}")
        except Exception as exc:
            print(f"[{self.attendance_type.upper()}] Anti-spoof toggle failed: {exc}")
        finally:
            with self._anti_toggle_lock:
                self._anti_toggle_inflight = False

    def _draw_status_hud(self, frame):
        anti = self._effective_anti_state()
        enabled = anti.get('enabled', False)
        mode = anti.get('mode', 'adaptive')
        if enabled:
            anti_text = f"ANTI-SPOOF ON ({mode})"
            anti_color = (0, 220, 0) if mode == 'adaptive' else (0, 215, 255)
        else:
            anti_text = "ANTI-SPOOF OFF"
            anti_color = (0, 0, 255)

        active = self.tracked_results.get('active_count', 0)
        max_faces = getattr(self.config, 'MAX_FACES_PER_FRAME', 10)
        overflow = self.tracked_results.get('overflow_count', 0)
        cycle_ms = self.tracked_results.get('cycle_ms', 0.0)

        lines = [
            (f"{self.attendance_type.upper()} | FPS: {self.fps:.1f} | Cycle: {cycle_ms:.0f} ms | Luma: {self._last_luma:.0f} | Gain: {self._brightness_gain:.2f}x", (0, 255, 0)),
            (f"{anti_text} | Faces: {active}/{max_faces} | Press A to toggle", anti_color),
        ]
        if overflow > 0:
            lines.append((f"Limit reached: {overflow} more face(s) waiting", (0, 0, 255)))
        if anti.get('last_error'):
            lines.append(("Settings offline: using last known anti-spoof state", (0, 215, 255)))

        y = 24
        for text, color in lines:
            cv2.putText(frame, text, (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 0, 0), 4, cv2.LINE_AA)
            cv2.putText(frame, text, (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2, cv2.LINE_AA)
            y += 24

    def stop(self):
        self.stop_event.set()
        if self._capture_thread is not None:
            self._capture_thread.join(timeout=1.5)
        if hasattr(self, 'process'):
            self.process.terminate()
            self.process.join(timeout=1.5)
        if self.camera:
            try:
                self.camera.release()
            except Exception as exc:
                print(f"WARNING: Error releasing camera: {exc}")
        if self.frame_writer is not None:
            self.frame_writer.close(unlink=True)
            self.frame_writer = None


def main():
    global _global_systems
    if os.name == 'nt':
        multiprocessing.freeze_support()

    print("=" * 60)
    print("CPU-FIRST FACIAL RECOGNITION ATTENDANCE SYSTEM")
    print("=" * 60)

    config = Config()
    db_test = DatabaseLogger(config)
    db_test.close()

    print("\nPress 'q' in any window to quit")
    print("-" * 60)

    systems = []
    try:
        print(f"\nInitializing TIME-IN camera (index: {config.TIMEIN_CAMERA_INDEX})...")
        try:
            systems.append(CameraSystem(config.TIMEIN_CAMERA_INDEX, 'time-in', config))
            print("TIME-IN camera initialized")
        except Exception as exc:
            print(f"WARNING: TIME-IN camera failed: {exc}")

        print(f"\nInitializing TIME-OUT camera (index: {config.TIMEOUT_CAMERA_INDEX})...")
        try:
            systems.append(CameraSystem(config.TIMEOUT_CAMERA_INDEX, 'time-out', config))
            print("TIME-OUT camera initialized")
        except Exception as exc:
            print(f"WARNING: {exc}. Running without TIME-OUT camera.")

        if not systems:
            print("ERROR: No cameras could be initialized.")
            return

        _global_systems = systems
        while True:
            displayed = False
            for system in systems:
                frame = system.get_latest_frame()
                if frame is not None:
                    cv2.imshow(system.window_name, frame)
                    displayed = True
            key = cv2.waitKey(1) & 0xFF
            if key == ord('q'):
                print("Quit signal received")
                break
            if key in (ord('a'), ord('A')) and systems:
                systems[0].request_anti_spoof_toggle()
            if not displayed:
                time.sleep(0.003)
    except KeyboardInterrupt:
        print("\n\nInterrupted by user")
    except Exception as exc:
        print(f"Main loop error: {exc}")
        import traceback
        traceback.print_exc()
    finally:
        for system in systems:
            system.stop()
        cv2.destroyAllWindows()
        print("Cameras released. Goodbye!")


if __name__ == "__main__":
    main()
