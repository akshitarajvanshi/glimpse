import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import cv2
import numpy as np

from app.face_engine import extract_face_embeddings, extract_single_face_embedding


class FaceEngineTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = str(Path(self.tmp.name) / "image.png")
        cv2.imwrite(self.path, np.zeros((200, 200, 3), dtype=np.uint8))

    def test_blank_image_has_no_face_detections(self):
        self.assertEqual(extract_face_embeddings(self.path), [])

    def test_invalid_image_is_rejected(self):
        Path(self.path).write_bytes(b"not an image")
        with self.assertRaisesRegex(ValueError, "Could not read image"):
            extract_face_embeddings(self.path)

    def test_landmark_alignment_normalization_and_real_confidence(self):
        detector, recognizer = Mock(), Mock()
        detection = np.array([10, 20, 80, 90, 30, 40, 65, 40, 45, 60, 35, 80, 60, 80, .97], dtype=np.float32)
        detector.detect.return_value = (1, np.array([detection]))
        recognizer.feature.return_value = np.ones((1, 128), dtype=np.float32) * 3
        with patch("app.face_engine._get_models", return_value=(detector, recognizer)):
            faces = extract_face_embeddings(self.path)
        self.assertEqual(len(faces), 1)
        self.assertAlmostEqual(np.linalg.norm(faces[0]["embedding"]), 1)
        self.assertEqual(len(faces[0]["embedding"]), 128)
        self.assertAlmostEqual(faces[0]["face_confidence"], .97)
        np.testing.assert_allclose(recognizer.alignCrop.call_args.args[1], detection)

    def test_selfie_requires_exactly_one_face(self):
        with patch("app.face_engine.extract_face_embeddings", return_value=[{"embedding": [1]}, {"embedding": [2]}]):
            with self.assertRaisesRegex(ValueError, "only one"):
                extract_single_face_embedding(self.path)

    def test_detection_landmarks_are_scaled_back_before_alignment(self):
        cv2.imwrite(self.path, np.zeros((1000, 2000, 3), dtype=np.uint8))
        detector, recognizer = Mock(), Mock()
        detection = np.array([100, 80, 80, 90, 120, 100, 160, 100, 140, 120, 125, 145, 155, 145, .96], dtype=np.float32)
        detector.detect.return_value = (1, np.array([detection]))
        recognizer.feature.return_value = np.ones((1, 128))
        with patch("app.face_engine._get_models", return_value=(detector, recognizer)):
            faces = extract_face_embeddings(self.path)
        detector.setInputSize.assert_called_once_with((1600, 800))
        aligned_detection = recognizer.alignCrop.call_args.args[1]
        np.testing.assert_allclose(aligned_detection[:14], detection[:14] * 1.25)
        self.assertAlmostEqual(float(aligned_detection[14]), .96)
        self.assertEqual(faces[0]["facial_area"]["w"], 100)

    def test_zero_features_are_never_indexed(self):
        detector, recognizer = Mock(), Mock()
        detector.detect.return_value = (1, np.array([[0, 0, 80, 80] + [20]*10 + [.99]], dtype=np.float32))
        recognizer.feature.return_value = np.zeros((1, 128))
        with patch("app.face_engine._get_models", return_value=(detector, recognizer)):
            self.assertEqual(extract_face_embeddings(self.path), [])
