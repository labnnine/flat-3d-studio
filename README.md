# Delight Terrace 3D Flat & Solar Studio · 樂啟軒全屋苑 3D 傢俬及日照模擬

Interactive 3D/2D apartment furniture planner and first-principles Kai Tak Polar Sun-Path & shadow simulator built for **Delight Terrace (樂啟軒 Towers 1 & 2, Kai Tak 1E1)**.

- **Live Demo:** https://labnnine.github.io/flat-3d-studio/
- **Default Flat:** Tower 1 · 18/F · B 室 (`NW 308°`, mirrored 2BR Enclosed Kitchen)

## Key Features (Stage A)
1. **All-Flats Polar Sun-Path & 3D Shadow (`25` Stacks × `28` Floors `5/F–32/F` ≈ 700 flats)**
   - First-principles Kai Tak astronomical sun engine (`22.334°N, 114.203°E`, HKT UTC+8) + interactive `240×90` Polar Horizon Chart (`Clear` / `Overhang` / `Own Wing` / `Opposite Tower` / `Phase 1` / `Public` / `Commercial & Private` obstructions across 62 Kai Tak buildings + 1E1 Phase 1).
   - Neutral full-block WebGL shadow simulation (`Skyline`, `Towers`, `Floor Slice` at any selected tower & floor, `Interior Sunlight`).
2. **Verified 2-Bedroom Enclosed Kitchen Furniture Planner (`140` flats)**
   - Exact millimeter layout unlocked with automatic left/right mirroring (`mirrorX`) for **`T1-B`**, **`T1-K`**, **`T1-L`**, **`T2-C`**, and **`T2-F`**.
   - Other `20` stacks share exact `240×90` Polar Sun-Path obstruction modeling immediately and show a Stage B template preview notice for interior planning.
   - Per-flat isolated `localStorage` layout persistence, JSON import/export, 2D dimension lines, wall collision guard, magnetic wall snap, sofa-bed open/close toggle, and 2-point ruler.

## Compressed Modular Architecture
- `index.html` — Lean UI shell (`DT` neutral brand, tower/floor/unit selector, Polar HUD).
- `styles.css` — Responsive desktop & mobile drawer/touch styles.
- `app.js` — 3D engine, mirror-safe raycasting, astronomical solar calculator, and `240×90` horizon ray-tracer.
- `vendor/three.min.js` — Three.js `r147` core runtime.
- `data/stacks.json` — `25`-stack facade observation coordinates & outward azimuth bearings (`T1 A–M`, `T2 A–N`, excl. `I`).
- `data/templates/t_2br_enclosed.json` — Shared canonical `2BR` Enclosed Kitchen geometry template (`T1-B/K/L`, `T2-C/F`).
- `data/catalog.json` — Furniture & appliance catalog + 26-item demo staging.
- `data/skyline_1e1.json` — Lazy-loaded Kai Tak 1E1 + 62-building massing (`fetched on demand` only when Shadow / Polar mode opens).

## Roadmap (Stage B)
Add exact floor-plan JSON templates for `2BR Open Kitchen`, `2BR Wing Variants`, and `3BR` stacks while reusing the same Stage A unit router, mirroring pipeline, and `240×90` Solar engine.

