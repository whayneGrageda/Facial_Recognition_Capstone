"""Benchmark a local recognition worker on synthetic 1-face or 10-face frames.

Runs the real worker process via the shared-memory transport without opening
cameras or writing attendance. Useful for comparing CPU scheduling/resolution.

Example:
    python benchmark_pipeline.py --faces 1 --seconds 6
    python benchmark_pipeline.py --faces 10 --liveness --seconds 8
"""

import argparse
import glob
import json
import multiprocessing as mp
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np

from config import Config
from frame_pipeline import SharedFrameWriter
from recognition_worker import run_recognition_worker


def _worker(result_queue, stop_event, config_dict, frame_buffer_name):
    run_recognition_worker(None, result_queue, stop_event, 'time-in', config_dict, frame_buffer_name)


def _find_probe_image(image_arg: str) -> Path:
    if image_arg:
        path = Path(image_arg)
        if not path.exists():
            raise SystemExit(f'Image not found: {path}')
        return path
    candidates = []
    for folder in [Path('known_faces/is_active'), Path('known_faces/registry_active')]:
        if folder.exists():
            candidates.extend(sorted(folder.rglob('*.jpg')))
            candidates.extend(sorted(folder.rglob('*.png')))
    if not candidates:
        raise SystemExit('No probe image found. Pass --image path/to/face.jpg')
    return candidates[0]


def build_probe_frame(image_path: Path, faces: int, width: int = 1280, height: int = 720):
    source = cv2.imread(str(image_path))
    if source is None:
        raise SystemExit(f'Could not read image: {image_path}')
    if faces <= 1:
        return cv2.resize(source, (width, height))
    cols = 5
    rows = int(np.ceil(faces / cols))
    tile_w = width // cols
    tile_h = height // max(rows, 1)
    canvas = np.zeros((height, width, 3), dtype=np.uint8)
    tile = cv2.resize(source, (tile_w, tile_h))
    for index in range(faces):
        r, c = divmod(index, cols)
        if r >= rows:
            break
        canvas[r * tile_h:(r + 1) * tile_h, c * tile_w:(c + 1) * tile_w] = tile
    return canvas


def main():
    parser = argparse.ArgumentParser(description='Benchmark FaceTrack recognition worker')
    parser.add_argument('--image', default='', help='Face image used to build synthetic frames')
    parser.add_argument('--faces', type=int, default=1, choices=[1, 5, 10])
    parser.add_argument('--seconds', type=float, default=6.0)
    parser.add_argument('--fps', type=float, default=30.0)
    parser.add_argument('--liveness', action='store_true', help='Enable fallback anti-spoofing in benchmark')
    args = parser.parse_args()

    config = Config()
    config.DWELL_TIME_SECONDS = 999.0
    config.ANTI_SPOOFING_DEFAULT_ENABLED = bool(args.liveness)
    # Keep settings deterministic even when a backend is running.
    config.API_BASE_URL = 'http://127.0.0.1:9/api'

    probe_image = _find_probe_image(args.image)
    frame = build_probe_frame(probe_image, args.faces, config.CAMERA_WIDTH, config.CAMERA_HEIGHT)
    config_dict = {key: getattr(config, key) for key in dir(config) if key.isupper()}

    writer = SharedFrameWriter(config.CAMERA_WIDTH, config.CAMERA_HEIGHT)
    ctx = mp.get_context('spawn')
    result_queue = ctx.Queue(maxsize=1)
    stop_event = ctx.Event()
    process = ctx.Process(
        target=_worker,
        args=(result_queue, stop_event, config_dict, writer.name),
        daemon=True,
    )
    process.start()

    cycles = []
    frames_sent = 0
    results = 0
    active_max = 0
    last = None
    start = time.perf_counter()
    first_result_at = None
    next_frame = start
    frame_period = 1.0 / max(1.0, args.fps)
    hard_deadline = start + float(args.seconds) + 18.0
    while time.perf_counter() < hard_deadline:
        now = time.perf_counter()
        if now >= next_frame:
            writer.write(frame)
            frames_sent += 1
            next_frame += frame_period
            if next_frame < now:
                next_frame = now + frame_period
        try:
            while True:
                incoming = result_queue.get_nowait()
                last = incoming
                if first_result_at is None:
                    first_result_at = now
                    continue
                results += 1
                cycles.append(float(incoming.get('cycle_ms', 0.0)))
                active_max = max(active_max, int(incoming.get('active_count', 0)))
        except Exception:
            pass
        if first_result_at is not None and (now - first_result_at) >= args.seconds:
            break
        time.sleep(min(0.003, frame_period / 4.0))

    warmup_seconds = round((first_result_at - start), 2) if first_result_at else None
    summary = {
        'faces_requested': args.faces,
        'liveness': bool(args.liveness),
        'seconds': args.seconds,
        'warmup_seconds': warmup_seconds,
        'results': results,
        'frames_written': frames_sent,
        'max_active_tracks': active_max,
        'cycles_ms': {
            'mean': round(float(np.mean(cycles)), 2) if cycles else None,
            'p95': round(float(np.percentile(cycles, 95)), 2) if cycles else None,
            'max': round(float(np.max(cycles)), 2) if cycles else None,
        },
        'last_tracks': [
            {'name': t.get('name'), 'status': t.get('status'), 'liveness_passed': t.get('liveness_passed')}
            for t in (last or {}).get('tracks', [])
        ],
        'worker_alive': process.is_alive(),
    }
    print(json.dumps(summary, indent=2))

    stop_event.set()
    process.terminate()
    process.join(timeout=2.0)
    try:
        writer.close()
    except Exception:
        pass


if __name__ == '__main__':
    main()
