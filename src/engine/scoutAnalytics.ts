import type {
  CoachBrief,
  SideFilter,
  SpatialBucket,
  TeamScoutProfile,
  UtilityRole,
  ValScoutSnapshot
} from "../types";

export function pct(num: number, den: number): number {
  if (!den || den <= 0) return 0;
  return Math.round((num / den) * 100);
}

export function capitalizeMap(name: string): string {
  if (!name) return "";
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

export function classifyUtilityRole(abilityId: string): UtilityRole {
  const a = String(abilityId || "").toLowerCase();
  if (/smoke|dark-cover|toxic-screen|poison-cloud|nebula|cloudburst|high-tide|ruse|fast-lane|cascade|cove|barrier-orb|cosmic-divide|eclipse/.test(a)) {
    return "smoke";
  }
  if (/flash|paranoia|blindside|guiding-light|leer|curveball|dizzy|blinding|flashpoint|flash\/drive/.test(a)) {
    return "flash";
  }
  if (/molly|snake-bite|paint-shells|mosh-pit|incendiary|frag|hot-hands|nanoswarm|aftershock|shock-bolt|gravnet|slow-orb|nova-pulse|razorvine|grenade/.test(a)) {
    return "molly";
  }
  if (/recon|haunt|zero\/point|trailblazer|prowler|owl-drone|wingman|boom-bot|stealth-drone|spycam|seeker|nightfall|alarmbot|turret|dart|tripwire|trapwire|cyber-cage/.test(a)) {
    return "recon";
  }
  return "other";
}

export function estimateBallisticLanding2D(params: {
  position: { x: number; y: number; z: number };
  view: { x: number; y: number; z: number };
  velocity?: { x: number; y: number; z: number };
  role: UtilityRole;
  bounds: { min: { x: number; y: number }; max: { x: number; y: number } };
}): { castX: number; castY: number; landX: number; landY: number } {
  const { position: p, view: v, role, bounds } = params;
  const vel = params.velocity || { x: 0, y: 0, z: 0 };
  let landX = p.x;
  let landY = p.y;

  if (role === "molly" || role === "flash" || role === "recon") {
    const throwSpeed = role === "recon" ? 2350 : role === "flash" ? 1750 : 1520;
    const vx = v.x * throwSpeed + vel.x * 0.35;
    const vy = v.y * throwSpeed + vel.y * 0.35;
    const vz = v.z * throwSpeed + vel.z * 0.25;
    const g = 980;
    const releaseHeight = 140;
    const disc = Math.max(0, vz * vz + 2 * g * releaseHeight);
    const tFlight = Math.min(role === "flash" ? 1.15 : 2.1, Math.max(0.28, (vz + Math.sqrt(disc)) / g));
    landX = p.x + vx * tFlight;
    landY = p.y + vy * tFlight;
  } else {
    const horizDist = role === "smoke" ? 1850 : 1200;
    const hLen = Math.hypot(v.x, v.y) || 1;
    landX = p.x + (v.x / hLen) * horizDist;
    landY = p.y + (v.y / hLen) * horizDist;
  }

  const clamp = (val: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, val));
  return {
    castX: clamp(p.x, bounds.min.x, bounds.max.x),
    castY: clamp(p.y, bounds.min.y, bounds.max.y),
    landX: clamp(landX, bounds.min.x, bounds.max.x),
    landY: clamp(landY, bounds.min.y, bounds.max.y)
  };
}

export function getSpatialData(
  snapshot: ValScoutSnapshot,
  team: string,
  map: string,
  side: SideFilter
): SpatialBucket {
  const empty: SpatialBucket = {
    utilLand: [],
    utilVectors: [],
    opLines: [],
    fkBins: [],
    fdBins: []
  };
  if (side !== "all") {
    return snapshot.spatial[`${team}|${map}|${side}`] || empty;
  }
  const atk = snapshot.spatial[`${team}|${map}|attacker`];
  const def = snapshot.spatial[`${team}|${map}|defender`];
  if (!atk && !def) return empty;
  if (atk && !def) return atk;
  if (!atk && def) return def;

  // Merge attacker + defender bins cleanly
  const landMap = new Map<string, { role: UtilityRole; x: number; y: number; count: number }>();
  for (const item of [...atk.utilLand, ...def.utilLand]) {
    const k = `${item.role}:${item.x},${item.y}`;
    const prev = landMap.get(k);
    if (prev) prev.count += item.count;
    else landMap.set(k, { ...item });
  }

  const vecMap = new Map<string, (typeof atk.utilVectors)[number]>();
  for (const item of [...atk.utilVectors, ...def.utilVectors]) {
    const k = `${item.role}:${item.cx},${item.cy}->${item.lx},${item.ly}`;
    const prev = vecMap.get(k);
    if (prev) prev.count += item.count;
    else vecMap.set(k, { ...item });
  }

  const opMap = new Map<string, (typeof atk.opLines)[number]>();
  for (const item of [...atk.opLines, ...def.opLines]) {
    const k = `${item.kx},${item.ky}->${item.vx},${item.vy}`;
    const prev = opMap.get(k);
    if (prev) prev.count += item.count;
    else opMap.set(k, { ...item });
  }

  const mergeDuels = (a: { x: number; y: number; count: number }[], b: { x: number; y: number; count: number }[]) => {
    const m = new Map<string, { x: number; y: number; count: number }>();
    for (const item of [...a, ...b]) {
      const k = `${item.x},${item.y}`;
      const prev = m.get(k);
      if (prev) prev.count += item.count;
      else m.set(k, { ...item });
    }
    return [...m.values()].sort((x, y) => y.count - x.count).slice(0, 30);
  };

  return {
    utilLand: [...landMap.values()].sort((a, b) => b.count - a.count).slice(0, 80),
    utilVectors: [...vecMap.values()].sort((a, b) => b.count - a.count).slice(0, 22),
    opLines: [...opMap.values()].sort((a, b) => b.count - a.count).slice(0, 26),
    fkBins: mergeDuels(atk.fkBins, def.fkBins),
    fdBins: mergeDuels(atk.fdBins, def.fdBins)
  };
}

export function getUtilitySignature(team: TeamScoutProfile): string {
  const total = Math.max(1, team.totalUtilityCasts);
  const roles: [UtilityRole, string][] = [
    ["smoke", "Vision/Smoke Control"],
    ["flash", "Flash-Heavy Initiation"],
    ["molly", "Stall & Post-Plant Denial"],
    ["recon", "Info & Recon Clearing"]
  ];
  roles.sort((a, b) => (team.roleCounts[b[0]] || 0) - (team.roleCounts[a[0]] || 0));
  const [topRole, label] = roles[0];
  return `${label} (${pct(team.roleCounts[topRole] || 0, total)}% of utility)`;
}

export function buildCoachBrief(
  snapshot: ValScoutSnapshot,
  allyName: string,
  oppName: string,
  map: string
): CoachBrief | null {
  const ally = snapshot.teams.find((t) => t.team === allyName);
  const opponent = snapshot.teams.find((t) => t.team === oppName);
  if (!ally || !opponent) return null;

  const allyMap = ally.maps[map];
  const oppMap = opponent.maps[map];
  const allyMapWinPct = allyMap ? pct(allyMap.won, allyMap.played) : pct(ally.mapsWon, ally.mapsPlayed);
  const oppMapWinPct = oppMap ? pct(oppMap.won, oppMap.played) : pct(opponent.mapsWon, opponent.mapsPlayed);

  const allyAtkPct = pct(ally.atkRoundsWon, ally.atkRoundsPlayed);
  const oppAtkPct = pct(opponent.atkRoundsWon, opponent.atkRoundsPlayed);
  const allyDefPct = pct(ally.defRoundsWon, ally.defRoundsPlayed);
  const oppDefPct = pct(opponent.defRoundsWon, opponent.defRoundsPlayed);
  const allyFkPct = pct(ally.openingKills, ally.openingKills + ally.openingDeaths);
  const oppFkPct = pct(opponent.openingKills, opponent.openingKills + opponent.openingDeaths);

  const topOppSniper =
    snapshot.snipers
      .filter((s) => s.team === opponent.team)
      .sort((a, b) => b.opKills - a.opKills)[0] || null;

  const directives: string[] = [];

  if (topOppSniper && topOppSniper.opKills >= 4) {
    const prefSide = topOppSniper.defOpKills >= topOppSniper.atkOpKills ? "Defense" : "Attack";
    const defRatio = pct(topOppSniper.defOpKills, topOppSniper.defOpKills + topOppSniper.atkOpKills);
    directives.push(
      `OPERATOR DENIAL — ${topOppSniper.player} leads ${opponent.team} with ${topOppSniper.opKills} Operator kills (${prefSide}-skewed: ${defRatio}% DEF, ${topOppSniper.defOpKills} DEF / ${topOppSniper.atkOpKills} ATK; +${topOppSniper.outlawKills} Outlaw). Reserve early recon/flash utility to jump-spot or smoke off ${topOppSniper.player}'s primary sightlines on ${capitalizeMap(map)}.`
    );
  } else {
    directives.push(
      `RIFLE-DOMINANT PACE — ${opponent.team} shows low Operator reliance (${opponent.opKills} total Op kills across sample); favor aggressive mid-round trade spacing over single-angle dry peeks.`
    );
  }

  if (oppFkPct >= 52) {
    directives.push(
      `CONTAIN EARLY DUELS — ${opponent.team} wins ${oppFkPct}% of opening engagements (${opponent.openingKills} FK vs ${opponent.openingDeaths} FD). Deploy anti-aggression default traps and double-swing trade partners in the first 25 seconds.`
    );
  } else {
    directives.push(
      `EXPLOIT OPENING EDGE — ${ally.team} holds a ${allyFkPct}% opening duel rate vs ${opponent.team}'s ${oppFkPct}%. Call proactive first-contact fight plays around ${capitalizeMap(map)} choke points.`
    );
  }

  if (oppDefPct > oppAtkPct + 4) {
    directives.push(
      `SIDE-BIAS COUNTER — ${opponent.team} skews Defense-strong (${oppDefPct}% DEF vs ${oppAtkPct}% ATK). On Attack, chain fake-pressure utility to pull rotates before committing to late-site hits.`
    );
  } else if (oppAtkPct > oppDefPct + 4) {
    directives.push(
      `SIDE-BIAS COUNTER — ${opponent.team} skews Attack-strong (${oppAtkPct}% ATK vs ${oppDefPct}% DEF). On Defense, preserve stall mollies/smokes for spike choke denial instead of fighting 1-and-done early.`
    );
  } else {
    directives.push(
      `BALANCED ROUND TEMPO — ${opponent.team} plays balanced halves (${oppAtkPct}% ATK / ${oppDefPct}% DEF) with ${getUtilitySignature(opponent)}. Mirror their utility tempo and punish late-round ability depletion.`
    );
  }

  return {
    ally,
    opponent,
    map,
    allyMapWinPct,
    oppMapWinPct,
    allyAtkPct,
    oppAtkPct,
    allyDefPct,
    oppDefPct,
    allyFkPct,
    oppFkPct,
    oppUtilitySignature: getUtilitySignature(opponent),
    topOppSniper,
    directives
  };
}

export function formatDossierMarkdown(brief: CoachBrief, meta: ValScoutSnapshot["meta"]): string {
  const sniperLine = brief.topOppSniper
    ? `${brief.topOppSniper.player} (${brief.topOppSniper.opKills} Op kills, ${brief.topOppSniper.opFirstKills} First Kills, ${brief.topOppSniper.defOpKills} DEF / ${brief.topOppSniper.atkOpKills} ATK)`
    : `Low Operator usage (${brief.opponent.opKills} team Op kills)`;

  return [
    `# ApexSight VAL — Cloud9 Coaching Matchup Dossier`,
    ``,
    `- **Matchup**: ${brief.ally.team} vs ${brief.opponent.team}`,
    `- **Map Focus**: ${capitalizeMap(brief.map)}`,
    `- **Corpus Provenance**: ${meta.seriesProcessed} official GRID series · ${meta.mapsProcessed} valid maps · ${meta.castsJoined.toLocaleString()} physics-projected 3D casts (${meta.castsHighRate5Hz.toLocaleString()} @ 5Hz, ${meta.castsLowRate1Hz.toLocaleString()} @ 1Hz; ${meta.castsSkippedGap.toLocaleString()} gap_exceeded filtered)`,
    ``,
    `## Key Telemetry Comparison`,
    `| Metric | ${brief.ally.team} | ${brief.opponent.team} |`,
    `|---|---:|---:|`,
    `| ${capitalizeMap(brief.map)} Win Rate | ${brief.allyMapWinPct}% | ${brief.oppMapWinPct}% |`,
    `| Attack Round Win % | ${brief.allyAtkPct}% | ${brief.oppAtkPct}% |`,
    `| Defense Round Win % | ${brief.allyDefPct}% | ${brief.oppDefPct}% |`,
    `| Opening Duel Win % | ${brief.allyFkPct}% | ${brief.oppFkPct}% |`,
    `| Total Operator Kills | ${brief.ally.opKills} | ${brief.opponent.opKills} |`,
    ``,
    `## Opponent Signature & Sniper Threat`,
    `- **Utility Profile**: ${brief.oppUtilitySignature}`,
    `- **Primary Operator Threat**: ${sniperLine}`,
    ``,
    `## Actionable Coaching Directives`,
    ...brief.directives.map((d, i) => `${i + 1}. ${d}`),
    ``,
    `_Generated by ApexSight VAL (MIT) · Built for Sky's The Limit 2026: Cloud9 × JetBrains Hackathon._`
  ].join("\n");
}
