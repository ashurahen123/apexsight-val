import type { MapMeta, SpatialBucket, UtilityRole } from "../types";
import { capitalizeMap } from "./scoutAnalytics";

export interface LayerToggles {
  utilHeatmap: boolean;
  utilVectors: boolean;
  opSightlines: boolean;
  openingDuels: boolean;
  roleFilter: UtilityRole | "all";
}

export const ROLE_COLORS: Record<UtilityRole, { fill: string; stroke: string; label: string }> = {
  smoke: { fill: "rgba(0, 174, 239, 0.55)", stroke: "#00E5FF", label: "Smokes / Vision" },
  flash: { fill: "rgba(250, 204, 21, 0.58)", stroke: "#FDE047", label: "Flashes / Initiation" },
  molly: { fill: "rgba(249, 115, 22, 0.58)", stroke: "#FB923C", label: "Mollies / Stall" },
  recon: { fill: "rgba(16, 185, 129, 0.58)", stroke: "#34D399", label: "Recon / Info" },
  other: { fill: "rgba(168, 85, 247, 0.5)", stroke: "#C084FC", label: "Mobility / Other" }
};

export interface HoverTarget {
  bx: number;
  by: number;
  inside: boolean;
}

export function renderTacticalMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mapMeta: MapMeta | undefined,
  bucket: SpatialBucket,
  gridBins: number,
  layers: LayerToggles,
  hover: HoverTarget,
  teamLabel: string,
  sideLabel: string
): void {
  ctx.save();

  // Deep VALORANT tactical radar backdrop
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 24, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  bg.addColorStop(0, "#0e1e36");
  bg.addColorStop(0.7, "#071122");
  bg.addColorStop(1, "#030812");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const topPad = 64;
  const sidePad = 24;
  const bottomPad = 26;
  const boardSize = Math.min(w - sidePad * 2, h - topPad - bottomPad);
  const ox = (w - boardSize) / 2;
  const oy = topPad + (h - topPad - bottomPad - boardSize) / 2;
  const cell = boardSize / gridBins;

  const toPx = (bx: number, by: number): [number, number] => [
    ox + (bx + 0.5) * cell,
    oy + (gridBins - 1 - by + 0.5) * cell
  ];

  // Outer tactical frame
  ctx.strokeStyle = "rgba(0, 174, 239, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ox, oy, boardSize, boardSize);

  // Subtle 24x24 grid + 3-lane sector guides
  ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
  ctx.lineWidth = 1;
  for (let i = 1; i < gridBins; i++) {
    const p = i * cell;
    ctx.beginPath();
    ctx.moveTo(ox + p, oy);
    ctx.lineTo(ox + p, oy + boardSize);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ox, oy + p);
    ctx.lineTo(ox + boardSize, oy + p);
    ctx.stroke();
  }

  // Major tactical sector dividers (thirds)
  ctx.strokeStyle = "rgba(0, 229, 255, 0.16)";
  ctx.setLineDash([6, 6]);
  for (const frac of [1 / 3, 2 / 3]) {
    ctx.beginPath();
    ctx.moveTo(ox + boardSize * frac, oy);
    ctx.lineTo(ox + boardSize * frac, oy + boardSize);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ox, oy + boardSize * frac);
    ctx.lineTo(ox + boardSize, oy + boardSize * frac);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Sector labels & architectural tactical bomb-site floorplan pads (Haven & Lotus are 3-site maps!)
  const isThreeSite = mapMeta?.map === "haven" || mapMeta?.map === "lotus";
  const drawSitePad = (fx: number, fy: number, fw: number, fh: number, tag: string) => {
    const sx = ox + boardSize * fx;
    const sy = oy + boardSize * fy;
    const sw = boardSize * fw;
    const sh = boardSize * fh;
    ctx.save();
    ctx.fillStyle = "rgba(0, 174, 239, 0.065)";
    ctx.strokeStyle = "rgba(0, 229, 255, 0.24)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(125, 211, 252, 0.45)";
    ctx.font = "800 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(tag, sx + sw / 2, sy + sh / 2 + 3);
    ctx.restore();
  };

  // Stylized lane corridors & bomb-site blueprints
  drawSitePad(0.08, 0.24, 0.2, 0.22, "SITE A ZONE");
  if (isThreeSite) {
    drawSitePad(0.4, 0.26, 0.2, 0.2, "SITE B ZONE");
    drawSitePad(0.72, 0.24, 0.2, 0.22, "SITE C ZONE");
  } else {
    drawSitePad(0.4, 0.36, 0.2, 0.22, "MID CHOKE");
    drawSitePad(0.72, 0.24, 0.2, 0.22, "SITE B ZONE");
  }
  // Spawn orientation bands
  ctx.save();
  ctx.fillStyle = "rgba(244, 63, 94, 0.045)";
  ctx.fillRect(ox + 6, oy + boardSize * 0.84, boardSize - 12, boardSize * 0.13);
  ctx.fillStyle = "rgba(16, 185, 129, 0.045)";
  ctx.fillRect(ox + 6, oy + boardSize * 0.06, boardSize - 12, boardSize * 0.12);
  ctx.font = "700 9.5px system-ui, sans-serif";
  ctx.fillStyle = "rgba(148, 163, 184, 0.45)";
  ctx.textAlign = "left";
  ctx.fillText("NORTH / DEFENDER ANCHOR BAND", ox + 12, oy + boardSize * 0.12);
  ctx.fillText("SOUTH / ATTACKER APPROACH BAND", ox + 12, oy + boardSize * 0.92);
  ctx.restore();

  ctx.font = "700 11px system-ui, sans-serif";
  ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
  ctx.textAlign = "center";
  ctx.fillText("WEST WING / SITE A", ox + boardSize * 0.17, oy + 16);
  ctx.fillText(isThreeSite ? "CENTER / SITE B" : "MID CONTROL", ox + boardSize * 0.5, oy + 16);
  ctx.fillText(isThreeSite ? "EAST WING / SITE C" : "EAST WING / SITE B", ox + boardSize * 0.83, oy + 16);

  // 1. Physics-Projected Utility Landing Heatmap
  if (layers.utilHeatmap) {
    const filtered =
      layers.roleFilter === "all"
        ? bucket.utilLand
        : bucket.utilLand.filter((b) => b.role === layers.roleFilter);
    const maxCount = Math.max(1, ...filtered.map((b) => b.count));

    for (const b of filtered) {
      const [px, py] = toPx(b.x, b.y);
      const weight = Math.sqrt(b.count / maxCount);
      const rad = cell * (0.95 + weight * 1.45);
      const palette = ROLE_COLORS[b.role] || ROLE_COLORS.other;

      const grad = ctx.createRadialGradient(px, py, 2, px, py, rad);
      grad.addColorStop(0, palette.stroke);
      grad.addColorStop(0.42, palette.fill);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.save();
      ctx.globalAlpha = 0.25 + weight * 0.58;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. 3D Cast Origin -> Estimated Landing Vector Arrows (collect pill labels to render on top!)
  const deferredPills: { x: number; y: number; text: string; stroke: string }[] = [];
  if (layers.utilVectors) {
    const vecs =
      layers.roleFilter === "all"
        ? bucket.utilVectors
        : bucket.utilVectors.filter((v) => v.role === layers.roleFilter);
    const maxV = Math.max(1, ...vecs.map((v) => v.count));

    for (const v of vecs.slice(0, 14)) {
      const [x1, y1] = toPx(v.cx, v.cy);
      const [x2, y2] = toPx(v.lx, v.ly);
      if (Math.hypot(x2 - x1, y2 - y1) < 10) continue;

      const palette = ROLE_COLORS[v.role] || ROLE_COLORS.other;
      const alpha = 0.45 + (v.count / maxV) * 0.5;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = palette.stroke;
      ctx.lineWidth = 1.6 + (v.count / maxV) * 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Cast origin dot
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(x1, y1, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Arrowhead at landing point
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const head = 8;
      ctx.fillStyle = palette.stroke;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42));
      ctx.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();

      if (v.count >= maxV * 0.48 && deferredPills.length < 5) {
        const lx = Math.max(ox + 54, Math.min(ox + boardSize - 54, x2));
        const ly = Math.max(oy + 30, Math.min(oy + boardSize - 14, y2 - 12));
        const collides = deferredPills.some((p) => Math.abs(p.x - lx) < 92 && Math.abs(p.y - ly) < 22);
        if (!collides) {
          deferredPills.push({ x: lx, y: ly, text: `${v.ability} (${v.count})`, stroke: palette.stroke });
        }
      }
      ctx.restore();
    }
  }

  // 3. Operator Sniper Kill Sightlines (Crimson Laser Rays)
  if (layers.opSightlines) {
    const maxOp = Math.max(1, ...bucket.opLines.map((l) => l.count));
    for (const line of bucket.opLines) {
      const [x1, y1] = toPx(line.kx, line.ky);
      const [x2, y2] = toPx(line.vx, line.vy);
      ctx.save();
      ctx.strokeStyle = "#F43F5E";
      ctx.globalAlpha = 0.55 + (line.count / maxOp) * 0.45;
      ctx.lineWidth = 2 + (line.count / maxOp) * 2.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Sniper hold scope circle
      ctx.fillStyle = "#FB7185";
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x1, y1, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Victim pick diamond
      ctx.fillStyle = "#FDE047";
      ctx.beginPath();
      ctx.moveTo(x2, y2 - 5);
      ctx.lineTo(x2 + 5, y2);
      ctx.lineTo(x2, y2 + 5);
      ctx.lineTo(x2 - 5, y2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 4. Opening Duel Hotzones (+FK Emerald Crosses, -FD Amber Rings)
  if (layers.openingDuels) {
    for (const b of bucket.fkBins.slice(0, 18)) {
      const [px, py] = toPx(b.x, b.y);
      ctx.save();
      ctx.strokeStyle = "#10B981";
      ctx.lineWidth = 2.4;
      const r = 4 + Math.min(6, b.count * 1.1);
      ctx.beginPath();
      ctx.moveTo(px - r, py);
      ctx.lineTo(px + r, py);
      ctx.moveTo(px, py - r);
      ctx.lineTo(px, py + r);
      ctx.stroke();
      ctx.restore();
    }
    for (const b of bucket.fdBins.slice(0, 14)) {
      const [px, py] = toPx(b.x, b.y);
      ctx.save();
      ctx.strokeStyle = "rgba(245, 158, 11, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 5 + Math.min(5, b.count), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 5. Render collision-free utility pill labels strictly on top of Op rays & duels
  for (const pill of deferredPills) {
    ctx.save();
    ctx.font = "700 10.5px system-ui, sans-serif";
    const tw = ctx.measureText(pill.text).width + 12;
    ctx.fillStyle = "rgba(3, 12, 27, 0.94)";
    ctx.strokeStyle = pill.stroke;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(pill.x - tw / 2, pill.y - 11, tw, 17, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#F8FAFC";
    ctx.textAlign = "center";
    ctx.fillText(pill.text, pill.x, pill.y + 1);
    ctx.restore();
  }

  // Hover Cell Highlight
  if (hover.inside && hover.bx >= 0 && hover.bx < gridBins && hover.by >= 0 && hover.by < gridBins) {
    const hx = ox + hover.bx * cell;
    const hy = oy + (gridBins - 1 - hover.by) * cell;
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(hx, hy, cell, cell);
  }

  // Top full-width HUD strip strictly ABOVE the radar frame (zero overlap!)
  ctx.fillStyle = "rgba(3, 12, 27, 0.92)";
  ctx.strokeStyle = "rgba(0, 174, 239, 0.4)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(12, 8, w - 24, 44, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#00E5FF";
  ctx.font = "800 13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    `${teamLabel.toUpperCase()} · ${capitalizeMap(mapMeta?.map || "Map")} (${sideLabel.toUpperCase()})`,
    24,
    27
  );
  ctx.fillStyle = "#94A3B8";
  ctx.font = "600 11px system-ui, sans-serif";
  const bText = mapMeta
    ? `GRID Bounds X[${Math.round(mapMeta.bounds.min.x)}..${Math.round(mapMeta.bounds.max.x)}] Y[${Math.round(mapMeta.bounds.min.y)}..${Math.round(mapMeta.bounds.max.y)}]`
    : "Normalized 24x24 Spatial Grid";
  ctx.fillText(bText, 24, 43);

  // Right-side compact legend inside top HUD strip
  ctx.textAlign = "right";
  ctx.font = "700 10.5px system-ui, sans-serif";
  ctx.fillStyle = "#CBD5E1";
  ctx.fillText("● Smoke  ● Flash  ● Molly  ● Recon  ━ Op Ray", w - 24, 34);

  ctx.restore();
}
