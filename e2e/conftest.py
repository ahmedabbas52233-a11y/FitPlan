"""Browser tests against the real app: the built website, the API and PostgreSQL.

Build the website first (npm run build in frontend/). TEST_DATABASE_URL must name
a throwaway database with "test" in its name, because it is wiped.
"""

import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import psycopg
import pytest

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
DATABASE = os.environ.get("TEST_DATABASE_URL", "postgresql://fitplan:fitplan@localhost:5432/fitplan_test")
if "test" not in DATABASE.rsplit("/", 1)[-1]:
    raise SystemExit("TEST_DATABASE_URL must name a database with 'test' in it, because the tests wipe it.")


@pytest.fixture(scope="session")
def base_url():
    """Start the app on a free port with an empty database."""
    if not (ROOT / "frontend" / "dist" / "index.html").is_file():
        raise SystemExit("Build the website first: cd frontend, then npm run build.")
    with psycopg.connect(DATABASE, autocommit=True) as db:
        db.execute("DROP SCHEMA public CASCADE")
        db.execute("CREATE SCHEMA public")
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    url = f"http://localhost:{port}"
    env = {**os.environ, "DATABASE_URL": DATABASE, "ENVIRONMENT": "development", "APP_URL": url, "AI_API_KEY": "", "SMTP_HOST": ""}
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, env=env, check=True)
    server = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(port)], cwd=BACKEND, env=env)
    try:
        for _ in range(60):
            try:
                urllib.request.urlopen(f"{url}/api/health", timeout=2)
                break
            except OSError:
                time.sleep(0.5)
        else:
            raise RuntimeError("The app did not start.")
        yield url
    finally:
        server.terminate()
        server.wait(10)


@pytest.fixture(scope="session")
def browser_type_launch_args(browser_type_launch_args):
    # Draw WebGL in software, so the 3D scenes also run on machines without a graphics card.
    args = {**browser_type_launch_args, "args": ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
    if path := os.environ.get("CHROMIUM_PATH"):
        args["executable_path"] = path
    return args


@pytest.fixture(scope="session")
def browser_context_args(browser_context_args):
    # Reduced motion draws still scenes, which keeps software rendering fast.
    return {**browser_context_args, "reduced_motion": "reduce", "viewport": {"width": 1280, "height": 850}}


@pytest.fixture(autouse=True)
def clear_limits(base_url):
    """All tests share one address, so forget the sign-up and guest limits between them."""
    with psycopg.connect(DATABASE, autocommit=True) as db:
        db.execute("DELETE FROM attempts")


@pytest.fixture(autouse=True)
def no_script_errors(page):
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    yield
    assert errors == []
