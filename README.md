# FitPlan

[![CI](https://github.com/ahmedabbas52233-a11y/FitPlan/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmedabbas52233-a11y/FitPlan/actions/workflows/ci.yml)

Plan a week of movement as seven linked rings, follow guided 3D sessions, and watch the rings fill.

![The home page: seven coloured rings untie into a week, fill up and tie themselves together again](docs/home.gif)

Built with **Python** (FastAPI, SQLAlchemy, Alembic), **PostgreSQL**, and **React** with TypeScript and three.js.

[Screenshots](#screenshots) | [Features](#features) | [How it works](#how-it-works) | [Run it](#run-it) | [Tests](#tests) | [Put it online](#put-it-online)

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
- **Plan.** Drag sessions between days, repeat them weekly, or let FitPlan fill the gap to your goal. The sessions it adds never put two hard days side by side.
- **Guided sessions.** A 3D figure shows the movement while the circle around it counts your time. The clock survives a reload.
- **Coach.** Type "20 minutes, but my legs are tired" and get sessions that fit. It uses a language model when you add a key, and built-in rules when you don't.
- **Diary and progress.** Notes, search, a month of rings, weekly charts, milestones and a slider through 12 weeks.
- **Breathe.** One, three or five minutes, paced by the rings.
- **Reminders.** One email on days that have something planned, at the hour you choose, after you confirm your address.
- **Works offline.** Once the site is online, install it on a phone and look at your plan without a connection.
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
run.py             setup, start and test commands
```

### The fourth dimension

Each day is a fibre of the [Hopf fibration](https://en.wikipedia.org/wiki/Hopf_fibration): a circle on a sphere in four dimensions, where any two fibres are linked exactly once. The app turns that sphere in two planes at once and projects it into 3D, so rings swell, roll over and pass through the middle. No rotation in 3D can do that. Try the sliders at `/fourth-dimension`. The maths is in [`knot-math.ts`](frontend/src/three/knot-math.ts), and it runs in the vertex shader.

![Sliders that turn the rings through the fourth dimension](docs/dimension.jpg)

### The coach

1. Messages about pain, illness or distress get a fixed, careful answer. They never reach the planner or the model.
2. With a key, a language model picks from a numbered list: the person's library, plus movements they haven't added yet. The server checks every answer, so it can't invent one.
3. Without a key, or when the model is slow or wrong, plain rules read the time, mood and sore spots from the message.

The model gets the message, activity names and the week's minutes. It never gets names, emails or diary notes.

### Security and accessibility

- Argon2 passwords. Session tokens live in an HttpOnly cookie, and only their hashes are stored.
- Writes need a custom header, which blocks cross-site requests. Sign-in, reset and the coach are throttled in the database.
- A content security policy allows scripts from the app only. Plans, diaries and personal activities are visible only to their owner, and tests check that.
- Everything works by keyboard, and every drag has a form that does the same. Status never relies on colour alone.
- Reduced motion holds the scenes still, from the device setting or in the app.

## Run it

Install these first: [Python](https://www.python.org/downloads/) 3.11 or newer, [Node.js](https://nodejs.org) 22 or newer, [PostgreSQL](https://www.postgresql.org/download/) and [Git](https://git-scm.com). Then, in PowerShell:

```powershell
cd D:\Projects
git clone https://github.com/ahmedabbas52233-a11y/FitPlan.git
cd FitPlan
python run.py setup
python run.py start
```

Setup installs the packages, asks once for the password you chose when you installed PostgreSQL, and creates the database, its tables and `backend/.env`. Start opens the app at http://localhost:5173 and the API reference at http://localhost:8000/api/docs. Press Ctrl+C to stop.

| Later | Command |
| --- | --- |
| Get a new version | `git pull`, then `python run.py setup` |
| Make yourself an admin | `python run.py admin you@example.com` |
| Run all tests | `python run.py test` |

The same commands work on macOS and Linux, where Python may be called `python3`.

**With Docker** you need nothing else: `docker compose up --build`, then open http://localhost:8000. To make an admin, run `docker compose exec app python -m app.cli create-admin you@example.com`.

**A language model for the coach** is optional. Get a free key from [Google AI Studio](https://aistudio.google.com) or [Groq](https://console.groq.com) and set `AI_API_KEY` in `backend/.env`. That file shows the settings for both.

## Tests

`python run.py test` runs everything on a separate database, `fitplan_test`, which it wipes each time.

- **74 backend tests** in `backend/tests` cover the planning rules and the API on a real PostgreSQL.
- **46 browser tests** in `e2e` open every page on a desktop and a phone, walk through full journeys, and check offline use and accessibility.

GitHub Actions runs them on Linux and Windows on every push, and builds the Docker image.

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
