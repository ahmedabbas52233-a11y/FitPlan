# FitPlan

[![CI](https://github.com/ahmedabbas52233-a11y/FitPlan/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmedabbas52233-a11y/FitPlan/actions/workflows/ci.yml)

Plan a week of movement as seven linked rings, follow guided 3D sessions, and watch the rings fill.

![The home page: seven coloured rings untie into a week, fill up and tie themselves together again](docs/home.gif)

Built with **Python** (FastAPI, SQLAlchemy, Alembic), **PostgreSQL**, and **React** with TypeScript and three.js.

[Screenshots](#screenshots) | [Features](#features) | [How it works](#how-it-works) | [Run it](#run-it-on-windows) | [Tests](#tests) | [Put it online](#put-it-online)

## Screenshots

| Example week | Today |
| --- | --- |
| ![A week with its rings, goal and sessions](docs/example.jpg) | ![Today's sessions with one button to start](docs/today.jpg) |

| Guided session | Coach |
| --- | --- |
| ![A 3D figure cycles while the timer runs](docs/session.jpg) | ![The coach suggests gentle sessions for tired legs](docs/coach.jpg) |

| Movements | Movement guide |
| --- | --- |
| ![Twelve animated figures](docs/movements.jpg) | ![How to do a squat, step by step](docs/guide.jpg) |

| Diary | Charts |
| --- | --- |
| ![A month of small rings and notes](docs/diary.jpg) | ![Minutes per week, disciplines and active days](docs/charts.jpg) |

| First setup | Dark theme |
| --- | --- |
| ![Choosing the movements you like](docs/setup.jpg) | ![The example week in the dark theme](docs/dark.jpg) |

**On a phone**

![Home, example week, movements and breathing on a phone](docs/phone.jpg)

## Features

- **Example week.** A filled week to play with at `/example`. Nothing is sent or saved.
- **Setup.** Choose a goal and the movements you like, and FitPlan builds a library and a first week.
- **Plan.** Drag sessions between days, repeat them weekly, or let FitPlan close the gap to your goal. It never puts two hard days side by side.
- **Guided sessions.** A 3D figure shows the movement while the circle around it counts your time. The clock survives a reload.
- **Coach.** Type "20 minutes, but my legs are tired" and get sessions that fit. It uses a language model when you add a key, and built-in rules when you don't.
- **Diary and progress.** Notes, search, a month of rings, weekly charts, milestones and a slider through 12 weeks.
- **Breathe.** One, three or five minutes, paced by the rings.
- **Reminders.** One email on days that have something planned, at the hour you choose, after you confirm your address.
- **Works offline.** Install it on a phone and look at your plan without a connection.
- **Accounts.** Start as a guest, and signing up brings the plan along. Password reset, data export and account deletion are built in.
- **Admin.** Usage overview, shared library with CSV import, members and an audit log.

The database starts empty and there are no SQL files: Alembic creates the tables from Python.

## How it works

```mermaid
flowchart LR
  subgraph Browser
    R[React pages] --> T[three.js scenes]
    R --> S[Service worker]
  end
  S -->|JSON| A[FastAPI routers]
  A --> P[Planning rules]
  A --> C[Coach]
  A --> D[(PostgreSQL)]
  C -.->|only with a key| L[Language model]
  J[Hourly job] --> D
  J --> E[Reminder emails]
```

```
backend/
  app/api/         one router per area: auth, library, plan, progress, coach, admin
  app/services/    planner, progress, coach and reminders hold the rules
  app/models.py    tables, with constraints in PostgreSQL as well as in the API
  migrations/      Alembic
  tests/           rules and API tests
frontend/src/
  three/           the rings, the figure and its movements
  pages/  ui/      screens and shared parts
  sw.js            offline support
e2e/               browser tests
```

### The fourth dimension

Each day is a fibre of the [Hopf fibration](https://en.wikipedia.org/wiki/Hopf_fibration): a circle on a sphere in four dimensions, where any two fibres are linked exactly once. The app turns that sphere in two planes at once and projects it into 3D, so rings swell, roll over and pass through the middle. No rotation in 3D can do that. Try the sliders at `/fourth-dimension`. The maths is in [`knot-math.ts`](frontend/src/three/knot-math.ts), and it runs in the vertex shader.

![Sliders that turn the rings through the fourth dimension](docs/dimension.jpg)

### The coach

1. Messages about pain, illness or distress get a fixed, careful answer. They never reach the planner or the model.
2. With a key, a language model picks from a numbered list of the person's own activities. The server checks every answer, so it can't invent one.
3. Without a key, or when the model is slow or wrong, plain rules read the time, mood and sore spots from the message.

The model gets the message, activity names and the week's minutes. It never gets names, emails or diary notes.

### Security and accessibility

- Argon2 passwords. Session tokens live in an HttpOnly cookie, and only their hashes are stored.
- Writes need a custom header, which blocks cross-site requests. Sign-in, reset and the coach are throttled in the database.
- A content security policy allows scripts from the app only. Every query is scoped to its owner, and tests check that.
- Everything works by keyboard, and every drag has a form that does the same. Status never relies on colour alone.
- Reduced motion holds the scenes still, from the device setting or in the app.

## Run it on Windows

You need Python 3.11 or newer, Node.js 22 or newer, Git and PostgreSQL. In PowerShell:

**1. Get the code and make a database.** `psql` asks for the password you chose when you installed PostgreSQL. Put your own password in place of `choose-a-password`.

```powershell
cd D:\Projects
git clone https://github.com/ahmedabbas52233-a11y/FitPlan.git
psql -U postgres -c "CREATE ROLE fitplan LOGIN PASSWORD 'choose-a-password'"
psql -U postgres -c "CREATE DATABASE fitplan OWNER fitplan"
```

If `psql` isn't found, use its full path, such as `& "C:\Program Files\PostgreSQL\17\bin\psql.exe"`.

**2. Start the API.** In `.env`, set `DATABASE_URL` to the password from step 1.

```powershell
cd D:\Projects\FitPlan\backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env
notepad .env
.venv\Scripts\python -m alembic upgrade head
.venv\Scripts\python -m app.cli create-admin you@example.com --name "Your Name"
.venv\Scripts\python -m uvicorn app.main:app --reload
```

**3. Start the website** in a second PowerShell window.

```powershell
cd D:\Projects\FitPlan\frontend
npm install
npm run dev
```

Open http://localhost:5173. The API reference is at http://localhost:8000/api/docs.

With Docker, `docker compose up --build` does all of it and serves http://localhost:8000.

**Optional: a language model for the coach.** Get a free key from [Google AI Studio](https://aistudio.google.com) or [Groq](https://console.groq.com), and set `AI_API_KEY` in `.env`. The file shows the settings for both.

## Tests

| Where | What | Run |
| --- | --- | --- |
| `backend/tests` | 74 tests of the rules and the API, on a real PostgreSQL | `python -m pytest` |
| `e2e` | 46 browser tests: every page on a desktop and a phone, full journeys, offline use and accessibility | `python -m pytest` |

Both wipe the database they use, so give them their own:

```powershell
psql -U postgres -c "CREATE DATABASE fitplan_test OWNER fitplan"
$env:TEST_DATABASE_URL = "postgresql://fitplan:choose-a-password@localhost:5432/fitplan_test"
cd D:\Projects\FitPlan\backend
.venv\Scripts\python -m pytest
```

For the browser tests, build the website first:

```powershell
cd D:\Projects\FitPlan\frontend
npm run build
cd ..\e2e
..\backend\.venv\Scripts\python -m pip install -r requirements.txt
..\backend\.venv\Scripts\python -m playwright install chromium
..\backend\.venv\Scripts\python -m pytest
```

GitHub Actions runs both on every push, and builds the Docker image.

## Put it online

One container serves the API and the website, so any host that runs a Dockerfile works, with PostgreSQL from a service such as Neon. Set these variables on the host:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | The PostgreSQL connection string |
| `ENVIRONMENT` | `production` (needs https) |
| `APP_URL` | The public address, used in emails |
| `TRUST_PROXY` | `true` when the host puts a proxy in front, as most do |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | For password reset and reminder emails |
| `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` | Optional, for the coach |

**Reminders** need a job that runs `python -m app.cli send-reminders` every hour. [`reminders.yml`](.github/workflows/reminders.yml) does that on GitHub Actions once you add its secrets and turn it on.

Run `python -m app.cli purge-guests` now and then to clear guest plans that stayed empty for 90 days.

## License

[MIT](LICENSE)
