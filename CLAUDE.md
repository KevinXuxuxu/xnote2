# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is **xnote**, a Rust-based REST API service for tracking daily events (meals, activities, drinks) built with Actix Web and PostgreSQL. The service allows users to log what they ate, what activities they did, and who they did them with.

## Development Commands

### Build and Run
```bash
# Build the project (requires a reachable DATABASE_URL: SQLx query! macros
# validate queries against the database at compile time)
cargo build

# Run the server (requires DATABASE_URL in .env)
cargo run

# Server runs on http://0.0.0.0:8080
```

### Backend Integration Tests
```bash
# Needs a reachable DATABASE_URL; tests run against a scratch DB, not your dev DB
cargo test
```
Integration tests live in `tests/*.rs` (one file per resource). Each test
rebuilds the schema from `init.sql` in a scratch database named `xnote_test`
(derived by replacing the last path segment of `DATABASE_URL`) and serializes
DB access with `serial_test`.

### Frontend Unit Tests
```bash
npm test                 # run all tests (node:test, no npm dependencies)
npm run test:coverage    # run tests + line/branch/function coverage
```
Pure, DOM-free browser logic lives in `static/js/*-logic.js` and is tested by a
path-mirrored `tests/js/*.test.js`. `tests/js/inventory.test.js` enforces that
pairing, and `tests/js/README.md` has the full inventory (what logic exists,
what is tested, and what is intentionally not).

### Environment Setup
```bash
# Copy environment template and configure
cp .env.example .env
# Edit .env with your PostgreSQL connection string
```

### Database Setup
```bash
# Run the database schema (PostgreSQL required)
psql -d your_database -f init.sql
```

## Architecture Overview

### Core Concept: Daily Event Tracking
The application tracks three main types of daily events:
- **Meals**: What you ate (from recipes, products, or restaurants) and with whom
- **Activities**: What you did, where, with whom (sports, work, entertainment, etc.)
- **Drinks**: What you drank and with whom

Plus a free-text **day note** per day (`day_note` table) for anything that
doesn't fit those schemas.

### Database Design Principles
- **Mutually Exclusive Food Sources**: Each meal associates with exactly ONE of: recipe, product, or restaurant
- **Associative Tables**: Junction tables link events to people and categorize meal types
- **Enum Tables**: Lookup tables for consistent categorization (meal_time, activity_type, etc.)

### API Architecture

#### Authentication
`src/auth.rs` holds one middleware (`require_auth`) wrapped around the
`/api/v1` scope. It is active only when `XNOTE_AUTH=user:password` is set; with
the variable unset the API is unauthenticated (HTTP Basic, and `/health` plus
`/static` are never gated). `tests/auth_test.rs` covers both modes.

#### Endpoint Patterns
- **Simple CRUD**: `/api/v1/{resource}` and `/api/v1/{resource}/{id}`
- **Rich Details**: `/api/v1/{resource}/{id}/details` - aggregated responses with full context
- **Enum-like Resources**: Only GET, POST, DELETE (no individual GET by ID)

#### Response Models
The service implements **dual response patterns**:

1. **Simple Models**: Basic entity data (`Meal`, `Event`, `Restaurant`, etc.)
2. **Detail Models**: Rich aggregated responses with full context
   - `MealDetail`: Includes food source (recipe/product/restaurant) + people
   - `EventDetail`: Includes full activity details + people  
   - `DrinkDetail`: Includes people

### Code Organization

```
src/
├── main.rs              # Actix server setup and routing
├── lib.rs               # crate root; exposes handlers/models for integration tests
├── models/              # Data structures
│   ├── {entity}.rs      # Simple CRUD models
│   └── detail.rs        # Rich aggregated response models
├── handlers/            # HTTP endpoint implementations
│   └── {entity}.rs      # REST endpoints per entity
└── config/              # Database configuration
tests/                   # Rust integration tests (scratch xnote_test database)
tests/js/                # Frontend unit tests (node --test, see tests/js/README.md)
static/                  # Frontend (vanilla JS, no build step)
```

### Key Technical Patterns

#### SQLx Nullable Field Handling
For LEFT JOIN queries that may return NULL values, use SQLx nullable annotations:
```rust
// In sqlx::query! macro
r.id as "recipe_id?", r.name as "recipe_name?"
```

#### Food Source Discrimination  
Meals use an enum to represent mutually exclusive food sources:
```rust
pub enum MealFoodSource {
    Recipe { recipe: Recipe, meal_type: String },
    Product { product: Product, meal_type: String },
    Restaurant { restaurant: Restaurant, meal_type: String },
}
```

#### SQLx Rename Annotations
For database columns that conflict with Rust keywords:
```rust
#[serde(rename = "type")]      // JSON serialization
#[sqlx(rename = "type")]       // Database column mapping  
pub activity_type: String,
```

### Database Schema Key Points

- **Junction Tables**: `meal_recipe`, `meal_product`, `meal_restaurant`, `meal_people`, `event_people`, `drink_people`
- **Enum Tables**: `meal_time`, `meal_type`, `activity_type`, `food_type`, `drink_option`, `location`
- **Time Field**: Quoted as `"time"` in SQL queries (PostgreSQL reserved keyword)
- **Cascading Deletes**: Junction tables cascade delete when parent entities are removed

### API Endpoint Summary

All endpoints are under `/api/v1` unless noted.

#### Basic CRUD
- Full CRUD (`GET/POST /{resource}` + `GET/PUT/DELETE /{resource}/{id}`): `/meals`, `/events`, `/drinks`, `/people`, `/restaurants`, `/recipes`, `/products`, `/activities`
- Meals additionally: `POST /api/v1/meals/batch/delete` (body: `{ meal_ids: [...] }`)
- Day notes (keyed by date, one per day): `GET/PUT/DELETE /api/v1/day-notes/{date}` — PUT upserts (body: `{ "note": "..." }`, trimmed, empty rejected with 400)

#### Enum-like Resources (GET/POST/DELETE only, keyed by name)
- `/locations`, `/drink-options`, `/food-types`, `/activity-types`
  (locations/food-types POST/DELETE are TODO stubs; GET is implemented)
- `meal_time` and `meal_type` are enum tables too, but fixed and not exposed via the API

#### Rich Aggregated Endpoints
- `GET /api/v1/meals/{id}/details` - Meal with food source + people
- `GET /api/v1/events/{id}/details` - Event with activity details + people
- `GET /api/v1/drinks/{id}/details` - Drink with people
- `GET /api/v1/daily-summary?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` - one row per day (meals per meal time, drinks, formatted events, day note); powers the daily table and calendar views (defaults to the past 30 days)

#### Health Check
- `GET /health` - Service health status