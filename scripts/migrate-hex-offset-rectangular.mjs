// One-shot COLD-DISK migration: axial (parallelogram) → offset (rectangle)
// hex boards, per plan .opencode/plans/hex-offset-rectangular-map.md §4/§12
// (owner rulings 2026-12-08). Run with the server STOPPED; the script is
// IDEMPOTENT — a document that already carries `hexCols` and offset POIs is
// skipped, so re-running never double-crops.
//
// Per campaign outdoor map:
//   • faerun-overview.json — replaced VERBATIM with the published overview
//     document (public/data/world-maps/faerun-overview.json): the world map
//     REGENERATES from the plate and keeps its 2:1 aspect (precedent: the
//     2026-12-07 production rollout shipped the published doc verbatim).
//   • every other outdoor map — the stored keys are RE-INTERPRETED as offset
//     (same label, rectangle projection — converting would keep the
//     parallelogram), then CROPPED left/right to a SQUARE centre window
//     (cols = hexColsForSquare(rows)), the window's terrain + POIs kept, keys
//     re-based 0-based, edge content dropped (owner-authorized). The crop
//     window maximises retained POIs, tie-broken to the centred window — a
//     smarter window that would keep more POIs is never skipped. Rivers are
//     re-derived from the retained terrain (offset adjacency); roads are
//     re-traced between their endpoints on the retained terrain or dropped
//     and REPORTED (roads are not POIs). partyPosition shifts with the crop
//     (clamped into the window + reported when it fell outside). travelState
//     is nulled + reported when any of its hexes fell outside the crop.
//   • the parallelogram-era view trio (zoom/panX/panY) + fitVersion is
//     STRIPPED: the geometry changed, so each doc re-fits once on next mount
//     (HEX_FIT_VERSION = 2).
//   • indoor documents are untouched except parentHex {q,r} → {col,row}
//     (the outdoor-hex pointer stored on battle maps).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { hexColsForSquare } from '../src/config/outdoorConfig.js';
import { generateRiversFromTerrain } from '../src/services/maps/hexTerrainGenerator.js';
import { findHexPath } from '../src/services/maps/hexMapUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMPAIGNS_DIR = path.resolve(__dirname, '../public/campaigns');
const PUBLISHED_OVERVIEW = path.resolve(__dirname, '../public/data/world-maps/faerun-overview.json');

const report = [];

const parseKey = (key) => {
  const parts = String(key).split(',').map(Number);
  return parts.length === 2 && Number.isInteger(parts[0]) && Number.isInteger(parts[1])
    ? { col: parts[0], row: parts[1] }
    : null;
};

// The crop window: maximise retained POIs, tie-break to the centred window.
function chooseWindowCol0(oldCols, newCols, poiCols) {
  const centered = Math.floor((oldCols - newCols) / 2);
  let best = centered;
  let bestKept = -1;
  for (let c0 = 0; c0 <= oldCols - newCols; c0++) {
    const kept = poiCols.filter((c) => c >= c0 && c < c0 + newCols).length;
    const closer = Math.abs(c0 - centered) < Math.abs(best - centered);
    if (kept > bestKept || (kept === bestKept && closer)) {
      bestKept = kept;
      best = c0;
    }
  }
  return { col0: best, kept: bestKept };
}

function migrateOutdoor(doc, fileName) {
  const rows = doc.gridSize;
  const oldCols = rows * 2; // every pre-migration board was the 2:1 shape
  const newCols = hexColsForSquare(rows);
  const col0Result = chooseWindowCol0(oldCols, newCols, (doc.pois || []).map((p) => p.col ?? p.q));
  const col0 = col0Result.col0;
  const inWindow = (col) => col >= col0 && col < col0 + newCols;

  // Terrain: re-interpret the key, keep the window, re-base.
  const terrain = {};
  for (const [key, id] of Object.entries(doc.terrain || {})) {
    const point = parseKey(key);
    if (point && inWindow(point.col)) terrain[`${point.col - col0},${point.row}`] = id;
  }

  // POIs: same window, fields renamed q/r → col/row.
  const poisDropped = [];
  const pois = [];
  for (const poi of doc.pois || []) {
    const col = poi.col ?? poi.q;
    const row = poi.row ?? poi.r;
    if (!inWindow(col)) {
      poisDropped.push(poi.label || poi.id);
      continue;
    }
    const migratedPoi = { ...poi };
    delete migratedPoi.q;
    delete migratedPoi.r;
    migratedPoi.col = col - col0;
    migratedPoi.row = row;
    pois.push(migratedPoi);
  }

  // Rivers: re-derived from the retained terrain (the old axial chains are
  // not offset-adjacent after re-interpretation).
  const rivers = generateRiversFromTerrain(terrain, newCols, rows);

  // Roads: re-trace between endpoints on the retained terrain, else drop.
  const roadsKept = [];
  const roadsDropped = [];
  for (const road of doc.roads || []) {
    const hexes = (road.hexes || []).map(parseKey).filter(Boolean);
    if (hexes.length < 2) { roadsDropped.push(road.id); continue; }
    let from = null;
    let to = null;
    if (road.fromPoiId && road.toPoiId) {
      const a = pois.find((p) => p.id === road.fromPoiId);
      const b = pois.find((p) => p.id === road.toPoiId);
      if (a && b) { from = a; to = b; }
    }
    if (!from) {
      const first = hexes[0];
      const last = hexes[hexes.length - 1];
      if (inWindow(first.col) && inWindow(last.col)) {
        from = { col: first.col - col0, row: first.row };
        to = { col: last.col - col0, row: last.row };
      }
    }
    if (!from) { roadsDropped.push(road.id); continue; }
    const traced = findHexPath(from, to, newCols, rows, terrain);
    if (traced && traced.length >= 2) {
      roadsKept.push({ ...road, hexes: traced.map((h) => `${h.col},${h.row}`) });
    } else {
      roadsDropped.push(road.id);
    }
  }

  // partyPosition: shift with the crop; clamp + report when it fell outside.
  let partyPosition = doc.partyPosition;
  if (partyPosition && Number.isInteger(partyPosition.col ?? partyPosition.q)) {
    const col = (partyPosition.col ?? partyPosition.q) - col0;
    const row = partyPosition.row ?? partyPosition.r;
    const clampedCol = Math.min(newCols - 1, Math.max(0, col));
    if (clampedCol !== col) report.push(`  ${fileName}: partyPosition clamped from col ${col} into the retained window`);
    partyPosition = { col: clampedCol, row };
  }

  // travelState: a trip whose hexes fell outside the crop cannot resume.
  let travelState = doc.travelState;
  if (travelState) {
    const tripHexes = [
      ...(travelState.destination ? [travelState.destination] : []),
      ...(Array.isArray(travelState.path) ? travelState.path : []),
    ];
    const broken = tripHexes.some((h) => !inWindow(h.col ?? h.q));
    if (broken) {
      travelState = null;
      report.push(`  ${fileName}: travelState nulled — a trip hex fell outside the crop window`);
    }
  }

  const migrated = { ...doc };
  delete migrated.zoom;
  delete migrated.panX;
  delete migrated.panY;
  delete migrated.fitVersion;
  Object.assign(migrated, {
    hexCols: newCols,
    terrain,
    pois,
    rivers,
    roads: roadsKept,
    partyPosition,
    travelState,
  });

  report.push(`  ${fileName}: ${oldCols}×${rows} → ${newCols}×${rows} (window col ${col0}..${col0 + newCols - 1}, `
    + `${pois.length}/${pois.length + poisDropped.length} POIs kept, ${rivers.length} river hexes re-derived, `
    + `${roadsKept.length}/${roadsKept.length + roadsDropped.length} roads re-traced)`);
  if (poisDropped.length) report.push(`    dropped edge POIs: ${poisDropped.join(', ')}`);
  if (roadsDropped.length) report.push(`    DROPPED roads (re-trace failed): ${roadsDropped.join(', ')} — flag to owner`);
  return migrated;
}

function migrateIndoorParentHex(doc, fileName) {
  const hex = doc.parentHex;
  if (!hex || !Number.isInteger(hex.q)) return null;
  report.push(`  ${fileName}: parentHex relabeled {q,r} → {col,row}`);
  return { ...doc, parentHex: { col: hex.q, row: hex.r } };
}

const publishedOverview = JSON.parse(fs.readFileSync(PUBLISHED_OVERVIEW, 'utf-8'));

for (const campaign of fs.readdirSync(CAMPAIGNS_DIR)) {
  const mapsDir = path.join(CAMPAIGNS_DIR, campaign, 'maps');
  if (!fs.existsSync(mapsDir)) continue;
  for (const fileName of fs.readdirSync(mapsDir).filter((f) => f.endsWith('.json')).sort()) {
    const filePath = path.join(mapsDir, fileName);
    const doc = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

    if (doc.type === 'outdoor') {
      if (fileName === 'faerun-overview.json') {
        fs.writeFileSync(filePath, JSON.stringify(publishedOverview, null, 2));
        report.push(`  ${fileName}: replaced verbatim with the regenerated published overview`);
        continue;
      }
      if (Number.isInteger(doc.hexCols) && (doc.pois || []).every((p) => Number.isInteger(p.col))) {
        continue; // already migrated (idempotent re-run)
      }
      fs.writeFileSync(filePath, JSON.stringify(migrateOutdoor(doc, fileName), null, 2));
      continue;
    }

    const indoor = migrateIndoorParentHex(doc, fileName);
    if (indoor) fs.writeFileSync(filePath, JSON.stringify(indoor, null, 2));
  }
}

console.log('hex-offset rectangular migration report:');
for (const line of report) console.log(line);
if (!report.length) console.log('  (nothing to do — all documents already migrated)');