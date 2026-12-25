# Compost Coach

**Compost Coach** is a full-stack, explainable compost monitoring application built for home gardeners first, with structure to grow to community gardens, farms, and managed composting sites.

It helps people record manual observations and actions cleanly, separates observed measurements from estimated compost stage, keeps numeric guidance method-specific and source-cited, and prepares a complete sensor-ready pipeline for future hardware probes.

---

## Key Features

- **Sites & Piles**: Create multiple sites (with optional location and local time zone) and piles/bins. Users select their compost method (`hot pile`, `passive pile`, `bin`, `tumbler`, `worm bin`, or `other`) before seeing numeric targets.
- **Partial-Friendly Manual Checks**: Log temperature (multiple readings with exact °C/°F unit and location, or cool/warm/hot descriptive feel), moisture (gloved squeeze test + optional managed-compost meter % with device/method), pH (0–14 numeric value, kit/method, strip color/label without guessing conversions, optional photo), smell, appearance & texture (with photos), airflow/turning/drainage, materials (greens & browns), and pests. Editing any saved entry preserves an **Edited** indicator.
- **Separate Action Log & Unified Timeline**: Record actions (water, dry browns, turning, adding/removing material, covering) separately from observations and see them interleaved chronologically on each pile's timeline.
- **Explainable Stage Engine**: Estimates one of five stages (`Starting`, `Active`, `Cooling or curing`, `Possibly ready`, or `Signs are mixed / not enough information`) with confidence, observations used, missing information, detected conflicts, one main next step, optional tips, cited rules, and the mandatory disclaimer.
- **Accurate Charts, Search & Exports**:
  - Temperature chart with exact units, shape+color location markers, method-specific approximate bands (never hot-pile bands on worm bins or passive piles), and explicit gaps for missing checks.
  - pH chart grouped strictly by compatible test kit/method (never plotting color-only strip labels as numbers).
  - Moisture squeeze-test strip separated from comparable moisture meter charts.
  - Cross-site filtering, notes search, and **CSV & PDF exports** containing units, dates, sources, and caveats.
- **Sensor-Ready Architecture**: Register supported probes (`temperature_probe`, `moisture_sensor`, `ambient_temp_humidity`, or accuracy-reviewed devices), ingest via REST (`POST /api/sensors/:id/readings`) or test UI, label sensor vs. manual data clearly, and isolate stale/disconnected sensor readings from current conditions and alerts.
- **Reminders & Explainable Alerts**: Customizable per-pile reminders, plain-language alert reasons, alert acknowledgement deduplication, and zero alerts from stale sensors.
- **Versioned Guidance CMS & Admin Review Workflow**: All guidance thresholds live in SQLite with source URL, review date, applicable methods, caveats, draft proposals, editorial approval/rejection, and immutable revision history.
- **Accounts, Privacy & Team Sharing**: Works immediately in local no-account mode, with optional scrypt-secured accounts, private-by-default sites, explicit `owner` / `editor` / `viewer` sharing, JSON backup export, and permanent account deletion.

---

## Prerequisites

- **Node.js 22.13+ or 24+** (uses Node's built-in `node:sqlite` — no C++ compiler or native build tools required)
- **npm 10+**

---

## Setup & Run Instructions

1. Open a terminal in the `compost-coach` directory:
   ```bash
   cd compost-coach
   ```

2. Install dependencies:
   ```bash
   npm install
   ```
   *(On Windows PowerShell where script execution policy restricts `npm.ps1`, run `npm.cmd install`.)*

3. **Development mode** (runs Express API on `http://localhost:3001` and Vite frontend on `http://localhost:5173`):
   ```bash
   npm run dev
   ```
   Open **http://localhost:5173** in your browser.

4. **Production build & run** (serves the compiled React app and API together on `http://localhost:3001`):
   ```bash
   npm run build
   npm start
   ```
   Open **http://localhost:3001** in your browser.

5. **Run automated tests & typechecks**:
   ```bash
   npm run typecheck
   npm test
   ```

### Data Persistence
- SQLite database file: `compost-coach/data/compost-coach.db` (override with `COMPOST_COACH_DB_PATH`).
- Optional uploaded photos: `compost-coach/data/uploads/`.
- Data persists automatically across app restarts.

---

## Product Guide

See [PRODUCT_GUIDE.md](./PRODUCT_GUIDE.md) for a plain-language guide to Compost Coach's stage rules, method-specific numeric guidance, safety boundaries, and cited sources.
