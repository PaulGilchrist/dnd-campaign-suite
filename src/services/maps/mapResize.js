/**
 * Directional map resize — grow or shrink a map's board toward a diagonal
 * corner (NE/SE/SW/NW), the way a GM extends a hallway northward: ONE
 * direction becomes TWO axes (the board stays square — indoor/settlement keep
 * the single `gridSize`, the hex board grows `gridSize` AND `hexCols` by the
 * same amount), and every stored coordinate is renumbered to match the new
 * layout (plan .opencode/plans/map-resize.md).
 *
 * GEOMETRY — GROW adds an L-shaped strip toward the chosen corner and shifts
 * existing content away from it; SHRINK removes the strip, shifts content
 * back, and prunes whatever lands outside the new board ("shift then prune"
 * handles every removed-strip case uniformly — removed rows land on negative
 * coordinates):
 *
 *   NE: rows strip north, cols strip east → grow shift (dCol 0,   dRow +N)
 *   NW: rows strip north, cols strip west → grow shift (dCol +N,  dRow +N)
 *   SE: rows strip south, cols strip east → grow shift (dCol 0,   dRow  0)
 *   SW: rows strip south, cols strip west → grow shift (dCol +N,  dRow  0)
 *
 * SHRINK shifts are the exact inverse. Row 0 is the NORTH edge, col 0 the
 * WEST edge (the offset board's rendering convention).
 *
 * HEX EVEN-AMOUNT LAW: row shifts must be EVEN. The odd-r offset lattice's
 * rectangle tiling has a 2-row period — an odd row shift flips every row's
 * half-hex stagger, shears the board against itself and FRAGMENTS stored
 * river/road chains (the carve route's existing law, resolveCarveWindow in
 * server/routes/maps.js). The module refuses odd amounts for outdoor docs
 * with the same plain-English wording; the UI steps by 2.
 *
 * PURE: no React, no fs, no fetch — the server route and the unit tests both
 * drive this one module. Every lane transform is shape-tolerant (a malformed
 * or absent lane is preserved as-is, never fabricated); the route re-runs the
 * canonical write-lane guards on the output as a module-bug backstop.
 */
import { hexKey, isValidHexKey, parseHexKey, offsetNeighbors } from './hexMapUtils.js';
import { createTerrainNoiseSampler, elevationMoistureToTerrain } from './hexTerrainGenerator.js';
import { DEFAULT_TERRAIN } from '../../config/outdoorConfig.js';
import { SETTLEMENT_GRID_MIN, SETTLEMENT_GRID_MAX } from '../../config/settlementConfig.js';

export const RESIZE_DIRECTIONS = ['NE', 'SE', 'SW', 'NW'];
export const RESIZE_MODES = ['grow', 'shrink'];

// Grid bounds (owner ruling 2026-12-08 — mirrors the server's clampGridSize
// for the legacy kinds; settlement carries its own 20..120 law in
// settlementConfig, imported above).
const GRID_MIN = 5;
const GRID_MAX = 150;

// Which board edges each direction's strip lands on.
const DIRECTION_EDGES = {
  NE: { rows: 'north', cols: 'east' },
  NW: { rows: 'north', cols: 'west' },
  SE: { rows: 'south', cols: 'east' },
  SW: { rows: 'south', cols: 'west' },
};

// The content shift for one operation. GROW moves existing content away from
// the growth corner (a NORTH strip pushes content south: dRow +N; a WEST
// strip pushes content east: dCol +N); SHRINK is the exact inverse.
function contentShift(direction, amount, mode) {
  const { rows, cols } = DIRECTION_EDGES[direction];
  const sign = mode === 'grow' ? 1 : -1;
  return {
    dCol: cols === 'west' ? sign * amount : 0,
    dRow: rows === 'north' ? sign * amount : 0,
  };
}

// Exported for the server route's indoor spell-overlay shift: overlay rows are
// grid-addressed (startGridX/startGridY) and must move with the board, but the
// pure module cannot reach the campaign overlay store — the route recomputes
// the SAME delta through this one seam so the two can never drift.
export const resizeContentShift = contentShift;

// ── shape-tolerant lane primitives ─────────────────────────────────────────

// Parse a "col,row" / "gx,gy" key into its SHIFTED coordinates, or null when
// the key is malformed. Malformed rows are kept untouched by every caller (the
// read lanes already screen with isValidHexKey — a resize must never launder
// or multiply junk rows, and parseHexKey's console.error stays un-triggered).
function shiftedPoint(key, dCol, dRow) {
  if (!isValidHexKey(key)) return null;
  const { col, row } = parseHexKey(key);
  return { col: col + dCol, row: row + dRow };
}

const pointInBoard = (point, bounds) =>
  !bounds || (point.col >= 0 && point.col < bounds.cols && point.row >= 0 && point.row < bounds.rows);

// Map an array of rows through a shift function; the function returns the row
// (shifted or untouched), or null to PRUNE it. Non-array lanes pass through.
function shiftRows(rows, shiftRow) {
  if (!Array.isArray(rows)) return rows;
  const out = [];
  for (const row of rows) {
    const shifted = shiftRow(row);
    if (shifted === null) continue;
    out.push(shifted);
  }
  return out;
}

// Object lanes keyed "col,row" / "gx,gy" (hex + indoor terrain). Absent or
// non-object lanes pass through untouched — a resize never invents a lane.
function shiftKeyedObject(source, dCol, dRow, bounds) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return source;
  const shifted = {};
  for (const [key, value] of Object.entries(source)) {
    const point = shiftedPoint(key, dCol, dRow);
    if (point === null) { shifted[key] = value; continue; }
    if (!pointInBoard(point, bounds)) continue;
    shifted[hexKey(point.col, point.row)] = value;
  }
  return shifted;
}

// String-key rows ("gx,gy" — walls/revealed) with a shape-tolerant object arm
// ({gx,gy} rows, e.g. a hand-authored fog entry). Unknown shapes pass through.
function shiftCellKeyRows(rows, dCol, dRow, bounds) {
  if (!Array.isArray(rows)) return rows;
  const out = [];
  for (const row of rows) {
    if (typeof row === 'string') {
      const point = shiftedPoint(row, dCol, dRow);
      if (point === null) { out.push(row); continue; }
      if (!pointInBoard(point, bounds)) continue;
      out.push(hexKey(point.col, point.row));
    } else if (row && typeof row === 'object' && Number.isInteger(row.gx) && Number.isInteger(row.gy)) {
      const gx = row.gx + dCol;
      const gy = row.gy + dRow;
      if (bounds && (gx < 0 || gx >= bounds.cols || gy < 0 || gy >= bounds.rows)) continue;
      out.push({ ...row, gx, gy });
    } else {
      out.push(row);
    }
  }
  return out;
}

// {gridX,gridY} token/item/POI rows (indoor placedItems/items/pois/players,
// settlement placedItems/players). Coordinate-less rows pass through; on
// shrink `clamp` snaps a token INTO the board instead of pruning it (tokens
// are persistent actors — they may never end up off-board).
function shiftGridXYRow(row, dCol, dRow, bounds, { clamp = false } = {}) {
  if (!row || typeof row !== 'object') return row;
  const { gridX, gridY } = row;
  if (!Number.isInteger(gridX) || !Number.isInteger(gridY)) return row;
  let ngx = gridX + dCol;
  let ngy = gridY + dRow;
  if (clamp) {
    ngx = Math.max(0, Math.min(ngx, bounds.cols - 1));
    ngy = Math.max(0, Math.min(ngy, bounds.rows - 1));
  } else if (bounds && (ngx < 0 || ngx >= bounds.cols || ngy < 0 || ngy >= bounds.rows)) {
    return null;
  }
  return { ...row, gridX: ngx, gridY: ngy };
}

// Outdoor POI rows ({col,row} + story bindings — the bindings ride through the
// spread untouched; poiBindingShapeError re-polices them at the route).
function shiftPoiHexRow(poi, dCol, dRow, bounds) {
  if (!poi || typeof poi !== 'object') return poi;
  const { col, row } = poi;
  if (!Number.isInteger(col) || !Number.isInteger(row)) return poi;
  const ncol = col + dCol;
  const nrow = row + dRow;
  if (bounds && (ncol < 0 || ncol >= bounds.cols || nrow < 0 || nrow >= bounds.rows)) return null;
  return { ...poi, col: ncol, row: nrow };
}

// Hex road rows ({id, hexes:["col,row"]}). On shrink, out-of-bounds hexes are
// dropped and a chain left with fewer than 2 hexes is dropped with them — the
// carve route's renderability rule (RoadLayer needs ≥2 hexes to draw a path).
function shiftHexRoads(roads, dCol, dRow, bounds) {
  return shiftRows(roads, (road) => {
    if (!road || typeof road !== 'object' || !Array.isArray(road.hexes)) return road;
    const hexes = [];
    for (const key of road.hexes) {
      const point = shiftedPoint(key, dCol, dRow);
      if (point === null) { hexes.push(key); continue; }
      if (!pointInBoard(point, bounds)) continue;
      hexes.push(hexKey(point.col, point.row));
    }
    if (bounds && hexes.length < 2) return null;
    return { ...road, hexes };
  });
}

// Settlement road rows ({id, cells:["x,y"], width, surface}) — the same cell-
// string register as walls. On shrink, out-of-bounds cells drop; a road left
// with ZERO cells renders nothing and is dropped (the settlement shape guard
// sets no minimum run).
function shiftSettlementRoads(roads, dCol, dRow, bounds) {
  return shiftRows(roads, (road) => {
    if (!road || typeof road !== 'object' || !Array.isArray(road.cells)) return road;
    const cells = [];
    for (const cell of road.cells) {
      const point = shiftedPoint(cell, dCol, dRow);
      if (point === null) { cells.push(cell); continue; }
      if (!pointInBoard(point, bounds)) continue;
      cells.push(hexKey(point.col, point.row));
    }
    if (bounds && cells.length === 0) return null;
    return { ...road, cells };
  });
}

// Settlement building rows ({x,y,w,h,...} — the anchor is the TOP-LEFT cell of
// the unrotated footprint). On shrink a building whose footprint extends past
// the new board is REMOVED, never clamped: a clamped footprint could silently
// introduce an overlap (the settlementRowsShapeError backstop would then
// refuse the whole resize over a clamp side-effect) — removal is honest and
// can never overlap.
function shiftBuildings(buildings, dCol, dRow, bounds) {
  return shiftRows(buildings, (building) => {
    if (!building || typeof building !== 'object') return building;
    const { x, y } = building;
    if (!Number.isInteger(x) || !Number.isInteger(y)) return building;
    const nx = x + dCol;
    const ny = y + dRow;
    if (bounds) {
      const w = Number.isInteger(building.w) ? building.w : 1;
      const h = Number.isInteger(building.h) ? building.h : 1;
      if (nx < 0 || ny < 0 || nx + w > bounds.cols || ny + h > bounds.rows) return null;
    }
    return { ...building, x: nx, y: ny };
  });
}

// Legacy BSP room rows ({rect:{x,y,w,h},...}) — the coordinates nest under
// `rect`. Nothing renders them today; they shift so a GET→PUT round-trip of a
// resized legacy doc stays honest.
function shiftRooms(rooms, dCol, dRow, bounds) {
  return shiftRows(rooms, (room) => {
    if (!room || typeof room !== 'object' || !room.rect || typeof room.rect !== 'object') return room;
    const { x, y } = room.rect;
    if (!Number.isInteger(x) || !Number.isInteger(y)) return room;
    const point = { col: x + dCol, row: y + dRow };
    if (bounds && !pointInBoard(point, bounds)) return null;
    return { ...room, rect: { ...room.rect, x: point.col, y: point.row } };
  });
}

// The party pin (hex {col,row}) — shifted like everything else; on shrink it
// is CLAMPED into the board (the party must always stand somewhere).
function shiftPartyPosition(position, dCol, dRow, bounds) {
  if (!position || typeof position !== 'object') return position;
  const { col, row } = position;
  if (!Number.isInteger(col) || !Number.isInteger(row)) return position;
  let ncol = col + dCol;
  let nrow = row + dRow;
  if (bounds) {
    ncol = Math.max(0, Math.min(ncol, bounds.cols - 1));
    nrow = Math.max(0, Math.min(nrow, bounds.rows - 1));
  }
  return { ...position, col: ncol, row: nrow };
}

// travelState hex lanes — the destination (the route ADVISOR's target), the
// R5 believed position (Phase 2 — where the party THINKS it stands while
// lost) and the PERSISTENT journey trail (visitedHexes). On shrink,
// out-of-bounds hexes drop from both (the journey gate refuses a shrink over
// an ACTIVE trip, so in practice only the trail ever needs pruning here — the
// arms stay for the defensive case). The old `path` lane is GONE with the
// manual-step model (owner ruling 2026-12-27: no auto-generated path).
function shiftHexList(list, dCol, dRow, bounds) {
  if (!Array.isArray(list)) return list;
  return list.flatMap((hex) => {
    if (!hex || typeof hex !== 'object' || !Number.isInteger(hex.col) || !Number.isInteger(hex.row)) return [hex];
    const point = { col: hex.col + dCol, row: hex.row + dRow };
    if (bounds && !pointInBoard(point, bounds)) return [];
    return [{ ...hex, col: point.col, row: point.row }];
  });
}

// Shift one {col,row} face of a travelState field (destination, R5's believed
// position) exactly like the destination lane always did: out-of-bounds on a
// shrink drops the field to null (the defensive arm — the journey gate refuses
// a shrink over an ACTIVE trip). `undefined` = the field is absent/malformed
// (leave the copy untouched). Module helper (the complexity-ceiling law).
function shiftTravelHexField(travelState, field, dCol, dRow, bounds) {
  const hex = travelState[field];
  if (!hex || typeof hex !== 'object'
    || !Number.isInteger(hex.col) || !Number.isInteger(hex.row)) return undefined;
  const point = { col: hex.col + dCol, row: hex.row + dRow };
  return bounds && !pointInBoard(point, bounds) ? null : { ...hex, col: point.col, row: point.row };
}

function shiftTravelState(travelState, dCol, dRow, bounds) {
  if (!travelState || typeof travelState !== 'object') return travelState;
  const next = { ...travelState };
  if (Array.isArray(travelState.visitedHexes)) {
    next.visitedHexes = shiftHexList(travelState.visitedHexes, dCol, dRow, bounds);
  }
  const destinationShift = shiftTravelHexField(travelState, 'destination', dCol, dRow, bounds);
  if (destinationShift !== undefined) next.destination = destinationShift;
  // R5 (Phase 2): the believed position shifts with the board exactly like
  // the destination — a lost party's believed hex is a map coordinate like any
  // other (out-of-bounds on shrink drops to null, the same defensive arm).
  const believedShift = shiftTravelHexField(travelState, 'believedPosition', dCol, dRow, bounds);
  if (believedShift !== undefined) next.believedPosition = believedShift;
  return next;
}

// ── hex growth terrain ─────────────────────────────────────────────────────

// Deterministic expansion seed — the doc's own generation seed (0 when the map
// was hand-authored) mixed with the direction + amount, so the same map grown
// NE+10 and SE+10 get different (but reproducible) strips. No wall-clock: the
// result is a pure function of the document + the operation.
function expansionSeed(doc, direction, amount) {
  let h = (Number.isInteger(doc.seed) ? doc.seed : 0) >>> 0;
  const mix = (text) => {
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 2654435761) >>> 0;
    }
  };
  mix(direction);
  mix(String(amount));
  return h >>> 0;
}

// Fill the L-shaped strip a GROW operation just opened up, continuing the
// board's existing edge instead of slapping blank space on it:
//   1. the generator's own noise math (createTerrainNoiseSampler, normalized
//      over the NEW board) → elevationMoistureToTerrain for every new hex —
//      the same tier table + vocabulary the generator ships;
//   2. SEAM PASS — new hexes touching the shifted old board adopt its dominant
//      neighbour terrain (count, alphabetical tie-break), so the coastline /
//      painted edge continues exactly one ring (a generated map's water ring
//      widens by one ring; a hand-painted forest edge grows forest);
//   3. BEACH PASS over the NEW hexes only — land touching water becomes beach
//      (the generator's shoreline law). OLD hexes are never modified.
// No water-framing on the new outer edge (the frame is a fresh-island artifact;
// expansion continues the world outward), and no new rivers/POIs/roads — those
// stay GM-authored.
// The L-shaped complement of the shifted old board — every hex the GROW
// operation just opened up.
function enumerateStripHexes({ newCols, newRows, dCol, dRow, oldCols, oldRows }) {
  const inOldBoard = (col, row) =>
    col >= dCol && col < dCol + oldCols && row >= dRow && row < dRow + oldRows;
  const strip = [];
  for (let row = 0; row < newRows; row++) {
    for (let col = 0; col < newCols; col++) {
      if (!inOldBoard(col, row)) strip.push({ col, row });
    }
  }
  return strip;
}

// Pass 1 — the generator's noise math for every new hex.
function fillNoiseTerrain(strip, sampler, terrain) {
  for (const { col, row } of strip) {
    const { elevation, moisture } = sampler.sample(col, row);
    terrain[hexKey(col, row)] = elevationMoistureToTerrain(elevation, moisture);
  }
}

// The dominant terrain among a strip hex's OLD-board neighbours (count, with an
// alphabetical tie-break so the seam is deterministic), or null when the hex
// touches no old board.
function dominantOldNeighborTerrain(terrain, col, row, inOldBoard) {
  const oldNeighbors = offsetNeighbors(col, row).filter((n) => inOldBoard(n.col, n.row));
  if (oldNeighbors.length === 0) return null;
  const counts = new Map();
  for (const n of oldNeighbors) {
    const t = terrain[hexKey(n.col, n.row)] ?? DEFAULT_TERRAIN;
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  let dominant = null;
  let dominantCount = -1;
  for (const [t, c] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (c > dominantCount) { dominant = t; dominantCount = c; }
  }
  return dominant;
}

// Pass 2 — the seam: strip hexes touching the old board continue its edge
// terrain exactly one ring.
function applySeamPass(strip, terrain, inOldBoard) {
  for (const { col, row } of strip) {
    const dominant = dominantOldNeighborTerrain(terrain, col, row, inOldBoard);
    if (dominant !== null) terrain[hexKey(col, row)] = dominant;
  }
}

// Pass 3 — the beach law over the NEW hexes only (old hexes are never touched).
function applyBeachPass(strip, terrain, inNewBoard) {
  for (const { col, row } of strip) {
    const key = hexKey(col, row);
    if (terrain[key] === 'water') continue;
    for (const n of offsetNeighbors(col, row)) {
      if (!inNewBoard(n.col, n.row)) continue;
      if (terrain[hexKey(n.col, n.row)] === 'water') { terrain[key] = 'beach'; break; }
    }
  }
}

function generateHexStripTerrain({ terrain, newCols, newRows, oldCols, oldRows, dCol, dRow, seed }) {
  const sampler = createTerrainNoiseSampler({ hexCols: newCols, hexRows: newRows, seed });
  const inOldBoard = (col, row) =>
    col >= dCol && col < dCol + oldCols && row >= dRow && row < dRow + oldRows;
  const inNewBoard = (col, row) =>
    col >= 0 && col < newCols && row >= 0 && row < newRows;
  const strip = enumerateStripHexes({ newCols, newRows, dCol, dRow, oldCols, oldRows });
  fillNoiseTerrain(strip, sampler, terrain);
  applySeamPass(strip, terrain, inOldBoard);
  applyBeachPass(strip, terrain, inNewBoard);
}

// ── the three kinds ────────────────────────────────────────────────────────

// A travelState declaring an in-progress journey (travel mode or a live
// destination — the route ADVISOR's target). The runtime store's trip keys live
// OUTSIDE the map document, so resizing a board under a live trip would strand
// the trip's hexes. The old `path` clause is GONE with the manual-step model
// (owner ruling 2026-12-27).
function hasActiveTrip(ts) {
  if (!ts || typeof ts !== 'object') return false;
  if (typeof ts.travelMode === 'string' && ts.travelMode !== 'inactive') return true;
  if (ts.destination != null) return true;
  return false;
}

// The outdoor refusals that do not depend on the computed new dimensions: the
// atlas lock, the even-amount lattice law, usable grid dimensions, and the
// journey gate. Returns the plain-English refusal, or null when all pass.
function outdoorResizeRefusal(doc, amount) {
  // Atlas lock (owner ruling): a carved section / published overview sits
  // edge-to-edge on the shared atlas — growing it would invent geography the
  // atlas does not hold, and the campaign's own refresh lane would revert it.
  if (typeof doc.worldAtlas === 'string' && doc.worldAtlas !== '') {
    return `"${doc.displayName || doc.name || 'This map'}" was carved from the ${doc.worldAtlas} world atlas — `
      + 'its grid edges already sit on the adjacent atlas sections, so it cannot be grown or shrunk.';
  }
  // Even-amount law (see the file header): the row shift must keep the 2-row
  // lattice period or the board shears and the stored chains fragment.
  if (amount % 2 !== 0) {
    return `Hex maps grow and shrink in EVEN steps — the offset lattice's rectangle tiling has a 2-row period, `
      + `and an odd row shift shears the board and fragments stored river/road chains (got ${amount}).`;
  }
  const gridSize = doc.gridSize;
  const hexCols = doc.hexCols;
  if (!Number.isInteger(gridSize) || !Number.isInteger(hexCols) || gridSize < 1 || hexCols < 1) {
    return 'This map has no usable grid dimensions (gridSize/hexCols) to resize.';
  }
  if (hasActiveTrip(doc.travelState)) {
    return 'This map has a journey in progress — end travel (close travel mode) or retire the trip before resizing '
      + 'the map (the trip\'s hexes would fall out of alignment with the shifted board).';
  }
  return null;
}

function resizeOutdoorHex(doc, { direction, amount, mode }) {
  const refusal = outdoorResizeRefusal(doc, amount);
  if (refusal) return { error: refusal };

  const gridSize = doc.gridSize;
  const hexCols = doc.hexCols;
  const newGridSize = mode === 'grow' ? gridSize + amount : gridSize - amount;
  const newHexCols = mode === 'grow' ? hexCols + amount : hexCols - amount;
  if (newGridSize < GRID_MIN) {
    return { error: `Growing/shrinking by ${amount} would drop the board below the ${GRID_MIN}-row floor (current ${gridSize} rows).` };
  }
  if (newGridSize > GRID_MAX) {
    return { error: `Growing by ${amount} would exceed the ${GRID_MAX}-row ceiling (current ${gridSize} rows — the proven client envelope).` };
  }
  if (newHexCols < 1) {
    return { error: `Shrinking by ${amount} would collapse the board's column count (current ${hexCols} cols).` };
  }

  const { dCol, dRow } = contentShift(direction, amount, mode);
  const bounds = mode === 'shrink' ? { cols: newHexCols, rows: newGridSize } : null;

  const mapData = { ...doc };
  mapData.gridSize = newGridSize;
  mapData.hexCols = newHexCols;
  mapData.terrain = shiftKeyedObject(doc.terrain, dCol, dRow, bounds);
  mapData.pois = shiftRows(doc.pois, (poi) => shiftPoiHexRow(poi, dCol, dRow, bounds));
  mapData.roads = shiftHexRoads(doc.roads, dCol, dRow, bounds);
  mapData.rivers = shiftRows(doc.rivers, (key) => {
    const point = shiftedPoint(key, dCol, dRow);
    if (point === null) return key;
    if (!pointInBoard(point, bounds)) return null;
    return hexKey(point.col, point.row);
  });
  mapData.partyPosition = shiftPartyPosition(doc.partyPosition, dCol, dRow, bounds);
  if (doc.travelState !== undefined) {
    mapData.travelState = shiftTravelState(doc.travelState, dCol, dRow, bounds);
  }

  if (mode === 'grow') {
    generateHexStripTerrain({
      terrain: mapData.terrain,
      newCols: newHexCols,
      newRows: newGridSize,
      oldCols: hexCols,
      oldRows: gridSize,
      dCol,
      dRow,
      seed: expansionSeed(doc, direction, amount),
    });
  }

  // The recorded generation options no longer describe the doc (a re-roll
  // would silently revert the growth), and the mount-fit stamp is stale — a
  // closed board auto-fits the new extent on next open.
  delete mapData.fitVersion;
  delete mapData.generationOpts;
  return { mapData };
}

function resizeIndoor(doc, { direction, amount, mode }) {
  const gridSize = doc.gridSize;
  if (!Number.isInteger(gridSize) || gridSize < 1) {
    return { error: 'This map has no usable gridSize to resize.' };
  }
  const newGridSize = mode === 'grow' ? gridSize + amount : gridSize - amount;
  if (newGridSize < GRID_MIN) {
    return { error: `Shrinking by ${amount} would drop the board below the ${GRID_MIN}-cell floor (current ${gridSize}).` };
  }
  if (newGridSize > GRID_MAX) {
    return { error: `Growing by ${amount} would exceed the ${GRID_MAX}-cell ceiling (current ${gridSize} — the proven client envelope).` };
  }

  const { dCol, dRow } = contentShift(direction, amount, mode);
  const bounds = mode === 'shrink' ? { cols: newGridSize, rows: newGridSize } : null;

  const mapData = { ...doc };
  mapData.gridSize = newGridSize;
  mapData.walls = shiftCellKeyRows(doc.walls, dCol, dRow, bounds);
  mapData.revealed = shiftCellKeyRows(doc.revealed, dCol, dRow, bounds);
  // Vestigial-but-stored lanes (always [] today) — shifted shape-tolerantly so
  // a resized legacy doc stays internally consistent.
  mapData.fog = shiftCellKeyRows(doc.fog, dCol, dRow, bounds);
  mapData.paintCells = shiftCellKeyRows(doc.paintCells, dCol, dRow, bounds);
  mapData.placedItems = shiftRows(doc.placedItems, (row) => shiftGridXYRow(row, dCol, dRow, bounds));
  mapData.items = shiftRows(doc.items, (row) => shiftGridXYRow(row, dCol, dRow, bounds));
  // Indoor POI rows address the grid with gridX/gridY (NOT col/row — the
  // outdoor rows' shape; applyMaps.js stamps the indoor branch gridX/gridY).
  mapData.pois = shiftRows(doc.pois, (row) => shiftGridXYRow(row, dCol, dRow, bounds));
  // Player tokens are persistent actors — clamped into the board on shrink,
  // never pruned.
  mapData.players = shiftRows(doc.players, (row) => shiftGridXYRow(row, dCol, dRow, bounds, { clamp: mode === 'shrink' }));
  mapData.terrain = shiftKeyedObject(doc.terrain, dCol, dRow, bounds);
  mapData.rooms = shiftRooms(doc.rooms, dCol, dRow, bounds);
  // parentHex/parentTerrain address the PARENT OUTDOOR board's hex grid — not
  // this board's — so a resize must never touch them. lighting/lastKnownMode
  // are boolean flags. The view trio (zoom/panX/panY) stays put.
  delete mapData.generationOpts;
  return { mapData };
}

function resizeSettlement(doc, { direction, amount, mode }) {
  const gridSize = doc.gridSize;
  if (!Number.isInteger(gridSize) || gridSize < 1) {
    return { error: 'This map has no usable gridSize to resize.' };
  }
  const newGridSize = mode === 'grow' ? gridSize + amount : gridSize - amount;
  if (newGridSize < SETTLEMENT_GRID_MIN) {
    return { error: `Shrinking by ${amount} would drop the board below the ${SETTLEMENT_GRID_MIN}-cell settlement floor (current ${gridSize}).` };
  }
  if (newGridSize > SETTLEMENT_GRID_MAX) {
    return { error: `Growing by ${amount} would exceed the ${SETTLEMENT_GRID_MAX}-cell settlement ceiling (current ${gridSize}).` };
  }

  const { dCol, dRow } = contentShift(direction, amount, mode);
  const bounds = mode === 'shrink' ? { cols: newGridSize, rows: newGridSize } : null;

  const mapData = { ...doc };
  mapData.gridSize = newGridSize;
  mapData.buildings = shiftBuildings(doc.buildings, dCol, dRow, bounds);
  mapData.roads = shiftSettlementRoads(doc.roads, dCol, dRow, bounds);
  mapData.placedItems = shiftRows(doc.placedItems, (row) => shiftGridXYRow(row, dCol, dRow, bounds));
  mapData.players = shiftRows(doc.players, (row) => shiftGridXYRow(row, dCol, dRow, bounds, { clamp: mode === 'shrink' }));
  delete mapData.generationOpts;
  return { mapData };
}

/**
 * Resize one map document. The ONE authority for the whole lane: every
 * validation (direction/mode enums, hex even-amount, grid bounds, the atlas
 * lock, the journey gate) plus the per-kind transform lives here, so the
 * server route stays thin and the unit tests pin the whole contract.
 *
 * @param {object} doc - the stored map document (type-dispatched)
 * @param {{ direction: string, amount: number, mode: 'grow'|'shrink' }} options
 * @returns {{ mapData: object } | { error: string }} — the resized document
 *   (a NEW object; the input is never mutated) or the plain-English refusal.
 */
export function resizeMapDocument(doc, options = {}) {
  const { direction, amount, mode } = options;
  if (!RESIZE_DIRECTIONS.includes(direction)) {
    return {
      error: `Unknown resize direction ${JSON.stringify(direction) ?? String(direction)} — expected one of: ${RESIZE_DIRECTIONS.join(', ')}.`,
    };
  }
  if (!RESIZE_MODES.includes(mode)) {
    return {
      error: `Unknown resize mode ${JSON.stringify(mode) ?? String(mode)} — expected "grow" or "shrink".`,
    };
  }
  if (!Number.isInteger(amount) || amount < 1) {
    return {
      error: `Resize amount must be a positive integer (got ${JSON.stringify(amount) ?? String(amount)}).`,
    };
  }
  const kind = doc?.type;
  if (kind === 'outdoor') return resizeOutdoorHex(doc, { direction, amount, mode });
  if (kind === 'indoor') return resizeIndoor(doc, { direction, amount, mode });
  if (kind === 'settlement') return resizeSettlement(doc, { direction, amount, mode });
  return {
    error: `Only outdoor, indoor and settlement maps can be resized — this document is ${kind ? `type "${kind}"` : 'missing a type'}.`,
  };
}
