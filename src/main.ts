import rawSnapshot from "./data/valScoutSnapshot.json";
import { renderTacticalMap, ROLE_COLORS, type HoverTarget, type LayerToggles } from "./engine/mapRenderer";
import {
  buildCoachBrief,
  capitalizeMap,
  formatDossierMarkdown,
  getSpatialData,
  pct
} from "./engine/scoutAnalytics";
import type { SideFilter, UtilityRole, ValScoutSnapshot } from "./types";

const snapshot = rawSnapshot as unknown as ValScoutSnapshot;

const allySelect = document.querySelector<HTMLSelectElement>("#ally-select")!;
const oppSelect = document.querySelector<HTMLSelectElement>("#opp-select")!;
const mapSelect = document.querySelector<HTMLSelectElement>("#map-select")!;
const swapC9gcBtn = document.querySelector<HTMLButtonElement>("#swap-c9gc-btn")!;
const exportMdBtn = document.querySelector<HTMLButtonElement>("#export-md-btn")!;

const canvas = document.querySelector<HTMLCanvasElement>("#tactical-canvas")!;
const ctx = canvas.getContext("2d")!;
const hoverReadout = document.querySelector<HTMLElement>("#hover-readout")!;
const topThrowsGrid = document.querySelector<HTMLElement>("#top-throws-grid")!;
const corpusPills = document.querySelector<HTMLElement>("#corpus-pills")!;
const provenanceFooter = document.querySelector<HTMLElement>("#provenance-footer")!;

const layerHeat = document.querySelector<HTMLInputElement>("#layer-heat")!;
const layerVec = document.querySelector<HTMLInputElement>("#layer-vec")!;
const layerOp = document.querySelector<HTMLInputElement>("#layer-op")!;
const layerDuels = document.querySelector<HTMLInputElement>("#layer-duels")!;

const briefSub = document.querySelector<HTMLElement>("#brief-matchup-sub")!;
const oppCircuitPill = document.querySelector<HTMLElement>("#opp-circuit-pill")!;
const kpiCompareGrid = document.querySelector<HTMLElement>("#kpi-compare-grid")!;
const utilMixBars = document.querySelector<HTMLElement>("#utility-mix-bars")!;
const directivesList = document.querySelector<HTMLElement>("#directives-list")!;
const sniperTbody = document.querySelector<HTMLElement>("#sniper-tbody")!;

let allyTeam = snapshot.teams.find((t) => t.team === "Cloud9")?.team || snapshot.teams[0]?.team || "Cloud9";
let oppTeam =
  snapshot.teams.find((t) => t.team === "Sentinels")?.team ||
  snapshot.teams.find((t) => t.team !== allyTeam)?.team ||
  allyTeam;
let selectedMap = snapshot.maps[0]?.map || "haven";
let sideFilter: SideFilter = "all";
let circuitFilter: "all" | "VCT Tier-1" | "Game Changers" = "all";
let layers: LayerToggles = {
  utilHeatmap: true,
  utilVectors: true,
  opSightlines: true,
  openingDuels: true,
  roleFilter: "all"
};
let hover: HoverTarget = { bx: -1, by: -1, inside: false };

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function initControls(): void {
  const teamOpts = snapshot.teams
    .map((t) => `<option value="${escapeHtml(t.team)}">${escapeHtml(t.team)} (${t.mapsPlayed}m)</option>`)
    .join("");
  allySelect.innerHTML = teamOpts;
  oppSelect.innerHTML = teamOpts;
  allySelect.value = allyTeam;
  oppSelect.value = oppTeam;

  mapSelect.innerHTML = snapshot.maps
    .map((m) => `<option value="${escapeHtml(m.map)}">${capitalizeMap(m.map)} (${m.gamesCount} maps)</option>`)
    .join("");
  mapSelect.value = selectedMap;

  corpusPills.innerHTML = `
    <span class="pill"><strong>${snapshot.meta.seriesProcessed}</strong> Official GRID Series</span>
    <span class="pill"><strong>${snapshot.meta.mapsProcessed}</strong> Valid Maps</span>
    <span class="pill"><strong>${snapshot.meta.castsJoined.toLocaleString()}</strong> 3D Physics Casts</span>
    <span class="pill"><strong>${snapshot.meta.opKillsProcessed.toLocaleString()}</strong> Operator Kills</span>
  `;

  provenanceFooter.innerHTML = `
    <div>
      <strong>GRID Telemetry Transparency:</strong> ${snapshot.meta.castsHighRate5Hz.toLocaleString()} high-rate 5Hz casts · ${snapshot.meta.castsLowRate1Hz.toLocaleString()} VCT Americas 1Hz casts · ${snapshot.meta.castsSkippedGap.toLocaleString()} <code>gap_exceeded</code> records excluded.
    </div>
    <div><strong>Zero Raw Data Committed:</strong> Aggregated 24×24 spatial bins only (<code>npm run etl:verify</code> compliant · MIT).</div>
  `;
}

function resizeCanvas(): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(360, Math.round(rect.width * dpr));
  const h = Math.max(300, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function renderAll(): void {
  resizeCanvas();
  const bucket = getSpatialData(snapshot, oppTeam, selectedMap, sideFilter);
  const mapMeta = snapshot.maps.find((m) => m.map === selectedMap);

  renderTacticalMap(
    ctx,
    canvas.width,
    canvas.height,
    mapMeta,
    bucket,
    snapshot.meta.gridBins,
    layers,
    hover,
    oppTeam,
    sideFilter
  );

  // Top Projected Utility Clusters
  const vecs =
    layers.roleFilter === "all"
      ? bucket.utilVectors
      : bucket.utilVectors.filter((v) => v.role === layers.roleFilter);

  if (vecs.length === 0) {
    topThrowsGrid.innerHTML = `<p class="panel-sub">No projected utility casts recorded for ${escapeHtml(oppTeam)} on ${capitalizeMap(selectedMap)} (${sideFilter}). Switch map or side filter.</p>`;
  } else {
    topThrowsGrid.innerHTML = vecs
      .slice(0, 6)
      .map((v) => {
        const col = ROLE_COLORS[v.role]?.stroke || "#00E5FF";
        return `
          <div class="throw-card" style="border-left: 3px solid ${col}">
            <strong>${escapeHtml(v.ability)}</strong>
            <div class="throw-meta">${escapeHtml(ROLE_COLORS[v.role]?.label || v.role)} · ${v.count} projected casts</div>
            <div class="throw-meta">Zone (${v.cx},${v.cy}) → (${v.lx},${v.ly})</div>
          </div>
        `;
      })
      .join("");
  }

  renderCoachBrief();
  renderSnipers();
}

function renderCoachBrief(): void {
  const brief = buildCoachBrief(snapshot, allyTeam, oppTeam, selectedMap);
  if (!brief) return;

  briefSub.textContent = `${brief.ally.team} (Blue) vs ${brief.opponent.team} (Target) on ${capitalizeMap(selectedMap)}`;
  oppCircuitPill.textContent = brief.opponent.circuit;

  kpiCompareGrid.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-title">${capitalizeMap(selectedMap).toUpperCase()} WIN RATE</div>
      <div class="kpi-pair">
        <span class="kpi-ally">${brief.allyMapWinPct}%</span>
        <span class="kpi-sub">vs</span>
        <span class="kpi-opp">${brief.oppMapWinPct}%</span>
      </div>
      <div class="kpi-sub">${escapeHtml(brief.ally.team)} vs ${escapeHtml(brief.opponent.team)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-title">OPENING DUEL (FK%)</div>
      <div class="kpi-pair">
        <span class="kpi-ally">${brief.allyFkPct}%</span>
        <span class="kpi-sub">vs</span>
        <span class="kpi-opp">${brief.oppFkPct}%</span>
      </div>
      <div class="kpi-sub">${brief.ally.openingKills} FK vs ${brief.opponent.openingKills} FK</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-title">ATTACK ROUND WIN %</div>
      <div class="kpi-pair">
        <span class="kpi-ally">${brief.allyAtkPct}%</span>
        <span class="kpi-sub">vs</span>
        <span class="kpi-opp">${brief.oppAtkPct}%</span>
      </div>
      <div class="kpi-sub">Half-split aggression benchmark</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-title">DEFENSE ROUND WIN %</div>
      <div class="kpi-pair">
        <span class="kpi-ally">${brief.allyDefPct}%</span>
        <span class="kpi-sub">vs</span>
        <span class="kpi-opp">${brief.oppDefPct}%</span>
      </div>
      <div class="kpi-sub">Site hold &amp; retake discipline</div>
    </div>
  `;

  const totalCast = Math.max(1, brief.opponent.totalUtilityCasts);
  const roleRows: [UtilityRole, string, string][] = [
    ["smoke", "Smokes", "#00E5FF"],
    ["flash", "Flashes", "#FDE047"],
    ["molly", "Mollies", "#FB923C"],
    ["recon", "Recon", "#34D399"]
  ];

  utilMixBars.innerHTML = `
    <div class="kpi-title">${escapeHtml(brief.opponent.team).toUpperCase()} UTILITY SIGNATURE · ${escapeHtml(brief.oppUtilitySignature)}</div>
    ${roleRows
      .map(([role, label, color]) => {
        const p = pct(brief.opponent.roleCounts[role] || 0, totalCast);
        return `
          <div class="ubar-row">
            <span>${label}</span>
            <div class="ubar-track"><div class="ubar-fill" style="width:${p}%; background:${color}"></div></div>
            <strong>${p}%</strong>
          </div>
        `;
      })
      .join("")}
  `;

  directivesList.innerHTML = brief.directives.map((d) => `<li>${escapeHtml(d)}</li>`).join("");
}

function renderSnipers(): void {
  const rows = snapshot.snipers
    .filter((s) => circuitFilter === "all" || s.circuit === circuitFilter)
    .slice(0, 14);

  sniperTbody.innerHTML = rows
    .map((s) => {
      const total = Math.max(1, s.defOpKills + s.atkOpKills);
      const defPct = Math.round((s.defOpKills / total) * 100);
      const topMap = s.topMaps[0]?.map || selectedMap;
      const isFocus = s.team === oppTeam;
      return `
        <tr class="${isFocus ? "is-focus" : ""}" data-sniper-team="${escapeHtml(s.team)}" data-sniper-map="${escapeHtml(topMap)}">
          <td><strong>${escapeHtml(s.player)}</strong></td>
          <td>${escapeHtml(s.team)}</td>
          <td><strong>${s.opKills}</strong></td>
          <td>${s.outlawKills} / ${s.marshalKills}</td>
          <td>
            <span class="split-bar"><span class="split-def" style="width:${defPct}%"></span><span class="split-atk" style="width:${100 - defPct}%"></span></span>
            <span>${s.defOpKills}D / ${s.atkOpKills}A</span>
          </td>
          <td>${capitalizeMap(topMap)}</td>
        </tr>
      `;
    })
    .join("");
}

// Event wiring
allySelect.addEventListener("change", () => {
  allyTeam = allySelect.value;
  renderAll();
});

oppSelect.addEventListener("change", () => {
  oppTeam = oppSelect.value;
  renderAll();
});

mapSelect.addEventListener("change", () => {
  selectedMap = mapSelect.value;
  renderAll();
});

swapC9gcBtn.addEventListener("click", () => {
  const isGc = allyTeam === "Cloud9 GC";
  if (isGc) {
    allyTeam = "Cloud9";
    oppTeam = snapshot.teams.find((t) => t.team === "Sentinels")?.team || oppTeam;
    swapC9gcBtn.textContent = "Switch to Cloud9 GC";
  } else {
    allyTeam = snapshot.teams.find((t) => t.team === "Cloud9 GC")?.team || allyTeam;
    oppTeam =
      snapshot.teams.find((t) => t.team === "Shopify Rebellion Gold")?.team ||
      snapshot.teams.find((t) => t.circuit === "Game Changers" && t.team !== allyTeam)?.team ||
      oppTeam;
    swapC9gcBtn.textContent = "Switch to Cloud9 VCT";
  }
  allySelect.value = allyTeam;
  oppSelect.value = oppTeam;
  renderAll();
});

exportMdBtn.addEventListener("click", () => {
  const brief = buildCoachBrief(snapshot, allyTeam, oppTeam, selectedMap);
  if (!brief) return;
  const md = formatDossierMarkdown(brief, snapshot.meta);
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ApexSight-${brief.ally.team.replace(/\s+/g, "_")}-vs-${brief.opponent.team.replace(/\s+/g, "_")}-${selectedMap}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.querySelectorAll<HTMLButtonElement>("#side-btns .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    sideFilter = btn.dataset.side as SideFilter;
    document.querySelectorAll("#side-btns .seg-btn").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    renderAll();
  });
});

document.querySelectorAll<HTMLButtonElement>("#role-pills .role-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    layers.roleFilter = (btn.dataset.role as UtilityRole | "all") || "all";
    document.querySelectorAll("#role-pills .role-btn").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    renderAll();
  });
});

document.querySelectorAll<HTMLButtonElement>("#circuit-filter-btns .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    circuitFilter = (btn.dataset.circuit as "all" | "VCT Tier-1" | "Game Changers") || "all";
    document.querySelectorAll("#circuit-filter-btns .seg-btn").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    renderSnipers();
  });
});

[layerHeat, layerVec, layerOp, layerDuels].forEach((el) => {
  el.addEventListener("change", () => {
    layers.utilHeatmap = layerHeat.checked;
    layers.utilVectors = layerVec.checked;
    layers.opSightlines = layerOp.checked;
    layers.openingDuels = layerDuels.checked;
    renderAll();
  });
});

sniperTbody.addEventListener("click", (e) => {
  const row = (e.target as HTMLElement).closest<HTMLTableRowElement>("tr[data-sniper-team]");
  if (!row) return;
  const t = row.dataset.sniperTeam;
  const m = row.dataset.sniperMap;
  if (t && snapshot.teams.some((x) => x.team === t)) {
    oppTeam = t;
    oppSelect.value = t;
  }
  if (m && snapshot.maps.some((x) => x.map === m)) {
    selectedMap = m;
    mapSelect.value = m;
  }
  renderAll();
});

canvas.addEventListener("pointermove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const dpr = canvas.width / Math.max(1, rect.width);
  const px = (e.clientX - rect.left) * dpr;
  const py = (e.clientY - rect.top) * dpr;
  const topPad = 64;
  const sidePad = 24;
  const bottomPad = 26;
  const boardSize = Math.min(canvas.width - sidePad * 2, canvas.height - topPad - bottomPad);
  const ox = (canvas.width - boardSize) / 2;
  const oy = topPad + (canvas.height - topPad - bottomPad - boardSize) / 2;
  const cell = boardSize / snapshot.meta.gridBins;
  const bx = Math.floor((px - ox) / cell);
  const by = snapshot.meta.gridBins - 1 - Math.floor((py - oy) / cell);

  if (bx >= 0 && bx < snapshot.meta.gridBins && by >= 0 && by < snapshot.meta.gridBins) {
    hover = { bx, by, inside: true };
    const bucket = getSpatialData(snapshot, oppTeam, selectedMap, sideFilter);
    const localUtil = bucket.utilLand.filter((u) => Math.abs(u.x - bx) <= 1 && Math.abs(u.y - by) <= 1);
    const localOp = bucket.opLines.filter(
      (l) => (Math.abs(l.kx - bx) <= 1 && Math.abs(l.ky - by) <= 1) || (Math.abs(l.vx - bx) <= 1 && Math.abs(l.vy - by) <= 1)
    );
    const localFk = bucket.fkBins.filter((f) => Math.abs(f.x - bx) <= 1 && Math.abs(f.y - by) <= 1);
    const utilSum = localUtil.reduce((a, b) => a + b.count, 0);
    const opSum = localOp.reduce((a, b) => a + b.count, 0);
    const fkSum = localFk.reduce((a, b) => a + b.count, 0);
    hoverReadout.textContent = `Sector (${bx}, ${by}) on ${capitalizeMap(selectedMap)} (${oppTeam}, ${sideFilter}) — Projected Utility Landings: ${utilSum} · Operator Sightline Activity: ${opSum} · Opening Kills: ${fkSum}`;
    renderAll();
  }
});

canvas.addEventListener("pointerleave", () => {
  hover = { bx: -1, by: -1, inside: false };
  renderAll();
});

window.addEventListener("resize", renderAll);

initControls();
renderAll();
