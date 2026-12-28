/**
 * Settlement Map Generator — CLI entry point
 *
 * Thin wrapper around the canonical ES module at
 * src/services/maps/settlementMapGenerator.js (the third generate twin — the
 * dungeon-generator.mjs / hex-terrain-generator.mjs pattern). All generation
 * logic lives there; this shim only parses flags, validates, and serializes.
 *
 * The shop-names pool the generator needs is read FROM DISK here (the module's
 * browser loader uses a relative fetch that cannot run in Node) and injected
 * as `shopNames` — the sync core's required-injection contract.
 *
 * Usage:
 *   node settlement-generator.mjs --grid-size 40 --seed 42 --size-class town --name Ironhaven
 *   node settlement-generator.mjs -g 60 --seed 7 --size-class city --name Thornhaven -o thornhaven.json
 *   node settlement-generator.mjs -g 40 --seed 42 --size-class village --name Hamlet --count 3 -o hamlets.json
 *
 * Flags:
 *   --grid-size, -g        board cells per side (20-120, default 40)
 *   --seed                 integer seed; same seed + options => byte-identical doc
 *                          (deterministic per-doc ids). Omitted => the generator
 *                          draws one random seed and the doc reports it back
 *                          (reproducible from disk).
 *   --size-class           village | town | city | metropolis (default village)
 *   --name, -n             display name (the kebab `name` + filename derive from it)
 *   --feet-per-cell        board scale: 5 | 10 | 15 | 20 (default 10)
 *   --settlement-id        optional settlements.json row name to link the board to
 *   --description          optional markdown description for the doc
 *   --output, -o           write JSON to this file (batch appends -1, -2, ...)
 *   --count, -c            generate N docs (batch; each gets its own seed draw)
 *
 * The output document mirrors the server's settlement create builder
 * (buildSettlementMapData in server/routes/maps.js) field for field, so a file
 * written here drops into public/campaigns/<campaign>/maps/ with the SAME shape
 * the in-app Generate Settlement Map modal produces.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  generateSettlementMapSync,
} from './src/services/maps/settlementMapGenerator.js';
import {
  SETTLEMENT_SIZE_CLASSES,
  SETTLEMENT_GRID_MIN,
  SETTLEMENT_GRID_MAX,
  FEET_PER_CELL_OPTIONS,
  DEFAULT_FEET_PER_CELL,
} from './src/config/settlementConfig.js';

const args = process.argv.slice(2);
const get = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};

const die = (message) => {
  console.error(`settlement-generator: ${message}`);
  process.exit(1);
};

// ---- Validate-first: every bad value is a loud refusal, never a silent default ----

const SIZE_CLASSES = SETTLEMENT_SIZE_CLASSES.map((c) => c.id);
const sizeClass = get('--size-class') || 'village';
if (!SIZE_CLASSES.includes(sizeClass)) {
  die(`unknown size class "${sizeClass}" — expected one of: ${SIZE_CLASSES.join(', ')}`);
}

const gridSizeRaw = get('--grid-size') || get('-g') || '40';
const gridSize = Number(gridSizeRaw);
if (!Number.isInteger(gridSize) || gridSize < SETTLEMENT_GRID_MIN || gridSize > SETTLEMENT_GRID_MAX) {
  die(`--grid-size must be a whole number ${SETTLEMENT_GRID_MIN}-${SETTLEMENT_GRID_MAX} (got "${gridSizeRaw}")`);
}

const feetRaw = get('--feet-per-cell') || String(DEFAULT_FEET_PER_CELL);
const feetPerCell = Number(feetRaw);
if (!FEET_PER_CELL_OPTIONS.includes(feetPerCell)) {
  die(`--feet-per-cell must be one of: ${FEET_PER_CELL_OPTIONS.join(', ')} (got "${feetRaw}")`);
}

let seed;
const seedRaw = get('--seed');
if (seedRaw !== null) {
  seed = Number(seedRaw);
  if (!Number.isInteger(seed)) die(`--seed must be a whole number (got "${seedRaw}")`);
}

let count = 1;
const countRaw = get('--count') || get('-c');
if (countRaw !== null) {
  count = Number(countRaw);
  if (!Number.isInteger(count) || count < 1) die(`--count must be a whole number >= 1 (got "${countRaw}")`);
}

const displayName = get('--name') || get('-n');
const settlementId = get('--settlement-id');
const description = get('--description');
const output = get('--output') || get('-o');

if (count > 1 && !displayName) {
  die('--count > 1 requires --name (each batch doc needs its own identity)');
}

// The shop-names pool from disk — the generator's required injection.
const shopNamesPath = new URL('./public/data/shop-names.json', import.meta.url);
let shopNames;
try {
  shopNames = JSON.parse(fs.readFileSync(shopNamesPath, 'utf-8'));
} catch (err) {
  die(`cannot read the shop-names pool at ${shopNamesPath.pathname}: ${err.message}`);
}

const toKebabCase = (s) => s.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
// Sanitize ONLY the basename — the directory part of --output must survive
// verbatim (kebab-casing a full path would collapse every `/` into `-`).
const sanitizeOutputPath = (p) => {
  const dir = path.dirname(p);
  const base = path.basename(p).replace(/\.json$/, '');
  return path.join(dir, toKebabCase(base) + '.json');
};

// Deterministic per-doc id factories: the generator's injectable-id contract
// (the tests pin the byte stream with it). Ids are opaque per-document keys —
// `b-cli-1` is as valid as `b-<uuid>` to every consumer (overlap/merge/anchor
// logic reads cells and names, never id shape) — so the CLI keeps the
// "same seed + options => byte-identical doc" promise the app lane can't make
// (its default factory mints fresh UUIDs per generation).
const makeIdFactory = (prefix) => {
  let n = 0;
  return () => `${prefix}-cli-${++n}`;
};

// ---- Generate ----

for (let i = 0; i < count; i++) {
  // Batch docs carry their own identity (the file suffix law): "Hamlet" plus
  // -1/-2/... on BOTH the document names and the output filenames, so no two
  // stored docs ever collide. A single run keeps the name exactly as typed.
  const docName = count > 1 ? `${displayName} ${i + 1}` : displayName;

  const result = generateSettlementMapSync({
    gridSize,
    seed: seed != null ? seed + i : undefined,
    sizeClass,
    shopNames,
    idFactory: makeIdFactory('b'),
    roadIdFactory: makeIdFactory('r'),
  });

  const doc = {
    ...(docName ? { displayName: docName } : {}),
    ...(docName ? { name: toKebabCase(docName) } : {}),
    type: 'settlement',
    gridSize,
    feetPerCell,
    ...(settlementId ? { settlementId } : {}),
    roads: result.roads,
    buildings: result.buildings,
    players: [],
    placedItems: [],
    ...(description ? { description } : {}),
    // The generator's real effective seed (typed or random) so the doc on disk
    // is always reproducible (the hex-terrain law).
    seed: result.seed,
    generationOpts: result.generationOpts,
    zoom: 1,
    panX: 0,
    panY: 0,
  };

  const json = JSON.stringify(doc, null, 2);

  if (output) {
    const filename = count > 1
      ? sanitizeOutputPath(output.replace(/\.json$/, '') + '-' + (i + 1) + '.json')
      : sanitizeOutputPath(output);
    fs.writeFileSync(filename, json);
    console.log(
      `Generated: ${filename} (${doc.roads.length} roads, ${doc.buildings.length} buildings, seed ${doc.seed}, ${sizeClass})`
    );
  } else if (count > 1) {
    console.log(`=== ${docName} ===`);
    console.log(json);
  } else {
    console.log(json);
  }
}
