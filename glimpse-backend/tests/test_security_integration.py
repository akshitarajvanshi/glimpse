import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.database import Base, get_db
from app import models
from app.core.uploads import inspect_image
from app.core.security import create_access_token


class SecurityIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)
        app.dependency_overrides[get_db] = lambda: self.db
        self.addCleanup(app.dependency_overrides.clear)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        for name in ["owner", "guest", "stranger"]:
            user = models.User(email=f"{name}@example.com", is_verified=True)
            self.db.add(user)
            self.db.flush()
            setattr(self, name, user)
        self.event = models.Event(name="Private test event", organiser_id=self.owner.id, privacy_mode="private")
        self.db.add(self.event)
        self.db.flush()
        self.membership = models.Guest(event_id=self.event.id, email=self.guest.email, consent_given=True)
        self.db.add(self.membership)
        self.db.commit()

    def headers(self, user):
        return {"Authorization": f"Bearer {create_access_token(user.id)}"}

    def test_gallery_skips_legacy_data_and_cannot_loosen_threshold(self):
        from app.matching import encoding_to_str
        self.membership.face_encoding = encoding_to_str([1.0] + [0.0] * 127)
        photo = models.Photo(event_id=self.event.id, file_path="uploads/test.jpg", indexing_status="ready")
        self.db.add(photo)
        self.db.flush()
        self.db.add(models.PhotoFace(photo_id=photo.id, face_encoding="0.1,0.2,0.3"))
        self.db.add(models.PhotoFace(photo_id=photo.id, face_encoding=encoding_to_str([0.0, 1.0] + [0.0] * 126)))
        self.db.commit()
        url = f"/events/{self.event.invite_slug}/guests/{self.membership.id}/gallery"
        response = self.client.get(url + "?threshold=2", headers=self.headers(self.guest))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), [])
        self.db.add(models.PhotoFace(photo_id=photo.id, face_encoding=self.membership.face_encoding))
        self.db.commit()
        self.db.expire_all()
        response = self.client.get(url, headers=self.headers(self.guest))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()), 1)
        self.membership.face_encoding = "0.1,0.2,0.3"
        self.db.commit()
        self.assertEqual(self.client.get(url, headers=self.headers(self.guest)).status_code, 409)

    def test_browse_returns_photos_and_signed_media_without_selfie(self):
        photo = models.Photo(event_id=self.event.id, file_path="uploads/cake.jpg", original_filename="cake.jpg")
        self.db.add(photo)
        self.db.commit()
        url = f"/events/{self.event.invite_slug}/guests/{self.membership.id}/photos"
        response = self.client.get(url, headers=self.headers(self.guest))
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual([item["id"] for item in response.json()], [photo.id])
        self.assertTrue(response.json()[0]["file_path"].startswith("/media?token="))
        self.assertEqual(self.client.get(url, headers=self.headers(self.stranger)).status_code, 404)

    def test_guest_data_cannot_be_accessed_by_id_or_email_alone(self):
        url = f"/events/{self.event.invite_slug}/guests/{self.membership.id}/photos"
        self.assertEqual(self.client.get(url).status_code, 401)
        self.assertEqual(self.client.get(url, headers=self.headers(self.stranger)).status_code, 404)
        self.assertEqual(self.client.get(url, headers=self.headers(self.guest)).status_code, 200)
        self.assertEqual(self.client.get(f"/guest-access/albums?email={self.guest.email}").status_code, 401)
        response = self.client.get(f"/guest-access/albums?email={self.guest.email}", headers=self.headers(self.stranger))
        self.assertEqual(response.json(), [])

    def test_join_allows_contact_email_edit_without_changing_album_owner(self):
        response = self.client.post(f"/events/{self.event.invite_slug}/guests", headers=self.headers(self.stranger), json={"email": self.guest.email, "consent_given": True})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["email"], self.guest.email)
        created_guest = self.db.query(models.Guest).filter(models.Guest.id == response.json()["id"]).one()
        self.assertEqual(created_guest.account_user_id, self.stranger.id)
        album_url = f"/events/{self.event.invite_slug}/guests/{created_guest.id}/photos"
        self.assertEqual(self.client.get(album_url, headers=self.headers(self.stranger)).status_code, 200)
        self.assertEqual(self.client.get(album_url, headers=self.headers(self.guest)).status_code, 404)

    def test_image_validation_original_bytes_and_private_media(self):
        buffer = io.BytesIO()
        Image.new("RGB", (24, 24), "orange").save(buffer, format="PNG")
        original = buffer.getvalue()
        url = f"/events/{self.event.id}/photos"
        with patch("app.routers.photos.UPLOAD_DIR", self.directory.name), patch("app.routers.photos.enqueue_photos"):
            invalid = self.client.post(url, headers=self.headers(self.owner), files={"files": ("attack.jpg", b"<!doctype html><html></html>", "image/jpeg")})
            self.assertEqual(invalid.status_code, 400)
            self.assertIn("attack.jpg", invalid.json()["detail"])
            self.assertIn("image/jpeg", invalid.json()["detail"])
            self.assertIn("HTML response, not an image", invalid.json()["detail"])
            self.assertFalse(list(Path(self.directory.name).rglob("*.upload")))
            response = self.client.post(url, headers=self.headers(self.owner), files={"files": ("photo.png", original, "image/png")})
        self.assertEqual(response.status_code, 201, response.text)
        photo = self.db.query(models.Photo).one()
        self.assertEqual(Path(photo.file_path).read_bytes(), original)
        signed_url = response.json()[0]["file_path"]
        self.assertTrue(signed_url.startswith("/media?token="))
        self.assertNotIn(self.directory.name, signed_url)
        with patch.dict("os.environ", {"UPLOAD_DIR": self.directory.name}):
            media = self.client.get(signed_url)
            self.assertEqual(media.status_code, 200)
            self.assertEqual(media.content, original)
            self.assertEqual(self.client.get(signed_url + "tampered").status_code, 403)
        self.assertEqual(self.client.get(f"/files/{photo.file_path}").status_code, 404)
        self.assertEqual(self.client.get(url, headers=self.headers(self.stranger)).status_code, 404)
        self.assertEqual(self.client.get(f"/events/public/{self.event.invite_slug}/photos").status_code, 404)

    def test_valid_jpeg_falls_back_when_pillow_verification_rejects_it(self):
        buffer = io.BytesIO()
        Image.new("RGB", (24, 24), "orange").save(buffer, format="JPEG")
        original = buffer.getvalue()[:-2]
        image_path = Path(self.directory.name) / "camera-photo.jpg"
        image_path.write_bytes(original)

        with patch("app.core.uploads.cv2.imdecode", return_value=None):
            self.assertEqual(inspect_image(image_path), ".jpg")

        self.assertEqual(image_path.read_bytes(), original)

    def test_multi_picture_jpeg_is_accepted(self):
        image = unittest.mock.MagicMock()
        image.format = "MPO"
        image.n_frames = 2
        image.__enter__.return_value = image

        with patch("app.core.uploads.Image.open", return_value=image):
            self.assertEqual(inspect_image(Path(self.directory.name) / "camera-mpo.jpg"), ".jpg")

        image.load.assert_called_once()

    def test_security_headers_and_no_open_redirect(self):
        response = self.client.get("/health")
        self.assertEqual(response.headers["x-content-type-options"], "nosniff")
        response = self.client.get("/auth/oauth/google?next=https://malicious.example", follow_redirects=False)
        self.assertNotIn("malicious.example", response.headers.get("location", ""))
        self.assertEqual(self.client.get("/auth/verify?token=legacy").status_code, 410)


if __name__ == "__main__":
    unittest.main()
