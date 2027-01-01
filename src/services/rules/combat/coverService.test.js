// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:57:46
// Lane: computeCover rules TABLE (items / doors / walls / geometry) — SOLE OWNER.
// Consumer lanes cite here, never re-drive the table:
//   services/maps/effectiveWalls.test.js .. walls Set/array/nullish coercion + secret-door
//                                           derivation internals (row "u" wires them
//                                           THROUGH computeCover as consumers see them)
//   services/combat/coverService.test.js .. intervening-CREATURE +2 lane (different module)
//   automation/contextBuilder-*.test.js ... computeCover MOCKED there
//
// One parameterized truth table; every row is an exact pinned outcome with a distinct
// falsifier. Ray interiors hand-derived ONCE from bresenham (never re-run as oracle):
//   (0,0)->(4,0): interior (1,0),(2,0),(3,0)     (0,0)->(3,3): interior (1,1),(2,2)
//   (4,0)->(0,0): interior (3,0),(2,0),(1,0)     (0,0)->(-3,-3): interior (-1,-1),(-2,-2)
//   (0,0)->(2,4): interior (0,1),(1,2),(1,3)     (0,0)<->(5,5) same cell / (0,0)->(1,0): no interior
// Two-cell occupancy: vertical = (x,y)+(x,y+1); horizontal/default = (x,y)+(x+1,y).
//
// Row families: a clear · b wall · c/s closed-vs-open door · d full outranks items ·
// i ¾ outranks half · e–h ¾ tier set · k–p half tier set · j named-item label + extra
// props · ae whitespace-only name trims to the type-key label · q nearer-of-two label
// wins · r reversed shot · t/u secret-door added-side/deleted-side wiring · v unknown
// types + off-ray items ignored · w/x diagonal geometry · y/z steep-ray two-cell
// (rotation 90 vs default-horizontal) · aa negative coords · ab–ad endpoints exclusive
// (same cell / target cell / attacker's own cell).
// Furniture tiers additionally pin sourceLabel (the covering item's consumer name —
// rows e–j, q, y, z, aa, ae). coverSourceLabel is exercised ONLY through computeCover:
// its export has no production caller outside this module, so its faces are consumer
// faces here (rename law = row j, type-key labels = rows e–h/k–p/q, trim fallback =
// row ae); its null-guard branch is unreachable from any call path (reported, not fixed).
import { describe, it, expect } from 'vitest'
import { computeCover, COVER, COVER_AC_BONUS, coverObstacleWalls } from './coverService.js'
import { occupiedCells } from '../../maps/settlementGeometry.js'

describe('COVER constants', () => {
  it('pins the serialized level strings and AC bonuses (wire contract with all consumers)', () => {
    expect(COVER).toEqual({
      FULL: 'full',
      THREE_QUARTER: 'threeQuarter',
      HALF: 'half',
      NONE: 'none',
    })
    expect(COVER_AC_BONUS).toEqual({ full: null, threeQuarter: 5, half: 2, none: 0 })
  })
})

describe('computeCover', () => {
  const A = { gridX: 0, gridY: 0 }
  const T = { gridX: 4, gridY: 0 }

  // Straight ray A->T interior cells: (1,0),(2,0),(3,0).
  it.each([
    // [label, from, to, walls, placedItems, expected]
    ['a: clear line ⇒ no cover', A, T, new Set(), [], { level: COVER.NONE, acBonus: 0 }],
    ['b: wall on interior cell ⇒ full cover, null AC', A, T, new Set(['2,0']), [], { level: COVER.FULL, acBonus: null }],
    ['c: closed door ⇒ full cover', A, T, [], [{ type: 'door', gridX: 2, gridY: 0, open: false }], { level: COVER.FULL, acBonus: null }],
    ['d: wall outranks ¾ and half items ⇒ full cover', A, T, ['2,0'], [
      { type: 'altar', gridX: 1, gridY: 0, rotation: 0 },
      { type: 'barrel', gridX: 3, gridY: 0 },
    ], { level: COVER.FULL, acBonus: null }],
    ['e: table on line ⇒ ¾ cover', A, T, [], [{ type: 'table', gridX: 2, gridY: 0, rotation: 0 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'Table' }],
    ['f: altar on line ⇒ ¾ cover', A, T, [], [{ type: 'altar', gridX: 2, gridY: 0, rotation: 0 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'Altar' }],
    ['g: bed on line ⇒ ¾ cover', A, T, [], [{ type: 'bed', gridX: 2, gridY: 0, rotation: 0 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'Bed' }],
    // Owner size-vs-player test (2027-01-01): a bookshelf is as tall AND
    // wider than a player ⇒ full hide ⇒ FULL (the worked example, with walls
    // and closed doors).
    ['h: bookshelf on line ⇒ full cover (as tall and wider than a player)', A, T, [], [{ type: 'bookshelf', gridX: 2, gridY: 0, rotation: 0 }], { level: COVER.FULL, acBonus: null, sourceLabel: 'Bookshelf' }],
    ['i: ¾ item outranks half item ⇒ ¾ cover', A, T, [], [
      { type: 'table', gridX: 1, gridY: 0, rotation: 0 },
      { type: 'barrel', gridX: 3, gridY: 0 },
    ], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'Table' }],
    ['j: barrel with production extra props ⇒ half cover', A, T, [], [{ type: 'barrel', gridX: 2, gridY: 0, name: 'Oil Barrel', hp: 15, locked: false }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Oil Barrel' }],
    ['ae: whitespace-only name trims to the type-key label', A, T, [], [{ type: 'barrel', gridX: 2, gridY: 0, name: '   ' }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Barrel' }],
    ['k: chair on line ⇒ half cover', A, T, [], [{ type: 'chair', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Chair' }],
    ['l: chest on line ⇒ half cover', A, T, [], [{ type: 'chest', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Chest' }],
    ['m: crate on line ⇒ half cover', A, T, [], [{ type: 'crate', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Crate' }],
    ['n: fountain on line ⇒ half cover', A, T, [], [{ type: 'fountain', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Fountain' }],
    ['o: pillar on line ⇒ half cover', A, T, [], [{ type: 'pillar', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Pillar' }],
    ['p: statue on line ⇒ half cover', A, T, [], [{ type: 'statue', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Statue' }],
    ['q: two half items on the line ⇒ half cover labeled by the NEARER one (ray-order scan)', A, T, [], [
      { type: 'chair', gridX: 3, gridY: 0 },
      { type: 'barrel', gridX: 1, gridY: 0 },
    ], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Barrel' }],
    ['r: reversed shot still sees the wall ⇒ full cover', T, A, new Set(['2,0']), [], { level: COVER.FULL, acBonus: null }],
    ['s: open door ⇒ no cover (falsifier of closed-door row c)', A, T, [], [{ type: 'door', gridX: 2, gridY: 0, open: true }], { level: COVER.NONE, acBonus: 0 }],
    ['t: hidden secret door, no base wall ⇒ full cover (added-side wiring)', A, T, new Set(), [{ type: 'secretDoor', gridX: 2, gridY: 0, visible: false }], { level: COVER.FULL, acBonus: null }],
    ['u: discovered secret door erases its base wall ⇒ no cover (deleted-side wiring)', A, T, ['2,0'], [{ type: 'secretDoor', gridX: 2, gridY: 0, visible: true }], { level: COVER.NONE, acBonus: 0 }],
    ['v: unknown types on line, ¾/half items off line ⇒ no cover', A, T, new Set(), [
      { type: 'torch', gridX: 1, gridY: 0 },
      { type: 'flag', gridX: 2, gridY: 0 },
      { type: 'barrel', gridX: 1, gridY: 1 },
      { type: 'table', gridX: 2, gridY: 2, rotation: 0 },
    ], { level: COVER.NONE, acBonus: 0 }],
    // Diagonal (0,0)->(3,3): interior (1,1),(2,2).
    ['w: wall on diagonal interior ⇒ full cover', A, { gridX: 3, gridY: 3 }, new Set(['1,1']), [], { level: COVER.FULL, acBonus: null }],
    ['x: wall beside diagonal line ⇒ no cover', A, { gridX: 3, gridY: 3 }, ['2,1'], [], { level: COVER.NONE, acBonus: 0 }],
    // Steep ray (0,0)->(2,4): interior (0,1),(1,2),(1,3).
    ['y: steep ray, vertical 2-cell item, secondary cell only ⇒ ¾ cover', A, { gridX: 2, gridY: 4 }, [], [{ type: 'bed', gridX: 1, gridY: 1, rotation: 90 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'Bed' }],
    ['z: steep ray, missing rotation defaults horizontal, secondary cell only ⇒ ¾ cover', A, { gridX: 2, gridY: 4 }, [], [{ type: 'table', gridX: 0, gridY: 2 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'Table' }],
    // Negative coords: (0,0)->(-3,-3) interior (-1,-1),(-2,-2).
    ['aa: altar on negative diagonal ⇒ ¾ cover', A, { gridX: -3, gridY: -3 }, [], [{ type: 'altar', gridX: -1, gridY: -1, rotation: 0 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'Altar' }],
    // Endpoints never count as cover (line interior is exclusive of BOTH ends).
    ['ab: attacker and target on one walled cell ⇒ no cover', { gridX: 5, gridY: 5 }, { gridX: 5, gridY: 5 }, ['5,5'], [{ type: 'barrel', gridX: 5, gridY: 5 }], { level: COVER.NONE, acBonus: 0 }],
    ['ac: melee adjacency, closed door on target cell ⇒ no cover', A, { gridX: 1, gridY: 0 }, [], [{ type: 'door', gridX: 1, gridY: 0, open: false }], { level: COVER.NONE, acBonus: 0 }],
    ['ad: pillar on the attacker\'s own cell ⇒ no cover (start endpoint exclusive)', A, T, new Set(), [{ type: 'pillar', gridX: 0, gridY: 0 }], { level: COVER.NONE, acBonus: 0 }],
    // Phase 5 — the sea scatter joins the ladder (land AND water: one table).
    ['sea-a: wreck on line ⇒ ¾ cover (multi-meter mass)', A, T, [], [{ type: 'wreck', gridX: 2, gridY: 0 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'Wreck' }],
    ['sea-b: sea stack on line ⇒ ¾ cover (rock column)', A, T, [], [{ type: 'seaStack', gridX: 2, gridY: 0 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'SeaStack' }],
    ['sea-c: coral on line ⇒ half cover (waist-height blocker)', A, T, [], [{ type: 'coral', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Coral' }],
    ['sea-d: debris on line ⇒ half cover (knee-height rubble)', A, T, [], [{ type: 'debris', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Debris' }],
    ['sea-e: KELP on line ⇒ no cover ON PURPOSE (not an obstacle; vision obscurement is GM-enforced — no engine tier)', A, T, [], [{ type: 'kelp', gridX: 2, gridY: 0 }], { level: COVER.NONE, acBonus: 0 }],
    // Phase 5 — the land scatter joins (owner: "rocks, trees, etc. 1/2 cover").
    ['land-a: oak on line ⇒ half cover (trunk)', A, T, [], [{ type: 'oak', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Oak' }],
    ['land-b: spruce on line ⇒ half cover', A, T, [], [{ type: 'spruce', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Spruce' }],
    ['land-c: boulder on line ⇒ half cover (rock mass)', A, T, [], [{ type: 'boulderA', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'BoulderA' }],
    ['land-d: BUSH on line ⇒ no cover ON PURPOSE (soft flora, the kelp ruling)', A, T, [], [{ type: 'bush', gridX: 2, gridY: 0 }], { level: COVER.NONE, acBonus: 0 }],
    // Owner law: any physical object carries a value — with the owner's
    // correction that an arrow slit (wall segment as an item) is ¾, not full.
    ['full-item-a: arrow slit wall item ⇒ ¾ cover (owner ruling 2027-01-01)', A, T, [], [{ type: 'arrowSlitWall', gridX: 2, gridY: 0 }], { level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: 'ArrowSlitWall' }],
    ['half-i: firepit ⇒ half cover (stone ring)', A, T, [], [{ type: 'firepit', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Firepit' }],
    ['half-j: tree (settlement scatter type) ⇒ half cover', A, T, [], [{ type: 'tree', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Tree' }],
    ['half-k: boulder (settlement scatter type) ⇒ half cover', A, T, [], [{ type: 'boulder', gridX: 2, gridY: 0 }], { level: COVER.HALF, acBonus: 2, sourceLabel: 'Boulder' }],
    // The documented physical-but-not-obstacle exceptions stay tier-free.
    ['none-x: trap ⇒ no cover (the owner\'s own exception)', A, T, [], [{ type: 'trap', gridX: 2, gridY: 0 }], { level: COVER.NONE, acBonus: 0 }],
    ['none-y: torch ⇒ no cover (wall-mounted chrome)', A, T, [], [{ type: 'torch', gridX: 2, gridY: 0 }], { level: COVER.NONE, acBonus: 0 }],
    ['none-z: web ⇒ no cover (hazard, not obstacle)', A, T, [], [{ type: 'web', gridX: 2, gridY: 0 }], { level: COVER.NONE, acBonus: 0 }],
    ['none-aa: stairs ⇒ no cover (walkable structure)', A, T, [], [{ type: 'stairs', gridX: 2, gridY: 0 }], { level: COVER.NONE, acBonus: 0 }],
    ['none-ab: skeleton ⇒ no cover (flat remains)', A, T, [], [{ type: 'skeleton', gridX: 2, gridY: 0 }], { level: COVER.NONE, acBonus: 0 }],
  ])('%s', (_label, from, to, walls, placedItems, expected) => {
    expect(computeCover(from, to, walls, placedItems)).toEqual(expected)
  })
})

// Owner ruling (2027-01-01): settlement buildings = FULL cover. Settlements are
// ACTIVATABLE maps, so the settlement document IS the combat surface's mapData;
// its buildings ride their own `buildings` lane, so coverObstacleWalls
// synthesizes each footprint (settlementGeometry.occupiedCells — the same
// enumeration the server's occupancy gate uses) as wall keys. The two cover
// consumers (contextBuilder-map, damageRoll) share this ONE synthesis point.
describe('coverObstacleWalls — settlement buildings block like walls', () => {
  const building = { id: 'b1', x: 2, y: 0, w: 1, h: 1, rotation: 0 }

  it('synthesizes each building footprint cell on top of the doc walls', () => {
    const walls = coverObstacleWalls({ walls: ['1,1'], buildings: [building] })
    expect(walls.has('1,1')).toBe(true)
    for (const key of occupiedCells(building)) expect(walls.has(key)).toBe(true)
    expect(walls.size).toBe(occupiedCells(building).size + 1)
  })

  it('is a no-op read for documents without a buildings lane (byte-identical)', () => {
    expect(coverObstacleWalls({ walls: ['1,1'] }).has('1,1')).toBe(true)
    expect(coverObstacleWalls({}).size).toBe(0)
    expect(coverObstacleWalls(undefined).size).toBe(0)
  })

  it('a building cell on the ray grants FULL cover through the real table', () => {
    const result = computeCover(
      { gridX: 0, gridY: 0 },
      { gridX: 4, gridY: 0 },
      coverObstacleWalls({ buildings: [building] }),
      [],
    )
    expect(result.level).toBe(COVER.FULL)
  })
})

