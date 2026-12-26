"""Offline evaluation harness for FaceTrack recognition and liveness calibration.

This script does not change runtime configuration. It produces a JSON report and
console summary so thresholds and liveness aggregation can be compared on your
own labeled data.

Recognition dataset layout:
    dataset/
      enroll/<identity>/*.jpg|jpeg|png      # builds evaluation gallery
      test/<identity>/*.jpg|jpeg|png        # genuine test images
      unknown/*.jpg|jpeg|png                # optional impostor images

Liveness dataset layout:
    --live-dir  path/to/genuine/images
    --spoof-dir path/to/print-phone-replay/images

Examples:
    python evaluate_recognition.py recognition --dataset eval_data --json reports/recognition.json
    python evaluate_recognition.py liveness --live-dir eval_data/live --spoof-dir eval_data/spoof --json reports/liveness.json

Use separate capture sessions/identities for enrollment, calibration, and held-out
testing. Do not tune on the same data used for the final reported score.
"""

import argparse
import json
import statistics
import sys
import time
from pathlib import Path
from typing import List, Optional

import cv2

from config import Config
from face_recognizer_v2 import FaceRecognizer
from liveness_detector import LivenessDetector, aggregate_scores

IMAGE_EXTS = {'.jpg', '.jpeg', '.png', '.bmp', '.webp'}


def iter_images(root: Path) -> List[Path]:
    if not root.exists():
        return []
    return sorted(
        path for path in root.rglob('*')
        if path.is_file() and path.suffix.lower() in IMAGE_EXTS
    )


def largest_face(recognizer: FaceRecognizer, frame):
    detections = recognizer.detect_faces(frame)
    if not detections:
        return None
    return max(
        detections,
        key=lambda det: float(
            (det['bbox'][2] - det['bbox'][0]) * (det['bbox'][3] - det['bbox'][1])
        ),
    )


def percentile(values: List[float], p: float) -> Optional[float]:
    if not values:
        return None
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, int(round((len(ordered) - 1) * p))))
    return float(ordered[index])


def build_eval_gallery(recognizer: FaceRecognizer, enroll_root: Path):
    encodings = []
    names = []
    accounts = []
    identities = 0
    skipped = 0
    for identity_dir in sorted(p for p in enroll_root.iterdir() if p.is_dir()):
        identity = identity_dir.name
        features = []
        for image_path in iter_images(identity_dir):
            frame = cv2.imread(str(image_path))
            if frame is None:
                skipped += 1
                continue
            det = largest_face(recognizer, frame)
            if det is None:
                skipped += 1
                continue
            feature = recognizer.embed_face(frame, det['kps'])
            if feature is not None:
                features.append(feature)
        if not features:
            continue
        identities += 1
        identity_key = f'eval:{identity}'
        for feature in features:
            encodings.append(feature.astype('float32'))
            names.append(identity)
            accounts.append({
                'identity_key': identity_key,
                'display_name': identity,
                'subject_key': identity_key,
                'source': 'evaluation',
                'user_type': None,
                'user_id': None,
            })

    recognizer.known_face_encodings = encodings
    recognizer.known_face_names = names
    recognizer.accounts = accounts
    recognizer._rebuild_arrays()
    return identities, len(encodings), skipped


def collect_queries(recognizer: FaceRecognizer, test_root: Path):
    """Return (expected_key, feature, detect_plus_embed_ms) or None when no face."""
    queries = []
    skipped = 0
    for image_path in iter_images(test_root):
        frame = cv2.imread(str(image_path))
        if frame is None:
            skipped += 1
            continue
        start = time.perf_counter()
        det = largest_face(recognizer, frame)
        if det is None:
            skipped += 1
            continue
        feature = recognizer.embed_face(frame, det['kps'])
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        if feature is None:
            skipped += 1
            continue
        expected = f'eval:{image_path.parent.name}'
        queries.append((expected, feature, elapsed_ms))
    return queries, skipped


def evaluate_recognition(dataset: Path, thresholds: Optional[List[float]] = None):
    config = Config()
    recognizer = FaceRecognizer(config)
    enroll_root = dataset / 'enroll'
    test_root = dataset / 'test'
    unknown_root = dataset / 'unknown'

    if not enroll_root.is_dir() or not test_root.is_dir():
        raise SystemExit(
            f'Dataset must contain enroll/<identity>/ and test/<identity>/ folders: {dataset}'
        )

    identities, template_count, enroll_skipped = build_eval_gallery(recognizer, enroll_root)
    if not identities:
        raise SystemExit('No usable enrollment faces found in enroll/<identity>/.')

    genuine_queries, test_skipped = collect_queries(recognizer, test_root)
    unknown_queries, unknown_skipped = ([], 0)
    if unknown_root.is_dir():
        for image_path in iter_images(unknown_root):
            frame = cv2.imread(str(image_path))
            if frame is None:
                unknown_skipped += 1
                continue
            start = time.perf_counter()
            det = largest_face(recognizer, frame)
            if det is None:
                unknown_skipped += 1
                continue
            feature = recognizer.embed_face(frame, det['kps'])
            elapsed_ms = (time.perf_counter() - start) * 1000.0
            if feature is None:
                unknown_skipped += 1
                continue
            unknown_queries.append((None, feature, elapsed_ms))

    effective_default = max(float(config.SIMILARITY_THRESHOLD), float(config.MIN_CONFIDENCE))
    if not thresholds:
        thresholds = sorted({
            round(max(0.05, effective_default + delta), 3)
            for delta in (-0.04, 0.0, 0.04, 0.08)
        })

    results = []
    for threshold in thresholds:
        recognizer.similarity_threshold = float(threshold)
        recognizer.min_confidence = float(threshold)
        correct = wrong_identity = rejected = 0
        unknown_false_accepts = 0
        latencies = []

        for expected, feature, feature_ms in genuine_queries:
            start = time.perf_counter()
            match = recognizer.match_embedding(feature)
            match_ms = (time.perf_counter() - start) * 1000.0
            latencies.append(feature_ms + match_ms)
            if match.matched and match.identity_key == expected:
                correct += 1
            elif match.matched:
                wrong_identity += 1
            else:
                rejected += 1

        for _, feature, feature_ms in unknown_queries:
            start = time.perf_counter()
            match = recognizer.match_embedding(feature)
            match_ms = (time.perf_counter() - start) * 1000.0
            latencies.append(feature_ms + match_ms)
            if match.matched:
                unknown_false_accepts += 1

        genuine_total = len(genuine_queries)
        unknown_total = len(unknown_queries)
        results.append({
            'threshold': float(threshold),
            'margin': float(recognizer.match_margin),
            'genuine_total': genuine_total,
            'correct': correct,
            'wrong_identity': wrong_identity,
            'rejected': rejected,
            'identification_accuracy': round(correct / genuine_total, 4) if genuine_total else None,
            'genuine_false_reject_rate': round((genuine_total - correct) / genuine_total, 4) if genuine_total else None,
            'false_identity_rate': round(wrong_identity / genuine_total, 4) if genuine_total else None,
            'unknown_total': unknown_total,
            'unknown_false_accepts': unknown_false_accepts,
            'unknown_false_accept_rate': round(unknown_false_accepts / unknown_total, 4) if unknown_total else None,
            'latency_ms': {
                'median': round(statistics.median(latencies), 2) if latencies else None,
                'p95': round(percentile(latencies, 0.95), 2) if latencies else None,
            },
        })

    return {
        'type': 'recognition',
        'dataset': str(dataset.resolve()),
        'identities': identities,
        'enrollment_templates': template_count,
        'enrollment_skipped': enroll_skipped,
        'test_skipped_no_face': test_skipped,
        'unknown_skipped_no_face': unknown_skipped,
        'model': getattr(config, 'INSIGHTFACE_MODEL', 'buffalo_sc'),
        'results': results,
    }


def evaluate_liveness(live_dir: Path, spoof_dir: Path, aggregates: List[str], threshold: Optional[float] = None):
    config = Config()
    threshold = float(threshold if threshold is not None else config.LIVENESS_THRESHOLD)
    recognizer = FaceRecognizer(config)
    detector = LivenessDetector(
        model_dir=getattr(config, 'MODEL_PATH', 'models'),
        threshold=threshold,
        scales=getattr(config, 'LIVENESS_SCALES', [2.7]),
        aggregate='max',
    )

    def process_group(root: Path):
        total = 0
        evaluated = 0
        no_face = 0
        accepted = {agg: 0 for agg in aggregates}
        score_values = {agg: [] for agg in aggregates}
        errors = 0
        for image_path in iter_images(root):
            total += 1
            frame = cv2.imread(str(image_path))
            if frame is None:
                no_face += 1
                continue
            det = largest_face(recognizer, frame)
            if det is None:
                no_face += 1
                continue
            bbox = tuple(float(v) for v in det['bbox'])
            result = detector.check(frame, bbox)
            if result.get('error') or not result.get('scores'):
                errors += 1
                continue
            evaluated += 1
            scores = [float(v) for v in result['scores']]
            for agg in aggregates:
                value = aggregate_scores(scores, agg)
                score_values[agg].append(value)
                if value >= threshold:
                    accepted[agg] += 1
        return {
            'total': total,
            'evaluated': evaluated,
            'no_face_or_unreadable': no_face,
            'errors': errors,
            'by_aggregate': {
                agg: {
                    'accepted': accepted[agg],
                    'acceptance_rate': round(accepted[agg] / evaluated, 4) if evaluated else None,
                    'median_score': round(statistics.median(score_values[agg]), 4) if score_values[agg] else None,
                }
                for agg in aggregates
            },
        }

    live = process_group(live_dir)
    spoof = process_group(spoof_dir)
    return {
        'type': 'liveness',
        'live_dir': str(live_dir.resolve()),
        'spoof_dir': str(spoof_dir.resolve()),
        'threshold': threshold,
        'scales': list(getattr(config, 'LIVENESS_SCALES', [2.7])),
        'aggregates': aggregates,
        'live': live,
        'spoof': spoof,
        'read': {
            'live_acceptance_higher_is_better': {
                agg: live['by_aggregate'][agg]['acceptance_rate'] for agg in aggregates
            },
            'spoof_acceptance_lower_is_better': {
                agg: spoof['by_aggregate'][agg]['acceptance_rate'] for agg in aggregates
            },
        },
    }


def main():
    parser = argparse.ArgumentParser(description='FaceTrack offline evaluation harness')
    sub = parser.add_subparsers(dest='command', required=True)

    rec = sub.add_parser('recognition', help='Evaluate identification on enroll/test/unknown folders')
    rec.add_argument('--dataset', required=True, help='Dataset directory with enroll/, test/, optional unknown/')
    rec.add_argument('--thresholds', default='', help='Comma-separated thresholds to compare, e.g. 0.38,0.42,0.46')
    rec.add_argument('--json', dest='json_path', default='', help='Optional JSON report output path')

    live = sub.add_parser('liveness', help='Compare liveness aggregation modes on live/spoof folders')
    live.add_argument('--live-dir', required=True)
    live.add_argument('--spoof-dir', required=True)
    live.add_argument('--threshold', type=float, default=None)
    live.add_argument('--aggregates', default='max,mean,median')
    live.add_argument('--json', dest='json_path', default='')

    args = parser.parse_args()
    if args.command == 'recognition':
        thresholds = [float(v) for v in args.thresholds.split(',') if v.strip()] or None
        report = evaluate_recognition(Path(args.dataset), thresholds)
        print(json.dumps(report, indent=2))
    else:
        aggregates = [v.strip().lower() for v in args.aggregates.split(',') if v.strip()]
        for agg in aggregates:
            if agg not in ('max', 'mean', 'median'):
                raise SystemExit(f'Unsupported aggregate: {agg}')
        report = evaluate_liveness(Path(args.live_dir), Path(args.spoof_dir), aggregates, args.threshold)
        print(json.dumps(report, indent=2))

    if args.json_path:
        out = Path(args.json_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
        print(f'Report written to {out}', file=sys.stderr)


if __name__ == '__main__':
    main()
