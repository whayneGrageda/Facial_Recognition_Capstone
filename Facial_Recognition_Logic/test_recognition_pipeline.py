"""Focused unit tests for tracking, anti-spoof fail-closed, challenges, and enrollment."""

import os
import tempfile
import time
import unittest
from types import SimpleNamespace

import numpy as np

from camera_utils import apply_brightness_gain, compute_brightness_gain, measure_frame_stats
from challenge import ChallengeSession, yaw_proxy
from config import Config
from liveness_detector import LivenessDetector, aggregate_scores
from database_logger import DatabaseLogger
from enrollment_manager import EnrollmentManager
from face_recognizer_v2 import FaceRecognizer
from frame_pipeline import SharedFrameReader, SharedFrameWriter
from liveness_detector import LivenessDetector
from tracker import ByteTrackLite, Detection


class CameraUtilsTests(unittest.TestCase):
    def test_brightness_gain_limits(self):
        self.assertAlmostEqual(compute_brightness_gain(205, 140, 0.43), 0.681, places=2)
        self.assertLessEqual(compute_brightness_gain(148, 140, 0.42), 0.80)
        self.assertAlmostEqual(compute_brightness_gain(140, 140, 0.0), 1.0)
        self.assertGreater(compute_brightness_gain(50, 140, 0.0), 1.0)

    def test_apply_brightness_gain_darkens_bright_frame(self):
        frame = np.full((24, 32, 3), 240, dtype=np.uint8)
        out = apply_brightness_gain(frame, 0.75)
        mean, clipped = measure_frame_stats(out)
        self.assertLess(mean, 200)
        self.assertLess(clipped, 0.1)


class FramePipelineTests(unittest.TestCase):
    def test_latest_frame_round_trip(self):
        writer = SharedFrameWriter(64, 48)
        reader = SharedFrameReader(writer.name)
        try:
            first = np.full((48, 64, 3), 7, dtype=np.uint8)
            self.assertTrue(writer.write(first))
            got = reader.read_latest()
            self.assertIsNotNone(got)
            self.assertTrue(np.array_equal(first, got))
            # No new sequence number yet.
            self.assertIsNone(reader.read_latest())
            second = np.full((48, 64, 3), 99, dtype=np.uint8)
            self.assertTrue(writer.write(second))
            got2 = reader.read_latest()
            self.assertIsNotNone(got2)
            self.assertTrue(np.array_equal(second, got2))
        finally:
            reader.close()
            writer.close(unlink=True)


class TrackerTests(unittest.TestCase):
    def test_capacity_is_ten_and_overflow_is_reported(self):
        tracker = ByteTrackLite(max_tracks=10)
        dets = [
            Detection(np.array([20 + i * 40, 20, 50 + i * 40, 70], dtype=np.float32), 0.9)
            for i in range(12)
        ]
        tracks, overflow = tracker.update(dets, now=1.0, frame_size=(1280, 720))
        self.assertEqual(len(tracks), 10)
        self.assertEqual(overflow, 2)
        self.assertEqual(len({t.track_id for t in tracks}), 10)

    def test_track_predicts_between_detections(self):
        tracker = ByteTrackLite(max_tracks=10)
        det1 = Detection(np.array([100.0, 100.0, 180.0, 220.0], dtype=np.float32), 0.9)
        det2 = Detection(np.array([110.0, 100.0, 190.0, 220.0], dtype=np.float32), 0.9)
        tracker.update([det1], 1.0)
        tracker.update([det2], 1.1)
        predicted = tracker.predict(1.2)
        self.assertEqual(len(predicted), 1)
        # Positive velocity should move the predicted box to the right.
        self.assertGreater(predicted[0].bbox[0], 110.0)

    def test_stale_tracks_are_removed(self):
        tracker = ByteTrackLite(max_tracks=10, max_age_seconds=0.5)
        tracker.update(
            [Detection(np.array([10.0, 10.0, 60.0, 60.0], dtype=np.float32), 0.9)],
            now=1.0,
        )
        self.assertEqual(len(tracker.predict(2.0)), 0)

    def test_center_distance_fallback_keeps_fast_moving_track(self):
        tracker = ByteTrackLite(max_tracks=10, iou_threshold=0.25, max_age_seconds=0.4)
        first = Detection(np.array([100.0, 100.0, 200.0, 200.0], dtype=np.float32), 0.9)
        # No overlap with the previous box, but within plausible fast-motion distance.
        second = Detection(np.array([300.0, 100.0, 400.0, 200.0], dtype=np.float32), 0.9)
        tracks1, _ = tracker.update([first], 1.0)
        tracks2, _ = tracker.update([second], 1.1)
        self.assertEqual(len(tracks2), 1)
        self.assertEqual(tracks2[0].track_id, tracks1[0].track_id)


class LivenessTests(unittest.TestCase):
    def test_liveness_aggregation_modes(self):
        scores = [0.10, 0.90]
        self.assertEqual(aggregate_scores(scores, 'max'), 0.90)
        self.assertAlmostEqual(aggregate_scores(scores, 'mean'), 0.50)
        self.assertAlmostEqual(aggregate_scores(scores, 'median'), 0.50)
        self.assertEqual(aggregate_scores([], 'max'), 0.0)

    def test_missing_or_corrupt_model_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            model_path = os.path.join(tmp, 'MiniFASNetV2.onnx')
            with open(model_path, 'wb') as handle:
                handle.write(b'not-a-valid-onnx-model')
            detector = LivenessDetector(model_dir=tmp, threshold=0.7)
            self.assertFalse(detector.is_ready)
            result = detector.check(np.zeros((480, 640, 3), dtype=np.uint8), (100, 100, 220, 260))
            self.assertFalse(result['live'])
            self.assertEqual(result['score'], 0.0)
            self.assertTrue(result.get('error'))

    def test_preprocess_shape_is_bgr_float_without_swapping(self):
        detector = LivenessDetector.__new__(LivenessDetector)
        crop = np.zeros((80, 80, 3), dtype=np.uint8)
        crop[:, :, 0] = 10  # blue channel
        tensor = detector._preprocess(crop)
        self.assertEqual(tensor.shape, (1, 3, 80, 80))
        self.assertEqual(tensor.dtype, np.float32)
        self.assertAlmostEqual(float(tensor[0, 0, 0, 0]), 10.0)
        self.assertAlmostEqual(float(tensor[0, 2, 0, 0]), 0.0)


class ChallengeTests(unittest.TestCase):
    def test_yaw_proxy_is_nose_offset_from_eye_midpoint(self):
        kps = np.array([[0, 0], [10, 0], [5, 5], [2, 10], [8, 10]], dtype=np.float32)
        self.assertAlmostEqual(yaw_proxy(kps), 0.0)
        kps[2, 0] = 10
        self.assertGreater(yaw_proxy(kps), 0.4)

    def test_turn_steps_require_persistence_and_advance(self):
        session = ChallengeSession(max_steps=2, step_timeout=4.0)
        session.steps = ['turn_left', 'turn_right']
        self.assertEqual(session.update(0.0, 100.0, 1.0), 'pending')
        self.assertEqual(session.update(-0.4, 100.0, 1.1), 'pending')
        self.assertEqual(session.update(-0.4, 100.0, 1.2), 'pending')  # step 2 baseline set at -0.4
        self.assertEqual(session.update(0.0, 100.0, 1.3), 'pending')
        self.assertEqual(session.update(0.0, 100.0, 1.4), 'passed')

    def test_timeout_fails(self):
        session = ChallengeSession(max_steps=1, step_timeout=1.0)
        session.steps = ['turn_left']
        session.update(0.0, 100.0, 1.0)
        self.assertEqual(session.update(0.0, 100.0, 2.5), 'failed')


class EnrollmentTests(unittest.TestCase):
    def test_validation_fails_closed_when_liveness_model_unavailable(self):
        class FakeRecognizer:
            pass

        class NotReadyLiveness:
            is_ready = False

        manager = EnrollmentManager.__new__(EnrollmentManager)
        manager.config = Config()
        manager.recognizer = FakeRecognizer()
        manager.liveness = NotReadyLiveness()
        with tempfile.TemporaryDirectory() as tmp:
            for idx in range(8):
                with open(os.path.join(tmp, f'frame_{idx+1:03d}.jpg'), 'wb') as handle:
                    handle.write(b'x')
            ok, message, templates, meta = manager._validate(
                tmp, {'subject_key': 'college:999', 'pose_labels': []}
            )
        self.assertFalse(ok)
        self.assertEqual(templates, [])
        self.assertIn('liveness', message.lower())

    def test_write_profile_creates_valid_template_bundle(self):
        manager = EnrollmentManager.__new__(EnrollmentManager)
        manager.config = Config()
        with tempfile.TemporaryDirectory() as tmp:
            manager.registry_active_path = tmp
            vector = np.zeros((512,), dtype=np.float32)
            vector[1] = 1.0
            meta = {
                'subject_key': 'college:321',
                'user_type': 'college',
                'user_id': 321,
                'full_name': 'Bundle Test',
            }
            manager._write_profile(
                'college:321',
                meta,
                [vector],
                [{'quality': 0.9, 'yaw': 0.0, 'pose': 'center', 'sharpness': 100, 'brightness': 120, 'detector_score': 0.9}],
            )
            folder = os.path.join(tmp, 'college_321')
            self.assertTrue(os.path.exists(os.path.join(folder, 'templates.npz')))
            self.assertTrue(os.path.exists(os.path.join(folder, 'meta.json')))
            with np.load(os.path.join(folder, 'templates.npz')) as loaded:
                self.assertEqual(loaded['embeddings'].shape, (1, 512))

    def test_archive_raw_images_preserves_is_active_folder_with_marker(self):
        manager = EnrollmentManager.__new__(EnrollmentManager)
        manager.config = Config()
        with tempfile.TemporaryDirectory() as tmp:
            source = os.path.join(tmp, 'incoming')
            active = os.path.join(tmp, 'is_active')
            os.makedirs(source)
            manager.config = SimpleNamespace(KNOWN_FACES_PATH=tmp, KNOWN_FACES_ACTIVE_PATH=active)
            for idx in range(3):
                with open(os.path.join(source, f'frame_{idx+1:03d}.jpg'), 'wb') as handle:
                    handle.write(b'jpg-data')
            meta = {
                'subject_key': 'college:77',
                'full_name': 'New Person',
            }
            manager._archive_raw_images(meta, source)
            target = os.path.join(active, 'New Person')
            self.assertTrue(os.path.exists(os.path.join(target, 'frame_001.jpg')))
            with open(os.path.join(target, '.subject_key'), encoding='utf-8') as handle:
                self.assertEqual(handle.read().strip(), 'college:77')

            # A second archive for the same subject updates its managed folder.
            manager._archive_raw_images(meta, source)
            self.assertTrue(os.path.exists(os.path.join(target, 'frame_003.jpg')))

            # A legacy folder with the same name must not be overwritten.
            legacy_name = 'Legacy Name'
            legacy_dir = os.path.join(active, legacy_name)
            os.makedirs(legacy_dir)
            with open(os.path.join(legacy_dir, 'frame_001.jpg'), 'wb') as handle:
                handle.write(b'legacy')
            manager._archive_raw_images(
                {'subject_key': 'college:78', 'full_name': legacy_name}, source
            )
            with open(os.path.join(legacy_dir, 'frame_001.jpg'), 'rb') as handle:
                self.assertEqual(handle.read(), b'legacy')
            self.assertTrue(os.path.isdir(os.path.join(active, 'Legacy Name (college_78)')))

    def test_subject_key_parser(self):
        self.assertEqual(DatabaseLogger.parse_subject_key('college:42'), ('college', 42))
        self.assertEqual(DatabaseLogger.parse_subject_key('shs:7'), ('shs', 7))
        self.assertIsNone(DatabaseLogger.parse_subject_key('Mateo F Andrada'))
        self.assertIsNone(DatabaseLogger.parse_subject_key('unknown:4'))

    def test_registry_profile_is_hot_loaded_and_matched(self):
        with tempfile.TemporaryDirectory() as tmp:
            active = os.path.join(tmp, 'is_active')
            registry = os.path.join(tmp, 'registry_active')
            models = os.path.join(tmp, 'models')
            os.makedirs(active)
            cfg = SimpleNamespace(
                INSIGHTFACE_MODEL='buffalo_sc',
                DET_SIZE_W=640,
                DET_SIZE_H=640,
                DET_THRESHOLD=0.5,
                SIMILARITY_THRESHOLD=0.36,
                MIN_CONFIDENCE=0.45,
                MATCH_MIN_MARGIN=0.05,
                MATCH_TOP_K=3,
                MAX_FACES_PER_FRAME=10,
                ROI_DETECTION_ENABLED=False,
                ROI_CROP_RATIO=0.82,
                MIN_FACE_SIZE_PX=48,
                MODEL_PATH=models,
                KNOWN_FACES_PATH=tmp,
                KNOWN_FACES_ACTIVE_PATH=active,
                REGISTRY_ACTIVE_PATH=registry,
                REGISTRY_RELOAD_INTERVAL=0.0,
            )
            recognizer = FaceRecognizer(cfg)
            self.assertEqual(recognizer.get_known_faces_count(), 0)

            # Write an accepted profile manually using a deterministic unit vector.
            folder = os.path.join(registry, 'college_999')
            os.makedirs(folder, exist_ok=True)
            vector = np.zeros((512,), dtype=np.float32)
            vector[0] = 1.0
            np.savez_compressed(os.path.join(folder, 'templates.npz'), embeddings=vector.reshape(1, -1))
            with open(os.path.join(folder, 'meta.json'), 'w', encoding='utf-8') as handle:
                import json
                json.dump({
                    'subject_key': 'college:999',
                    'user_type': 'college',
                    'user_id': 999,
                    'full_name': 'Registry Test User',
                }, handle)

            self.assertTrue(recognizer.maybe_reload(force=True))
            self.assertEqual(recognizer.get_known_faces_count(), 1)
            match = recognizer.match_embedding(vector)
            self.assertTrue(match.matched)
            self.assertEqual(match.name, 'Registry Test User')
            self.assertEqual(match.subject_key, 'college:999')
            self.assertEqual(match.source, 'registry')


if __name__ == '__main__':
    unittest.main()
