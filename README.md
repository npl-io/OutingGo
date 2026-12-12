# OutingGo — Group Meetup Planner

OutingGo is a full-stack web application designed for groups of 3–5 friends in Ho Chi Minh City to pick a fair meeting venue without endless back-and-forth messaging. Each member pins a start location on an interactive map; the backend computes realistic motorbike travel times over the OpenStreetMap road network using a custom in-memory routing engine (CSR Graph, KD-Tree, Binary Min-Heap, Dijkstra), filters out venues closed at the meeting time, and ranks open venues by minimum total travel time (`MIN_TOTAL`) or smallest travel-time spread (`MIN_SPREAD`). Members vote on candidates, the Leader confirms the final venue, and participants can review completed meetups.

## Live Demo

- **Public URL:** https://outinggo-backend.onrender.com
- **Health Check:** https://outinggo-backend.onrender.com/api/v1/health

> Note: Hosted on Render (web service) and Neon (PostgreSQL 16) free tiers; the first request after an idle period may take a few seconds to wake up.

## Team Members & Roles

| Member | GitHub | Primary Responsibilities |
| :--- | :--- | :--- |
| Nguyễn Phước Lộc | `npl-io` | Project lead, system architecture, routing engine, core backend/frontend, deployment |
| Nguyễn Trọng Đức | `mvpskillsvn27032007-alt` | Meetups/route API, reviews API, integration & permission-matrix testing, API & QA documentation |
| TTBaoIU | `TTBaoIU` | Category management, admin UI components, autocomplete data structures, seed data |

## Technology Stack

- **Backend:** Node.js 20+, Express 5.3, TypeScript (strict), `pg` (raw parameterized SQL, no ORM), Zod 4, `jsonwebtoken`, `bcrypt` 6, `helmet`, `cors`, `express-rate-limit` 8, Vitest 5, Supertest
- **Frontend:** React 19, Vite 8, TypeScript (strict), Tailwind CSS 4, React Router 7, TanStack Query 5, Leaflet 1.9, Vitest 5
- **Database:** PostgreSQL 16 (Docker Compose locally; Neon managed PostgreSQL in production)
- **Tooling & CI:** ESLint, Prettier, Docker multi-stage build, GitHub Actions CI

## Prerequisites

- **Node.js** `>= 20.x` (CI runs Node 22) and `npm`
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
├─ database/           # schema.sql (11 tables, 3NF)
├─ docs/               # PLAN.md, TASKS.md, API.md, DEPLOYMENT.md, AI_LOG.md, TEST_SCENARIOS.md
├─ docker-compose.yml  # Local PostgreSQL 16 service
└─ Dockerfile          # Production image serving API + built frontend
```