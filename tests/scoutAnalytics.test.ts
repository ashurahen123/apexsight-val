import { describe, expect, it } from "vitest";
import {
  buildCoachBrief,
  classifyUtilityRole,
  estimateBallisticLanding2D,
  formatDossierMarkdown,
  getSpatialData,
  pct
} from "../src/engine/scoutAnalytics";
import type { ValScoutSnapshot } from "../src/types";

const MOCK_SNAPSHOT: ValScoutSnapshot = {
  meta: {
    generatedAt: "2026-12-25T00:00:00Z",
    source: "Test Aggregate",
    gridBins: 24,
    seriesProcessed: 42,
    mapsProcessed: 100,
    castsJoined: 50000,
    castsHighRate5Hz: 35000,
    castsLowRate1Hz: 15000,
    castsSkippedGap: 800,
    killsProcessed: 18000,
    opKillsProcessed: 420
  },
  maps: [
    { map: "haven", bounds: { min: { x: -5000, y: -5000 }, max: { x: 5000, y: 5000 } }, gamesCount: 30 }
  ],
  teams: [
    {
      team: "Cloud9",
      circuit: "VCT Tier-1",
      mapsPlayed: 20,
      mapsWon: 12,
      atkRoundsWon: 120,
      atkRoundsPlayed: 230,
      defRoundsWon: 130,
      defRoundsPlayed: 230,
      totalUtilityCasts: 3000,
      roleCounts: { smoke: 1200, flash: 800, molly: 500, recon: 400, other: 100 },
      openingKills: 240,
      openingDeaths: 200,
      opKills: 45,
      outlawKills: 12,
      marshalKills: 8,
      maps: { haven: { played: 8, won: 5, roundsWon: 96, roundsLost: 80 } }
    },
    {
      team: "Sentinels",
      circuit: "VCT Tier-1",
      mapsPlayed: 22,
      mapsWon: 14,
      atkRoundsWon: 125,
      atkRoundsPlayed: 250,
      defRoundsWon: 150,
      defRoundsPlayed: 250,
      totalUtilityCasts: 3200,
      roleCounts: { smoke: 900, flash: 1300, molly: 500, recon: 400, other: 100 },
      openingKills: 265,
      openingDeaths: 220,
      opKills: 58,
      outlawKills: 15,
      marshalKills: 7,
      maps: { haven: { played: 9, won: 6, roundsWon: 108, roundsLost: 88 } }
    }
  ],
  snipers: [
    {
      player: "zekken",
      team: "Sentinels",
      circuit: "VCT Tier-1",
      opKills: 34,
      opFirstKills: 12,
      atkOpKills: 11,
      defOpKills: 23,
      outlawKills: 8,
      marshalKills: 3,
      topMaps: [{ map: "haven", kills: 12 }]
    }
  ],
  spatial: {
    "Sentinels|haven|attacker": {
      utilLand: [{ role: "flash", x: 10, y: 12, count: 8 }],
      utilVectors: [{ role: "flash", cx: 8, cy: 10, lx: 10, ly: 12, count: 8, ability: "flashpoint" }],
      opLines: [{ kx: 4, ky: 6, vx: 12, vy: 14, count: 3 }],
      fkBins: [{ x: 10, y: 12, count: 5 }],
      fdBins: [{ x: 9, y: 11, count: 2 }]
    },
    "Sentinels|haven|defender": {
      utilLand: [{ role: "flash", x: 10, y: 12, count: 6 }],
      utilVectors: [{ role: "flash", cx: 8, cy: 10, lx: 10, ly: 12, count: 6, ability: "flashpoint" }],
      opLines: [{ kx: 4, ky: 6, vx: 12, vy: 14, count: 4 }],
      fkBins: [{ x: 10, y: 12, count: 4 }],
      fdBins: [{ x: 9, y: 11, count: 3 }]
    }
  }
};

describe("ApexSight VAL Tactical Analytics & Physics Estimator", () => {
  it("classifies VALORANT abilities cleanly into tactical utility roles", () => {
    expect(classifyUtilityRole("dark-cover")).toBe("smoke");
    expect(classifyUtilityRole("toxic-screen")).toBe("smoke");
    expect(classifyUtilityRole("flashpoint")).toBe("flash");
    expect(classifyUtilityRole("paint-shells")).toBe("molly");
    expect(classifyUtilityRole("recon-bolt")).toBe("recon");
  });

  it("projects 3D ballistic landing forward along unit view vector and clamps inside map bounds", () => {
    const res = estimateBallisticLanding2D({
      position: { x: 0, y: 0, z: 100 },
      view: { x: 0.9, y: 0.1, z: 0.42 },
      velocity: { x: 300, y: 0, z: 0 },
      role: "molly",
      bounds: { min: { x: -4000, y: -4000 }, max: { x: 4000, y: 4000 } }
    });
    expect(res.landX).toBeGreaterThan(1000);
    expect(res.landX).toBeLessThanOrEqual(4000);
    expect(res.landY).toBeGreaterThan(0);

    const clamped = estimateBallisticLanding2D({
      position: { x: 3900, y: 0, z: 100 },
      view: { x: 1, y: 0, z: 0.2 },
      role: "recon",
      bounds: { min: { x: -4000, y: -4000 }, max: { x: 4000, y: 4000 } }
    });
    expect(clamped.landX).toBe(4000);
  });

  it("merges attacker and defender spatial buckets cleanly when side === 'all'", () => {
    const merged = getSpatialData(MOCK_SNAPSHOT, "Sentinels", "haven", "all");
    expect(merged.utilLand[0].count).toBe(14);
    expect(merged.opLines[0].count).toBe(7);
    expect(merged.fkBins[0].count).toBe(9);
  });

  it("generates grounded Cloud9 coaching brief and Markdown dossier with sniper denial directive", () => {
    const brief = buildCoachBrief(MOCK_SNAPSHOT, "Cloud9", "Sentinels", "haven");
    expect(brief).not.toBeNull();
    expect(brief!.allyMapWinPct).toBe(63);
    expect(brief!.oppMapWinPct).toBe(67);
    expect(brief!.topOppSniper?.player).toBe("zekken");
    expect(brief!.directives.some((d) => d.includes("OPERATOR DENIAL") && d.includes("zekken"))).toBe(true);

    const md = formatDossierMarkdown(brief!, MOCK_SNAPSHOT.meta);
    expect(md).toContain("Cloud9 vs Sentinels");
    expect(md).toContain("50,000 physics-projected 3D casts");
    expect(pct(3, 4)).toBe(75);
  });
});
