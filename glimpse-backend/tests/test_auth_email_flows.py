import unittest
import json
from unittest.mock import patch

from fastapi import BackgroundTasks, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from starlette.requests import Request

from app import models, schemas
from app.auth import get_current_user
from app.core.security import verify_password
from app.database import Base
from app.routers import auth


class EmailAuthFlowTests(unittest.TestCase):
    def setUp(self):
        self.smtp_patch = patch.object(auth.email_delivery, "_smtp_ready", return_value=False)
        self.fallback_patch = patch.object(auth.email_delivery, "EMAIL_FALLBACK_TO_CONSOLE", True)
        self.smtp_patch.start()
        self.fallback_patch.start()
        self.addCleanup(self.smtp_patch.stop)
        self.addCleanup(self.fallback_patch.stop)
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        self.request = Request({
            "type": "http", "method": "POST", "path": "/auth/register",
            "headers": [], "client": ("127.0.0.1", 12345),
        })

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_signup_and_login_skip_email_proof_and_reset_remains_secure(self):
        result = auth.register.__wrapped__(
            self.request,
            schemas.UserCreate(email="Creator@Example.com", password="StrongPass123", name="Creator"),
            self.db,
        )
        signup_session = json.loads(result.body)
        self.assertIn("access_token", signup_session)
        user = self.db.query(models.User).filter(models.User.email == "creator@example.com").one()
        self.assertTrue(user.is_verified)

        form = OAuth2PasswordRequestForm(username="creator@example.com", password="StrongPass123")
        session = auth.login.__wrapped__(self.request, form, self.db)
        self.assertIn("access_token", session.body.decode())
        self.assertEqual(self.db.query(models.RefreshToken).filter(models.RefreshToken.revoked == False).count(), 2)

        reset_mail = BackgroundTasks()
        generic = auth.forgot_password.__wrapped__(
            self.request, schemas.UserEmail(email="creator@example.com"), reset_mail, self.db
        )
        self.assertNotIn("token", generic)
        reset_token = reset_mail.tasks[0].args[1]
        auth.reset_password.__wrapped__(
            self.request, schemas.PasswordResetConfirm(token=reset_token, password="NewStrongPass123"), self.db
        )
        user = self.db.query(models.User).filter(models.User.email == "creator@example.com").one()
        self.assertTrue(verify_password("NewStrongPass123", user.hashed_password))
        self.assertFalse(verify_password("StrongPass123", user.hashed_password))
        self.assertEqual(self.db.query(models.RefreshToken).filter(models.RefreshToken.revoked == False).count(), 0)
        with self.assertRaises(HTTPException):
            get_current_user(token=signup_session["access_token"], db=self.db)
        with self.assertRaises(HTTPException):
            auth.reset_password.__wrapped__(
                self.request, schemas.PasswordResetConfirm(token=reset_token, password="AnotherPass123"), self.db
            )

    def test_unknown_email_gets_generic_reset_response(self):
        mail = BackgroundTasks()
        result = auth.forgot_password.__wrapped__(
            self.request, schemas.UserEmail(email="missing@example.com"), mail, self.db
        )
        self.assertIn("If an account exists", result["detail"])
        self.assertEqual(mail.tasks, [])


if __name__ == "__main__":
    unittest.main()
