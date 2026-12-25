# Compost Coach — Product Guide

This guide explains how **Compost Coach** estimates compost stage, which approximate numeric ranges it uses for each method, and where those guidelines come from.

> **Important Note:** Every stage result in Compost Coach is an estimate from your observations. It does not prove compost safety or maturity, nor does it guarantee pathogen removal.

---

## 1. Why Compost Method Comes First

Different composting systems behave differently. Applying hot-pile temperature rules to a worm bin or passive pile creates confusing or harmful advice. Compost Coach asks you to pick a method before displaying numeric ranges:

| Method | Typical Behavior | Temperature Guidance Shown |
| --- | --- | --- |
| **Hot pile** | Large, balanced pile actively managed for microbial heat | Approximate active range ~45–71°C (113–160°F); attention flag >71°C (160°F); low-activity check <20°C (68°F) only when active heating is expected |
| **Worm bin** | Vermicomposting with composting worms | Separate preferred worm comfort range ~15–25°C (59–77°F); **never** hot-pile targets |
| **Passive pile** | Slow/cold pile near outdoor air temperature | No hot-compost thresholds; focuses on texture, moisture, and smell over time |
| **Bin / Tumbler / Other** | Varies widely by size, insulation, and management | Explains system-dependent temperatures without forcing hot-pile pass/fail targets |

If you change a pile's method later, Compost Coach explains that the displayed guidance may change while preserving all past observations.

---

## 2. How Stage Estimation Works

Compost Coach keeps **observed measurements** visually and structurally separate from the **estimated stage**. Each estimate explains the exact observations used, missing information, confidence (`Low`, `Medium`, or `High`), one clear next step, and any conflicting signs.

| Estimated Stage | When It Is Assigned |
| --- | --- |
| **Starting** | Most material is fresh scraps or many original pieces remain with little breakdown and no sustained heating. |
| **Active** | Material is visibly breaking down and/or showing active warmth (or active hot-pile temperatures) without contradicting observations. |
| **Cooling or curing** | The pile has cooled after earlier warmth as material becomes more uniform — OR maturity signs (dark, crumbly, earthy/mild smell) were observed on **only one check so far**. |
| **Possibly ready** | Material is **dark and crumbly**, smells **earthy or mild**, has **no conflicting heat/odor/sogginess signs**, AND these signs persist across **repeated checks separated over time**. |
| **Signs are mixed / not enough information** | Core observations are missing (e.g., only a single cool reading or only a pH reading), OR observations contradict each other (e.g., dark and crumbly appearance paired with a rotten smell or high heat, or squeeze test disagreeing sharply with a moisture meter). |

### Non-Negotiable Safeguards
- **A single cool reading never means ready.**
- **A single pH reading never means ready.**
- **Pile age alone never means ready.**
- **Strip color alone is never guessed into a numeric pH.**
- **Lime, sulfur, or pH modifiers are never recommended from one reading.**
- **Pathogen removal is never promised from user-entered observations.** Even where documented time-temperature process standards apply, process records are distinct from laboratory verification.
- **Stale or disconnected sensor data is never displayed as current and never triggers condition alerts.**

---

## 3. Approximate Numeric Guidance & Cited Sources

All guidance ranges in Compost Coach are stored as editable, versioned rules in the app's **Guidance & Sources** library (with an admin editorial review workflow and change history).

> **Scope Caveat:** These sources discuss different composting systems (home bins, worm bins, managed piles, and agricultural systems). Local laws, ordinances, and facility requirements can differ.

| Topic | Approximate Range | Applicable Methods | Plain-Language Caveat | Source & Date |
| --- | --- | --- | --- | --- |
| **Active hot compost temperature** | ~45–71°C (113–160°F) | Hot pile | Approximate active range; different sources and methods use different targets. Not a universal pass/fail limit. | [U.S. EPA — Approaches to Composting](https://www.epa.gov/sustainable-management-food/approaches-composting) (reviewed 2024-11-15) |
| **Hot pile high-temp attention** | >71°C (160°F) | Hot pile | Flagged for user attention; check moisture and consider aerating/turning if appropriate. | [U.S. EPA — Approaches to Composting](https://www.epa.gov/sustainable-management-food/approaches-composting) (reviewed 2024-11-15) |
| **Hot pile low-activity check** | <20°C (68°F) | Hot pile (only when actively heating) | Ask to check pile size, moisture, materials, and season. Cool readings never prove readiness. | [U.S. EPA — Composting At Home](https://www.epa.gov/recycle/composting-home) (reviewed 2024-11-15) |
| **Worm bin preferred temperature** | ~15–25°C (59–77°F) | Worm bin | Comfort range for home worm bins. Never apply hot-pile targets to worm bins. | [U.S. EPA — Composting At Home](https://www.epa.gov/recycle/composting-home) (reviewed 2024-11-15) |
| **Managed compost moisture target** | ~50–60% (broader activity range ~40–65%) | Managed systems with suitable meter | Meters vary widely; readings are only comparable when the device and measurement method are known. Home users can use the gloved squeeze test ("wrung-out sponge"). | [University of Minnesota Extension — Aged Manure Is Not Composted Manure](https://blog-crop-news.extension.umn.edu/2022/02/aged-manure-is-not-composted-manure.html) (published 2022-02-01) |
| **General mature compost pH** | ~6–8 pH (broader process range ~5.5–8.5 pH) | General reference across methods | Common general range — **not** a readiness test or universal target. Repeat unusual readings or use a lab test instead of adding lime/sulfur. | [Cornell Composting — Monitoring Compost pH](https://www.compost.css.cornell.edu/monitor/monitorph.html) (reviewed 2024-01-15) |
| **Home brown-to-green starting guide** | ≥2–3× browns to 1× greens by volume | Home piles, bins, tumblers | Practical starting guide, not a strict recipe. Check local guidance before adding meat, dairy, oils, pet waste, or diseased plants. | [U.S. EPA — Composting At Home](https://www.epa.gov/recycle/composting-home) (reviewed 2024-11-15) |

---

## 4. Sensor-Ready Design

Manual tracking works 100% independently before any hardware is connected. When ready, users or facilities can register supported sensors (temperature probes, moisture sensors, ambient temp/humidity, or accuracy-reviewed custom devices) and push readings via:

```http
POST /api/sensors/<sensorId>/readings
Content-Type: application/json

{
  "metric": "temperature",
  "value": 54.5,
  "unit": "°C",
  "dataQuality": "good",
  "connectionStatus": "connected"
}
```

Every sensor reading stores device name, model, measurement & unit, timestamp, probe location/depth, calibration date, battery & connection status, data quality, and stale status.
