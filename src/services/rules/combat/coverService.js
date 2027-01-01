import { bresenham } from '../../maps/lineOfSight.js'
import { computeEffectiveWalls } from '../../maps/effectiveWalls.js'
import { occupiedCells } from '../../maps/settlementGeometry.js'

// Settlement buildings block shots exactly like walls (owner ruling
// 2027-01-01: "settlement building = full cover" — and the settlement map is
// an ACTIVATABLE map, so its document IS the combat surface's mapData). The
// settlement doc stores buildings in their own `buildings` lane (footprint
// geometry), so the cover consumers synthesize each building's footprint
// cells as wall keys before the line test. Battle-map documents carry no
// `buildings` lane, so their reads stay byte-identical.
export function coverObstacleWalls(mapData) {
  const walls = new Set(mapData?.walls || [])
  for (const building of mapData?.buildings || []) {
    for (const key of occupiedCells(building)) walls.add(key)
  }
  return walls
}

export const COVER = {
  FULL: 'full',
  THREE_QUARTER: 'threeQuarter',
  HALF: 'half',
  NONE: 'none',
}

export const COVER_AC_BONUS = {
  [COVER.FULL]: null,
  [COVER.THREE_QUARTER]: 5,
  [COVER.HALF]: 2,
  [COVER.NONE]: 0,
}

// The four-tier ladder, verbatim from the rules (owner restated 2027-01-01):
// none (+0), half (+2), three-quarters (+5), full (no AC bonus — it blocks
// targeting). FULL is produced ONLY by walls and closed doors (buildClosedDoors
// below); the item tiers below never reach it — no scatter obstacle fully
// encloses a target.
//
// Underwater-encounters Phase 5: the sea scatter joins the ladder (owner:
// cover for objects, LAND AND WATER — one table, the cover map reads
// placedItems regardless of biome). Tiers by physical mass against a
// combatant: wreck/seaStack are multi-meter masses (the large-furniture band),
// coral/debris waist/knee-height soft blockers (the small band). KELP stays
// tier-free ON PURPOSE: kelp is not an obstacle that stops attacks, and the
// app's established pattern for vision effects is GM-enforced advisories
// (ink-cloud / darkness clauses) — there is no obscurement engine, and adding
// one is a feature-sized build.
//
// Owner directive (2027-01-01): the land scatter joins too — "rocks, trees,
// etc. (probably 1/2 cover)": trunks and rock masses are half cover. BUSHES
// stay tier-free with kelp (soft flora, not an obstacle); chrome props
// (torch/flag/…) were never obstacles and stay out.
const THREE_QUARTER_COVER_TYPES = new Set(['altar', 'table', 'bed', 'wreck', 'seaStack', 'arrowSlitWall'])
const HALF_COVER_TYPES = new Set([
  'barrel', 'chair', 'chest', 'crate', 'fountain', 'pillar', 'statue',
  'coral', 'debris',
  'oak', 'spruce', 'pine', 'willow', 'maple', 'tree',
  'boulderA', 'boulderB', 'boulder',
  'firepit',
])
const TWO_CELL_TYPES = new Set(['table', 'bed', 'altar', 'bookshelf'])

// Owner law (2027-01-01): "basically any game object on the map that is not
// just a UI overlay needs a cover value" — tiered by the owner's size-vs-
// player test: "just think about how big an item is compared to a player and
// if they can fully or only partially hide behind it." A bookshelf is as
// TALL AND WIDER THAN a player ⇒ you fully hide behind it ⇒ FULL (the owner's
// worked example, with walls and closed doors: "no way to shoot an arrow
// through a closed door"). A tree is tall but NARROW ⇒ partial ⇒ half; an
// arrow slit is a wall segment with a firing gap ⇒ ¾ (owner ruling).
// The documented NO-COVER exceptions are the physical-but-not-obstacle set:
// traps (the owner's own example), hazards (web), wall-mounted chrome
// (torch), walkable structures (stairs), flat remains (skeleton), and soft
// vegetation (bush/kelp — vision obscurement there is GM-enforced per the
// app's established pattern).
const FULL_COVER_TYPES = new Set(['bookshelf'])

function getOccupiedCells(item) {
  const cells = [{ x: item.gridX, y: item.gridY }]
  if (TWO_CELL_TYPES.has(item.type)) {
    const isVertical = (item.rotation || 0) % 180 === 90
    if (isVertical) {
      cells.push({ x: item.gridX, y: item.gridY + 1 })
    } else {
      cells.push({ x: item.gridX + 1, y: item.gridY })
    }
  }
  return cells
}

// Consumer-facing name for the furniture item that produced a cover tier —
// a GM rename wins; otherwise the capitalized type key reads as the honest
// label ('barrel' → 'Barrel'). Rides computeCover's `sourceLabel` so sheet-lane
// rows can say WHY a target is behind cover (coverReason), not just the bonus.
function coverSourceLabel(item) {
  const name = typeof item?.name === 'string' ? item.name.trim() : ''
  if (name) return name
  const type = item?.type
  return type ? type.charAt(0).toUpperCase() + type.slice(1) : null
}

function buildCoverMap(placedItems) {
  const coverMap = new Map()
  for (const item of placedItems) {
    let level = null
    if (FULL_COVER_TYPES.has(item.type)) {
      level = COVER.FULL
    } else if (THREE_QUARTER_COVER_TYPES.has(item.type)) {
      level = COVER.THREE_QUARTER
    } else if (HALF_COVER_TYPES.has(item.type)) {
      level = COVER.HALF
    }
    if (!level) continue
    for (const cell of getOccupiedCells(item)) {
      const key = `${cell.x},${cell.y}`
      if (!coverMap.has(key)) {
        coverMap.set(key, { level, item })
      }
    }
  }
  return coverMap
}

// First interior cell (ray order, so nearest the attacker) covered by `level`.
function firstCoveredCell(cells, coverMap, level) {
  for (const cell of cells) {
    const entry = coverMap.get(`${cell.x},${cell.y}`)
    if (entry && entry.level === level) return entry.item
  }
  return null
}

function buildClosedDoors(placedItems) {
  const closedDoors = new Set()
  for (const item of placedItems) {
    if (item.type === 'door' && !item.open) {
      for (const cell of getOccupiedCells(item)) {
        closedDoors.add(`${cell.x},${cell.y}`)
      }
    }
  }
  return closedDoors
}

function lineHits(cells, test) {
  return cells.some((cell) => test(`${cell.x},${cell.y}`))
}

export function computeCover(attackerPos, targetPos, walls, placedItems) {
  const line = bresenham(attackerPos.gridX, attackerPos.gridY, targetPos.gridX, targetPos.gridY)

    const wallKeys = computeEffectiveWalls(walls, placedItems)
    const coverMap = buildCoverMap(placedItems)
    const closedDoors = buildClosedDoors(placedItems)

  const cells = line.slice(1, -1)

  if (lineHits(cells, (key) => wallKeys.has(key) || closedDoors.has(key))) {
    return { level: COVER.FULL, acBonus: COVER_AC_BONUS[COVER.FULL] }
  }
  // A FULL-tier ITEM (a bookshelf: as tall and wider than a player) blocks
  // exactly like a wall — same tier, with the honest label.
  const fullItem = firstCoveredCell(cells, coverMap, COVER.FULL)
  if (fullItem) {
    return {
      level: COVER.FULL,
      acBonus: COVER_AC_BONUS[COVER.FULL],
      sourceLabel: coverSourceLabel(fullItem),
    }
  }
  const threeQuarterItem = firstCoveredCell(cells, coverMap, COVER.THREE_QUARTER)
  if (threeQuarterItem) {
    return {
      level: COVER.THREE_QUARTER,
      acBonus: COVER_AC_BONUS[COVER.THREE_QUARTER],
      sourceLabel: coverSourceLabel(threeQuarterItem),
    }
  }
  const halfItem = firstCoveredCell(cells, coverMap, COVER.HALF)
  if (halfItem) {
    return {
      level: COVER.HALF,
      acBonus: COVER_AC_BONUS[COVER.HALF],
      sourceLabel: coverSourceLabel(halfItem),
    }
  }

  return { level: COVER.NONE, acBonus: 0 }
}
