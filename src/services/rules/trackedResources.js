
import { getClassFeatures } from '../character/classFeatures.js'

export const ALL_TRACKED_RESOURCES = [
  'currentHitPoints',
  'hitPoints',
  'sorceryPoints',
  'innateSorceryUses',
  'focusPoints',
  'kiPoints',
  'channelDivinityCharges',
  'bardicInspirationUses',
  'wildShapeUses',
  // improve tracked-resource-ghost-keys (case-dup pass, 2026-11-14): the
  // legacy all-lowercase feature-name-derived twins (Second Wind / Action Surge)
  // are RETIRED from the catalog + seed. The camelCase
  // spellings below are canonical: they are the disk automation-id casing
  // (public/data{,/2024}/classes.json "resourceKey": "secondWindUses"), the
  // TrackedResourceInput UI keys (CharClassFeatures.jsx), the short-rest
  // label keys and the direct handler lane (tacticalMindHandler,
  // restRules-shortRest). The former lowercase consumer — the
  // automationInfoBuilder derivation (extra_action/initiative) — now routes
  // through the shared src/services/shared/usesKey.js helper (2026-11-15
  // convergence), so it derives this same camelCase casing too.
  // extraActionHandler writes that runtime row
  // itself on first press (null-tolerant `?? usesMax` gate) and
  // SHORT_REST_RESOURCES re-arms it; a seed row was never required.
  'secondWindUses',
  'actionSurgeUses',
  'actionSurgeUsedThisRound',
  'ragePoints',
  'layOnHandsPool',
  'preserveLifePool',
  'gloriousDefenseUses',
  'superiorityDice',
  'psionicEnergy',
  'telekineticThrustUses',
  'arcaneRecoveryLevels',
  'naturalRecoverySlots',
  'arcaneWardHp',
  'arcaneWardMax',
  'sorcerousRestorationUses',
  'uncannyMetabolismUses',
  'rageOfTheGodsUses',
  'warPriestUses',
  'luckyPoints',
  'divineInterventionUses',
  'wholenessOfBodyUses',
  'adrenalineRushUses',
  'naturesVeilUses',
  'favoredEnemyUses',
  'stonecunningUses',
  'stonesEnduranceUses',
  'stormsThunderUses',
  'tirelessUses',
  'moonlightStepUses',
  'dreadAmbushUses',
  'cosmicOmenUses',
  // CLA-364 BUG-A: tranceOfOrderUses removed — handler-owned null-as-available
  // latch (warpingImplosionUses pattern); the seed here persisted a grant-time
  // 0 that killed the free once-per-Long-Rest use (see addRestorationAndTranceResources).
  'shortRestHitDice',
  'spell_slots_level_1',
  'spell_slots_level_2',
  'spell_slots_level_3',
  'spell_slots_level_4',
  'spell_slots_level_5',
  'spell_slots_level_6',
  'spell_slots_level_7',
  'spell_slots_level_8',
  'spell_slots_level_9',
  'tamedSurgeUses',
   'featsOfChaosUses',
   'mysticArcanumLevel6',
   'mysticArcanumLevel7',
   'mysticArcanumLevel8',
   'mysticArcanumLevel9',
   'isDead',
    '_Steps_of_the_Fey_freeCastCount',
    'healinglightPool',
 ]

const SPELL_SLOT_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9]

// ── Fan-out ownership classification (improve tracked-resource-ghost-keys,
// 2026-11-14 pass — completes the 03e419d35 Pool-key gate) ──────────────────
// Every key computeTrackedResources can create (or LONG_REST_RESOURCES can
// null-re-arm) now falls into exactly one class:
//
// (1) UNIVERSAL — seeded for every character: currentHitPoints, hitPoints,
//     spell_slots_level_1..9, shortRestHitDice. These are core sheet lanes
//     the long/short-rest batches and slot consumers read for ALL characters
//     (a 0 slot row is truthful — the slot ladder genuinely exists at 0);
//     they are not ghosts and keep their unconditional seed + re-arm.
//
// (2) STATICALLY_OWNABLE (GATED_TRACKED_KEYS below) — ownership is decided by
//     a class / subclass / patron / feat / trait / automation predicate that
//     computeTrackedResources already evaluates at load. Seeded ONLY for the
//     owners (CLA-364/03e419d35 owned-only idiom): a non-owner bucket carries
//     ZERO of these keys — no `sorceryPoints: 0`, `ragePoints: 0`,
//     `gloriousDefenseUses: 0`… ghosts fan via the first full-store POST.
//     Key absence is a first-class state in every read path (useTrackedResource
//     .resolveCurrent store → _trackedResources → maxGetter; every handler
//     fallback is `?.current ?? max`/`|| max`-shaped — audited repo-wide).
//     restRules-longRest.js imports this list: a long rest skips the null
//     re-fan for a gated key the resting character does NOT carry in
//     `_trackedResources`, while owners (whose seed put the key in the
//     bucket) keep their byte-identical null re-arm.
//
// (3) HANDLER_OWNED_LATCH (HANDLER_OWNED_LATCH_KEYS below) — never seeded in
//     `_trackedResources`, even for their owners; the value is written
//     lazily by the spending handler and read `stored ?? uses` (null/absent =
//     re-armed/free use). Their CLA-364 lesson (tranceOfOrderUses: a
//     grant-time 0-seed poisoned the store and charged the free
//     once-per-Long-Rest use 5 SP) forbids seeding. They CANNOT be gated by
//     `key in _trackedResources` in the long-rest batch — the OWNER's bucket
//     also lacks the key, so the guard would silently retire the owner's only
//     CLA-130 re-arm ("a latch missing from the LR reset lists dies
//     permanently"). Their unconditional null fan-out is therefore KEPT BY
//     DESIGN (the null-row cost is noise the Admin viewer shows; the dead-use
//     cost of removing it is a regression class already litigated four times:
//     CLA-096/099/130/364).

// Class (2): seeded owned-only; the long-rest re-arm guard reads this list.
export const GATED_TRACKED_KEYS = [
  // caster lane — owner = the class/subclass the features/classLevel field proves
  'sorceryPoints',            // features.maxSorceryPoints > 0 (Sorcerer lane)
  'innateSorceryUses',        // features.maxInnateSorcery > 0
  'focusPoints',              // classLevel.focus_points / features.maxFocusPoints > 0 (Monk)
  'kiPoints',                 // mirror of focusPoints (Monk)
  'arcaneRecoveryLevels',     // features.arcaneRecoveryLevels > 0 (Wizard)
  'arcaneWardHp',             // arcane_ward passive present (Abjurer/item grant)
  'arcaneWardMax',            // mirror of arcaneWardHp
  // martial lane — owner = Fighter/Barbarian class+level rows, automation grants
  'secondWindUses',           // computeSecondWindMax > 0 (Fighter; canonical casing)
  'actionSurgeUses',          // resolveActionSurgeMax > 0 (Fighter lv2+; canonical casing)
  'ragePoints',               // resolveRageMax > 0 (Barbarian)
  'superiorityDice',          // computeSuperiorityDiceMax > 0 (Battle Master / Superior Technique)
  'psionicEnergy',            // classLevel.energy.required_major match (Psi Warrior/Soulknife)
  'telekineticThrustUses',    // telekinetic_thrust reaction present (CLA-355)
  'adrenalineRushUses',       // bonus_action_dash specialAction present (UA Thief lane)
  // warlock lane — owner = Warlock + patron identity
  // (S267: the former 'warlockPactMagic' entry is RETIRED — a phantom counter
  // with zero spend-side consumers post-S257; the canonical Pact Magic pool is
  // the universal spell_slots_level_N ladder, never a separate tracked key.)
  'darkOnesLuckUses',         // Fiend patron
  'mysticArcanumLevel6',      // class Warlock + features.arcanumLevels (already conditional)
  'mysticArcanumLevel7',
  'mysticArcanumLevel8',
  'mysticArcanumLevel9',
  '_Steps_of_the_Fey_freeCastCount', // 2024 Archfey lv3+ w/ automation grant
  // divine lane — owner = Paladin/Cleric/Bard identities
  'channelDivinityCharges',   // features.maxChannelDivinity > 0
  'bardicInspirationUses',    // class Bard (W1(a) min-1 floor: seeds ≥1 for owners)
  'layOnHandsPool',           // class Paladin (03e419d35)
  'gloriousDefenseUses',      // class Paladin
  'preserveLifePool',         // Life-domain Cleric (03e419d35)
  'divineInterventionUses',   // Cleric lv10+
  'warPriestUses',            // class Cleric (fix#336S value gate; key now gated too)
  // primal lane — owner = Druid/Ranger circles + identity gates + ancestry traits
  'wildShapeUses',            // features.maxWildShapeUses > 0 (Druid)
  'naturalRecoverySlots',     // Druid at/over the per-edition grant level
  'moonlightStepUses',        // Circle of the Moon Druid
  'cosmicOmenUses',           // Circle of the Stars Druid lv6+
  '_Star_Map_freeCastCount',  // Circle of the Stars Druid lv3+
  'naturesVeilUses',          // 2024 Ranger lv14 (fix#134 version guard)
  'favoredEnemyUses',         // class Ranger (fix#346 gate)
  'tirelessUses',             // 2024 Ranger lv10 (fix#134 version guard)
  'stonecunningUses',         // race trait 'Stonecunning' with automation
  'stonesEnduranceUses',      // subrace trait "Stone's Endurance" (Goliath)
  'stormsThunderUses',        // subrace trait "Storm's Thunder" (Goliath)
  // misc lane — owner = automation/feat/class-boost grants
  'sorcerousRestorationUses', // resource_restoration passive present
  'uncannyMetabolismUses',    // features.uncannyMetabolismUses > 0 (TotM Barbarian lv18)
  'luckyPoints',              // 'Lucky' feat present
  'wholenessOfBodyUses',      // Monk lv6+
  'featsOfChaosUses',         // 2024 Wild Magic Sorcery OR feats_of_chaos automation
  // pool lane (03e419d35 — the reference implementation this pass mirrors)
  'healinglightPool',         // Celestial Patron Warlock
]

// Class (3): retained unconditional CLA-130 Long-Rest null re-arm — documented,
// NOT gated (gating them by `in _trackedResources` would retire the owners'
// only re-arm; rationale per family above). Representative registry of the
// load-bearing latches the ghost classification considered and RETIRED from
// gating; the full retained set is "every LONG_REST_RESOURCES key not in
// GATED_TRACKED_KEYS" (pinned by restRules-longRest.test.js).
export const HANDLER_OWNED_LATCH_KEYS = [
  // null-as-available sorcery latches (CLA-364 BUG-A family): a 0-seed kills
  // the free use; null = free use available; never in `_trackedResources`:
  'tranceOfOrderUses', 'warpingImplosionUses', 'restoreBalanceUses',
  'restoreBalanceArmed', 'healingHandsUses',
  // lazy dice-pool ledgers — healingPoolHandler derives '<lowername>Pool' at
  // first use (2024/classes.json Barbarian 'Warrior of the Gods'): even the
  // owner never seeds it, so the LR fan is the ONLY re-arm — ungateable:
  'warriorofthegodsPool',
  // automation-derived uses latches written by their spending handler with the
  // `stored ?? uses` fallback (disk resourceKey or feature-name derivation):
  'rageOfTheGodsUses', 'zealousPresenceUses', 'intimidatingPresenceUses',
  'psychicVeilUses', 'dreadAmbushUses', 'tamedSurgeUses', 'thiefsReflexesUses',
  '_celestialRevelationUses', 'indomitableUses', 'magicalCunningUsed',
  'wildResurgenceReversedThisRest', 'countercharmUses',
  'draconicFlightUsed', 'dragonWingsUses', 'memorizeSpellUsedSinceRest',
  'inspiringLeaderUsedSinceRest',
]

// FS-010: single source of truth for a Fighter's superiority die COUNT.
// Battle Master → level-table dice; non-Battle-Master with the Superior
// Technique fighting style → exactly 1.
function battleMasterDiceMax(playerStats, classLevel, is2024) {
  if (is2024) return classLevel?.superiority_dice || 0
  // fix#346 (#1318) DISCHARGED-STALE-BY-DISK: tiers unchanged. The 5e disk
  // BY-name row classes.json Fighter > subclass 'Battle Master' lv3 'Combat
  // Superiority': "You have four superiority dice, which are d8s... You gain
  // another superiority die at 7th level and one more at 15th level." The
  // rec's 'PHB 11->5/17->6' ladder appears NOWHERE in the 5e disk (no
  // superiority_dice field; the only count text is the lv3 row above). The
  // 2024 disk superiority_dice column (lv7:5, lv15:6, byte-verified) agrees
  // with the same 7/15 law and supplies the 2024 lane via :78.
  if (playerStats.level >= 15) return 6
  if (playerStats.level >= 7) return 5
  return 4
}

// Single source of truth for a Fighter's Second Wind USE COUNT (fix
// bug-5e-fighter-extra-attacks-second-wind-zeroed, mirrors the
// computeActionsurgeMax dual-shape idiom). 2024 reads the disk table verbatim
// (public/data/2024/classes.json top-level second_wind). The 5e table carries
// NO second_wind column, so 5e derives from its own canon: classes.json
// Fighter lv1 'Second Wind': "Once you use this feature, you must finish a
// short or long rest before you can use it again." — exactly ONE use at every
// level (no 5e feature adds uses; the multi-use ladder is 2024-only and rides
// the table branch above).
export function computeSecondWindMax(playerStats) {
  if (playerStats?.class?.name !== 'Fighter') return 0
  if (playerStats.rules === '2024') {
    // fixpass#18 family twin shape (classRules2024 getSecondWind): the 2024
    // disk authors second_wind on EVERY Fighter row (20/20, starting at 2 —
    // never 0), so inside this Fighter-only branch an absent face is a CORRUPT
    // row, not a grant: loud console.error + honest zero, never a silent fold.
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level)
    const authoredUses = classLevel?.second_wind
    if (authoredUses == null) {
      console.error('[trackedResources] computeSecondWindMax: refusing to fabricate — the level-matching class_levels entry authors no second_wind (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredUses, ')')
      return 0
    }
    return authoredUses
  }
  return 1
}

export function computeSuperiorityDiceMax(playerStats) {
  if (playerStats?.class?.name !== 'Fighter') return 0
  const is2024 = playerStats.rules === '2024'
  const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level)
  const majorName = playerStats.class.major?.name || playerStats.class.subclass?.name
  if (majorName === 'Battle Master') {
    return battleMasterDiceMax(playerStats, classLevel, is2024)
  }
  if (playerStats.class.fightingStyles?.includes('Superior Technique')) return 1
  return 0
}

function addCoreResources(resources, { playerStats }) {
  // Class A (no-fallback law) — the MAX-HP face of the same corrupt-row family
  // (the landed siblings in this file: the shortRestHitDice LEVEL guard below
  // and resolveArcaneWardMax's LEVEL/INT guards; the idiom is
  // summonSpiritHandler.js:650 / attackRollBonuses.js:333): the retired
  // `|| 0` tail FOLDED a missing/NaN max HP (NaN is falsy) into a fabricated
  // {0,0} hitPoints/currentHitPoints bucket. The face is reachable: the rules
  // engine stamps playerStats.hitPoints = getHitPoints(...) (rules.js
  // getPlayerStats, BEFORE this compute via rulesFactory.js:145) and a corrupt
  // level makes it NaN — the fabricated bucket then made the character
  // unhealable and combat-entry-dead, persisted by the first full-store POST.
  // Validate-first: non-finite → loud console.error + honest refusal — seed
  // NEITHER hitPoints nor currentHitPoints (the keys stay ABSENT, never a
  // fabricated 0). The rest of addCoreResources CONTINUES — spell slots and
  // shortRestHitDice are independent faces (an early return here would skip
  // them). Rules-true finite max HP (0 included — finite is data) rides
  // unchanged.
  if (!Number.isFinite(playerStats.hitPoints)) {
    console.error('[trackedResources] addCoreResources: refusing to seed hitPoints — max HP is missing or NaN (class:', playerStats.class?.name, 'raw:', playerStats.hitPoints, ')')
  } else {
    const hitPoints = playerStats.hitPoints
    resources.hitPoints = { current: hitPoints, max: hitPoints }
    resources.currentHitPoints = { current: hitPoints, max: hitPoints }
  }

  for (const level of SPELL_SLOT_LEVELS) {
    const key = `spell_slots_level_${level}`
    const max = playerStats.spellAbilities?.[key] ?? 0
    resources[key] = { current: max, max }
  }

  // Class A (no-fallback law) — the LEVEL face of the short-rest hit-dice seed
  // (the landed LEVEL-face idiom: summonSpiritHandler.js:650 /
  // attackRollBonuses.js:333): the retired `|| 0` tail FABRICATED a 0
  // hit-dice pool on a missing/corrupt level — reachable via the UPLOAD lane,
  // which persisted characters with no level validation (readAndParseUploads
  // checks only JSON+name; the server guard missingCharacterSections omitted
  // level until 2026-12-29 — pre-fix on-disk rows keep this face reachable). Validate-first: non-finite → loud console.error + seed NOTHING for
  // this key (honest refusal, zero writes — the key stays ABSENT, never a
  // fabricated 0); the rest of addCoreResources has already run (hitPoints and
  // the spell-slot ladder are separate faces, untouched). Rules-true finite
  // levels ride unchanged.
  if (!Number.isFinite(playerStats.level)) {
    console.error('[trackedResources] addCoreResources: refusing to seed shortRestHitDice — the character level is missing or corrupt (class:', playerStats.class?.name, 'raw level:', playerStats.level, ')')
    return
  }
  const shortRestHitDice = playerStats.level
  resources.shortRestHitDice = { current: shortRestHitDice, max: shortRestHitDice }
}

function resolveArcaneWardMax(playerStats) {
  const hasArcaneWard = playerStats.automation?.passives?.some(p => p.type === 'arcane_ward' || (p.type === 'passive_rule' && p.effect === 'arcane_ward'))
  // Ownership is the arcane_ward passive grant itself (class-agnostic by
  // design — an item/subclass passive grants the ward for any class). No ward
  // -> null, which the GATED_TRACKED_KEYS seed site reads as "not owned"
  // (a numeric 0 would be a legal owned ward max under a negative INT).
  if (!hasArcaneWard) return null
  // Class A (no-fallback law) + family direct-row shape (the resolveFocusPointsMax
  // validate-first idiom directly below): the hasArcaneWard gate above confirms the
  // passive is present, so a non-finite here can ONLY be a corrupt/missing Intelligence
  // row — never a never-granted ward. The pre-fix `|| 0` tail FABRICATED a 0 INT term into
  // the load-time arcaneWardMax/arcaneWardHp pool seed. Validate-first: non-finite → loud
  // console.error + honest refusal, seeds NOTHING (return null — the corrupt face never
  // seeds a fabricated max). Rules-true 0/negative INT is finite and folds unchanged.
  const intMod = Number(playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus)
  if (!Number.isFinite(intMod)) {
    console.error('[trackedResources] resolveArcaneWardMax: refusing to seed the arcane ward — the Intelligence modifier is missing or corrupt on an arcane_ward holder (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus, ')')
    return null
  }
  // Class A (no-fallback law) — the LEVEL face of the same corrupt-row family
  // (the INT guard above is the closest sibling; the landed LEVEL-face idiom
  // is summonSpiritHandler.js:650 / attackRollBonuses.js:333): the UPLOAD lane
  // persists characters with no level validation, and `(2 * undefined) +
  // intMod` = NaN would seed the load-time arcaneWardMax/arcaneWardHp pool
  // with a NaN max. Validate-first: non-finite → loud console.error + honest
  // refusal (return null — seeds NOTHING for the ward, the corrupt face never
  // seeds a fabricated max). Rules-true finite levels fold unchanged.
  if (!Number.isFinite(playerStats.level)) {
    console.error('[trackedResources] resolveArcaneWardMax: refusing to seed the arcane ward — the character level is missing or corrupt on an arcane_ward holder (class:', playerStats.class?.name, 'raw level:', playerStats.level, ')')
    return null
  }
  return (2 * playerStats.level) + intMod
}

// Owned-only seed helper (improve tracked-resource-ghost-keys, 2026-11-14):
// assigns the pool ONLY when the caller's ownership predicate is true —
// the CLA-364/03e419d35 idiom expressed once instead of an `if` per key
// (also keeps every adder under the lint complexity ceiling).
function seedOwnedPool(resources, owned, key, pool) {
  if (owned) resources[key] = pool
}

function seedOwned(resources, owned, key, value) {
  seedOwnedPool(resources, owned, key, { current: value, max: value })
}

// Validate-first resolver for the Monk Focus seed face (fixpass#480 twin
// family — CLASS C extension of the healingHandler gateMonkHealCommit
// spend-chokepoint finiteness idiom, mirrored at this lane's seed write
// seam + the in-file resolvePsionicEnergyMax seed-gate twin): the `||`
// ladder launders a corrupt-TRUTHY focus_points face into maxFP, and the
// `maxFP > 0` seed gate COERCES it true ('5' > 0, true > 0, [5] > 0) —
// seeding a raw corrupt value into the focusPoints/kiPoints pools (a
// load-time game-state write no downstream guard sees); a face like 'abc'
// skips the seed SILENTLY instead. Validate-first on the authored face (the
// classRules2024.getFocusPoints finiteness-intercept shape):
// Number()-normalize; non-finite → loud console.error + honest refusal —
// the corrupt face seeds NOTHING, and the ladder falls to the
// independently-guarded features rung (2024 getFocusPoints non-finite
// intercept; 5e ki_points derivation) exactly as it does for an ABSENT
// face. Absence stays SILENT here: this lane is class-agnostic (a non-Monk
// row authors no focus_points by rule — the healingHandler
// DATA-SCHEMA-AWARE law; 2024-Monk absence is caught loudly by the sibling
// getFocusPoints gate at the features rung). Finiteness, not typeof.
// Extracted resolver: keeps addCasterResources under the lint complexity
// ceiling (the seedOwnedPool idiom).
function resolveFocusPointsMax(playerStats, features, classLevel) {
  const authoredFP = classLevel?.focus_points
  const authoredFPNum = Number(authoredFP)
  if (authoredFP != null && !Number.isFinite(authoredFPNum)) {
    console.error('[trackedResources] addCasterResources: refusing to seed focusPoints — the level-matching class_levels entry authors a non-finite focus_points (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredFP, ')')
  }
  return (authoredFP != null && Number.isFinite(authoredFPNum) ? authoredFPNum : undefined) || features?.maxFocusPoints || 0
}

function addCasterResources(resources, { playerStats, features, classLevel }) {
  // improve tracked-resource-ghost-keys (owned-only pass, CLA-364/03e419d35
  // idiom): every key in this lane is STATICALLY_OWNABLE — seeded only when
  // the ownership predicate below holds. Non-owners get ZERO keys (absence =
  // unowned in every read path), not `: 0` ghosts.
  const maxSP = features?.maxSorceryPoints || 0
  seedOwned(resources, maxSP > 0, 'sorceryPoints', maxSP)

  const maxIS = features?.maxInnateSorcery || 0
  seedOwned(resources, maxIS > 0, 'innateSorceryUses', maxIS)

  const maxFP = resolveFocusPointsMax(playerStats, features, classLevel)
  seedOwned(resources, maxFP > 0, 'focusPoints', maxFP)
  seedOwned(resources, maxFP > 0, 'kiPoints', maxFP)

  const maxAR = features?.arcaneRecoveryLevels || 0
  seedOwned(resources, maxAR > 0, 'arcaneRecoveryLevels', maxAR)

  const maxWard = resolveArcaneWardMax(playerStats)
  seedOwned(resources, maxWard != null, 'arcaneWardMax', maxWard)
  seedOwned(resources, maxWard != null, 'arcaneWardHp', maxWard)
}

function resolveActionSurgeMax(playerStats, classLevel, is2024) {
  if (playerStats.class?.name !== 'Fighter') return 0
  if (!is2024) return classLevel?.class_specific?.action_surges || 0
  return playerStats.level >= 17 ? 2 : (playerStats.level >= 2 ? 1 : 0)
}

function resolveRageMax(playerStats, classLevel, is2024) {
  if (playerStats.class?.name !== 'Barbarian') return 0
  return is2024
    ? (classLevel?.rages || 0)
    : (classLevel?.class_specific?.rage_count || 0)
}

// Class A loud gate (gated #13 / charter no-fallback law — the
// classRules2024 getter twin shape): the 2024 disk authors energy_die_num
// on all 36 energy rows (integers 4-12), so a MAJOR-MATCHED energy row
// without a valid energy_die_num is corruption, not a rule-derived 0. The
// old `|| 0` folded it silently. Validate-first: one loud console.error +
// honest 0 — the caller's maxPE > 0 seed gate carries the honest face (no
// seed, no ghost key; absence = unowned). An explicit authored 0 stays
// silent via `== null` (only a corrupt absence/NaN fold goes loud).
function resolvePsionicEnergyMax(classLevel, playerStats) {
  const majorName = playerStats.class.major?.name || playerStats.class.subclass?.name
  if (!classLevel?.energy || classLevel.energy.required_major !== majorName) return 0
  const authored = classLevel.energy.energy_die_num
  const dieNum = Number(authored)
  if (authored == null || !Number.isFinite(dieNum)) {
    console.error('[trackedResources] resolvePsionicEnergyMax: refusing to fabricate psionic energy max — the level-matching class_levels entry authors no valid energy_die_num (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authored, ')')
    return 0
  }
  return dieNum
}

// CLA-355: Telekinetic Adept (Psi Warrior lv7) Telekinetic Thrust — once per
// Short or Long Rest (re-arm = null). One use until a rest re-arms it.
function resolveTelekineticThrustMax(playerStats) {
  const hasTelekineticThrust = (playerStats.automation?.reactions ?? [])
    .some(a => a.type === 'telekinetic_thrust')
  return hasTelekineticThrust ? 1 : 0
}

function resolveAdrenalineRushMax(playerStats) {
  const hasAdrenalineRush = (playerStats.automation?.specialActions ?? [])
    .some(a => a.effect === 'bonus_action_dash')
  return hasAdrenalineRush ? (playerStats.proficiency || 0) : 0
}

function addMartialResources(resources, { playerStats, classLevel, is2024 }) {
  // improve tracked-resource-ghost-keys (owned-only pass): all STATICALLY
  // OWNABLE — see GATED_TRACKED_KEYS. Owner rows seed their formula value
  // when the lane's data exists; the ownership predicate decides. The 5e
  // table carries no top-level second_wind column (that read zeroed every
  // 5e Fighter's pool — fix bug-5e-fighter-extra-attacks-second-wind-zeroed),
  // so the shared computeSecondWindMax resolver owns both ruleset shapes.
  const maxSW = computeSecondWindMax(playerStats)
  if (maxSW > 0) {
    resources.secondWindUses = { current: maxSW, max: maxSW }
  }
  // CASE-DUP RETIRED (2026-11-14 criteria pass): the old
  // all-lowercase Second Wind twin seed fanned a second casing of the same
  // latch into every bucket. No consumer reads that twin — Second Wind
  // spends through the disk resourceKey 'secondWindUses' (classes.json 5e
  // :5560 / 2024 :4512, healingHandler, tacticalMindHandler, CharSheet
  // handlers, ShortRestModal). camelCase is canonical; twin deleted.

  const maxAS = resolveActionSurgeMax(playerStats, classLevel, is2024)
  if (maxAS > 0) {
    resources.actionSurgeUses = { current: maxAS, max: maxAS }
  }
  // CASE-DUP RETIRED: the all-lowercase Action Surge twin (feature-name derivation casing) is
  // no longer SEEDED. Its one live consumer — extraActionHandler spending the
  // automationInfoBuilder-derived resourceKey (diverse.js derives through the
  // shared helper: 'Action Surge'->'actionSurgeUses' since the 2026-11-15
  // uses-key convergence) — is null-tolerant (`getRuntimeValue
  // ?? usesMax`) and writes its own runtime row on first press, re-armed by
  // SHORT_REST_RESOURCES. The UI/tracked lane canonicalizes on camelCase
  // 'actionSurgeUses' (CharClassFeatures TrackedResourceInput).
  // NOTE: seeded value here stays byte-identical for owners; only the twin
  // seed and its registry entry were removed.

  const maxRage = resolveRageMax(playerStats, classLevel, is2024)
  if (maxRage > 0) {
    resources.ragePoints = { current: maxRage, max: maxRage }
  }

  const maxSD = computeSuperiorityDiceMax(playerStats)
  if (maxSD > 0) {
    resources.superiorityDice = { current: maxSD, max: maxSD }
  }

  const maxPE = resolvePsionicEnergyMax(classLevel, playerStats)
  if (maxPE > 0) {
    resources.psionicEnergy = { current: maxPE, max: maxPE }
  }

  const maxTT = resolveTelekineticThrustMax(playerStats)
  if (maxTT > 0) {
    resources.telekineticThrustUses = { current: maxTT, max: maxTT }
  }

  // Ownership = the bonus_action_dash grant itself (a holder with a missing
  // proficiency datum keeps the key at {0,0} — ownership, not value, decides
  // presence, mirroring the layOnHandsPool owner-with-no-level arm).
  const adrenalineOwner = (playerStats.automation?.specialActions ?? [])
    .some(a => a.effect === 'bonus_action_dash')
  if (adrenalineOwner) {
    const maxAR = resolveAdrenalineRushMax(playerStats)
    resources.adrenalineRushUses = { current: maxAR, max: maxAR }
  }
}

function matchesPatron(playerStats, names) {
  return names.includes(playerStats.class?.major?.name) || names.includes(playerStats.class?.subclass?.name)
}

function addFiendBlessing(resources, { playerStats, isWarlock, charisma, is2024 }) {
  const isFiendPatron = isWarlock && matchesPatron(playerStats, ['Fiend', 'Fiend Patron'])
  // improve tracked-resource-ghost-keys (owned-only pass): Fiend-owned key —
  // non-Fiend buckets now carry NO darkOnesLuckUses row.
  // fix#346 (#1532): seed per the disk BY-name rows, ruleset-split.
  // 5e/classes.json Warlock > subclass 'Fiend' lv6 'Dark One's Own Luck':
  // "Once you use this feature, you can't use it again until you finish a
  // short or long rest." -> EXACTLY ONE use, no CHA-scaled pool.
  // 2024/classes.json Warlock > major 'Fiend Patron' lv6 'Dark One's Own
  // Luck': "Uses = Charisma modifier (minimum once). Regain on Long Rest."
  // -> CHA-scaling seed belongs to the 2024 ruleset ONLY.
  const maxDOL = isFiendPatron ? (is2024 ? Math.max(charisma?.bonus || 0, 1) : 1) : 0
  if (isFiendPatron) {
    resources.darkOnesLuckUses = { current: maxDOL, max: maxDOL }
  }
}

function arcanumPool(levelUses) {
  const value = levelUses || 0
  return { current: value, max: value }
}

function addArcanumResources(resources, { features, isWarlock }) {
  // S267 (Class E): this function's former `warlockPactMagic` seed lived here —
  // a PHANTOM counter, retired repo-wide: S257 (#1305) retired its only writer
  // (beguilingDefenses now spends the canonical spell_slots_level_N ladder via
  // findPactSlotLevel), and its only remaining reader (magicalCunningHandler)
  // read it off `playerStats.resources`, a field NEVER assigned in src
  // (rulesFactory stamps _trackedResources) — a dead read. The key has zero
  // consumers: no seed, no ALL_TRACKED_RESOURCES/GATED_TRACKED_KEYS entry, no
  // LONG_REST_RESOURCES membership. Pact Magic slots ARE tracked — by the
  // universal spell_slots_level_N lane seeded in addCoreResources.

  // Mystic Arcanum: one free cast per long rest for levels 6-9
  if (isWarlock && features?.arcanumLevels) {
    resources.mysticArcanumLevel6 = arcanumPool(features.arcanumLevels.level6)
    resources.mysticArcanumLevel7 = arcanumPool(features.arcanumLevels.level7)
    resources.mysticArcanumLevel8 = arcanumPool(features.arcanumLevels.level8)
    resources.mysticArcanumLevel9 = arcanumPool(features.arcanumLevels.level9)
  }
}

function addPatronPoolResources(resources, { playerStats, isWarlock, charisma, is2024 }) {
  // Healing Light: Celestial Patron dice pool (1 + warlock level dice).
  // improve tracked-resource-ghost-keys (CLA-364 idiom, :411-417): the key is
  // seeded ONLY when owned. The old unconditional seed fan-ed
  // `healinglightPool: 0` into every non-Celestial bucket (persisted by the
  // first full-store POST after campaign-select). Key absence is a
  // first-class state in every read path (useTrackedResource.resolveCurrent
  // store → _trackedResources → maxGetter; null-tolerant).
  const isCelestialPatron = isWarlock && matchesPatron(playerStats, ['Celestial Patron'])
  if (isCelestialPatron) {
    const maxHealingLight = 1 + (playerStats.level || 0)
    resources.healinglightPool = { current: maxHealingLight, max: maxHealingLight }
  }

  const isWarlockArchfey = isWarlock && matchesPatron(playerStats, ['Archfey Patron'])
  const hasStepsOfTheFey = (playerStats.automation?.bonusActions ?? []).some(a => a.type === 'steps_of_the_fey')
  // fix#346 (#1533): explicit disk floor. 2024/classes.json Warlock > major
  // 'Archfey Patron' lv3 'Steps of the Fey': "You can cast Misty Step
  // without expending a spell slot a number of times equal to your Charisma
  // modifier (minimum of once), and you regain all expended uses when you
  // finish a Long Rest" (automation.uses_expression 'CHA modifier_min_1').
  // The rec's lv6 floor is REFUTED by the disk BY-name row: the grant sits
  // at lv3 (2024 majors grant at lv3). 5e/classes.json carries NO 'Steps of
  // the Fey' row at ANY level (grep: sole file hit is 2024/classes.json) ->
  // 5e seeds 0, the tireless/naturesVeil version-guard idiom (fix#134).
  const stepsAllowed = isWarlockArchfey && is2024 && playerStats.level >= 3 && hasStepsOfTheFey
  // Owned-only (GATED_TRACKED_KEYS): the latch belongs to the 2024-Archfey
  // lv3+ grant; every other bucket gets NO key (its handler read path is
  // `featureFreeCastCount ?? uses` — null/absent = re-armed, and only an
  // owner ever mounts the Steps row that spends it).
  if (stepsAllowed) {
    const maxStepsOfTheFey = Math.max(charisma?.bonus || 0, 1)
    resources._Steps_of_the_Fey_freeCastCount = { current: maxStepsOfTheFey, max: maxStepsOfTheFey }
  }
}

function addWarlockResources(resources, ctx) {
  const isWarlock = ctx.playerStats.class?.name === 'Warlock'
  const scoped = { ...ctx, isWarlock }
  addFiendBlessing(resources, scoped)
  addArcanumResources(resources, scoped)
  addPatronPoolResources(resources, scoped)
}

function addChannelAndInspiration(resources, { playerStats, features, charisma }) {
  // Owned-only pass (GATED_TRACKED_KEYS): feature-driven keys appear only
  // when the feature actually grants them.
  const maxCD = features?.maxChannelDivinity || 0
  if (maxCD > 0) {
    resources.channelDivinityCharges = { current: maxCD, max: maxCD }
  }

  const isBard = playerStats.class?.name === 'Bard'
  if (isBard) {
    // W1(a) minimum-1 floor (owner ruling SESSION 20; the sibling maxGD/maxWP
    // seed floors below — same Math.max(bonus || 0, 1) shape): BI's max is
    // "Charisma modifier (minimum of once)" (both rulesets' Bardic
    // Inspiration text), so a CHA≤10 bard seeds the floored 1, never the raw
    // 0/-1. Seed-time only: the floor lands in the load-DERIVED
    // `_trackedResources` (rulesFactory.js) — stored runtime buckets win
    // every read (`stored ?? max` handler lanes, useTrackedResource
    // resolveCurrent store-first) and are never rewritten by the seed; an
    // existing stored-0 bard is lifted by the rest re-seed floor
    // (restRules-shortRest.js addFontOfInspirationUpdates).
    const maxBI = Math.max(charisma?.bonus || 0, 1)
    resources.bardicInspirationUses = { current: maxBI, max: maxBI }
  }
}

function addPaladinDivineResources(resources, { playerStats, charisma }) {
  const isPaladin = playerStats.class?.name === 'Paladin'
  // improve tracked-resource-ghost-keys (CLA-364 idiom): owned-only seed —
  // non-paladins no longer fan `layOnHandsPool: 0` into their buckets.
  if (isPaladin) {
    const maxLoH = 5 * (playerStats.level || 0)
    resources.layOnHandsPool = { current: maxLoH, max: maxLoH }
  }

  const maxGD = isPaladin ? Math.max(charisma?.bonus || 0, 1) : 0
  // Owned-only pass: Glorious Defense is a Paladin reaction (extend the
  // layOnHandsPool gate above — same class predicate).
  if (isPaladin) {
    resources.gloriousDefenseUses = { current: maxGD, max: maxGD }
  }
}

function addClericDivineResources(resources, { playerStats }) {
  const isCleric = playerStats.class?.name === 'Cleric'
  // Owned-only pass (GATED_TRACKED_KEYS): Divine Intervention is a lv10
  // cleric feature — below grant / off-class the key is ABSENT.
  seedOwned(resources, isCleric && playerStats.level >= 10, 'divineInterventionUses', 1)

  const isLifeDomain = (playerStats.class?.major?.name === 'Life Domain') || (playerStats.class?.subclass?.name === 'Life Domain')
  // improve tracked-resource-ghost-keys (CLA-364 idiom): owned-only seed —
  // non-Life-clerics no longer fan `preserveLifePool: 0` into their buckets.
  if (isCleric && isLifeDomain) {
    const maxPL = 5 * (playerStats.level || 0)
    resources.preserveLifePool = { current: maxPL, max: maxPL }
  }

  const wis = playerStats.abilities?.find(a => a.name === 'Wisdom')
  // War Priest is a cleric domain resource — gate like sibling pools above
  // (fix#336S/#1531: was seeded for EVERY class, shadowing non-clerics with a
  // phantom {current:1,max:1} pool; improve ghost-keys pass: the value gate
  // becomes a KEY gate — non-clerics now carry no row at all, and the
  // CLA-382 long-rest "superset" null re-arm only fires for clerics, whose
  // seed puts the key in `_trackedResources`).
  // WIS read mirrors the sibling wisGatedPool guard (:606) — a Wisdom entry
  // present but bonus-less must not Math.max(undefined, 1) -> NaN; the
  // Math.max floor-of-once (rule-defined) still applies.
  const maxWP = isCleric ? Math.max(wis?.bonus || 0, 1) : 0
  seedOwned(resources, isCleric, 'warPriestUses', maxWP)
}

function addDivineResources(resources, ctx) {
  addChannelAndInspiration(resources, ctx)
  addPaladinDivineResources(resources, ctx)
  addClericDivineResources(resources, ctx)
}

function addRangerPrimalResources(resources, { playerStats, wis, is2024 }) {
  const isRanger = playerStats.class?.name === 'Ranger'
  // fix#134 (#1533): RULESET-GATED — Tireless/"Nature's Veil" rows exist
  // ONLY in the 2024 disk (public/data/2024/classes.json Ranger class_levels
  // lv10 'Tireless' / lv14 "Nature's Veil"). 5e/classes.json Ranger lv10 is
  // 'Hide in Plain Sight'/'Natural Explorer' and lv14 is 'Favored Enemy'/
  // 'Vanish' — no row either edition-side, so a 5e Ranger seeds 0
  // (version-guard house idiom, featsOfChaosResources :373). Consumers that
  // honor the seeded pool: tirelessHandler.js/naturesVeilHandler.js read
  // playerStats._trackedResources[key].current as the authoritative max.
  // improve tracked-resource-ghost-keys (owned-only pass): all three are
  // STATICALLY OWNABLE Ranger keys — non-Ranger buckets now carry none of
  // them (GATED_TRACKED_KEYS).
  const naturesVeilAllowed = isRanger && is2024 && playerStats.level >= 14
  if (naturesVeilAllowed) {
    resources.naturesVeilUses = wisGatedPool(wis)
  }

  // fix#346 (#1532): Favored Enemy is a ranger resource — gate like the
  // warPriest sibling above (:276, fix#336S idiom); improve ghost-keys pass
  // widens the value gate to a KEY gate.
  // Disk: 2024/classes.json Ranger class_levels carry the count BY-level
  // (lv1 favored_enemy:2 ... lv17:6, byte-verified); 5e/classes.json Ranger
  // has no favored_enemy field (class_specific.favored_enemies is TYPES
  // known, not uses). Non-Rangers carry NO row, never a phantom >=1 pool.
  if (isRanger) {
    // Schema-aware favored_enemy read (gated.md item 8 twin — mirrors the
    // landed CharClassFeatures.jsx display gate for this SAME pool, whose cap
    // this seed must match): the 2024 disk authors favored_enemy on EVERY
    // Ranger row, so an absent face is a CORRUPT row — loud refusal + honest
    // floor; the 5e disk authors zero rows (the 2014 Favored Enemy grants no
    // use-count) — a rule-true absence rides the honest floor SILENTLY
    // (KEEP-WITH-EVIDENCE, byte-identical to the pre-fix `|| 0` face).
    const authored = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level)?.favored_enemy
    if (is2024 && authored == null) {
      console.error('[trackedResources] Ranger favored_enemy is missing — refusing to fabricate (the 2024 disk authors it on every Ranger row):', playerStats.name, playerStats.level)
    }
    const favoredEnemyMax = Math.max(1, authored || 0)
    resources.favoredEnemyUses = { current: favoredEnemyMax, max: favoredEnemyMax }
  }

  const tirelessAllowed = isRanger && is2024 && playerStats.level >= 10
  if (tirelessAllowed) {
    resources.tirelessUses = wisGatedPool(wis)
  }
}

// WIS-gated use pool: max(WIS bonus, 1). Callers gate the key itself on the
// circle/class/level owner predicate (GATED_TRACKED_KEYS) before assigning.
function wisGatedPool(wis) {
  const value = Math.max(wis?.bonus || 0, 1)
  return { current: value, max: value }
}

function addDruidPrimalResources(resources, { playerStats, features, wis, is2024 }) {
  // Owned-only pass (GATED_TRACKED_KEYS): Druid-circle identities decide the
  // keys; non-Druids carry none of these rows.
  const maxWS = features?.maxWildShapeUses || 0
  seedOwned(resources, maxWS > 0, 'wildShapeUses', maxWS)

  const isDruid = playerStats.class?.name === 'Druid'
  // fix#134 (#1532): half-level recovery is ROUNDING-RULESET-AWARE per the
  // disk rows — 5e/classes.json Druid 'Land' lv2 'Natural Recovery':
  // "combined level that is equal to or less than half your druid level
  // (rounded up)" -> CEIL (lv5 = 3; old floor seeded 2, captured pre-fix).
  // 2024/classes.json 'Circle of the Land' lv6: "combined levels equal to or
  // less than half your Druid level" — no round-up clause; integer slot
  // levels <= half -> FLOOR (lv7 = 3). Grant level per row (5e lv2,
  // 2024 lv6): below grant the key is ABSENT (the feature is not owned yet).
  const nrLevel = playerStats.level || 0
  const maxNR = isDruid
    ? (is2024
      ? (nrLevel >= 6 ? Math.floor(nrLevel / 2) : 0)
      : (nrLevel >= 2 ? Math.ceil(nrLevel / 2) : 0))
    : 0
  seedOwned(resources, maxNR > 0, 'naturalRecoverySlots', maxNR)

  const isMoonCircle = isDruid && matchesPatron(playerStats, ['Circle of the Moon'])
  seedOwnedPool(resources, isMoonCircle, 'moonlightStepUses', wisGatedPool(wis))

  // #1532-b DISPROVEN-BYTE-CITED: disk law for cosmicOmenUses IS the WIS
  // gate — 2024/classes.json Circle of the Stars lv6 'Cosmic Omen': "You can
  // use this Reaction a number of times equal to your Wisdom modifier
  // (minimum of once), and you regain all expended uses when you finish a
  // Long Rest" + automation.uses_expression "WIS modifier". The ONE-per-Long-
  // Rest law governs a DIFFERENT key: exactly one omen roll arms
  // cosmicOmenEffect each Long Rest (restRules-longRest.js
  // resetStarMapOnLongRest :519-535). Capping this seed to 1 would
  // contradict the disk; consumers honor max (cosmicOmenHandler.js :11-31,
  // TrackedResourceInput.jsx max={max} :13).
  const isStarsCircle = isDruid && matchesPatron(playerStats, ['Circle of the Stars'])
  seedOwnedPool(resources, isStarsCircle && playerStats.level >= 6, 'cosmicOmenUses', wisGatedPool(wis))

  // Star Map free-cast latch: owned-only like cosmicomen (the disk grant is
  // lv3; resetStarMapOnLongRest re-writes the owner's value at LR anyway).
  seedOwnedPool(resources, isStarsCircle && playerStats.level >= 3, '_Star_Map_freeCastCount', wisGatedPool(wis))
}

function hasAncestralTrait(playerStats, traitName, fromSubrace) {
  const traits = (fromSubrace ? playerStats.race?.subrace?.traits : playerStats.race?.traits) || []
  return traits.some(t => t.name === traitName && t.automation)
}

function addAncestralPrimalResources(resources, { playerStats }) {
  // Owned-only pass (GATED_TRACKED_KEYS): ancestry-trait keys appear only in
  // buckets whose race/subrace actually carries the automated trait.
  if (hasAncestralTrait(playerStats, 'Stonecunning', false)) {
    const maxSC = playerStats.proficiency || 0
    resources.stonecunningUses = { current: maxSC, max: maxSC }
  }

  if (hasAncestralTrait(playerStats, "Stone's Endurance", true)) {
    const maxSE = playerStats.proficiency || 0
    resources.stonesEnduranceUses = { current: maxSE, max: maxSE }
  }

  if (hasAncestralTrait(playerStats, "Storm's Thunder", true)) {
    const maxST = playerStats.proficiency || 0
    resources.stormsThunderUses = { current: maxST, max: maxST }
  }
}

function addPrimalResources(resources, ctx) {
  addDruidPrimalResources(resources, ctx)
  addRangerPrimalResources(resources, ctx)
  addAncestralPrimalResources(resources, ctx)
}

function addRestorationAndTranceResources(resources, { playerStats, features }) {
  const hasRestoration = (playerStats.automation?.passives ?? [])
    .some(a => a.type === 'resource_restoration')
  // Owned-only pass (GATED_TRACKED_KEYS): the passive grant is the ownership.
  if (hasRestoration) {
    resources.sorcerousRestorationUses = { current: 1, max: 1 }
  }

  // CLA-364 BUG-A: tranceOfOrderUses is deliberately NOT seeded here — see
  // HANDLER_OWNED_LATCH_KEYS (class (3)): handler-owned null-as-available
  // latch, null = free use available, Long Rest null re-arm via
  // LONG_REST_RESOURCES (restRules-constants.js). A 0-seed at grant time
  // poisoned the store (seeded once per campaign load, App.jsx:327; persisted
  // by every full-store POST; applyServerOverride re-applied the stuck 0), so
  // the first-press null-as-available fallback in tranceOfOrderHandler never
  // fired and the free once-per-Long-Rest use cost 5 SP. Mirrors the
  // warpingImplosionUses pattern.

  const maxUM = (features?.uncannyMetabolismUses || 0)
  if (maxUM > 0) {
    resources.uncannyMetabolismUses = { current: maxUM, max: maxUM }
  }
}

function addLuckyAndMonkResources(resources, { playerStats }) {
  const isLucky = (playerStats.feats || []).some(f =>
    f?.toLowerCase?.().includes('lucky')
  )
  // Owned-only pass (GATED_TRACKED_KEYS): the feat IS the ownership; a holder
  // with a missing proficiency datum keeps the {0,0} row.
  if (isLucky) {
    const maxLP = playerStats.proficiency || 0
    resources.luckyPoints = { current: maxLP, max: maxLP }
  }

  const isMonk = playerStats.class?.name === 'Monk'
  if (isMonk && playerStats.level >= 6) {
    resources.wholenessOfBodyUses = { current: 1, max: 1 }
  }
}

function addFeatsOfChaosResources(resources, { playerStats, is2024 }) {
  const isWildMagic = playerStats.class?.subclass?.name === 'Wild Magic Sorcery'
  const isWildMagic2024 = is2024 && isWildMagic
  const hasFeatsOfChaos = (playerStats.automation?.specialActions ?? []).some(a => a.type === 'feats_of_chaos') ||
    (playerStats.automation?.passives ?? []).some(a => a.type === 'feats_of_chaos')
  // Owned-only pass (GATED_TRACKED_KEYS): 2024-subclass OR automation grant
  // is the ownership (the class-agnostic automation arm stays — a stamped
  // feats_of_chaos entry owns the latch regardless of class).
  if (isWildMagic2024 || hasFeatsOfChaos) {
    resources.featsOfChaosUses = { current: 1, max: 1 }
  }
}

function addMiscResources(resources, ctx) {
  addRestorationAndTranceResources(resources, ctx)
  addLuckyAndMonkResources(resources, ctx)
  addFeatsOfChaosResources(resources, ctx)
}

export function computeTrackedResources(playerStats) {
  if (!playerStats) return {}
  const features = getClassFeatures(playerStats)
  const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level)
  const ctx = {
    playerStats,
    features,
    classLevel,
    is2024: playerStats.rules === '2024',
    charisma: playerStats.abilities?.find(a => a.name === 'Charisma'),
    wis: playerStats.abilities?.find(a => a.name === 'Wisdom'),
  }
  const resources = {}

  addCoreResources(resources, ctx)
  addCasterResources(resources, ctx)
  addMartialResources(resources, ctx)
  addWarlockResources(resources, ctx)
  addDivineResources(resources, ctx)
  addPrimalResources(resources, ctx)
  addMiscResources(resources, ctx)

  return resources
}

export function applyServerOverride(computedResources, serverData) {
  if (!serverData || typeof serverData !== 'object') return { ...computedResources }
  const merged = { ...computedResources }
  for (const [key, serverValue] of Object.entries(serverData)) {
    if (key in merged) {
      if (serverValue != null) {
        merged[key] = { ...merged[key], current: serverValue }
      }
    } else if (ALL_TRACKED_RESOURCES.includes(key)) {
      if (serverValue != null) {
        merged[key] = { current: serverValue, max: serverValue }
      }
    }
  }
  return merged
}

export function trackedResourcesToStoreEntries(trackedResources) {
  const entries = {}
  for (const [key, { current }] of Object.entries(trackedResources)) {
    entries[key] = current
  }
  return entries
}
