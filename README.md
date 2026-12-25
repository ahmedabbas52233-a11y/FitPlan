# FitPlan

Plan a week of movement as seven linked rings, follow guided sessions, and watch the rings fill.

![The home page: seven coloured rings, linked together](docs/home.jpg)

**Python** (FastAPI, SQLAlchemy, Alembic), **PostgreSQL**, **React** with TypeScript and three.js.

| Today | Plan | Movements |
| --- | --- | --- |
| ![Today](docs/today.jpg) | ![Weekly plan](docs/plan.jpg) | ![Twelve animated movements](docs/movements.jpg) |

| Diary | Progress | The fourth dimension |
| --- | --- | --- |
| ![Diary](docs/diary.jpg) | ![Progress](docs/progress.jpg) | ![4D explorer](docs/dimension.jpg) |

## What it does

- **Setup.** Choose a goal and the movements you like, and FitPlan builds a library and a first week.
- **Today.** The next session with one button to start, what is left from earlier in the week, and quick ideas.
- **Plan.** Drag sessions between days, repeat them weekly, copy the week before, or let FitPlan build a week that closes the gap to your goal. It never puts two hard days side by side.
- **Guided sessions.** A 3D figure shows the movement while the circle around it counts your time. The clock survives a reload or a locked phone, and the finish screen shows the ring you just filled.
- **Movements.** Twelve guides with steps, easier and harder versions, and a figure you can turn, slow down or hold.
- **Breathe.** One, three or five minutes, paced by the rings.
- **Diary.** A month of rings with your notes, and a search through all of them.
- **Library.** Build your own activities from 12 animated movements. Admins manage a shared library and can import a CSV file.
- **Progress.** Weekly minutes, a six month activity map, milestones, and a slider that takes the rings back through 12 weeks.
- **Accounts.** Start as a guest. Signing up or signing in brings the guest plan along. Password reset, data export (calendar, CSV, JSON) and account deletion are built in.
- **Admin.** Usage overview, shared library, members and an audit log.

The database starts empty and there are no SQL files: Alembic creates the tables from Python.

## The fourth dimension

The rings are not a decoration in 3D. Each day is a fibre of the [Hopf fibration](https://en.wikipedia.org/wiki/Hopf_fibration): a circle on a sphere in four dimensions, where any two fibres are linked exactly once. The app turns that sphere in two planes at once and projects it into 3D, so rings swell, roll over and pass through the middle. No rotation in 3D can do that. Drag sideways to turn it yourself, or open `/fourth-dimension` for sliders and an explanation. The maths is in `frontend/src/three/knot-math.ts`, and it runs in the vertex shader.

Colour shows the discipline, thickness shows the minutes, and a planned session stays thin until it is done.

## Run it on Windows

You need Python 3.11 or newer, Node.js 22 or newer, and PostgreSQL. In PowerShell:

**1. Database.** This asks for the password you chose when you installed PostgreSQL. Put your own password in place of `choose-a-password`.

```powershell
psql -U postgres -c "CREATE ROLE fitplan LOGIN PASSWORD 'choose-a-password'"
psql -U postgres -c "CREATE DATABASE fitplan OWNER fitplan"
```

If `psql` isn't found, use its full path, such as `& "C:\Program Files\PostgreSQL\17\bin\psql.exe"`.

**2. API**

```powershell
cd D:\Projects\FitPlan\backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env
notepad .env
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m app.cli create-admin you@example.com --name "Your Name"
.venv\Scripts\uvicorn app.main:app --reload
```

In `.env`, set `DATABASE_URL` to the password from step 1.

**3. Website**, in a second PowerShell window

```powershell
cd D:\Projects\FitPlan\frontend
npm install
npm run dev
```

Open http://localhost:5173. The API reference is at http://localhost:8000/api/docs.

With Docker, `docker compose up --build` does all of it and serves http://localhost:8000.

## Tests

```powershell
psql -U postgres -c "CREATE DATABASE fitplan_test OWNER fitplan"
cd D:\Projects\FitPlan\backend
$env:TEST_DATABASE_URL = "postgresql://fitplan:choose-a-password@localhost:5432/fitplan_test"
.venv\Scripts\python -m pytest
```

The tests cover the planning rules and the API on a real PostgreSQL database, which they wipe. GitHub Actions runs them on every push.

## Put it online

One container serves the API and the website, so any host that runs a Dockerfile works, with PostgreSQL from a service such as Neon. Set these variables on the host:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL connection string |
| `ENVIRONMENT` | `production` (needs https) |
| `APP_URL` | The public address, used in password reset emails |
| `TRUST_PROXY` | `true` when the host puts a proxy in front, as most do |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | For password reset emails |

Run `python -m app.cli purge-guests` now and then to clear guest plans that stayed empty for 90 days.

## How it is built

```
backend/
  app/api/         one router per area: auth, library, plan, progress, admin
  app/services/    planner.py and progress.py hold the rules, with no database or clock
  app/models.py    tables, with constraints in PostgreSQL as well as in the API
  migrations/      Alembic
  tests/
frontend/src/
  three/           the rings, the figure and its movements
  pages/  ui/      screens and shared parts
```

**Security.** Argon2 passwords. Session tokens live in an HttpOnly cookie and only their hashes are stored. Writes need a custom header, which blocks cross-site requests. Sign-in and reset are throttled in the database. A content security policy allows scripts from the app only. Every query is scoped to its owner, and tests check that.

**Accessibility.** Everything works by keyboard: the 3D scenes repeat what the page says in words, and every drag has a form that does the same. Status never relies on colour alone. Reduced motion holds the scenes still, from the device setting or in the app.
