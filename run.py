"""Set up, start and test FitPlan with one command, from any folder.

    python run.py setup    install everything and prepare the database
    python run.py start    start the API and the website
    python run.py admin you@example.com    create an admin
    python run.py test     run the backend and browser tests

Setup is safe to run again. Do that after downloading a new version.
"""

import getpass
import os
import secrets
import shutil
import subprocess
import sys
import time
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND, FRONTEND, E2E = ROOT / "backend", ROOT / "frontend", ROOT / "e2e"
ENV_FILE = BACKEND / ".env"
PYTHON = BACKEND / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def run(*command, cwd: Path, **options) -> None:
    result = subprocess.run([str(part) for part in command], cwd=cwd, **options)
    if result.returncode:
        sys.exit(f"\nThat step failed. Read the message above, fix it, and run the same command again.\nFolder: {cwd}")


def npm() -> str:
    # On Windows npm is a .cmd file, which needs its full path.
    path = shutil.which("npm")
    if not path:
        sys.exit("Node.js is missing. Install version 22 or newer from https://nodejs.org and open a new terminal.")
    return path


def need_setup() -> None:
    if not PYTHON.exists() or not ENV_FILE.exists():
        sys.exit("Run this first: python run.py setup")


def setup() -> None:
    npm_path = npm()
    print("1 of 4: Python packages")
    if not PYTHON.exists():
        venv.create(BACKEND / ".venv", with_pip=True, clear=True)
    run(PYTHON, "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", "requirements-dev.txt", cwd=BACKEND)
    print("2 of 4: Website packages")
    run(npm_path, "install", "--no-fund", "--no-audit", cwd=FRONTEND)
    print("3 of 4: Database")
    if ENV_FILE.exists():
        print("  Using the settings in backend/.env")
    else:
        run(PYTHON, Path(__file__).resolve(), "make-database", cwd=ROOT)
    print("4 of 4: Tables")
    run(PYTHON, "-m", "alembic", "upgrade", "head", cwd=BACKEND)
    print("\nReady. Start FitPlan with: python run.py start")


def make_database() -> None:
    """Create a PostgreSQL user, two databases and backend/.env. Runs inside the environment."""
    import psycopg
    from psycopg import sql

    print("  FitPlan needs your PostgreSQL password once, to make its own user and databases.")
    print("  It is the one you chose when you installed PostgreSQL. It is not saved.")
    port = os.environ.get("PGPORT", "5432")
    for _ in range(3):
        password = os.environ.get("PGPASSWORD") or getpass.getpass("  Password for the user postgres: ")
        try:
            db = psycopg.connect(
                host="localhost", port=port, user="postgres", password=password, dbname="postgres", autocommit=True
            )
            break
        except psycopg.OperationalError as error:
            print(f"  PostgreSQL said: {str(error).strip().splitlines()[-1]}")
    else:
        sys.exit("  Couldn't connect. Check that PostgreSQL is running and that the password is right.")

    own_password = secrets.token_urlsafe(18)
    with db:
        exists = db.execute("SELECT 1 FROM pg_roles WHERE rolname = 'fitplan'").fetchone()
        question = "  The PostgreSQL user fitplan already exists. Give it a new password? (y/n) "
        if exists and input(question).strip().lower() != "y":
            sys.exit("  Then copy backend/.env.example to backend/.env, fill in DATABASE_URL, and run setup again.")
        action = "ALTER" if exists else "CREATE"
        db.execute(sql.SQL(action + " ROLE fitplan LOGIN PASSWORD {}").format(sql.Literal(own_password)))
        for name in ("fitplan", "fitplan_test"):
            if not db.execute("SELECT 1 FROM pg_database WHERE datname = %s", (name,)).fetchone():
                db.execute(sql.SQL("CREATE DATABASE {} OWNER fitplan").format(sql.Identifier(name)))

    url = f"postgresql://fitplan:{own_password}@localhost:{port}/fitplan"
    lines = (BACKEND / ".env.example").read_text(encoding="utf-8").splitlines()
    lines = [f"DATABASE_URL={url}" if line.startswith("DATABASE_URL=") else line for line in lines]
    ENV_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("  Saved the settings in backend/.env. Keep that file private.")


def start() -> None:
    need_setup()
    run(PYTHON, "-m", "alembic", "upgrade", "head", cwd=BACKEND)
    print("\nFitPlan opens at http://localhost:5173. Press Ctrl+C here to stop it.\n")
    servers = [
        subprocess.Popen([str(PYTHON), "-m", "uvicorn", "app.main:app", "--reload"], cwd=BACKEND),
        subprocess.Popen([npm(), "run", "dev"], cwd=FRONTEND),
    ]
    try:
        while all(server.poll() is None for server in servers):
            time.sleep(0.5)
        print("\nOne part stopped, so FitPlan is closing. The reason is in the messages above.")
    except KeyboardInterrupt:
        print("\nStopping.")
    finally:
        for server in servers:
            if os.name == "nt":  # npm starts helpers of its own; close the whole tree
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(server.pid)], capture_output=True)
            else:
                server.terminate()


def admin(email: str) -> None:
    need_setup()
    run(PYTHON, "-m", "app.cli", "create-admin", email, cwd=BACKEND)


def test() -> None:
    need_setup()
    url = next(line for line in ENV_FILE.read_text(encoding="utf-8").splitlines() if line.startswith("DATABASE_URL="))
    # The tests wipe their database, so they get one of their own.
    env = {**os.environ, "TEST_DATABASE_URL": url.removeprefix("DATABASE_URL=").strip().rsplit("/", 1)[0] + "/fitplan_test"}
    run(PYTHON, "-m", "pytest", "-q", cwd=BACKEND, env=env)
    run(PYTHON, "-m", "pip", "install", "-q", "--disable-pip-version-check", "-r", "requirements.txt", cwd=E2E)
    if "CHROMIUM_PATH" not in env:
        run(PYTHON, "-m", "playwright", "install", "chromium", cwd=E2E)
    run(npm(), "run", "build", cwd=FRONTEND)
    run(PYTHON, "-m", "pytest", "-q", cwd=E2E, env=env)


def main() -> None:
    if sys.version_info < (3, 11):  # noqa: UP036  (a clear message for people with an old Python)
        sys.exit("FitPlan needs Python 3.11 or newer. Get it from https://www.python.org/downloads/")
    commands = {"setup": setup, "start": start, "test": test, "make-database": make_database}
    arguments = sys.argv[1:]
    if len(arguments) == 2 and arguments[0] == "admin":
        admin(arguments[1])
    elif len(arguments) == 1 and arguments[0] in commands:
        commands[arguments[0]]()
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
