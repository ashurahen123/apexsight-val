export type UtilityRole = "smoke" | "flash" | "molly" | "recon" | "other";
export type SideFilter = "all" | "attacker" | "defender";

export interface MapMeta {
  map: string;
  bounds: { min: { x: number; y: number }; max: { x: number; y: number } };
  gamesCount: number;
}

export interface TeamMapRecord {
  played: number;
  won: number;
  roundsWon: number;
  roundsLost: number;
}

export interface TeamScoutProfile {
  team: string;
  circuit: string;
  mapsPlayed: number;
  mapsWon: number;
  atkRoundsWon: number;
  atkRoundsPlayed: number;
  defRoundsWon: number;
  defRoundsPlayed: number;
  totalUtilityCasts: number;
  roleCounts: Record<UtilityRole, number>;
  openingKills: number;
  openingDeaths: number;
  opKills: number;
  outlawKills: number;
  marshalKills: number;
  maps: Record<string, TeamMapRecord>;
}

export interface SniperProfile {
  player: string;
  team: string;
  circuit: string;
  opKills: number;
  opFirstKills: number;
  atkOpKills: number;
  defOpKills: number;
  outlawKills: number;
  marshalKills: number;
  topMaps: { map: string; kills: number }[];
}

export interface UtilLandBin {
  role: UtilityRole;
  x: number;
  y: number;
  count: number;
}

export interface UtilVectorCluster {
  role: UtilityRole;
  cx: number;
  cy: number;
  lx: number;
  ly: number;
  count: number;
  ability: string;
}

export interface OpSightline {
  kx: number;
  ky: number;
  vx: number;
  vy: number;
  count: number;
}

export interface DuelBin {
  x: number;
  y: number;
  count: number;
}

export interface SpatialBucket {
  utilLand: UtilLandBin[];
  utilVectors: UtilVectorCluster[];
  opLines: OpSightline[];
  fkBins: DuelBin[];
  fdBins: DuelBin[];
}

export interface ValScoutSnapshot {
  meta: {
    generatedAt: string;
    source: string;
    gridBins: number;
    seriesProcessed: number;
    mapsProcessed: number;
    castsJoined: number;
    castsHighRate5Hz: number;
    castsLowRate1Hz: number;
    castsSkippedGap: number;
    killsProcessed: number;
    opKillsProcessed: number;
  };
  maps: MapMeta[];
  teams: TeamScoutProfile[];
  snipers: SniperProfile[];
  spatial: Record<string, SpatialBucket>;
}

export interface CoachBrief {
  ally: TeamScoutProfile;
  opponent: TeamScoutProfile;
  map: string;
  allyMapWinPct: number;
  oppMapWinPct: number;
  allyAtkPct: number;
  oppAtkPct: number;
  allyDefPct: number;
  oppDefPct: number;
  allyFkPct: number;
  oppFkPct: number;
  oppUtilitySignature: string;
  topOppSniper: SniperProfile | null;
  directives: string[];
}
