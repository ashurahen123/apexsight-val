import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";

const DATA_DIR = path.resolve(
  process.env.STL_DATA_DIR || path.join(process.cwd(), "..", "stl-hackathon-2026-grid-starter")
);
const OUT_FILE = path.join(process.cwd(), "src", "data", "valScoutSnapshot.json");

const FOCUS_TEAMS = new Set([
  "Cloud9",
  "Cloud9 GC",
  "Sentinels",
  "G2 Esports",
  "NRG",
  "Leviatan",
  "MIBR",
  "100 Thieves",
  "Evil Geniuses",
  "LOUD",
  "KRÜ Esports",
  "Shopify Rebellion Gold",
  "Team Liquid Visa",
  "G2 Gozen",
  "FlyQuest Red"
]);

const GRID_BINS = 24;

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function readCsv(filePath) {
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(Boolean);
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? "";
    });
    return row;
  });
}

export function classifyAbilityRole(abilityId = "", slot = "") {
  const a = String(abilityId || "").toLowerCase();
  if (/smoke|dark-cover|toxic-screen|poison-cloud|nebula|cloudburst|high-tide|ruse|fast-lane|cascade|cove|barrier-orb|cosmic-divide|harbor|eclipse/.test(a)) {
    return "smoke";
  }
  if (/flash|paranoia|blindside|guiding-light|leer|curveball|dizzy|blinding|flashpoint|flash\/drive/.test(a)) {
    return "flash";
  }
  if (/molly|snake-bite|paint-shells|mosh-pit|incendiary|frag|hot-hands|nanoswarm|aftershock|shock-bolt|gravnet|slow-orb|nova-pulse|razorvine|swarms|grenade/.test(a) || slot === "GRENADE") {
    return "molly";
  }
  if (/recon|haunt|zero\/point|trailblazer|prowler|owl-drone|wingman|boom-bot|stealth-drone|spycam|seeker|nightfall|alarmbot|turret|dart|tripwire|trapwire|cyber-cage/.test(a)) {
    return "recon";
  }
  return "other";
}

/**
 * Estimates 2D utility landing coordinates from 3D cast position, unit aim direction, and caster velocity
 * (using ballistic gravity drop for thrown projectiles and horizontal ray projection for vision/wall abilities).
 */
export function estimateUtilityLanding(interpolated, role, bounds) {
  if (!interpolated || !interpolated.position || !interpolated.view || !bounds?.min || !bounds?.max) {
    return null;
  }
  const p = interpolated.position;
  const v = interpolated.view;
  const vel = interpolated.velocity || { x: 0, y: 0, z: 0 };

  let landX = p.x;
  let landY = p.y;

  if (role === "molly" || role === "flash" || role === "recon") {
    // Ballistic throw physics (VALORANT units: cm, gravity ~980 cm/s^2)
    const throwSpeed = role === "recon" ? 2350 : role === "flash" ? 1750 : 1520;
    const vx = v.x * throwSpeed + (vel.x || 0) * 0.35;
    const vy = v.y * throwSpeed + (vel.y || 0) * 0.35;
    const vz = v.z * throwSpeed + (vel.z || 0) * 0.25;
    const g = 980;
    const releaseHeight = 140; // ~1.4m eye/hand release height above floor
    // Solve releaseHeight + vz*t - 0.5*g*t^2 = 0
    const disc = Math.max(0, vz * vz + 2 * g * releaseHeight);
    const tFlight = Math.min(role === "flash" ? 1.15 : 2.1, Math.max(0.28, (vz + Math.sqrt(disc)) / g));
    landX = p.x + vx * tFlight;
    landY = p.y + vy * tFlight;
  } else {
    // Linear ray projection for smokes/walls/info casts
    const horizDist = role === "smoke" ? 1850 : 1200;
    const hLen = Math.hypot(v.x, v.y) || 1;
    landX = p.x + (v.x / hLen) * horizDist;
    landY = p.y + (v.y / hLen) * horizDist;
  }

  const clamp = (val, lo, hi) => Math.max(lo, Math.min(hi, val));
  return {
    castX: clamp(p.x, bounds.min.x, bounds.max.x),
    castY: clamp(p.y, bounds.min.y, bounds.max.y),
    landX: clamp(landX, bounds.min.x, bounds.max.x),
    landY: clamp(landY, bounds.min.y, bounds.max.y)
  };
}

function normToBin(val, min, max) {
  const span = Math.max(1, max - min);
  const f = Math.max(0, Math.min(0.9999, (val - min) / span));
  return Math.floor(f * GRID_BINS);
}

async function readZstJsonl(filePath, onRow) {
  const stream = fs.createReadStream(filePath).pipe(zlib.createZstdDecompress());
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    try {
      onRow(JSON.parse(line));
    } catch {
      // skip malformed line
    }
  }
}

async function main() {
  if (!fs.existsSync(DATA_DIR)) {
    console.error("STL_DATA_DIR not found:", DATA_DIR);
    process.exit(1);
  }

  const seriesRows = readCsv(path.join(DATA_DIR, "val", "series.csv"));
  const gameRows = readCsv(path.join(DATA_DIR, "meta", "games.csv")).filter(
    (g) => g.title === "val" && g.session_valid.toLowerCase() === "true" && g.finished.toLowerCase() === "true"
  );

  // Pick all Cloud9 / Cloud9 GC series + rich slice of VCT Americas, Masters Toronto & Game Changers matches involving FOCUS_TEAMS
  const seriesById = new Map(seriesRows.map((s) => [s.series_id, s]));
  const gamesBySeries = new Map();
  for (const g of gameRows) {
    if (!gamesBySeries.has(g.series_id)) gamesBySeries.set(g.series_id, []);
    gamesBySeries.get(g.series_id).push(g);
  }

  const selectedSeriesIds = [];
  for (const [sid, gList] of gamesBySeries.entries()) {
    const sRow = seriesById.get(sid);
    if (!sRow || !sRow.ability_supplement) continue;
    const hasFocus = gList.some((g) => FOCUS_TEAMS.has(g.team1_name) || FOCUS_TEAMS.has(g.team2_name));
    if (!hasFocus) continue;
    const isC9 = gList.some((g) => g.team1_name.includes("Cloud9") || g.team2_name.includes("Cloud9"));
    const isMajor =
      /VCT Americas|Masters Toronto|Game Changers Championship|Game Changers NA|Game Changers EMEA/i.test(sRow.event);
    if (isC9 || isMajor) {
      selectedSeriesIds.push({ sid, isC9, event: sRow.event, date: sRow.scheduled_start });
    }
  }

  // Prioritize all Cloud9 series first, then newest VCT/Masters/GC matches up to 110 series for rich fast ETL
  selectedSeriesIds.sort((a, b) => Number(b.isC9) - Number(a.isC9) || b.date.localeCompare(a.date));
  const chosen = selectedSeriesIds.slice(0, 110);

  console.log(`Processing ${chosen.length} official VALORANT GRID series (with 3D ability supplements)...`);

  const mapMeta = {}; // map -> { bounds, gamesCount }
  const teamStats = {}; // teamName -> { regionTag, seriesCount, mapsPlayed, mapsWon, atkRoundsWon, atkRoundsPlayed, defRoundsWon, defRoundsPlayed, mapBreakdown, totalUtilityCasts, roleCounts, openingKills, openingDeaths, opKills, opDeaths, outlawKills }
  const sniperStats = {}; // playerName|teamName -> { player, team, opKills, opFirstKills, atkOpKills, defOpKills, outlawKills, marshalKills, maps: {} }

  // Spatial aggregate buckets: key = `${team}|${map}|${side}` -> { utilLandBins: { "role:x,y": count }, utilVectors: { "role:cx,cy->lx,ly": { count, topAbility } }, opLines: { "kx,ky->vx,vy": count }, firstKillBins: { "x,y": count }, firstDeathBins: { "x,y": count } }
  const spatial = {};

  function ensureTeam(name, eventName) {
    if (!teamStats[name]) {
      const circuit = /Game Changers/i.test(eventName) ? "Game Changers" : "VCT Tier-1";
      teamStats[name] = {
        team: name,
        circuit,
        mapsPlayed: 0,
        mapsWon: 0,
        atkRoundsWon: 0,
        atkRoundsPlayed: 0,
        defRoundsWon: 0,
        defRoundsPlayed: 0,
        totalUtilityCasts: 0,
        roleCounts: { smoke: 0, flash: 0, molly: 0, recon: 0, other: 0 },
        openingKills: 0,
        openingDeaths: 0,
        opKills: 0,
        outlawKills: 0,
        marshalKills: 0,
        maps: {}
      };
    }
    return teamStats[name];
  }

  function ensureSpatial(team, map, side) {
    const key = `${team}|${map}|${side}`;
    if (!spatial[key]) {
      spatial[key] = {
        utilLand: new Map(),
        utilVec: new Map(),
        opLines: new Map(),
        fkBins: new Map(),
        fdBins: new Map()
      };
    }
    return spatial[key];
  }

  let totalSeriesProcessed = 0;
  let totalMapsProcessed = 0;
  let totalCastsJoined = 0;
  let castsHighRate5Hz = 0;
  let castsLowRate1Hz = 0;
  let castsSkippedGap = 0;
  let totalKillsProcessed = 0;
  let totalOpKills = 0;

  for (const item of chosen) {
    const sid = item.sid;
    const evPath = path.join(DATA_DIR, "val", `events_${sid}_grid.jsonl.zst`);
    const suppPath = path.join(DATA_DIR, "val-ability-supplements", `${sid}.jsonl.zst`);
    if (!fs.existsSync(evPath) || !fs.existsSync(suppPath)) continue;

    // 1. Load 3D supplement casts indexed by grid_event_id
    const suppMap = new Map();
    await readZstJsonl(suppPath, (row) => {
      if (!row.in_grid || !row.grid_event_id) return;
      if (row.quality === "gap_exceeded" || row.quality === "missing_both" || !row.interpolated) {
        castsSkippedGap++;
        return;
      }
      const isLowRate =
        row.frame_before &&
        row.frame_after &&
        row.frame_after.offset_ms - row.frame_before.offset_ms > 700;
      suppMap.set(row.grid_event_id, {
        ability: row.ability,
        slot: row.slot,
        interpolated: row.interpolated,
        isLowRate
      });
    });

    // 2. Stream GRID event feed
    const validGames = gamesBySeries.get(sid) || [];
    const validGameIds = new Set(validGames.map((g) => g.game_id));
    const gameInfo = new Map(); // gameId -> { map, bounds, teamById }
    const rolledBack = new Set();

    // Seed team map from meta/games.csv
    for (const g of validGames) {
      gameInfo.set(g.game_id, {
        map: g.map.toLowerCase(),
        bounds: null,
        teamById: new Map([
          [g.team1_id, g.team1_name],
          [g.team2_id, g.team2_name]
        ])
      });
      // Record map win/loss & round stats for FOCUS_TEAMS
      const t1 = g.team1_name;
      const t2 = g.team2_name;
      const t1Score = Number(g.team1_score) || 0;
      const t2Score = Number(g.team2_score) || 0;
      for (const [tid, tname, won, sFor, sAg] of [
        [g.team1_id, t1, g.winner_team_id === g.team1_id, t1Score, t2Score],
        [g.team2_id, t2, g.winner_team_id === g.team2_id, t2Score, t1Score]
      ]) {
        if (!FOCUS_TEAMS.has(tname)) continue;
        const ts = ensureTeam(tname, item.event);
        ts.mapsPlayed += 1;
        if (won) ts.mapsWon += 1;
        const mn = g.map.toLowerCase();
        if (!ts.maps[mn]) ts.maps[mn] = { played: 0, won: 0, roundsWon: 0, roundsLost: 0 };
        ts.maps[mn].played += 1;
        if (won) ts.maps[mn].won += 1;
        ts.maps[mn].roundsWon += sFor;
        ts.maps[mn].roundsLost += sAg;
      }
    }

    let currentGameId = null;

    await readZstJsonl(evPath, (env) => {
      for (const e of env.events || []) {
        if (e.type === "series-!started-game" && e.target?.id) {
          rolledBack.add(e.target.id);
          continue;
        }
        if (e.includesFullState && e.seriesState?.games) {
          for (const g of e.seriesState.games) {
            if (!validGameIds.has(g.id)) continue;
            const info = gameInfo.get(g.id);
            if (info && g.map?.bounds) {
              info.bounds = g.map.bounds;
              if (!mapMeta[info.map]) {
                mapMeta[info.map] = { map: info.map, bounds: g.map.bounds, gamesCount: 0 };
              }
            }
            if (g.started && !g.finished) currentGameId = g.id;
          }
        }
        if (e.type === "series-started-game" && e.target?.id) {
          currentGameId = e.target.id;
        }

        const gid = e.seriesState?.games?.[0]?.id || currentGameId;
        if (!gid || rolledBack.has(gid) || !validGameIds.has(gid)) continue;
        const info = gameInfo.get(gid);
        if (!info || !info.bounds) continue;

        if (e.type === "team-won-round") {
          const winnerId = e.actor?.id;
          const winnerSide = e.actor?.state?.side;
          for (const [tid, tname] of info.teamById.entries()) {
            if (!FOCUS_TEAMS.has(tname)) continue;
            const ts = ensureTeam(tname, item.event);
            const isWin = tid === winnerId;
            const side = isWin ? winnerSide : winnerSide === "attacker" ? "defender" : "attacker";
            if (side === "attacker") {
              ts.atkRoundsPlayed += 1;
              if (isWin) ts.atkRoundsWon += 1;
            } else if (side === "defender") {
              ts.defRoundsPlayed += 1;
              if (isWin) ts.defRoundsWon += 1;
            }
          }
        } else if (e.type === "player-used-ability") {
          const supp = suppMap.get(e.id);
          if (!supp) continue;
          const teamName = info.teamById.get(e.actor?.state?.teamId);
          if (!teamName || !FOCUS_TEAMS.has(teamName)) continue;
          const side = e.actor?.state?.side === "attacker" ? "attacker" : "defender";
          const role = classifyAbilityRole(supp.ability || e.target?.id, supp.slot);
          const proj = estimateUtilityLanding(supp.interpolated, role, info.bounds);
          if (!proj) continue;

          totalCastsJoined++;
          if (supp.isLowRate) castsLowRate1Hz++;
          else castsHighRate5Hz++;

          const ts = ensureTeam(teamName, item.event);
          ts.totalUtilityCasts++;
          ts.roleCounts[role] = (ts.roleCounts[role] || 0) + 1;

          const cx = normToBin(proj.castX, info.bounds.min.x, info.bounds.max.x);
          const cy = normToBin(proj.castY, info.bounds.min.y, info.bounds.max.y);
          const lx = normToBin(proj.landX, info.bounds.min.x, info.bounds.max.x);
          const ly = normToBin(proj.landY, info.bounds.min.y, info.bounds.max.y);

          const sp = ensureSpatial(teamName, info.map, side);
          const landKey = `${role}:${lx},${ly}`;
          sp.utilLand.set(landKey, (sp.utilLand.get(landKey) || 0) + 1);

          // Coarse 12x12 vector buckets for crisp tactical arrows
          const vcKey = `${role}:${cx >> 1},${cy >> 1}->${lx >> 1},${ly >> 1}`;
          const prevVec = sp.utilVec.get(vcKey) || { count: 0, abilityCounts: {} };
          prevVec.count += 1;
          const abName = supp.ability || e.target?.id || role;
          prevVec.abilityCounts[abName] = (prevVec.abilityCounts[abName] || 0) + 1;
          sp.utilVec.set(vcKey, prevVec);
        } else if (e.type === "player-killed-player") {
          totalKillsProcessed++;
          const killerTeam = info.teamById.get(e.actor?.state?.teamId);
          const victimTeam = info.teamById.get(e.target?.state?.teamId);
          const killerSide = e.actor?.state?.side === "attacker" ? "attacker" : "defender";
          const victimSide = e.target?.state?.side === "attacker" ? "attacker" : "defender";
          const kPos = e.actor?.state?.game?.position;
          const vPos = e.target?.state?.game?.position;
          const wk = e.actor?.stateDelta?.game?.weaponKills || {};
          const isFirstKill = Boolean(e.actor?.stateDelta?.game?.firstKill);
          const isOp = Number(wk.operator || 0) > 0;
          const isOutlaw = Number(wk.outlaw || 0) > 0;
          const isMarshal = Number(wk.marshal || 0) > 0;

          if (killerTeam && FOCUS_TEAMS.has(killerTeam)) {
            const ts = ensureTeam(killerTeam, item.event);
            if (isFirstKill) {
              ts.openingKills++;
              if (kPos) {
                const bx = normToBin(kPos.x, info.bounds.min.x, info.bounds.max.x);
                const by = normToBin(kPos.y, info.bounds.min.y, info.bounds.max.y);
                const sp = ensureSpatial(killerTeam, info.map, killerSide);
                sp.fkBins.set(`${bx},${by}`, (sp.fkBins.get(`${bx},${by}`) || 0) + 1);
              }
            }
            if (isOp || isOutlaw || isMarshal) {
              if (isOp) {
                ts.opKills++;
                totalOpKills++;
              }
              if (isOutlaw) ts.outlawKills++;
              if (isMarshal) ts.marshalKills++;

              const playerName = e.actor?.state?.name || "Unknown";
              const skey = `${playerName}|${killerTeam}`;
              if (!sniperStats[skey]) {
                sniperStats[skey] = {
                  player: playerName,
                  team: killerTeam,
                  circuit: ts.circuit,
                  opKills: 0,
                  opFirstKills: 0,
                  atkOpKills: 0,
                  defOpKills: 0,
                  outlawKills: 0,
                  marshalKills: 0,
                  maps: {}
                };
              }
              const ss = sniperStats[skey];
              if (isOp) {
                ss.opKills++;
                if (isFirstKill) ss.opFirstKills++;
                if (killerSide === "attacker") ss.atkOpKills++;
                else ss.defOpKills++;
                ss.maps[info.map] = (ss.maps[info.map] || 0) + 1;
              }
              if (isOutlaw) ss.outlawKills++;
              if (isMarshal) ss.marshalKills++;

              if (isOp && kPos && vPos) {
                const kx = normToBin(kPos.x, info.bounds.min.x, info.bounds.max.x);
                const ky = normToBin(kPos.y, info.bounds.min.y, info.bounds.max.y);
                const vx = normToBin(vPos.x, info.bounds.min.x, info.bounds.max.x);
                const vy = normToBin(vPos.y, info.bounds.min.y, info.bounds.max.y);
                const sp = ensureSpatial(killerTeam, info.map, killerSide);
                const lineKey = `${kx},${ky}->${vx},${vy}`;
                sp.opLines.set(lineKey, (sp.opLines.get(lineKey) || 0) + 1);
              }
            }
          }

          if (victimTeam && FOCUS_TEAMS.has(victimTeam) && isFirstKill) {
            const ts = ensureTeam(victimTeam, item.event);
            ts.openingDeaths++;
            if (vPos) {
              const bx = normToBin(vPos.x, info.bounds.min.x, info.bounds.max.x);
              const by = normToBin(vPos.y, info.bounds.min.y, info.bounds.max.y);
              const sp = ensureSpatial(victimTeam, info.map, victimSide);
              sp.fdBins.set(`${bx},${by}`, (sp.fdBins.get(`${bx},${by}`) || 0) + 1);
            }
          }
        }
      }
    });

    totalSeriesProcessed++;
    for (const g of validGames) {
      if (!rolledBack.has(g.game_id)) {
        totalMapsProcessed++;
        const mn = g.map.toLowerCase();
        if (mapMeta[mn]) mapMeta[mn].gamesCount++;
      }
    }
  }

  // Serialize spatial aggregates compactly (top clusters only — zero raw event rows)
  const spatialOut = {};
  for (const [key, sp] of Object.entries(spatial)) {
    const utilLand = [...sp.utilLand.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 65)
      .map(([k, count]) => {
        const [role, xy] = k.split(":");
        const [x, y] = xy.split(",").map(Number);
        return { role, x, y, count };
      });

    const utilVectors = [...sp.utilVec.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 18)
      .map(([k, v]) => {
        const [role, seg] = k.split(":");
        const [from, to] = seg.split("->");
        const [cx, cy] = from.split(",").map(Number);
        const [lx, ly] = to.split(",").map(Number);
        const topAb = Object.entries(v.abilityCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || role;
        return { role, cx: cx * 2 + 1, cy: cy * 2 + 1, lx: lx * 2 + 1, ly: ly * 2 + 1, count: v.count, ability: topAb };
      });

    const opLines = [...sp.opLines.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 22)
      .map(([k, count]) => {
        const [from, to] = k.split("->");
        const [kx, ky] = from.split(",").map(Number);
        const [vx, vy] = to.split(",").map(Number);
        return { kx, ky, vx, vy, count };
      });

    const fkBins = [...sp.fkBins.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([k, count]) => {
        const [x, y] = k.split(",").map(Number);
        return { x, y, count };
      });

    const fdBins = [...sp.fdBins.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([k, count]) => {
        const [x, y] = k.split(",").map(Number);
        return { x, y, count };
      });

    if (utilLand.length || opLines.length || fkBins.length) {
      spatialOut[key] = { utilLand, utilVectors, opLines, fkBins, fdBins };
    }
  }

  const teamsList = Object.values(teamStats)
    .filter((t) => t.mapsPlayed >= 2)
    .sort((a, b) => {
      if (a.team === "Cloud9") return -1;
      if (b.team === "Cloud9") return 1;
      if (a.team === "Cloud9 GC") return -1;
      if (b.team === "Cloud9 GC") return 1;
      return b.mapsPlayed - a.mapsPlayed;
    });

  const snipersList = Object.values(sniperStats)
    .filter((s) => s.opKills >= 3 || s.outlawKills >= 3)
    .sort((a, b) => b.opKills - a.opKills || b.outlawKills - a.outlawKills)
    .slice(0, 45)
    .map((s) => ({
      ...s,
      topMaps: Object.entries(s.maps)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([m, c]) => ({ map: m, kills: c }))
    }));

  const mapsList = Object.values(mapMeta).sort((a, b) => b.gamesCount - a.gamesCount);

  const snapshot = {
    meta: {
      generatedAt: new Date().toISOString(),
      source: "Sky's The Limit 2026 Official GRID VALORANT + 3D Ability Supplement (Aggregated Spatial Bins Only)",
      gridBins: GRID_BINS,
      seriesProcessed: totalSeriesProcessed,
      mapsProcessed: totalMapsProcessed,
      castsJoined: totalCastsJoined,
      castsHighRate5Hz,
      castsLowRate1Hz,
      castsSkippedGap,
      killsProcessed: totalKillsProcessed,
      opKillsProcessed: totalOpKills
    },
    maps: mapsList,
    teams: teamsList,
    snipers: snipersList,
    spatial: spatialOut
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(snapshot), "utf8");
  const kb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
  console.log(
    `SNAPSHOT WRITTEN: ${OUT_FILE} (${kb} KB) | ${totalSeriesProcessed} series | ${totalMapsProcessed} maps | ${totalCastsJoined} 3D casts (${castsHighRate5Hz} 5Hz, ${castsLowRate1Hz} 1Hz) | ${totalOpKills} Op kills | ${teamsList.length} teams | ${snipersList.length} snipers`
  );
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
if (isDirect) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
