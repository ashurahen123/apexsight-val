# ApexSight VAL — Cloud9 VALORANT & Game Changers Tactical Utility & Operator Scout

![ApexSight VAL Scout Key Visual](./public/hero-cover.png)

**Sky's The Limit 2026: Cloud9 × JetBrains Hackathon — Category 1 (VALORANT & Game Changers)**

- **Live Zero-Setup HTTPS Demo**: https://ashurahen123.github.io/apexsight-val/
- **License**: [MIT](./LICENSE)

---

## What ApexSight VAL Does for Cloud9 Coaching Staff

Preparing for VCT Americas, VALORANT Masters, or Game Changers opponents requires answering three concrete tactical questions fast:
1. **Where do opponent smokes, flashes, mollies, and recon casts actually land** (not just where the player stood when casting)?
2. **Which exact sightlines does the opponent's primary Operator sniper hold on Defense vs Attack**, and how many opening picks do they generate?
3. **What concrete round-plan counter-strats** give **Cloud9** and **Cloud9 GC** the cleanest edge on a specific map?

**ApexSight VAL** ingests official 2025–2026 GRID VALORANT series feeds joined with the **3D Ability Spatial Supplement** (`position`, unit `view` direction, and `velocity`) to build an instant interactive coaching desk:

- **3D Physics-Projected Utility Landing Estimator**: Because GRID feeds record cast origin and 3D aim vectors rather than final landing points, our ETL solves ballistic throw flight (`p0 + (v_throw * view + vel) * t - 0.5 * g * t^2`) for thrown projectiles (mollies, flashes, darts) and aim-ray projection for vision/wall abilities — cleanly filtering out `gap_exceeded` casts and reporting exact **5Hz vs 1Hz VCT Americas 2025** sample provenance.
- **Interactive 2D Tactical Map Radar**: Switch across 12 pro maps, 15 VCT & Game Changers squads (including 1-click **Cloud9 VCT ↔ Cloud9 GC** toggle), Attack/Defense side splits, Utility Role filters (`Smokes`, `Flashes`, `Mollies`, `Recon`), **Operator Kill Sightline Lasers**, and **Opening Duel (`+FK` / `-FD`)** hotzones.
- **Operator & Sniper Tendency Profiler**: Ranks every VCT & Game Changers primary sniper with Operator kills, Opening Op picks, Attack/Defense split bars, and click-to-focus map synchronization.
- **1-Click Markdown Coach Dossier Export**: Exports a ready-to-share match-prep brief with grounded win-rate deltas, utility signatures, sniper denial priorities, and round-tempo directives.

---

## Strict GRID Data License Compliance

Per the hackathon license, **zero raw GRID files** (`*.zst`, `*.jsonl`, `meta/*.csv`) are ever committed to this repository. The web app reads only compact, quantized `24×24` aggregate spatial bins (`src/data/valScoutSnapshot.json`), verified automatically by `npm run etl:verify`.

```bash
npm install
npm run etl:verify   # Confirms 0 raw GRID files in git/workspace
npm test             # Runs Vitest suite on physics landing math, bin merging & coach brief engine
npm run build        # TypeScript strict check + Vite production bundle
```

To rebuild the aggregate snapshot locally from your own clone of `stl-hackathon-2026-grid-starter`:
```bash
STL_DATA_DIR=../stl-hackathon-2026-grid-starter npm run etl:build
```
