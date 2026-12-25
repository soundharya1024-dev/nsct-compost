# Compost Coach — Project Showcase & Architecture Cheat Sheet

Use this sheet when presenting **Compost Coach** in a live demo, portfolio review, or technical Q&A.

---

## 1. Elevator Pitch (30 Seconds)

> **Compost Coach** helps home gardeners, community gardens, and managed composting sites understand what is happening inside their compost and what to do next. Unlike generic gardening trackers, it asks for your **compost method first** so hot-pile thresholds never leak into worm bins or passive piles, separates **observed measurements** from **estimated stage**, cites **U.S. EPA, UMN Extension, and Cornell Composting** guidance with dates and caveats, works **100% manually without hardware**, and is **sensor-ready** with per-device API keys for future IoT probes.

---

## 2. System Architecture

```mermaid
flowchart LR
  UI["React + TypeScript UI\n(Responsive Desktop & Mobile)"]
  API["Express REST API\n(Auth, RBAC, Validation, Exports)"]
  ENGINE["Shared Explainable Rules Engine\n(Stage, Conflicts, Method Rules, Alerts)"]
  DB["SQLite Database (node:sqlite)\nSites, Piles, Checks, Actions,\nSensors, Versioned Guidance CMS"]
  IOT["Future Hardware Probes\n(ESP32 / Raspberry Pi / LoRaWAN)\nBearer API Key Auth"]

  UI <-->|Session Cookie + JSON| API
  IOT -->|POST /api/sensors/:id/readings\nAuthorization: Bearer cc_sen_...| API
  API <--> ENGINE
  UI --> ENGINE
  API <--> DB
```

### Tech Stack Highlights
- **Frontend:** React 19 + Vite + TypeScript, accessible custom SVG charts (no misleading interpolation across missing manual checks), high-contrast outdoor-friendly tap targets (`46–48px`), built-in glossary drawer.
- **Backend:** Node.js 24 + Express 5 + built-in `node:sqlite` (zero native compiler dependencies), `scrypt` salted password hashing + `HttpOnly` session cookies, SHA-256 hashed per-device Bearer API keys for hardware ingestion, `pdfkit` server-side PDF report generation + RFC-4180 CSV export.
- **Shared Core (`shared/`):** Pure deterministic TypeScript stage & validation engine shared between client and server, covered by automated tests (`npm test`).

---

## 3. 3-Minute Live Demo Script (`http://localhost:3001`)

1. **Method-First Design (30s)**
   - Click **Explore Sample Garden (Hot Pile + Worm Bin)**.
   - Show **Bay 1 — Autumn Hot Pile** (`45–71°C`) vs. **Shaded Patio Worm Bin** (`15–25°C`).
   - Open **Guidance & Sources** in the sidebar to show the app *refuses* to show numeric ranges until a compost method is selected.

2. **Observed Data vs. App Estimate (30s)**
   - Open **Bay 1 — Autumn Hot Pile**.
   - Highlight the side-by-side separation:
     - **Observed Measurements** (solid green border) = exact recorded facts.
     - **App Stage Estimate** (dashed border) = estimated stage, confidence, observations used, missing info, main next step, visible non-certification disclaimer, and expandable EPA/UMN/Cornell citations.

3. **Smart Safeguards Live (45s)**
   - Click **Log Manual Check** → select **Dark and crumbly** + **Rotten** smell → save.
   - Show Compost Coach flags **"Signs are mixed / not enough information"** and explains the exact conflict instead of falsely calling it ready.
   - Also show **pH strip color** saved without guessing a number, and click **Edit** to demonstrate the preserved **`Edited`** audit badge.
   - Click **Log Action** (*Added dry material*) to show actions tracked separately on the timeline.

4. **Charts & Real Exports (30s)**
   - Open **Charts & Trends**: highlight explicit missing-check gaps, shape+color markers (accessible without color alone), and compatible-kit pH / comparable-meter moisture grouping.
   - Click **PDF Report** and **CSV** to download real files with units, local timestamps, and cited guidance sources.

5. **Sensor-Ready Demo — Zero Hardware Needed (45s)**
   - Open the **Sensors** tab on **Bay 1** → click **Generate / Rotate API Key** on `Core Probe A1`.
   - Show the copyable **`curl`**, **ESP32 (Arduino)**, and **Raspberry Pi (Python)** snippets.
   - Click **Send / Test Reading**:
     - Fresh (`0h` ago, `56°C`) → appears clearly labeled **Sensor** (separate from Manual).
     - Stale (`10h` ago, `82°C`) → placed in **Stale or Disconnected Readings**, excluded from current conditions, and triggers **zero false alerts**.

6. **Enterprise Readiness Bonus (15s)**
   - Mention **Guidance & Sources → Admin Review & Edit** (versioned rules + approval queue + audit history) and **Account, Sharing & Privacy** (private by default, `Owner / Editor / Viewer` RBAC, JSON backup, account deletion).

---

## 4. Likely Judge / Professor Questions & Crisp Answers

- **Q: Why not use an LLM to guess the compost stage?**
  - *A:* Compost safety and readiness require deterministic, explainable, auditable logic. Every stage estimate cites the exact observations used, flags missing or conflicting evidence, and pulls thresholds from a versioned, source-cited database rather than black-box guesses.
- **Q: Why don't you convert pH test strip colors into numbers automatically?**
  - *A:* Strip dyes vary by brand and lighting. Guessing a numeric pH from a text color label creates false precision; instead we record the kit name, color label, and optional photo separately, and chart only verified numeric readings from compatible kits.
- **Q: How will real hardware connect later without rewriting the app?**
  - *A:* Every registered sensor gets a revocable Bearer API key (`Authorization: Bearer cc_sen_...`) stored as a SHA-256 hash. An ESP32, Raspberry Pi, or LoRaWAN webhook sends a single JSON `POST` to `/api/sensors/:id/readings`, and the backend automatically handles freshness, staleness, data quality, charts, and alerts.
- **Q: Does this work if someone doesn't want to make an account?**
  - *A:* Yes — local no-account tracking starts immediately and persists in SQLite. If they register later, their local sites and checks seamlessly upgrade into their password-protected account.
