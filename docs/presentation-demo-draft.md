# Community Parking Management System — Presentation Draft

**Audience:** project reviewers, stakeholders, and technical evaluators  
**Suggested duration:** 8–10 minutes  
**Purpose:** introduce the product, explain the backend setup, and demonstrate the browser-to-API-to-PostgreSQL path.

## Core message

The application has a React-based parking raffle experience connected to a Node.js API and PostgreSQL. In development, the frontend probes `/api/v1/health`: it uses the backend when both API and database are healthy, and falls back to MSW otherwise. Make sure the backend is healthy before starting the frontend so the demo exercises the real API. MSW remains available for offline UI development and tests.

## Slide 1 — Title and goal

**Community Parking Management System**  
Quarterly parking allocation through resident registration and administrator-run raffles.

**Say:** “I’ll show a resident action flowing through the browser, API, and database, then explain the backend structure and how it enforces the workflow.”

## Slide 2 — The problem and workflow

- Residents need a clear way to join a quarterly parking allocation and see their result and history.
- Administrators need to review parking inventory and manage raffle cycles.
- Intended flow: account → open cycle → registration → administrator runs the raffle → assignments and history.

**Say:** “The product is organized around a repeatable cycle. Residents register for an open cycle; administrators manage its state and run the raffle; results then appear in history.”

## Slide 3 — What is in the application

- **Frontend:** React and TypeScript SPA, built with Vite; React Query hooks manage remote-style state; reusable components and resident/admin pages provide the screens.
- **Frontend/API selection:** React Query hooks use a shared fetch layer; in development the app selects the real backend when the health probe succeeds and otherwise uses MSW.
- **Backend:** Node.js and TypeScript, Express 5, express-zod-api with Zod validation, Better Auth, Drizzle ORM, and PostgreSQL.
- **Application endpoints:** account and vehicle operations, resident raffle history and registration, spot and resident reads, admin cycle management, and raffle execution.
- **Contracts and persistence:** versioned `/api/v1` routes, generated OpenAPI, Drizzle migrations, role checks, and RFC 9457 Problem Details errors.

**Say:** “The frontend and backend are separate packages. The development app probes the API first; a healthy database-backed API means versioned requests go to Express, while MSW is the fallback.”

## Slide 4 — Backend request path

```text
Browser / API client
        │ HTTP JSON, /api/v1
        ▼
Express app
  ├─ CORS and request middleware
  ├─ Better Auth: /api/v1/auth
  └─ express-zod-api endpoint definitions
        │ validate input / call use case
        ▼
Controller → Service → Model
                         │ Drizzle
                         ▼
                     PostgreSQL
```

- The frontend owns the View; the backend returns JSON rather than rendering pages.
- Controllers define and validate HTTP contracts; Services own use cases and authorization; Models own Drizzle-backed database access.
- Health, account, and raffle endpoints follow the controller → service → model split.
- OpenAPI is generated from endpoint definitions. Shared HTTP errors use Problem Details.

**Say:** “Controllers validate and map requests, services apply use cases and authorization, and models access PostgreSQL through Drizzle. Better Auth handles authentication and sessions.”

## Slide 5 — Backend setup and data model

- Local PostgreSQL runs through Docker Compose (`backend/compose.yaml`); its data is held in a named volume.
- `DATABASE_URL`, port, frontend origin, Better Auth URL, and secret are environment-configured and Zod-validated at startup.
- Drizzle schema includes users/roles, Better Auth sessions/accounts, vehicles, spots, raffle cycles, cycle actions, registrations, results, outcomes, and assignments.
- Committed migrations create the schema. A development-only script seeds sample A1–D4 spots; production inventory provisioning remains an operational task.
- Better Auth is configured for email/password and server-managed sessions. The auth routes are mounted before JSON parsing so it receives the original request stream.
- A scheduler provisions the upcoming cycle and advances cycle states.

**Say:** “PostgreSQL stores authentication and parking data. The schema constraints and transactional raffle service protect registrations, results, and assignments.”

## Slide 6 — Live demo: backend readiness

**Before the presentation:** install dependencies, configure `backend/.env` from `.env.example` with a unique 32+ character `BETTER_AUTH_SECRET`, and ensure Docker is running. For a fresh disposable database, seed the development demo accounts and spot inventory with `npm run seed:test-users` and `npm run seed:test-spots`. The scripts print the local demo credentials and must only be used for local development.

**Demo steps:**

1. Start the database: `cd backend && docker compose up -d postgres`.
2. Apply the committed migration: `npm run db:migrate`.
3. Start the API: `npm run dev`.
4. Open `http://localhost:4000/api/v1/health`. Point out `status`, `database`, and timestamp; explain that the endpoint checks PostgreSQL with `select 1`.
5. Open `http://localhost:4000/api/v1/openapi.json`. Show the generated API description and current route coverage.
6. Optional resilience check: stop PostgreSQL and refresh health to show degraded/unavailable reporting, then restart it.

**Say:** “Health proves the API can reach PostgreSQL. OpenAPI shows the exposed application contracts, including the resident and admin endpoints.”

## Slide 7 — Live demo: frontend experience and simulation boundary

1. Start the UI in a second terminal: `cd frontend && npm run dev`; open the Vite URL, usually `http://localhost:5173`. The Vite proxy forwards `/api/v1` to port 4000 by default.
2. Start the frontend only after the backend health endpoint reports `status: "ok"` and `database: "ok"`; otherwise the app intentionally selects mock mode at startup.
3. Sign in with the development resident credentials created by `seed:test-users`. Show the current cycle and spot list, then register if the cycle is open.
4. In browser developer tools, show the `/api/v1/raffles/current`, `/api/v1/spots`, and `/api/v1/raffles/register` requests and responses. Refresh the page to demonstrate the registration state coming back from the API/database.
5. Sign in with the seeded administrator account and show the resident, cycle, and raffle views. To demonstrate cycle execution, use an open demo cycle with registrations, close it, run it, and show the saved result/history.
6. If a request fails, inspect its Problem Details response and check that the frontend displays the error state.

**Say:** “These versioned requests are going through the Vite proxy to Express. The response is backed by PostgreSQL, and refreshing reads the persisted state again. If the backend health probe had failed before the page loaded, the app would instead have selected mock mode.”

## Slide 8 — Current status and next integration milestone

| Capability | Current status |
|---|---|
| UI resident/admin workflows | Present |
| PostgreSQL and Drizzle migrations | Present |
| Health and generated OpenAPI | Present |
| Better Auth signup, sign-in, and sessions | Present |
| Account, vehicle, resident, spot, cycle, registration, and raffle endpoints | Present |
| Frontend `/api/v1` requests backed by PostgreSQL | Present when the health probe succeeds; MSW is fallback in development |

**Next milestone:** use a repeatable integration demo environment with seeded accounts, inventory, and cycle data; capture end-to-end evidence for success, authorization failures, and persistence across refresh.

**Say:** “The integration path is implemented. For this demo I’ll verify it live with a resident action, its API response, and the persisted state after a refresh.”

## Closing statement

“The demo showed the resident/admin experience and the request path behind it: React calls the versioned API, the backend validates and authorizes the request, and Drizzle persists the result in PostgreSQL. MSW remains available as a development fallback.”

## Presenter checklist

- Start Docker/PostgreSQL and confirm health before presenting.
- Confirm `.env` is configured locally; do not display or share secrets.
- Keep both frontend and backend terminals available.
- Use the health and OpenAPI URLs to validate the backend foundation.
- Start the backend before the frontend so the startup health probe selects backend mode.
- Confirm the browser network panel shows `/api/v1` requests and verify a read after a mutation.
- Seed test users and spots only in a disposable development database; do not show secrets or use default demo passwords outside local development.

## Repository references

- [Project overview](../README.md)
- [Backend setup](../backend/README.md)
- [Frontend overview](../frontend/README.md)
- [Architecture overview](system-architecture.md)
- [Backend MVC decision](adr/0005-backend-mvc-organization.md)
