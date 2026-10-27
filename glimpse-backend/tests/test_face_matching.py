import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app import models
from app.face_index import reindex_event_faces
from app.matching import best_photo_match_distance, photo_has_match, encoding_to_str, str_to_encoding, has_current_encoding, is_match
from app.face_engine import ENCODING_TYPE


class FaceMatchingTests(unittest.TestCase):
    def test_versioned_embedding_roundtrip_and_legacy_rejection(self):
        embedding = [1.0] + [0.0] * 127
        self.assertEqual(str_to_encoding(encoding_to_str(embedding)), embedding)
        for invalid in [None, "0.1,0.2,0.3", "[]", "{}", '{"model":"old","embedding":[1]}']:
            self.assertFalse(has_current_encoding(invalid))
        with self.assertRaises(ValueError):
            encoding_to_str([0.0] * 128)

    def test_distinct_identity_and_nonfinite_scores_rejected(self):
        self.assertFalse(photo_has_match([[0.0, 1.0]], [1.0, 0.0], threshold=1.0))
        for distance in [float("nan"), float("inf"), -1.0]:
            self.assertFalse(is_match(distance))
        self.assertFalse(photo_has_match([[float("nan"), 0]], [1, 0]))

    def test_photo_match_accepts_group_photo_when_any_face_matches(self):
        guest_encoding = [0.1, 0.2, 0.3]
        photo_faces = [
            [0.11, 0.19, 0.31],  # close match
            [0.8, 0.8, 0.8],      # unrelated other face in the same photo
        ]

        best, second_best = best_photo_match_distance(photo_faces, guest_encoding)

        self.assertIsNotNone(best)
        self.assertIsNotNone(second_best)
        self.assertLess(best, second_best)
        self.assertTrue(photo_has_match(photo_faces, guest_encoding, threshold=0.2))

    def test_reindex_event_faces_rebuilds_photo_faces_and_guest_embeddings(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "test.db"
            engine = create_engine(
                f"sqlite:///{db_path}",
                connect_args={"check_same_thread": False},
            )
            Base.metadata.create_all(bind=engine)
            Session = sessionmaker(bind=engine)
            db = Session()

            user = models.User(email="creator@example.com", hashed_password="hash", is_verified=True)
            db.add(user)
            db.flush()

            event = models.Event(organiser_id=user.id, name="Test Event")
            db.add(event)
            db.flush()

            photo_path = Path(tmpdir) / "photo.jpg"
            selfie_path = Path(tmpdir) / "selfie.jpg"
            photo_path.write_bytes(b"photo")
            selfie_path.write_bytes(b"selfie")

            photo = models.Photo(event_id=event.id, file_path=str(photo_path), original_filename="photo.jpg")
            guest = models.Guest(
                event_id=event.id,
                email="guest@example.com",
                display_name="Guest",
                selfie_path=str(selfie_path),
                consent_given=True,
            )
            db.add(photo)
            db.add(guest)
            db.commit()

            with patch("app.face_index.extract_face_embeddings") as mock_extract_faces, patch(
                "app.face_index.extract_single_face_embedding"
            ) as mock_extract_single:
                mock_extract_faces.return_value = [
                    {
                        "embedding": [1.0] + [0.0] * 127,
                        "facial_area": {"x": 1, "y": 2, "w": 3, "h": 4},
                        "face_confidence": 0.99,
                    },
                    {
                        "embedding": [0.0, 1.0] + [0.0] * 126,
                        "facial_area": {"x": 10, "y": 20, "w": 30, "h": 40},
                        "face_confidence": 0.95,
                    },
                ]
                mock_extract_single.return_value = [1.0] + [0.0] * 127

                summary = reindex_event_faces(db, event)

            photo_faces = db.query(models.PhotoFace).filter(models.PhotoFace.photo_id == photo.id).all()
            updated_guest = db.query(models.Guest).filter(models.Guest.id == guest.id).first()

            self.assertEqual(summary["photos_scanned"], 1)
            self.assertEqual(summary["faces_indexed"], 2)
            self.assertEqual(summary["guest_selfies_reindexed"], 1)
            self.assertEqual(len(photo_faces), 2)
            self.assertEqual(photo.face_encoding_type, ENCODING_TYPE)
            self.assertEqual(photo.indexing_status, "ready")
            self.assertIsNotNone(updated_guest.face_encoding)

            # Startup must rebuild even an old photo with zero detected faces.
            from app.face_jobs import resume_pending
            db.query(models.PhotoFace).delete()
            photo.face_encoding_type = None
            photo.indexing_status = "ready"
            guest.face_encoding = "0.1,0.2,0.3"
            db.commit()
            with patch("app.face_jobs.SessionLocal", return_value=Session()), patch("app.face_jobs.executor") as pool:
                resume_pending()
                submitted = [(call.args[0].__name__, call.args[1]) for call in pool.submit.call_args_list]
                self.assertIn(("index_guest", guest.id), submitted)
                self.assertIn(("index_photo", photo.id), submitted)
            db.close()
            engine.dispose()



if __name__ == "__main__":
    unittest.main()
