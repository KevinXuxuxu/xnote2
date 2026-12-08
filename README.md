# xnote

XNote is a personal daily-events tracker: a small web app for logging what you ate
(with whom), what you did (where, with whom), and what you drank.

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | Rust, Actix Web 4, SQLx 0.7 (compile-time checked queries) |
| Database | PostgreSQL (schema + seed data in `init.sql`) |
| Frontend | Dependency-free vanilla JS, no build step |
| UI libraries | Handsontable 16.0.0 (spreadsheet), FullCalendar 6.1.21 (calendar view), Choices.js 11.2.3 (selects) — pinned, loaded from CDN |
| Tests | `cargo test` (backend integration), `node --test` (frontend unit tests, no npm dependencies) |

## Quickstart

1. **Database** — create a PostgreSQL database and apply the schema (tables +
   seed values for the enum-like tables):

   ```bash
   psql -d your_database -f init.sql
   ```

2. **Environment** — copy the template and point it at your database:

   ```bash
   cp .env.example .env
   # set DATABASE_URL (and optionally RUST_LOG, XNOTE_AUTH)
   ```

3. **Run**:

   ```bash
   cargo run
   ```

   The server listens on `http://0.0.0.0:8080`. The web UI is served at `/`,
   the API under `/api/v1`, and a health check at `/health`.

### Authentication

There is no login and no per-user data: the whole API is one shared space. If
anything other than your own machine can reach port 8080, set

```bash
XNOTE_AUTH=user:password   # in .env
```

and every `/api/v1` request must carry that credential (HTTP Basic). A browser
gets a `401` + `WWW-Authenticate` and shows its own login dialog, so the UI
needs no change; `/health` and `/static` stay open. With the variable unset the
API is unauthenticated — which is fine only on a machine or VPN where nobody
else can reach the port. Basic re-sends the password on every request, so if
the service is ever reachable over a network you do not trust, terminate TLS in
front of it (or do the auth there).

> **Note**: SQLx's `query!` macro validates queries against the database at
> **compile time**, so `cargo build` also needs a reachable `DATABASE_URL`.

## Development commands

| Command | Purpose |
| --- | --- |
| `cargo build` / `cargo run` | Build / run the server (needs `DATABASE_URL`) |
| `cargo test` | Backend integration tests (uses a scratch `xnote_test` database) |
| `npm test` | Frontend unit tests (Node's built-in test runner) |
| `npm run test:coverage` | Frontend tests with line/branch/function coverage |

`cargo test` derives a scratch database named `xnote_test` from `DATABASE_URL`
(the last path segment is replaced), drops and recreates the schema from
`init.sql` per test, and serializes DB access via `serial_test`, so it never
touches your dev database.

## API

All endpoints are under `/api/v1` unless noted. Dates are `YYYY-MM-DD`.

### Resources

| Resource | Endpoints |
| --- | --- |
| Meals | `GET/POST /meals`, `GET/PUT/DELETE /meals/{id}`, `GET /meals/{id}/details`, `POST /meals/batch/delete` |
| Events | `GET/POST /events`, `GET/PUT/DELETE /events/{id}`, `GET /events/{id}/details` |
| Drinks | `GET/POST /drinks`, `GET/PUT/DELETE /drinks/{id}`, `GET /drinks/{id}/details` |
| People | `GET/POST /people`, `GET/PUT/DELETE /people/{id}` |
| Restaurants | `GET/POST /restaurants`, `GET/PUT/DELETE /restaurants/{id}` |
| Recipes | `GET/POST /recipes`, `GET/PUT/DELETE /recipes/{id}` |
| Products | `GET/POST /products`, `GET/PUT/DELETE /products/{id}` |
| Activities | `GET/POST /activities`, `GET/PUT/DELETE /activities/{id}` |
| Day notes | `GET/PUT/DELETE /day-notes/{date}` — one free-text note per day (PUT upserts, notes are trimmed, empty notes are rejected) |

### Aggregated view

- `GET /daily-summary?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` — one row per
  day with breakfast/lunch/dinner meals, drinks, formatted events, and the
  day's note (or null) (defaults to the past 30 days). Powers the daily table
  and calendar views.

### Enum-like resources (GET/POST/DELETE only, keyed by name)

- `/locations`, `/drink-options`, `/food-types`, `/activity-types`

  (`locations` and `food-types` are read-only: they expose GET only.)

`meal_time` (breakfast/lunch/dinner) and `meal_type` (cooked/dine-in/takeout/
manufactured/leftover) are enum tables as well, but they are fixed and not
exposed via the API.

### Health check

- `GET /health` — service health status.

## Domain model

- **Meal** — date + time (breakfast/lunch/dinner) + notes + exactly one food
  source (recipe, product, or restaurant) + optional people. The meal type
  (cooked/dine-in/takeout/manufactured/leftover) is stored with the food source
  in the junction table.
- **Event** — date + activity (name + type) + optional measure/location/notes +
  optional people.
- **Drink** — date + a reference to a named drink option + optional people.
- **Day note** — a single free-text note per day (`day_note` table), for
  information that doesn't fit any of the other schemas.
- Junction tables (`meal_people`, `event_people`, `drink_people`) link events to
  people and cascade-delete with their parents.

## Frontend

Static files in `static/`, served by the Rust server:

- `index.html` — the daily view: a Handsontable spreadsheet (one row per day)
  and a FullCalendar month view, with date-range / search / activity-type
  filters. Adding and editing happen through modals, the context menu, and
  double-clicking cells. The Notes column (double-click to open the note
  editor) holds the per-day free-text note.
- Manage pages — `recipe.html`, `product.html`, `activity.html`,
  `drink-option.html`, `restaurant.html`, `people.html`: searchable
  spreadsheet tables with CRUD forms.

Pure, DOM-free logic lives in `static/js/*-logic.js` modules (meal display and
merging, day-note save/delete planning, form reconciliation) so it can be unit
tested in Node; the page classes are thin wrappers around them.

## Tests

- **Backend** (`tests/*.rs`) — one integration-test file per resource. Each test
  rebuilds the schema in the scratch `xnote_test` database and drives the Actix
  app with `actix_web::test`. `tests/static_cache_test.rs` is the exception: it
  only checks the cache headers on `static/` and needs no database.
- **Frontend** (`tests/js/*.test.js`) — `node --test` unit tests for the
  `*-logic.js` modules; no npm dependencies. `tests/js/inventory.test.js`
  enforces the module↔test pairing and `tests/js/README.md` is the inventory of
  what is (and is intentionally not) covered.

## Deployment

- `dev.sh` — starts a local `rust_dev` container with the repo mounted for
  development.
- `release.sh` — builds the release binary in that container, then builds and
  pushes an image to `cr.local.fzxu.me:5000/xnote`. The `Dockerfile` is
  ubuntu:22.04 + the compiled binary + `static/`.

### Static file caching

There is no build step and asset URLs never change (`/static/js/main.js` is the
same URL in every release), so nothing in a stale browser cache is ever forced
out by a new name. Every response — `/`, `/static/**`, `/health`, `/api/v1/**`
— therefore carries `Cache-Control: no-cache`, added by one `DefaultHeaders`
wrap in `main.rs`. The browser must revalidate, and an unchanged file costs one
empty `304` because `actix-files` sends `ETag`/`Last-Modified` by default.
Without that header Chrome invents its own freshness window (10% of the age
since `Last-Modified`, so days for these files) and serves the previous build
straight from the disk cache after a rollout.

`tests/static_cache_test.rs` fails if the header or the `304` path goes away.
If a rollout ever looks broken in an **incognito** window too, it is not
browser caching — look at what is actually serving the old files (a container
that was not replaced, or a proxy/CDN in front of it).