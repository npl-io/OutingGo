# OutingGo — Group Meetup Planner

OutingGo is a full-stack web application designed for groups of 3–5 friends in Ho Chi Minh City to pick a fair meeting venue without endless back-and-forth messaging. Each member pins a start location on an interactive map; the backend computes realistic motorbike travel times over the OpenStreetMap road network using a custom in-memory routing engine (CSR Graph, KD-Tree, Binary Min-Heap, Dijkstra), filters out venues closed at the meeting time, and ranks open venues by minimum total travel time (`MIN_TOTAL`) or smallest travel-time spread (`MIN_SPREAD`). Members vote on candidates, the Leader confirms the final venue, and participants can review completed meetups.

## Features

- Register/login with JWT; account roles `ADMIN`, `MODERATOR`, `USER`; meetup roles `LEADER`, `MEMBER`.
- Venue catalogue (200 real OpenStreetMap venues): search, category / area / open-at filters, pagination.
- Meetups for up to 5 people with an invite code; each member pins a start point (GPS, address search or map click).
- Custom routing engine ranks open venues by minimum total or fairest travel time; members vote, the Leader confirms.
- Colour-coded routes and travel times for every member on one map.
- Admin dashboard: users (roles, activate/deactivate), venues (create, edit, soft delete, restore), audit log.

## Live Demo

- **Public URL:** https://outinggo-backend.onrender.com
- **Health Check:** https://outinggo-backend.onrender.com/api/v1/health

> Note: Hosted on Render (web service) and Neon (PostgreSQL 16) free tiers; the first request after an idle period may take a few seconds to wake up.

## Team Members & Roles

| Member | GitHub | Primary Responsibilities |
| :--- | :--- | :--- |
| Nguyễn Phước Lộc | `npl-io` | Project lead, system architecture, database, routing engine, core backend/frontend, admin dashboard, deployment |
| Nguyễn Trọng Đức | `mvpskillsvn27032007-alt` | Meetups/route API, reviews API, integration & permission-matrix testing, API & QA documentation |
| Trương Thái Bảo | `TTBaoIU` | Demo-meetup seed script, category validation schema, prefix-trie data structure |

## Screenshots

| Venues | Meetup map and routes |
| :--- | :--- |
| ![Venues](docs/screenshots/venues.png) | ![Meetup](docs/screenshots/meetup.png) |

| Voting and results | Admin dashboard |
| :--- | :--- |
| ![Voting](docs/screenshots/voting.png) | ![Admin](docs/screenshots/admin.png) |

## Technology Stack

- **Backend:** Node.js 20+, Express 5.3, TypeScript (strict), `pg` (raw parameterized SQL, no ORM), Zod 4, `jsonwebtoken`, `bcrypt` 6, `helmet`, `cors`, `express-rate-limit` 8, Vitest 5, Supertest
- **Frontend:** React 19, Vite 8, TypeScript (strict), Tailwind CSS 4, React Router 7, TanStack Query 5, Leaflet 1.9, Vitest 5
- **Database:** PostgreSQL 16 (Docker Compose locally; Neon managed PostgreSQL in production)
- **Tooling & CI:** ESLint, Prettier, Docker multi-stage build, GitHub Actions CI

## Prerequisites

- **Node.js** `22.x` (as in CI and the Dockerfile) and `npm`
- **Docker** & **Docker Compose** (for local PostgreSQL 16)

## Project Structure

```text
OutingGo/
├─ backend/
│  ├─ data/            # Pre-built HCMC road graph binary (graph.bin)
│  ├─ scripts/         # Offline OSM road/venue parsers and DB seed scripts
│  ├─ src/
│  │  ├─ config/       # Zod-validated env, pg pool, business constants
│  │  ├─ controllers/  # Thin HTTP controllers
│  │  ├─ engine/       # Pure TS routing engine (Graph, Dijkstra, KD-Tree, MinHeap, SCC)
│  │  ├─ middlewares/  # authenticate, authorize, validate, rateLimiters, errorHandler
│  │  ├─ repositories/ # Parameterized SQL queries (snake_case -> camelCase)
│  │  ├─ routes/       # Express v5 routers under /api/v1
│  │  ├─ schemas/      # Zod request validation schemas
│  │  └─ services/     # Business rules, transactions, meetup-level RBAC
│  └─ tests/           # Unit and integration tests (Vitest + Supertest)
├─ frontend/
│  ├─ src/             # React pages, components, API clients, auth, hooks, libs
│  └─ tests/           # Frontend unit tests (Vitest + jsdom)
├─ database/           # schema.sql (11 tables, 3NF), seed-data.sql, ER-diagram.png
├─ docs/               # PLAN.md, TASKS.md, API.md, DEPLOYMENT.md, CONTRIBUTING.md, AI_LOG.md, TEST_SCENARIOS.md
├─ docker-compose.yml  # Local PostgreSQL 16 service
└─ Dockerfile          # Production image serving API + built frontend
```
## Environment Variables

Copy `.env.example` to `backend/.env` and fill in local values (never commit `.env` files):

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `PORT` | Yes | `3000` | Backend HTTP port |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string for dev/prod |
| `TEST_DATABASE_URL` | Test only | — | Dedicated test DB connection string (name must end with `_test`) |
| `JWT_SECRET` | Yes | — | Secret key for signing HS256 JWT tokens |
| `JWT_EXPIRES_IN` | Yes | `7d` | JWT token lifetime |
| `CORS_ORIGIN` | Yes | `http://localhost:5173` | Allowed frontend origin |
| `GRAPH_FILE` | No | `data/graph.bin` | Path to serialized road graph relative to `backend/` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | No | `900000` | Auth rate-limit window (ms) |
| `AUTH_RATE_LIMIT_MAX` | No | `10` | Max register/login requests per window per IP |
| `JOIN_RATE_LIMIT_WINDOW_MS` | No | `900000` | Meetup join rate-limit window (ms) |
| `JOIN_RATE_LIMIT_MAX` | No | `30` | Max join attempts per window per IP |

## Local Setup & Running

1. **Start PostgreSQL 16 (automatically loads `database/schema.sql` into `outinggo`):**
   ```bash
   docker compose up -d db
   ```
2. **Create the dedicated test database and load the schema (required for integration tests):**
   ```bash
   docker exec -i outinggo-db psql -U outinggo -d postgres -c "CREATE DATABASE outinggo_test;"
   docker exec -i outinggo-db psql -U outinggo -d outinggo_test < database/schema.sql
   ```
3. **Install dependencies:**
   ```bash
   npm --prefix backend ci
   npm --prefix frontend ci
   ```
4. **Seed base roles, categories, test users, and sample data:**
   ```bash
   npm --prefix backend run seed
   npm --prefix backend run seed:meetups
   ```
   *(Real OSM venues and the road graph binary `backend/data/graph.bin` can be rebuilt offline with `npm --prefix backend run seed:venues` and `npm --prefix backend run build:graph` when raw Overpass JSON files are present in `backend/data/`.)*
5. **Run in development mode (two terminals):**
   ```bash
   npm --prefix backend run dev
   npm --prefix frontend run dev
   ```
   Open `http://localhost:5173` (Vite proxies `/api` requests to `http://localhost:3000`).

## Running Checks & Tests

```bash
# Backend lint, typecheck, and full unit + integration test suite
npm --prefix backend run lint
npm --prefix backend run typecheck
npm --prefix backend test

# Frontend lint, production build, and unit tests
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend test
```

## Test Accounts

Seeded by `npm --prefix backend run seed`:

| Role | Email | Password |
| :--- | :--- | :--- |
| `ADMIN` | `admin@test.com` | `Admin123!` |
| `MODERATOR` | `moderator@test.com` | `Moderator123!` |
| `USER` | `user1@test.com` … `user10@test.com` | `User123!` |

## Documentation

- **API Reference:** [`docs/API.md`](docs/API.md)
- **Deployment Guide:** [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- **Manual Test Scenarios:** [`docs/TEST_SCENARIOS.md`](docs/TEST_SCENARIOS.md)
- **Project Plan & Decisions:** [`docs/PLAN.md`](docs/PLAN.md)
- **Contributing:** [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md)
- **AI Assistance Log:** [`docs/AI_LOG.md`](docs/AI_LOG.md)
- **ER diagram:** [`database/ER-diagram.png`](database/ER-diagram.png)

## Known Limitations

- Road coverage is scoped to inner Ho Chi Minh City (`backend/data/graph.bin`); pins farther than `500 m` from a mapped motorbike-accessible road are rejected with `422 OUT_OF_COVERAGE`.
- Travel times are estimated from highway-class motorbike speeds rather than live traffic feeds.
- Access tokens are issued without refresh tokens in the current release.
- Soft-deleted venues stay in candidate lists of meetups that already contained them and can still be voted for or confirmed.
- Search is not accent-insensitive; no notifications or live updates (reload to see changes); free hosting sleeps when idle.

## License

MIT, see [`LICENSE`](LICENSE).
