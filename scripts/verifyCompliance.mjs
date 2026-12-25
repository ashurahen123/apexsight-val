import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const FORBIDDEN = /\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter|(^|\/)meta\/.*\.csv$/i;

function listFiles() {
  try {
    const out = execSync("git ls-files", { encoding: "utf8" });
    return out.split(/\r?\n/).filter(Boolean);
  } catch {
    const files = [];
    const walk = (dir, rel = "") => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === "node_modules" || ent.name === ".git" || ent.name === "dist") continue;
        const p = rel ? `${rel}/${ent.name}` : ent.name;
        if (ent.isDirectory()) walk(path.join(dir, ent.name), p);
        else files.push(p);
      }
    };
    walk(process.cwd());
    return files;
  }
}

const files = listFiles();
const violations = files.filter((f) => FORBIDDEN.test(f));
if (violations.length > 0) {
  console.error("COMPLIANCE FAIL: Forbidden GRID data file(s) found:", violations);
  process.exit(1);
}
console.log(`COMPLIANCE PASS: ${files.length} repo files checked — 0 raw GRID data files present.`);
