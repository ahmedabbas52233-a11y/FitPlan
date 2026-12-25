"""Integration tests run against a real PostgreSQL database that they wipe.

Set TEST_DATABASE_URL to a throwaway database whose name contains "test".
"""

import os

TEST_URL = os.environ.get("TEST_DATABASE_URL", "postgresql://fitplan:fitplan@localhost:5432/fitplan_test")
if "test" not in TEST_URL.rsplit("/", 1)[-1]:
    raise SystemExit("TEST_DATABASE_URL must name a database with 'test' in it, because the tests wipe it.")
os.environ["DATABASE_URL"] = TEST_URL
os.environ["ENVIRONMENT"] = "development"
os.environ["SMTP_HOST"] = ""

from pathlib import Path  # noqa: E402

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text, update  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402

PASSWORD = "purple tractor lamp"
ACTIVITY = {
    "title": "Evening walk", "description": "Round the park", "discipline": "cardio",
    "movement": "walk", "intensity": "low", "minutes": 30,
}


@pytest.fixture(scope="session", autouse=True)
def schema():
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    command.upgrade(Config(Path(__file__).parent.parent / "alembic.ini"), "head")


@pytest.fixture(autouse=True)
def clean():
    yield
    names = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as connection:
        connection.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))


@pytest.fixture
def browser():
    """Make separate browsers, each with its own cookies."""
    return lambda: TestClient(app, headers={"X-FitPlan": "1"})


@pytest.fixture
def client(browser):
    return browser()


@pytest.fixture
def register():
    def go(client, email="sana@example.com", name="Sana"):
        response = client.post("/api/auth/register", json={"name": name, "email": email, "password": PASSWORD})
        assert response.status_code == 201, response.text
        return response.json()

    return go


@pytest.fixture
def admin(browser, register):
    client = browser()
    user = register(client, "admin@example.com", "Admin")
    with SessionLocal() as db:
        db.execute(update(User).where(User.id == user["id"]).values(role="admin"))
        db.commit()
    return client


@pytest.fixture
def make_activity():
    def go(client, **changes):
        response = client.post("/api/activities", json={**ACTIVITY, **changes})
        assert response.status_code == 201, response.text
        return response.json()

    return go
