import { rollD20 } from '../dice/diceRoller.js'
import { getMonsterData, getMonsterImageUrl } from '../npcs/monsterUtils.js'
import { resolveMonsterIRV } from '../npcs/monsterIrvUtils.js'
import { getMonsterSaveBonuses } from './encounterToInitiative.js'
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { isCreaturePresent, sortCreaturesForBoard, clearInitiativeArrival } from '../combat/creaturePresence.js'
import { monsterSpeedToFeet } from '../combat/turnState.js'

function parseInitBonus(monster) {
    const initStr = monster.initiative_details
    if (!initStr) return 0
    const match = initStr.match(/^([+-]\d+)/)
    return match ? parseInt(match[1], 10) : 0
}

// Players only: a fresh board never carries NPC rows. Bare "+NPC" placeholders
// are combat-time spawns (addNpc) — no Clear rebuild re-bakes them
// (backlog 2026-11-18: the closing-board placeholder count used to be re-seeded
// here, so a bookkeeping slot survived Clear and poisoned the victory bank).
function setupCreatures(characters, getName) {
    const creatureList = characters.map((character) => {
        return {
            name: getName(character.name),
            type: 'player',
            initiative: '',
            targetName: null,
            concentration: null,
        }
    })
    creatureList.sort((a, b) => a.name.localeCompare(b.name))
    return creatureList
}

function addNpc(combatSummary) {
    const maxNpcNum = combatSummary.creatures
        .filter(c => c.type === 'npc')
        .reduce((max, c) => {
            const match = c.name.match(/^NPC (\d+)$/)
            return match ? Math.max(max, parseInt(match[1])) : max
        }, 0)
    const nextNum = maxNpcNum + 1
    combatSummary.creatures.push({
        name: `NPC ${nextNum}`,
        type: 'npc',
        initiative: '',
        targetName: null,
        ac: 10,
        resistances: [],
        immunities: [],
        concentration: null,
        maxHp: 10,
        currentHp: 10,
        saveBonuses: {},
    })
    return nextNum
}

function removeNpc(combatSummary, creatureName) {
    combatSummary.creatures = combatSummary.creatures.filter(c => c.name !== creatureName)
}

// ── Split-party presence ────────────────────────────────────────────────────
// The `away` flag semantics live in services/combat/creaturePresence.js
// (own module: component tests partial-mock this service, and consumers of
// the predicate must always get the real one). Navigation below skips away
// rows; the mount merge parks them at the back via sortCreaturesForBoard.

// Split-party law: navigation walks only PRESENT creatures. When the active
// creature itself is away or unknown (GM split mid-its-turn), the seam moves
// to its nearest present neighbour WITHOUT a round increment — the round was
// never completed. A fully degenerate board (nobody present) falls back to
// the degenerate-board full-list walk so the tracker never stalls on `undefined`.
function getNextCreatureName(combatSummary, activeCreatureName) {
    const all = combatSummary.creatures
    const present = all.filter(isCreaturePresent)
    const list = present.length ? present : all
    const idx = list.findIndex(c => c.name === activeCreatureName)
    if (idx === -1) {
        const allIdx = all.findIndex(c => c.name === activeCreatureName)
        const neighbour = (allIdx >= 0 ? all.slice(allIdx + 1) : []).find(isCreaturePresent)
        return { newActiveName: (neighbour || list[0]).name, roundIncrement: false }
    }
    if (idx < list.length - 1) {
        return { newActiveName: list[idx + 1].name, roundIncrement: false }
    }
    return { newActiveName: list[0].name, roundIncrement: true }
}

function getPreviousCreatureName(combatSummary, activeCreatureName) {
    const all = combatSummary.creatures
    const present = all.filter(isCreaturePresent)
    const list = present.length ? present : all
    const idx = list.findIndex(c => c.name === activeCreatureName)
    if (idx === -1) {
        const allIdx = all.findIndex(c => c.name === activeCreatureName)
        const neighbour = (allIdx >= 0 ? all.slice(0, allIdx) : all).filter(isCreaturePresent).pop()
        return { newActiveName: (neighbour || list[list.length - 1]).name, roundDecrement: false }
    }
    if (idx > 0) {
        return { newActiveName: list[idx - 1].name, roundDecrement: false }
    }
    return { newActiveName: list[list.length - 1].name, roundDecrement: true }
}

function isPreviousDisabled(combatSummary, activeCreatureName) {
    if (!combatSummary) return false
    const firstPresent = combatSummary.creatures.find(isCreaturePresent)
    return activeCreatureName === firstPresent?.name && combatSummary.round === 1
}

// Stamp a GM-entered initiative onto the row and re-sort the board. Split-party
// law (creaturePresence.js): an away row holds no slot, so stamping one is
// refused outright (the card input is already disabled — this keeps the service
// honest for any caller, bug-away-card-initiative-input-resurrects-slot), and
// the re-sort goes through sortCreaturesForBoard (present-first, away-last)
// instead of a raw initiative sort that could un-park an away row to
// mid-board (same law as the mount-merge lane below).
function setInitiative(combatSummary, creatureName, value) {
    const creature = combatSummary.creatures.find(c => c.name === creatureName)
    if (!creature || !isCreaturePresent(creature)) return
    creature.initiative = value
    // GM manual stamp is not a rejoin landing — void any leftover arrival tie
    // key so later equal-value ties fall back to the native name order.
    clearInitiativeArrival(creature)
    sortCreaturesForBoard(combatSummary)
}

function rollNpcInitiative(combatSummary, creatureName) {
    const creature = combatSummary.creatures.find(c => c.name === creatureName)
    if (!creature || creature.type !== 'npc') return null
    const bonus = creature.initiativeBonus || 0
    const roll = rollD20()
    const total = roll + bonus
    creature.initiative = String(total)
    sortCreaturesForBoard(combatSummary)
    return { roll, bonus, total }
}

// Phantasmal Creatures: halve HP for Bestial Spirit and Fey Spirit when summoned via the feature
// Check all player creatures for phantasmal tracking
function resolvePhantasmalHp(combatSummary, creature, hp) {
    if (!['Bestial Spirit', 'Fey Spirit'].includes(creature.name)) return hp
    for (const pc of combatSummary.creatures) {
        if (pc.type !== 'player') continue
        const phantasmalList = getRuntimeValue(pc.name, '_phantasmalCreatures_list')
        if (Array.isArray(phantasmalList) && phantasmalList.includes(creature.name)) {
            return Math.floor(hp / 2)
        }
    }
    return hp
}

async function applyNpcMonsterData(combatSummary, creatureIndex, monster, campaignNpcs) {
    const creature = combatSummary.creatures[creatureIndex]
    if (!creature) return
    creature.ac = typeof monster.armor_class === 'number'
        ? monster.armor_class
        : (console.error(`[AC] Monster "${creature.name}" has no armor_class defined. Defaulting to 10.`), 10)
    const irv = resolveMonsterIRV(monster)
    creature.resistances = irv.resistances
    creature.immunities = irv.immunities
    creature.vulnerabilities = irv.vulnerabilities
    creature.initiativeBonus = monster.initiative_details ? parseInt(monster.initiative_details) || 0 : 0
    const hp = resolvePhantasmalHp(combatSummary, creature, monster.hit_points || 10)
    creature.maxHp = hp
    creature.currentHp = hp
    creature.saveBonuses = getMonsterSaveBonuses(monster)
    // MN-015: keep size in sync with monster data so maneuver size gates work on +NPC creatures.
    creature.size = monster.size || creature.size
    // CLA-303: keep monsterType in sync with monster data so Turn Undead
    // eligibility resolves without a client-side name lookup.
    creature.monsterType = monster.type || creature.monsterType
    // Movement-budget parity (see encounterToInitiative join): the authored
    // walk speed (feet) rides onto the row so the card's economy strip shows
    // the real denominator instead of the 30 ft default.
    creature.speed = monsterSpeedToFeet(monster) || creature.speed
    const matchedNpc = campaignNpcs.find(n => n.name?.toLowerCase() === creature.name.toLowerCase())
    if (matchedNpc?.imagePath) {
        creature.imagePath = matchedNpc.imagePath
    }
}

async function renameNpc({ combatSummary, oldName, newName, campaignNpcs, setNpcImages, campaignName }) {
    const idx = combatSummary.creatures.findIndex(c => c.name === oldName)
    if (idx === -1) return
    combatSummary.creatures[idx].name = newName
    const monster = await getMonsterData(newName, campaignNpcs)
    if (monster) {
        await applyNpcMonsterData(combatSummary, idx, monster, campaignNpcs)
    }
    if (setNpcImages) {
        const url = await getMonsterImageUrl(newName, campaignNpcs, campaignName)
        setNpcImages(prev => {
            const next = { ...prev }
            delete next[oldName]
            next[newName] = url
            return next
        })
    }
}

function setTarget(combatSummary, creatureName, targetName) {
    const idx = combatSummary.creatures.findIndex(c => c.name === creatureName)
    if (idx === -1) return
    combatSummary.creatures[idx].targetName = targetName || null
}

function clearCombat(characters, getName) {
    const creatures = setupCreatures(characters, getName)
    return { round: 1, creatures }
}

// ── Skeleton player-row HP re-bake (backlog 2026-12-04 heal descent) ───────
// The campaign-select fallback bake (App.jsx enter seam) runs before the
// rules engine has hydrated computedStats, so a fresh board can persist
// `1/1` SKELETON player rows (the bake's `|| 1` last resort). Every consumer
// that reads cs-row HP instead of the bucket-first resolver then paints
// near-dead faces — the interleave family filed as bug-heal-picker-
// interleaved-hp-pair. When the truth becomes available (enter-seam bucket
// adoption, roster stats hydration, or the Initiative mount merge re-baking a
// stored board), every player row STILL carrying the skeleton bake is
// rewritten to the true bucket-first value. Bucket-first order (owner law
// 2026-12-04): `currentHitPoints` bucket > `hitPoints` bucket > roster/
// character stats > the caller's fallback (the bakes' `|| 1` last resort).
// 0 is a legitimate HP (downed), so each half resolves through a finite-
// number check, never truthiness. Rows whose maxHp is NOT the skeleton 1 are
// advanced/engine truth and are NEVER touched; second-turn transport rows
// keep their granted shape; and this lane only ever returns NEW
// combatSummary rows — it never writes a character bucket. Returns null when
// nothing changed, which is what makes every caller one-shot and storm-free:
// after a successful write no row still matches the fingerprint.
function hpNumber(value) {
    if (value == null || value === '') return null
    const num = Number(value)
    return Number.isFinite(num) ? num : null
}

// Reads one stored value along a key path without optional-chain branching
// (the complexity ceiling bites when a bucket-first ladder chains ?./??).
function pick(obj, path) {
    let node = obj
    for (const key of path) {
        if (node == null) return null
        node = node[key]
    }
    return node
}

// First usable stored number in precedence order — null when none carries
// truth ('' / non-numeric / absent are the app's no-data fingerprint).
function firstHpNumber(...candidates) {
    for (const candidate of candidates) {
        const num = hpNumber(candidate)
        if (num !== null) return num
    }
    return null
}

function readHpBucket(creatureName) {
    return {
        currentHitPoints: getRuntimeValue(creatureName, 'currentHitPoints'),
        hitPoints: getRuntimeValue(creatureName, 'hitPoints'),
    }
}

// Raw bucket-first HP pair for one player row (no display suppression — the
// resolveLiveTargetHp max-only interleave law is the DISPLAY lane; a re-bake
// here resolves every half to its strongest available truth so the persisted
// row never stays a fabricated skeleton). The ONLY stats tier is the caller's
// `computedStats` field — the live rules-engine output (flat `hitPoints` /
// `currentHitPoints`; there is no `computedStats.hp` object, and the historic
// bake read a dead path leaving every row at the `|| 1` skeleton — backlog
// 2026-12-04 root cause). RAW character files are NOT passed here at the
// enter seam: they can carry stale embedded computedStats snapshots and stale
// top-level hitPoints/currentHitPoints mirrors (73-vs-103 witnessed live
// 2026-12-04) — the seam passes only ADOPTED BUCKETS, and the hydration lane
// passes the enriched characters once the engine has recomputed them.
// `maxHp` null ⇒ no max truth at all — the row is left alone (a
// current-without-max must never mint an invalid current > max pair).
function resolvePlayerRowHpTruth(character, bucket, fallbackCurrentHp, fallbackMaxHp) {
    const statsCurrent = pick(character, ['computedStats', 'currentHitPoints'])
    const statsMax = pick(character, ['computedStats', 'hitPoints'])
    const bucketCurrent = pick(bucket, ['currentHitPoints'])
    const bucketMax = pick(bucket, ['hitPoints'])
    const maxHp = firstHpNumber(bucketMax, statsMax, fallbackMaxHp)
    const currentHp = firstHpNumber(bucketCurrent, bucketMax, statsCurrent, statsMax, maxHp, fallbackCurrentHp)
    return { currentHp, maxHp }
}

function rebakePlayerRowsWithHpTruth(summary, characters, getName, readBucket = readHpBucket) {
    if (!summary || !Array.isArray(summary.creatures)) return null
    let changed = false
    const creatures = summary.creatures.map((row) => {
        // Only rows still carrying the skeleton bake qualify — maxHp === 1 is
        // the `|| 1` fingerprint a real character max never reaches.
        if (row.type !== 'player' || row.secondTurn || row.maxHp !== 1) return row
        const character = characters.find((ch) => getName(ch.name) === row.name)
        // No row-value fallbacks here: the row IS the skeleton under test —
        // its own 1/1 must never masquerade as truth. maxHp null ⇒ no max
        // truth at all ⇒ leave the skeleton standing.
        const truth = resolvePlayerRowHpTruth(character, readBucket(row.name), null, null)
        // No max truth anywhere ⇒ keep the skeleton byte-identical (minting
        // a current over a fabricated max is exactly the fake the fingerprint
        // exists to catch); the stats-hydration lane re-bakes it later.
        if (truth.maxHp === null) return row
        if (truth.currentHp === row.currentHp && truth.maxHp === row.maxHp) return row
        changed = true
        return { ...row, currentHp: truth.currentHp, maxHp: truth.maxHp }
    })
    return changed ? { ...summary, creatures } : null
}

function mergeCombatSummaryWithCharacters(initialSummary, characters, getName) {
    if (!initialSummary?.creatures) {
        const creatures = setupCreatures(characters, getName)
        return { round: 1, creatures }
    }
    const creatureNameSet = new Set(initialSummary.creatures.map(c => c.name))
    const mergedCreatures = initialSummary.creatures
        .filter(c => {
            if (c.type !== 'player') return true
            // CLA-360: Thief's-Reflexes "(Second Turn)" rows are synthetic transport —
            // their name is suffixed (never a character file), so the ghost-player name
            // match must not evict them. Keep them while the holder is still a campaign
            // character; an orphaned row (holder gone) is a zombie and drops.
            if (c.secondTurn) return characters.some(ch => getName(ch.name) === c.holderName)
            return characters.some(ch => getName(ch.name) === c.name)
        })
        .map(c => {
        if (c.type === 'player') {
            const character = characters.find(ch => getName(ch.name) === c.name)
            // Second-turn rows have no character file by design — normalize them like
            // players (preserve granted shape) so the monster-default leg never stamps
            // phantom HP 10/10 onto the holder's transport row.
            if (character || c.secondTurn) {
                return { ...c, initiative: c.initiative ?? '', targetName: c.targetName ?? null, concentration: c.concentration ?? null }
            }
        }
        return { ...c, initiative: c.initiative ?? '', concentration: c.concentration ?? null, currentHp: c.currentHp ?? c.maxHp ?? 10, maxHp: c.maxHp ?? 10, saveBonuses: c.saveBonuses || {} }
    })
    const newPlayerCreatures = characters
        .filter(ch => !creatureNameSet.has(getName(ch.name)))
        .map(ch => ({
            name: getName(ch.name),
            type: 'player',
            initiative: '',
            targetName: null,
            concentration: null,
        }))
    mergedCreatures.push(...newPlayerCreatures)
    sortCreaturesForBoard({ creatures: mergedCreatures })
    const merged = { round: initialSummary.round, creatures: mergedCreatures }
    // FW 2026-11-09 improve: the mount used to return only {round, creatures}, silently
    // DISCARDING a seeded/baked activeCreatureName — the GM's mount POST then wiped the
    // pointer from the server mirror and the highlight fell to the per-client fallback.
    // Preserve it when it names a row that survived this merge (a (Second Turn) twin
    // counts via its own synthetic name, which the holder filter above already kept);
    // a pointer naming an evicted row is dropped (the mount falls back by design).
    if (mergedCreatures.some(c => c.name === initialSummary.activeCreatureName)) {
        merged.activeCreatureName = initialSummary.activeCreatureName
    }
    // Loot-ledger name stamp (backlog 2026-12-06 BK): the saved-encounter name
    // the EB join stamped onto the board must survive the mount merge — the
    // same silent-discard bug the activeCreatureName block above fixed, or the
    // first Initiative visit would silently downgrade later Loot Awarded rows
    // back to the generic label mid-encounter. A board without a stamp mints
    // nothing (generic-label law).
    if (initialSummary.encounterName) {
        merged.encounterName = initialSummary.encounterName
    }
    // Skeleton-row HP re-bake (backlog 2026-12-04 heal descent, owner ruling
    // "re-bake route"): a stored board baked at campaign-select before the
    // rules engine hydrated carries `1/1` skeleton player rows, and this
    // mount-merge re-POSTed them verbatim — every cs-row-reading consumer
    // then painted near-dead faces (the interleave family of bug-heal-picker-
    // interleaved-hp-pair). The merge runs against the SETTLED roster (the
    // mount guard defers an unsettled one), so re-bake those rows bucket-
    // first here (`currentHitPoints` > `hitPoints` > stats > row value)
    // before the mount authors the board. Rows combat already advanced past
    // keep the engine's truth (fingerprint law); nothing matches ⇒ the same
    // object returns and the mount POST stays byte-identical. This lane only
    // writes combatSummary rows — it never touches a character bucket.
    return rebakePlayerRowsWithHpTruth(merged, characters, getName) || merged
}

export {
    parseInitBonus,
    setupCreatures,
    addNpc,
    removeNpc,
    getNextCreatureName,
    getPreviousCreatureName,
    isPreviousDisabled,
    setInitiative,
    rollNpcInitiative,
    applyNpcMonsterData,
    renameNpc,
    setTarget,
    clearCombat,
    mergeCombatSummaryWithCharacters,
    rebakePlayerRowsWithHpTruth,
}
