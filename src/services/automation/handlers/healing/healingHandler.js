import { rollExpression, rollExpressionMaximized } from '../../../dice/diceRoller.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { getClassFeatures } from '../../../character/classFeatures.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { applyHealingDirectly, logHealingToSSE } from '../../common/healingRoll.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximizationForTarget, hasRerollHealingOnes, markFortifiedHealthUsed, hasTacticalShift } from '../../../combat/automation/automationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getHitDieSize, computeHitDieRecovery } from '../../../rules/effects/restRules.js';
import { computeDurableHitDieFloor } from '../../../rules/effects/restRules-constants.js';
import { resolveDiceExpression, evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { characterFileName } from '../../../campaign/characterFileName.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { resolveLiveTargetHp } from './liveTargetHp.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';
// Split-party presence gate (creaturePresence.js) — the SAME predicate the
// canonical collector getCsAndTargets folds ("away PCs hold no slot and are not
// valid targets"). Its own module so this lane always gets the REAL predicate
// even where tests partial-mock initiativeService. The touch picker's range
// seam is fail-open (owner law: maps are optional) — it can NEVER be what
// excludes an away hero; the presence gate is.
// bug-heal-candidate-builders-include-away-heroes.
import { isCreaturePresent } from '../../../combat/creaturePresence.js';

async function fetchTargetCharacterData(targetName, campaignName) {
    try {
        const encodedCampaign = encodeURIComponent(campaignName);
        // Canonical create recipe ('_'-sanitized, case-preserved) — the old
        // lowercase-dash guess 404'd for every multi-word PC name (same bug
        // class as bug-character-delete-sanitizer-mismatch).
        const response = await fetch(`/api/campaigns/${encodedCampaign}/${encodeURIComponent(characterFileName(targetName))}`);
        if (response.ok) {
            return await response.json();
        }
    } catch (error) {
        // Return null on failure
        console.warn('[healingHandler] Target character data unavailable:', error);
    }
    return null;
}

function infoPopup(action, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation.type,
            description,
        },
    };
}

function rollHeal(expression, maximize, rerollOnes) {
    if (maximize) return rollExpressionMaximized(expression);
    if (rerollOnes) return rollExpression(expression, { rerollOnes: true });
    return rollExpression(expression);
}

function rollDisplay(rollResult, maximize, rerollOnes) {
    if (maximize) return 'maximized';
    if (rerollOnes) return 'rerolled ones';
    return rollResult.rolls.join(', ');
}

function healDesc(actualHeal) {
    return actualHeal > 0 ? `Regained ${actualHeal} HP` : 'Already at full HP';
}

function usesKeyFor(action, auto) {
    return auto.resourceKey || getRuntimeUsesKey(action.name);
}

async function markFortifiedIfHealed(playerStats, campaignName, actualHeal, bonusDetails) {
    if (actualHeal > 0 && bonusDetails?.some(d => d.name === 'Fortified Health')) {
        await markFortifiedHealthUsed(playerStats, campaignName);
    }
}

// fixpass#1084 (owner ruling 2026-12-22): Disciple of Life — the disk's only
// 'bonus_healing' author (public/data/2024/classes.json, bonusExpression '2 +
// spell_slot_level') — adds 2 + the spell's level to hit points restored BY A
// SPELL of 1st level or higher. Feature-heals are NOT spells and must not
// receive the bonus. This file IS the feature-heal lane (HANDLER_MAP routes
// only the 'healing'/'self_healing' automation types here, and every disk
// author of those types is a feature — Hand of Healing, Second Wind,
// Wholeness of Body, Healing Hands, the Healer feat's tend, Battle Medic's
// kit — none carries a spell), while handle()'s `auto.slotLevel || 1`
// (no feature row carries a slot) fed a fabricated level 1 to the bonus
// resolver: 2 + 1 = 3 landed on every feature heal. The spell-cast lane
// (spellCastService's resolveGenericHeal) is where the bonus belongs — it
// carries the real spell + slot and fires with the real level. Gate: strip
// the spell-scoped bonus from this lane's resolution. Feature-heals lose
// ONLY that bonus — Fortified Health and every other non-spell-scoped
// contribution stands (ruling: nothing else changes).
const SPELL_ONLY_HEALING_BONUS_NAME = 'Disciple of Life';

function resolveFeatureHealBonuses(playerStats, { slotLevel, campaignName }) {
    const { totalBonus, details } = resolveHealingBonusesWithDetails(playerStats, { slotLevel, campaignName });
    let spellScopedTotal = 0;
    const featureDetails = [];
    for (const detail of details) {
        if (detail.name === SPELL_ONLY_HEALING_BONUS_NAME) {
            spellScopedTotal += detail.amount;
        } else {
            featureDetails.push(detail);
        }
    }
    return { totalBonus: totalBonus - spellScopedTotal, details: featureDetails };
}

// Exported for the 5e Healer-feat kit-stabilize lane (owner ruling "i new disk
// row", SESSION 10 2026-12-15): the kit-possession gate is ONE law with one
// definition — the kit-stabilize handler reuses this predicate rather than
// duplicating the inventory scan (no-duplication law).
export function hasHealersKit(playerStats) {
    const allItems = [...(playerStats.inventory?.equipped || []), ...(playerStats.inventory?.backpack || [])];
    return allItems.some(item => {
        const name = typeof item === 'string' ? item : (item.name || '');
        return name.toLowerCase().includes("healer's kit") || name.toLowerCase().includes("healer kit");
    });
}

async function resolveTargetHitDieSize(targetStats, targetName, playerStats, campaignName) {
    let hitDieSize = getHitDieSize(targetStats);

    // If no hit die found and target is different from healer, fetch target character data
    if (!hitDieSize && targetName !== playerStats.name) {
        const targetData = await fetchTargetCharacterData(targetName, campaignName);
        if (targetData) {
            const classIndex = targetData.class?.index || targetData.class;
            if (classIndex) {
                const is2024 = targetData.rules === '2024';
                const classes = await (await fetch(`/api/data/classes${is2024 ? '2024' : ''}`)).json();
                const classEntry = classes.find(c => c.index === classIndex || c.name === classIndex);
                hitDieSize = parseInt((classEntry?.hit_point_die || 'd8').replace(/[^0-9]/g, ''), 10) || 8;
            }
        }
    }
    return hitDieSize || 8;
}

// Ally-lane max-HP truth (bug-heal-ally-lane-healer-frame-clamp): the ally
// lanes of this file used to call applyHealingDirectly WITHOUT the 5th
// targetMaxHp argument, so healingRoll.js's `targetMaxHp ?? playerStats.hitPoints`
// fallback clamped the ALLY's heal against the HEALER's HP frame while
// currentHp came from the ally's runtime bucket — over/under-heal, negative
// delta possible. Resolution mirrors the canonical HP-truth order (hpModifier.js
// modifyHitPoints + massHealHandler.js resolveTargetMaxHp): a PC's
// combatSummary row is a 1/1 placeholder (campaign-select re-seed), so the
// player max is the runtime 'hitPoints' bucket key with the row's maxHp as
// fallback; monsters carry their max on the row. Returns undefined when
// neither source carries a max — the caller passes that through and
// healingRoll's SELF-law fallback governs (documented residual face; never
// fabricate a fallback here).
function resolveTargetMaxHp(targetName, campaignName) {
    const row = getCombatSummary(campaignName)?.creatures?.find(c => c.name === targetName);
    const rowMax = row?.maxHp != null ? Number(row.maxHp) : NaN;
    if (row && row.type !== 'player' && Number.isFinite(rowMax)) return rowMax;
    const storedMax = getRuntimeValue(targetName, 'hitPoints', campaignName);
    if (storedMax != null && storedMax !== '' && Number.isFinite(Number(storedMax))) return Number(storedMax);
    if (Number.isFinite(rowMax)) return rowMax;
    return undefined;
}

// Healer-feat tend latch (benefit 2 disk text: "The creature can't regain hit
// points from this feat again until it finishes a short or long rest"). The
// SP-091 Prayer-of-Healing idiom (prayerOfHealingLatch.js /
// restRules-longRest.js prayerOfHealingAffected): the latch lives on the
// TARGET's own runtime store under a static key and is cleared ONLY by that
// creature's own rest — the literal key is registered in SHORT_REST_NULL_FLAG_KEYS
// (restRules-shortRest.js) AND the long-rest resetFlags batch
// (restRules-longRest.js), the disk text naming both seams. Monsters have no
// rest seam in the app (rest UI is char-sheet-only), so a tended monster's
// latch persists — rules-honest (the text lifts it on a rest; a monster never
// takes one). The restRules lists carry the literal (their registry idiom —
// every key there is a literal); this export is the writer-side single source.
export const HEALER_KIT_TENDED_KEY = 'healerKitTended';

// The 'healer_kit' token's target-derived addend (owner formula ruling
// 2026-12-14): the target's MAXIMUM number of Hit Dice. Resolution order —
// no fabrication; unresolvable stays unresolvable (null → the tend lane
// supplies no binding → the token survives verbatim → the lane's existing
// roll-null console.error refusal fires):
//   - self: playerStats.level — 5e law: a character gains one Hit Die per
//     level (PHB ch.8 level table / ch.9 level-up: "roll your Hit Die"), so
//     a PC's maximum Hit Dice count equals its level.
//   - monster row: the combatSummary row's monsterIndex (stamped by the join
//     lane encounterToInitiative.js and the summon lane monsterSummon.js) →
//     monsters.json hit_dice (all 636 disk rows are 'Nd…'-shaped, e.g.
//     "3d8", "12d8 + 12") → the leading die count.
//   - PC: the character file's level via fetchTargetCharacterData (the same
//     idiom resolveTargetHitDieSize uses above).
// Custom-NPC rows (npcCombatService.buildNPCCreature) carry neither
// monsterIndex nor a hit-die face → unresolvable → loud refusal, never a
// guessed addend.
async function resolveTargetMaxHitDice(targetName, playerStats, campaignName) {
    if (targetName === playerStats.name) {
        return Number.isFinite(playerStats.level) ? playerStats.level : null;
    }
    const row = getCombatSummary(campaignName)?.creatures?.find(c => c.name === targetName);
    if (row?.monsterIndex) {
        const monsters = await loadMonsters();
        const hitDice = monsters.find(m => m.index === row.monsterIndex)?.hit_dice;
        const match = String(hitDice ?? '').trim().match(/^(\d+)d/i);
        if (match) return parseInt(match[1], 10);
        return null;
    }
    const targetData = await fetchTargetCharacterData(targetName, campaignName);
    if (targetData && Number.isFinite(targetData.level)) return targetData.level;
    return null;
}

// Healer-feat tend detection: the disk expression's 'healer_kit' token is the
// feat's marker — the only disk expression carrying it (public/data/feats.json
// '1d6 + 4 + healer_kit'; the 2024 feat's 'healer_kit' is a TAG, not a token).
function isHealerKitTendExpression(auto) {
    return typeof auto.healExpression === 'string' && auto.healExpression.includes('healer_kit');
}

// Benefit-2 latch gate for the tend face: a latched target refuses BEFORE any
// roll — refusal log row + popup, zero side effects (no roll, no heal, no
// latch mutation). Returns the refusal popup, or null when the tend proceeds.
function healerKitLatchRefusal(action, isHealerKitTend, targetName, campaignName) {
    if (!isHealerKitTend) return null;
    if (!getRuntimeValue(targetName, HEALER_KIT_TENDED_KEY, campaignName)) return null;
    const why = `${targetName} can't regain hit points from this feat again until it finishes a short or long rest.`;
    logFeatureRefusal(campaignName, { featureName: action.name, characterName: targetName, reason: 'healer_kit_latched', why });
    return infoPopup(action, why);
}

// The 'healer_kit' token's binding: the target's maximum number of Hit Dice,
// or undefined when unresolvable — the token then survives verbatim and the
// lane's refusal seam fires loudly (never a fabricated 0).
async function buildHealerKitTokens(targetName, playerStats, campaignName) {
    const maxHitDice = await resolveTargetMaxHitDice(targetName, playerStats, campaignName);
    return Number.isFinite(maxHitDice) ? { healerKit: maxHitDice } : undefined;
}

async function handleHealersKit(action, auto, playerStats, campaignName, characters) {
    if (!hasHealersKit(playerStats)) {
        return infoPopup(action, `${action.name} requires a Healer's Kit.`);
    }

    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || playerStats.name;

    // Try to find target in the _characters prop first (player _characters with computedStats)
    const targetChar = (characters || []).find(c => c.name === targetName);
    const targetStats = targetChar?.computedStats || targetChar || playerStats;
    const hitDieSize = await resolveTargetHitDieSize(targetStats, targetName, playerStats, campaignName);

    const targetHitDice = Number(getRuntimeValue(targetName, 'shortRestHitDice', campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom): a
    // non-numeric shortRestHitDice bucket coerces to NaN through Number(), and
    // `NaN < 1` is FALSE — the gate below would PASS and the decrement write at
    // the end of this handler would store Math.max(0, NaN − 1) = NaN. The
    // default leg is provably finite (literal 0), so non-finite can ONLY be a
    // corrupt stored bucket. Refuse loudly with the gate's own popup, ZERO
    // writes (this gate has no refusal-log row to suppress). Finiteness, not typeof.
    if (!Number.isFinite(targetHitDice)) {
        console.error('[healingHandler] Refusing healer-kit heal — stored shortRestHitDice is not a finite number:', targetName);
        return infoPopup(action, `${targetName} has no hit dice remaining.`);
    }
    if (targetHitDice < 1) {
        return infoPopup(action, `${targetName} has no hit dice remaining.`);
    }

    const maximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
    const rerollOnes = hasRerollHealingOnes(playerStats);
    const rollResult = rollHeal(`1d${hitDieSize}`, maximize, rerollOnes);
    if (!rollResult) {
        console.error(`[healingHandler] ${action.name}: rollExpression returned null for 1d${hitDieSize}`);
        return null;
    }

    const profBonus = playerStats.proficiency || 0;
    const healAmount = rollResult.total + profBonus;

    const { newHp, maxHp, actualHeal } = applyHealingDirectly(playerStats, targetName, healAmount, campaignName, resolveTargetMaxHp(targetName, campaignName));

    const rollInfo = `1d${hitDieSize}=${rollResult.total} (${rollDisplay(rollResult, maximize, rerollOnes)})`;

    logHealingToSSE(campaignName, {
        targetName,
        sourceName: action.name,
        actualHeal,
        newHp,
        maxHp,
        rollInfo,
        maximize: false,
        healingName: action.name,
        bonusDetails: [],
        skipPopup: true,
    });

    const remainingHitDice = Math.max(0, targetHitDice - 1);
    await setRuntimeValue(targetName, 'shortRestHitDice', remainingHitDice, campaignName, true);

    const formula = `1d${hitDieSize} + ${profBonus}`;
    const description = `${action.name} on ${targetName}: ${formula} = ${healAmount} — ${healDesc(actualHeal)} (${remainingHitDice} hit dice remaining).`;

    return infoPopup(action, description);
}

// CLA-159: returns the armed initiative-card target (CLA-160 lane) or null —
// no silent self-default; callers present a picker or self-heal explicitly.
async function resolveArmedMonkHealTarget(playerStats, campaignName) {
    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    return targetInfo?.target?.name || null;
}

// Touch-range (5 ft) creature picker, mirroring the verified Healing Light
// healingPool lane (CLA-163): self remains selectable. Eligibility gating is
// presence/range/liveness only — the HP it DISPLAYS resolves bucket-first (liveTargetHp)
// because heal writes never move the cs row (EH 2026-11-13 drift law).
async function collectTouchTargets(cs, playerStats) {
    if (!cs?.creatures?.length) return [];
    const targets = [];
    for (const creature of cs.creatures) {
        // Split-party law (getCsAndTargets / §236 / §598): an away PC holds no
        // slot and is NOT a valid target. The gate runs BEFORE the self-
        // short-circuit and the (fail-open) 5 ft range seam — an away hero is
        // never a candidate, and the range check can never be what excludes
        // one. bug-heal-candidate-builders-include-away-heroes: the pre-fix
        // picker listed away heroes as touch-heal candidates.
        if (!isCreaturePresent(creature)) continue;
        if (creature.name === playerStats.name || await isWithinRange(playerStats.name, creature.name, 5)) {
            targets.push({ name: creature.name, type: creature.type, ...resolveLiveTargetHp(creature) });
        }
    }
    return targets;
}

async function markFortifiedHealthIfApplied(actualHeal, bonusDetails, playerStats, campaignName) {
    if (actualHeal <= 0) return;
    if (bonusDetails.some(d => d.name === 'Fortified Health')) {
        await markFortifiedHealthUsed(playerStats, campaignName);
    }
}

function resolveMonkHealRoll({ action, playerStats, targetName, campaignName, martialArtsDie, wisModifier, slotLevel }) {
    const rerollOnes = hasRerollHealingOnes(playerStats);
    const maximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
    const rollResult = rollHeal(`1d${martialArtsDie}`, maximize, rerollOnes);
    if (!rollResult) {
        console.error(`[healingHandler] ${action.name}: monk rollExpression returned null for 1d${martialArtsDie}`);
        return null;
    }
    const { totalBonus: bonusHeal, details: bonusDetails } = resolveFeatureHealBonuses(playerStats, { slotLevel, campaignName });
    return { rerollOnes, maximize, rollResult, bonusHeal, bonusDetails, healAmount: rollResult.total + wisModifier + bonusHeal };
}

// CLA-092 canonical choke: combatants apply via applyHealingToTarget (clamps at
// target max on the combatSummary entry); out-of-combat falls back to direct write.
// MM 2026-11-14 (negative-heal fix): the application leg MUST clamp against the
// SAME row the commit gate resolved (resolveMonkHealGateRow — SSE-adopted cache
// first, dispatch snapshot fallback). `cs` is the combat context captured when
// the feature click dispatched; a mid-dwell board echo that lifts the live row
// max above the target's HP while the snapshot row still sits BELOW it (a 1/1
// fan-out placeholder under a bucket-current target — bug-hoh-negative-heal-
// stale-snapshot-clamp) let the gate honestly allow the heal, then
// min(bucket + roll, staleMax) wrote a NEGATIVE "heal" delta into the bucket
// with the Focus spent and "(Already at full HP)" in the audit.
function applyMonkHeal({ cs, targetName, healAmount, playerStats, campaignName }) {
    if (cs?.creatures?.some(c => c.name === targetName)) {
        const row = resolveMonkHealGateRow(targetName, cs, campaignName);
        const board = { ...cs, creatures: cs.creatures.map(c => (c.name === targetName ? row : c)) };
        return applyHealingToTarget(board, targetName, healAmount, campaignName);
    }
    return applyHealingDirectly(playerStats, targetName, healAmount, campaignName, resolveTargetMaxHp(targetName, campaignName));
}

// HoH pre-spend-at-full-HP improve (owner decision: REFUSE PRE-SPEND) — confirm-
// time capacity truth. The combatSummary row is re-resolved bucket-first via
// resolveLiveTargetHp on EVERY call, so a target healed to max between picker
// render and the commit click is still refused (no stale-enable hole; the check
// runs at confirm, not only at render). Mirrors the Healing-Light noHealCapacity
// gate (d595cff2c). Without HP truth (no row, no bucket, no stats) the gate
// stays open — selfHealingHpRefusal's hasHpTruth idiom.
// LC 2026-11-14 (picker-stage echo, gate leg): the picker CAN dwell across
// mid-dwell board writes, and `cs` is the combat context captured when the
// feature click dispatched — gating on its rows let a stale max/current refuse
// a legitimate heal (or wave through a target the live board now calls full).
// Resolve the row from the SSE-adopted combatData cache first (App.jsx
// syncCombatSummaryCache keeps it current on every echo), falling back to the
// caller's captured board when no cache is adopted (the never-loaded /
// out-of-combat lanes keep their pre-fix bytes).
function resolveMonkHealGateRow(targetName, cs, campaignName) {
    const liveRow = getCombatSummary(campaignName)?.creatures?.find(c => c.name === targetName);
    return liveRow ?? cs?.creatures?.find(c => c.name === targetName);
}

function monkHealTargetAtFullHp(targetName, cs, playerStats, campaignName) {
    // Bucket-first precedence via resolveLiveTargetHp is UNCHANGED — the live
    // row only refreshes the fallback source; currentHitPoints stays canonical.
    const row = resolveMonkHealGateRow(targetName, cs, campaignName);
    if (row) {
        const { currentHp, maxHp } = resolveLiveTargetHp(row);
        return Number.isFinite(currentHp) && Number.isFinite(maxHp) && maxHp > 0 && currentHp >= maxHp;
    }
    if (targetName !== playerStats.name) return false;
    const gateMaxHp = playerStats.maxHitPoints ?? playerStats.hitPoints ?? 0;
    if (!(gateMaxHp > 0)) return false;
    const storedCurrentHp = getRuntimeValue(playerStats.name, 'currentHitPoints', campaignName);
    const gateCurrentHp = (storedCurrentHp != null && storedCurrentHp !== '')
        ? Number(storedCurrentHp)
        : (playerStats.currentHitPoints ?? NaN);
    return Number.isFinite(gateCurrentHp) && gateCurrentHp >= gateMaxHp;
}

// Same precedence as the dispatch-lane resolveCurrentFocusPoints: stored
// focusPoints bucket → _trackedResources → class-level focus_points ladder →
// class-feature cap. Hand of Healing's pre-dispatch spend was retired by this
// improve (useCharActionsAutomation.spendMonkFocusPoint keeps only the
// FP-exhausted click refusal); performMonkHeal is now the SOLE Focus writer for
// this lane — the Hand of Ultimate Mercy resolveFocusPoints precedent.
function resolveMonkFocusPoints(playerStats, campaignName) {
    const storedFP = getRuntimeValue(playerStats.name, 'focusPoints', campaignName);
    if (storedFP != null) return Number(storedFP);
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    // fix gated#14 (2026-12-27 — Class C extension of the #11 proven shape,
    // the classRules2024.getFocusPoints loud-gate twin): the direct
    // `classLevel?.focus_points || ...` read SHADOWED the loud gate — `||`
    // conflated an ABSENT face with an authored 0 (laundering the lv1 face
    // into the next rung) and silently defaulted a corrupt/absent
    // focus_points through the `|| 0` tail instead of refusing. Validate-first,
    // #11 shape: `== null` → loud console.error + honest refusal (zero silent
    // fabrication); an authored value — INCLUDING an explicit 0 (the disk's lv1
    // face) — stays honored and silent. DATA-SCHEMA-AWARE (gated.md item 8
    // law): the 2024 disk authors focus_points on EVERY Monk row (20/20 census
    // — explicit 0 at lv1), so absence = corrupt → loud; the 5e disk authors
    // ki_points instead (focus_points rule-true absent on every Monk row), so
    // 5e absence stays silent and falls to the class-feature cap rung (the ki
    // ladder) — the getClassFeatures rung still covers a row that exists but
    // omits focus_points (the autoRerollHandler #1259 twin shape).
    const authoredFP = classLevel?.focus_points;
    if (authoredFP == null && playerStats.rules === '2024') {
        console.error('[healingHandler] resolveMonkFocusPoints: refusing to fabricate — the level-matching class_levels entry authors no focus_points (character:', playerStats.name, 'class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredFP, ')');
    }
    const maxFP = authoredFP ?? getClassFeatures(playerStats)?.maxFocusPoints ?? 0;
    return playerStats._trackedResources?.focusPoints?.current ?? maxFP;
}

// The two zero-side-effect commit gates + the Focus write, hoisted from
// performMonkHeal (complexity ceiling). Refusals spend NOTHING: no roll, no
// heal, no ability_use row — only a visible popup the picker turns into an
// inline note (mirrors the Healing-Light noHealCapacity copy, d595cff2c).
// Returns { refusal }, or spends 1 Focus and returns { currentFP }.
async function gateMonkHealCommit({ action, playerStats, campaignName, targetName, cs }) {
    const focusShort = playerStats.rules === '2024' ? 'focus' : 'ki';
    const focusPlural = playerStats.rules === '2024' ? 'Focus Points' : 'ki points';

    if (monkHealTargetAtFullHp(targetName, cs, playerStats, campaignName)) {
        return { refusal: infoPopup(action, `${targetName} is already at full HP. No ${focusShort} spent.`) };
    }
    const currentFP = resolveMonkFocusPoints(playerStats, campaignName);
    // Validate-first guard (fixpass⚠#480 NaN-GATE family idiom — autoRerollHandler
    // #257 / reactionDamageHandler #705 twin shape, the #361 in-file idiom): a
    // corrupt focus face reaches this gate non-finite — the stored bucket via
    // Number() (NaN, the :411 stored-bucket face), or a corrupt-TRUTHY class/
    // disk face via the `== null` gate (a non-numeric string, the :429 face) —
    // and `currentFP <= 0` is FALSE for both (NaN/'abc' comparisons), so the
    // gate would PASS and the spend below would write NaN−1. EVERY rung of
    // resolveMonkFocusPoints (stored bucket, class focus_points, getClassFeatures
    // maxFocusPoints, _trackedResources.current) funnels through this one spend
    // choke. Refuse loudly naming the defect, ZERO writes, defect-naming popup
    // (a corrupt store is NOT the exhaustion face — family law, PP143).
    // Finiteness, not typeof.
    if (!Number.isFinite(currentFP)) {
        console.error('[healingHandler] Refusing monk heal — resolved focusPoints is not a finite number:', playerStats.name, currentFP);
        return { refusal: infoPopup(action, `${action.name} could not be used — its ${focusShort} counter is invalid. Nothing was spent.`) };
    }
    if (currentFP <= 0) {
        return { refusal: infoPopup(action, `No ${focusPlural} remaining.`) };
    }
    await setRuntimeValue(playerStats.name, 'focusPoints', currentFP - 1, campaignName);
    window.dispatchEvent(new CustomEvent('focus-points-updated'));
    return { currentFP };
}

// fixpass#935 (owner ruling 2026-12-21 THEME 1.3/1.4 — Class A / B5-13): the
// validate-first die gate — B1-2 family shape (automationExpressions.js:143):
// Number()-normalized, finite-and-positive or refused (null). The
// `martialArtsDie || 4` fabrication is DELETED — an absent/corrupt die (the
// 2024 validate-first refusal null, the 5e classRules twin's `|| 0` laundered
// face, or a non-monk row reaching this lane) is a data defect, never a
// rules-true baseline. The caller refuses LOUDLY on null.
function resolveMonkHealDie(martialArtsDieRaw) {
    const die = Number(martialArtsDieRaw);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) return null;
    return die;
}

// fixpass#935 (complexity ratchet — #295-law extraction): the rules-aware
// Focus/ki point label, moved verbatim out of performMonkHeal.
function focusPointLabel(rules) {
    return rules === '2024' ? 'Focus Point' : 'ki point';
}

// CLA-159: standalone Hand of Healing heals a CHOSEN target (armed initiative-card
// target honored, CLA-160 lane; picker otherwise, CLA-163 seam) via the canonical
// applyHealingToTarget choke (CLA-092), and logs the Focus Point spend (§5).
// HoH pre-spend-at-full-HP improve: this lane is also the SOLE Focus writer —
// a target at max HP (bucket-first live read) is refused BEFORE the spend with
// a zero-side-effect popup, mirroring the Healing-Light noHealCapacity gate.
async function performMonkHeal({ action, playerStats, campaignName, targetName, cs, slotLevel }) {
    const focusLabel = focusPointLabel(playerStats.rules);

    // fixpass#935 (THEME 1.3/1.4): validate-first BEFORE the Focus spend
    // (gateMonkHealCommit's spend is this lane's first and only write): an
    // absent/corrupt die refuses with loud console.error + the lane's infoPopup,
    // ZERO Focus spent, zero roll, zero heal, no ability_use row. The picker's
    // confirmHeal transport surfaces the popup as an inline refusal note (the
    // existing zero-spend refusal idiom).
    const monkFeatures = getClassFeatures(playerStats);
    const martialArtsDie = resolveMonkHealDie(monkFeatures?.martialArtsDie);
    if (martialArtsDie == null) {
        console.error(`[healingHandler] ${action.name}: refusing monk heal — the Martial Arts die is missing or corrupt (got ${monkFeatures?.martialArtsDie}); ZERO Focus spent.`);
        return infoPopup(action, `${action.name}: Martial Arts die unavailable — no ${focusLabel} spent.`);
    }

    // Refuse-before-spend (gateMonkHealCommit): a full-HP target or an
    // exhausted pool returns an automation_info popup with ZERO Focus spent,
    // zero roll, zero heal and no ability_use row; only on a passed gate does
    // the 1 Focus Point spend (this lane's first and only FP write) land.
    // Class A (no-fallback law) + family direct-row shape (the summonSpirit
    // getWisdomModifier / divineSparkHandler twins): the WIS face gets the
    // die gate's SAME validate-first placement — the retired `|| 0` tail
    // LAUNDERED a missing/corrupt Wisdom row into a finite 0 that
    // resolveMonkHealRoll folds into healAmount (roll + WIS + bonuses) and
    // applyMonkHeal writes as a fabricated heal. A refused WIS must spend
    // NOTHING (the spend below is this lane's first write). Rules-true
    // 0/negative WIS is finite and folds signed unchanged.
    const wisdom = playerStats.abilities?.find(a => a.name === 'Wisdom');
    const wisModifier = Number(wisdom?.bonus);
    if (!Number.isFinite(wisModifier)) {
        console.error(`[healingHandler] ${action.name}: refusing monk heal — the Wisdom bonus is missing or corrupt; ZERO Focus spent. Raw Wisdom row:`, wisdom);
        return infoPopup(action, `${action.name}: Wisdom modifier unavailable — no ${focusLabel} spent.`);
    }

    const commit = await gateMonkHealCommit({ action, playerStats, campaignName, targetName, cs });
    if (commit.refusal) return commit.refusal;

    const roll = resolveMonkHealRoll({ action, playerStats, targetName, campaignName, martialArtsDie, wisModifier, slotLevel });
    if (!roll) return null;
    const { rerollOnes, maximize, rollResult, bonusHeal, bonusDetails, healAmount } = roll;

    const applyResult = applyMonkHeal({ cs, targetName, healAmount, playerStats, campaignName });
    if (!applyResult) {
        console.error(`[healingHandler] ${action.name}: healing application failed for ${targetName}`);
        return null;
    }
    const { newHp, maxHp, actualHeal } = applyResult;

    await markFortifiedHealthIfApplied(actualHeal, bonusDetails, playerStats, campaignName);

    const rollInfo = `1d${martialArtsDie}=${rollResult.total} (${rollDisplay(rollResult, maximize, rerollOnes)})`;

    logHealingToSSE(campaignName, {
        targetName,
        sourceName: action.name,
        actualHeal,
        newHp,
        maxHp,
        rollInfo,
        maximize,
        healingName: action.name,
        skipPopup: true,
        bonusDetails,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} expended 1 ${focusLabel} to use ${action.name} on ${targetName}: 1d${martialArtsDie} + ${wisModifier}${bonusHeal ? ` + ${bonusHeal}` : ''} = ${healAmount} (${healDesc(actualHeal)}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[healingHandler:Hand of Healing spend] Error logging:', e); });

    // || false coerces the absent-specialActions undefined into the modal
    // payload's strict boolean contract (the picker branch in handleMonkHealing
    // derives its own copy with the same coercion — separate function scopes).
    const hasPhysiciansTouch = playerStats.specialActions?.some(f => f.name === "Physician's Touch") || false;

    return {
        type: 'modal',
        modalName: 'handOfHealing',
        payload: {
            healName: action.name,
            formula: `1d${martialArtsDie} + ${wisModifier}${bonusHeal ? ` + ${bonusHeal}` : ''}`,
            rolls: rollResult.rolls,
            bonus: wisModifier + bonusHeal,
            healAmount,
            actualHeal,
            monkName: playerStats.name,
            targetName,
            targetCurrentHp: newHp,
            targetMaxHp: maxHp,
            hasPhysiciansTouch,
            rerollOnes: rerollOnes && !maximize,
        },
    };
}

async function handleMonkHealing(action, playerStats, campaignName, isSelf, slotLevel) {
    const heal = (targetName, cs) => performMonkHeal({ action, playerStats, campaignName, targetName, cs, slotLevel });

    if (isSelf) {
        return heal(playerStats.name, null);
    }

    const armedTargetName = await resolveArmedMonkHealTarget(playerStats, campaignName);
    if (armedTargetName) {
        return heal(armedTargetName, await getCombatContext(campaignName));
    }

    const cs = await getCombatContext(campaignName);
    const creatureTargets = await collectTouchTargets(cs, playerStats);
    if (creatureTargets.length > 1) {
        return {
            type: 'modal',
            modalName: 'handOfHealing',
            payload: {
                pending: true,
                healName: action.name,
                monkName: playerStats.name,
                creatureTargets,
                hasPhysiciansTouch: playerStats.specialActions?.some(f => f.name === "Physician's Touch") || false,
                // HoH pre-spend-at-full-HP improve: performMonkHeal re-resolves the
                // target's bucket-first HP at CONFIRM time; a refusal (capacity full,
                // pool drained mid-dwell, or a null resolution) arrives as an
                // automation_info popup — surface its description as a refusal note so
                // the picker renders it inline (zero spend, zero row, heal not applied).
                confirmHeal: async (targetName) => {
                    const result = await heal(targetName, cs);
                    if (!result) return null;
                    if (result.type === 'popup') {
                        return { refusal: result.payload?.description || `${targetName} could not be healed. No ${playerStats.rules === '2024' ? 'focus' : 'ki'} spent.` };
                    }
                    return result.payload || null;
                },
            },
        };
    }

    return heal(playerStats.name, cs);
}

async function triggerTacticalShift(playerStats, campaignName) {
    // CLA-353 Tactical Shift (2024 Fighter lv5, passive_rule tactical_shift_no_oa):
    // whenever Second Wind is activated, the holder moves up to half their Speed
    // without provoking Opportunity Attacks until the start of their next turn.
    // Mirrors the verified CLA-333 stepOfTheWindHandler self-te + expiration shape.
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    await writeTargetEffectsBucket([
        ...storedEffects,
        { target: playerStats.name, source: 'Tactical Shift', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
    ], campaignName);
    addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
        { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Tactical Shift', target: playerStats.name },
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
    // PP173/#402 Wave 19: the Disengage-effect EVENT stamps ALONGSIDE the te
    // write (the te STAYS — OA enforcement consumes it; the event is the 2024
    // Sentinel Guardian disjunct's own read path, common/disengageEvent.js).
    // sourceName mirrors the te's source ('Tactical Shift' — the passive face
    // that fires on Second Wind, not the parent feature row).
    stampDisengageActionEvent({ creatureName: playerStats.name, sourceName: 'Tactical Shift', campaignName });
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Tactical Shift',
        description: `${playerStats.name} triggered Tactical Shift (Second Wind): moved up to half Speed without provoking Opportunity Attacks until the start of your next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[healingHandler:Tactical Shift] Error logging:', e); });
}

function gateHitDiceCost(action, playerStats, campaignName, hitDiceCost) {
    const storedHitDice = Number(getRuntimeValue(playerStats.name, 'shortRestHitDice', campaignName) ?? playerStats.level);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // healer-kit shortRestHitDice twin above): a corrupt shortRestHitDice
    // bucket coerces to NaN through Number(), and `NaN >= hitDiceCost` is
    // FALSE — the gate would refuse through the EXHAUSTION face: a W13=A
    // 'insufficient_hit_dice' row + a "You have NaN remaining" popup. A
    // corrupt store is NOT an exhaustion row (family law). FAIL CLOSED: loud
    // console.error + defect-naming popup, ZERO writes, NO logFeatureRefusal
    // row. The gate still REFUSES (spend blocked — #362's c1 verdict
    // dependency is unchanged); only the attribution becomes honest.
    // Two-source coercion: non-finite comes from a corrupt stored bucket OR
    // a missing level default — both data defects; a non-finite hit-dice
    // count can never be compared. Finiteness, not typeof.
    if (!Number.isFinite(storedHitDice)) {
        console.error('[healingHandler] Refusing hit-dice cost gate — stored shortRestHitDice is not a finite number:', playerStats.name);
        return infoPopup(action, `${action.name} could not be used — its stored hit dice count is invalid. Nothing was spent.`);
    }
    if (storedHitDice >= hitDiceCost) return null;
    // W13=A refusal row (popup kept): 'insufficient_hit_dice' — semantic token
    // (no fleet twin); why mirrors the popup. Before any spend.
    logFeatureRefusal(campaignName, {
        featureName: action.name,
        characterName: playerStats.name,
        reason: 'insufficient_hit_dice',
        why: `requires ${hitDiceCost} hit die(s) (you have ${storedHitDice} remaining).`,
    });
    return infoPopup(action, `${action.name} requires ${hitDiceCost} hit die(s) to use. You have ${storedHitDice} remaining.`);
}

function gateBloodied(action, playerStats, campaignName) {
    const currentHp = playerStats.currentHitPoints ?? 0;
    const maxHp = playerStats.maxHitPoints ?? 0;
    const isBloodied = currentHp > 0 && currentHp <= Math.floor(maxHp / 2);
    if (isBloodied) return null;
    // W13=A refusal row (popup kept): 'not_bloodied' — semantic token (no
    // fleet twin); why mirrors the popup. Before any spend.
    logFeatureRefusal(campaignName, {
        featureName: action.name,
        characterName: playerStats.name,
        reason: 'not_bloodied',
        why: 'can only be used when Bloodied (at half HP or less).',
    });
    return infoPopup(action, `${action.name} can only be used when Bloodied (at half HP or less).`);
}

// Refusal gates for self-healing: hit dice cost, bloodied-only, tracked uses,
// and current-HP preconditions. Returns { popup } to refuse, or the resolved
// uses bookkeeping to continue.
function gateTrackedUses(action, auto, playerStats, campaignName) {
    const usesKey = usesKeyFor(action, auto);
    const maxFromTracked = playerStats?._trackedResources?.[usesKey]?.max;
    const maxUses = maxFromTracked ?? auto.usesMax ?? auto.uses ?? 1;
    const currentUses = Number(getRuntimeValue(playerStats.name, usesKey, campaignName) ?? maxUses);

    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // spellCastHandler free-cast-counter #361 precedent — same uses-counter
    // shape): a non-numeric uses bucket coerces to NaN through Number(), and
    // `NaN <= 0` is FALSE — the gate below would PASS and consumeSelfHealingUse
    // would write NaN−1. Non-finite comes from a corrupt stored counter OR
    // corrupt/missing tracked-uses data (maxFromTracked ?? auto.usesMax ??
    // auto.uses ?? 1) — both data defects; a non-finite use count can never be
    // decremented, so single-operand refuses any non-finite. ZERO writes, NO
    // refusal-log row (a corrupt store is NOT a uses-exhausted row). Finiteness,
    // not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[healingHandler] Refusing tracked-uses spend — stored uses bucket is not a finite number:', playerStats.name, usesKey);
        return { popup: infoPopup(action, `${action.name} has no uses remaining. Recharges on a ${auto.recharge === 'long_rest' ? 'Long Rest' : 'Short Rest'}.`) };
    }

    if (currentUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_uses_remaining', why: `no uses remaining (recharges on a ${auto.recharge === 'long_rest' ? 'Long Rest' : 'Short Rest'}).` });
        return { popup: infoPopup(action, `${action.name} has no uses remaining. Recharges on a ${auto.recharge === 'long_rest' ? 'Long Rest' : 'Short Rest'}.`) };
    }
    return { popup: null, usesKey, maxUses, currentUses };
}

function gateSelfHealing({ action, auto, playerStats, campaignName, isHitDieRoll, hitDiceCost }) {
    if (isHitDieRoll && hitDiceCost > 0) {
        const popup = gateHitDiceCost(action, playerStats, campaignName, hitDiceCost);
        if (popup) return { popup };
    }

    if (auto.bloodiedOnly) {
        const popup = gateBloodied(action, playerStats, campaignName);
        if (popup) return { popup };
    }

    const uses = isHitDieRoll
        ? { popup: null, usesKey: undefined, maxUses: 1, currentUses: 1 }
        : gateTrackedUses(action, auto, playerStats, campaignName);
    if (uses.popup) return { popup: uses.popup };

    const hpPopup = selfHealingHpRefusal(action, playerStats, campaignName, isHitDieRoll, uses.currentUses);
    if (hpPopup) return { popup: hpPopup };

    return uses;
}

function selfHealingHpRefusal(action, playerStats, campaignName, isHitDieRoll, currentUses) {
    const gateMaxHp = playerStats.maxHitPoints ?? playerStats.hitPoints ?? 0;
    const storedCurrentHp = getRuntimeValue(playerStats.name, 'currentHitPoints', campaignName);
    const gateCurrentHp = (storedCurrentHp != null && storedCurrentHp !== '') ? Number(storedCurrentHp) : (playerStats.currentHitPoints ?? gateMaxHp);
    const hasHpTruth = gateMaxHp > 0 && !Number.isNaN(gateCurrentHp);

    if (!hasHpTruth) return null;

    if (gateCurrentHp <= 0) {
        // W13=A refusal row (popup kept): 'at_zero_hp' — semantic token (no
        // fleet twin); why mirrors the popup. Before any spend.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'at_zero_hp',
            why: "can't be used while unconscious at 0 Hit Points.",
        });
        return infoPopup(action, `${action.name} can't be used while unconscious at 0 Hit Points.`);
    }

    if (gateCurrentHp >= gateMaxHp) {
        const refusalUses = isHitDieRoll ? undefined : ` (${currentUses} use${currentUses === 1 ? '' : 's'} remaining)`;
        // W13=A refusal row (popup kept): 'at_full_hp' — semantic token (no
        // fleet twin); why mirrors the popup. Before any spend.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'at_full_hp',
            why: 'already at full HP.',
        });
        return infoPopup(action, `${action.name}: Already at full HP${refusalUses ?? ''}. No use spent.`);
    }

    return null;
}

function resolveSelfHealingRoll({ action, auto, playerStats, campaignName, slotLevel, isHitDieRoll }) {
    let resolvedExpression = resolveDiceExpression(auto.healExpression, playerStats, slotLevel)
        .replace(/\bfighter level\b/gi, String(playerStats.level || 1));

    if (isHitDieRoll) {
        resolvedExpression = `1d${getHitDieSize(playerStats)}`;
    }

    const maximize = hasHealingMaximizationForTarget(playerStats, playerStats.name, campaignName);
    const rerollOnes = hasRerollHealingOnes(playerStats);
    const evaluated = evaluateAutoExpression(resolvedExpression, playerStats, playerStats.proficiency || 0, playerStats.level || 1, slotLevel);
    const rollResult = typeof evaluated === 'number'
        ? { total: evaluated, rolls: [evaluated], formula: resolvedExpression }
        : rollHeal(resolvedExpression, maximize, rerollOnes);
    if (!rollResult) {
        console.error(`[healingHandler] ${action.name}: rollExpression returned null for resolved expression "${resolvedExpression}" (original: "${auto.healExpression}")`);
        return null;
    }

    let healAmount;
    let bonusDetails;
    if (isHitDieRoll) {
        // Class A (no-fallback law) + family direct-row shape: the `|| 0` tail
        // LAUNDERED a missing/corrupt Constitution row into a finite 0, folding
        // a fabricated +0 into computeHitDieRecovery → applyHealingDirectly
        // writes the heal + the hit-die decrement. The caller's `if (!roll)
        // return null` refuses BEFORE the HP write and the dice spend (zero
        // writes). Rules-true 0/negative CON is finite and folds signed
        // unchanged.
        const conRow = playerStats.abilities?.find(a => a.name === 'Constitution');
        const conBonus = Number(conRow?.bonus);
        if (!Number.isFinite(conBonus)) {
            console.error(`[healingHandler] ${action.name}: refusing hit-die recovery — the Constitution bonus is missing or corrupt (got ${conRow?.bonus}). No heal, no hit-die spend, zero writes.`);
            return null;
        }
        healAmount = computeHitDieRecovery(rollResult.total, conBonus);
        // Q6 2026-12-19 (EXTEND): the Durable feat's floor covers EVERY "roll a
        // Hit Die to regain hit points" lane — the same row-driven lift the
        // short-rest modal applies (#755), through the same shared machinery
        // (restRules-constants.computeDurableHitDieFloor; no duplicated floor
        // logic). Null floor (no feat, or a loudly-refused malformed row) leaves
        // the base recovery standing — never a fabricated number.
        const durableFloor = computeDurableHitDieFloor(playerStats);
        if (durableFloor != null) healAmount = Math.max(healAmount, durableFloor);
    } else {
        const { totalBonus, details } = resolveFeatureHealBonuses(playerStats, { slotLevel, campaignName });
        bonusDetails = details;
        healAmount = rollResult.total + totalBonus;
    }

    return { resolvedExpression, maximize, rerollOnes, rollResult, healAmount, bonusDetails };
}

async function consumeSelfHealingHitDice(playerStats, campaignName, hitDiceCost) {
    const currentHitDice = Number(getRuntimeValue(playerStats.name, 'shortRestHitDice', campaignName) ?? playerStats.level);
    const remainingHitDice = Math.max(0, currentHitDice - hitDiceCost);
    await setRuntimeValue(playerStats.name, 'shortRestHitDice', remainingHitDice, campaignName, true);
    return remainingHitDice;
}

async function maybeTriggerTacticalShift(playerStats, campaignName, usesKey) {
    if (usesKey === 'secondWindUses' && hasTacticalShift(playerStats)) {
        await triggerTacticalShift(playerStats, campaignName);
        return true;
    }
    return false;
}

async function consumeHitDiceIfNeeded(isHitDieRoll, hitDiceCost, playerStats, campaignName) {
    if (isHitDieRoll && hitDiceCost > 0) {
        return await consumeSelfHealingHitDice(playerStats, campaignName, hitDiceCost);
    }
    return undefined;
}

async function consumeSelfHealingUse({ isHitDieRoll, actualHeal, playerStats, campaignName, usesKey, currentUses }) {
    if (!isHitDieRoll && actualHeal > 0) {
        await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName, true);
        return await maybeTriggerTacticalShift(playerStats, campaignName, usesKey);
    }
    return false;
}

function buildSelfHealingDescription({ action, rollInfo, actualHeal, remainingHitDice, remainingUses, tacticalShiftTriggered, isHitDieRoll }) {
    const shiftNote = tacticalShiftTriggered ? ' Tactical Shift: you can move up to half your Speed without provoking Opportunity Attacks until the start of your next turn' : '';
    return isHitDieRoll
        ? `${action.name}: ${rollInfo} — ${healDesc(actualHeal)} (${remainingHitDice} hit dice remaining).`
        : `${action.name}: ${rollInfo} — ${healDesc(actualHeal)} (${remainingUses} use${remainingUses === 1 ? '' : 's'} remaining)${actualHeal > 0 ? '' : '. No use spent'}${shiftNote}.`;
}

async function handleSelfHealing(action, auto, playerStats, campaignName, slotLevel) {
    const hitDiceCost = auto.hitDiceCost || 0;
    const isHitDieRoll = auto.healExpression === 'hit_die_roll';

    const gate = gateSelfHealing({ action, auto, playerStats, campaignName, isHitDieRoll, hitDiceCost });
    if (gate.popup) return gate.popup;
    const { usesKey, maxUses, currentUses } = gate;

    const roll = resolveSelfHealingRoll({ action, auto, playerStats, campaignName, slotLevel, isHitDieRoll });
    if (!roll) return null;
    const { resolvedExpression, maximize, rerollOnes, rollResult, healAmount, bonusDetails } = roll;

    const { newHp, maxHp, actualHeal } = applyHealingDirectly(playerStats, playerStats.name, healAmount, campaignName);

    await markFortifiedIfHealed(playerStats, campaignName, actualHeal, bonusDetails);

    const remainingHitDice = await consumeHitDiceIfNeeded(isHitDieRoll, hitDiceCost, playerStats, campaignName);

    const tacticalShiftTriggered = await consumeSelfHealingUse({ isHitDieRoll, actualHeal, playerStats, campaignName, usesKey, currentUses });

    const rollInfo = `${resolvedExpression}=${rollResult.total} (${rollDisplay(rollResult, maximize, rerollOnes)})`;

    logHealingToSSE(campaignName, {
        targetName: playerStats.name,
        sourceName: action.name,
        actualHeal,
        newHp,
        maxHp,
        rollInfo,
        maximize,
        healingName: action.name,
        remainingHitDice: isHitDieRoll ? remainingHitDice : undefined,
        remainingUses: isHitDieRoll ? undefined : (actualHeal > 0 ? currentUses - 1 : currentUses),
        maxUses,
        bonusDetails,
    });

    const remainingUses = actualHeal > 0 ? currentUses - 1 : currentUses;
    const description = buildSelfHealingDescription({ action, rollInfo, actualHeal, remainingHitDice, remainingUses, tacticalShiftTriggered, isHitDieRoll });

    return infoPopup(action, description);
}

async function handleUsesExpressionHealing({ action, auto, playerStats, campaignName, slotLevel, targetName, usesKey, currentUses, maxUses }) {
    const resolvedExpression = resolveDiceExpression(auto.healExpression, playerStats, slotLevel);
    const maximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
    const rerollOnes = hasRerollHealingOnes(playerStats);
    const evaluated = evaluateAutoExpression(resolvedExpression, playerStats, playerStats.proficiency || 0, playerStats.level || 1, slotLevel);
    const rollResult = typeof evaluated === 'number'
        ? { total: evaluated, rolls: [evaluated], formula: resolvedExpression }
        : rollHeal(resolvedExpression, maximize, rerollOnes);
    if (!rollResult) {
        console.error(`[healingHandler] ${action.name}: rollExpression returned null for resolved expression "${resolvedExpression}" (original: "${auto.healExpression}")`);
        return null;
    }

    const { totalBonus: bonusHeal, details: bonusDetails } = resolveFeatureHealBonuses(playerStats, { slotLevel, campaignName });
    const healAmount = rollResult.total + bonusHeal;

    const { newHp, maxHp, actualHeal } = applyHealingDirectly(playerStats, targetName, healAmount, campaignName, resolveTargetMaxHp(targetName, campaignName));

    if (actualHeal > 0) {
        const hasFortifiedHealth = bonusDetails.some(d => d.name === 'Fortified Health');
        if (hasFortifiedHealth) {
            await markFortifiedHealthUsed(playerStats, campaignName);
        }
    }

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const remainingUses = currentUses - 1;
    const rollInfo = `${resolvedExpression}=${rollResult.total} (${rollDisplay(rollResult, maximize, rerollOnes)})`;

    logHealingToSSE(campaignName, {
        targetName,
        sourceName: action.name,
        actualHeal,
        newHp,
        maxHp,
        rollInfo,
        maximize,
        healingName: action.name,
        remainingUses,
        maxUses,
        bonusDetails,
    });

    const description = remainingUses > 0
        ? `${action.name} on ${targetName}: ${rollInfo} — ${healDesc(actualHeal)} (${remainingUses} use${remainingUses > 1 ? 's' : ''} remaining).`
        : `${action.name} on ${targetName}: ${rollInfo} — ${healDesc(actualHeal)} (no uses remaining).`;

    return infoPopup(action, description);
}

async function handleFlatHeal(action, auto, playerStats, campaignName, slotLevel) {
    // Determine target for this flat-heal path
    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || playerStats.name;

    // Healer-feat tend face (benefit 2): the 'healer_kit' token carries the
    // per-creature rest latch (gate below), the target-derived max-Hit-Dice
    // addend (token binding in the expression branch) and the post-tend stamp.
    const isHealerKitTend = isHealerKitTendExpression(auto);
    const latchRefusal = healerKitLatchRefusal(action, isHealerKitTend, targetName, campaignName);
    if (latchRefusal) return latchRefusal;

    const { totalBonus: bonusHeal, details: bonusDetails } = resolveFeatureHealBonuses(playerStats, { slotLevel, campaignName });

    // The amount entering HP math MUST be a number (Healer-feat PROD BUG):
    // the old shape passed the raw healExpression STRING straight into
    // applyHealingDirectly, where healingRoll.js `currentHp + amount`
    // string-concatenated, Math.min turned it into NaN, and that NaN was
    // written live into currentHitPoints. Dice notation now evaluates-or-rolls
    // to a number through the same seam as handleUsesExpressionHealing, and a
    // genuinely unresolvable amount refuses loudly (no HP write, no silent 0).
    let totalHealAmount;
    let rollInfo;
    if (auto.healExpression) {
        // The 'healer_kit' token is target-derived (owner formula ruling
        // 2026-12-14): THIS caller holds the target context and supplies the
        // binding — see buildHealerKitTokens. Unresolvable → no binding → the
        // token survives verbatim and the refusal seam below fires loudly.
        const extraTokens = isHealerKitTend
            ? await buildHealerKitTokens(targetName, playerStats, campaignName)
            : undefined;
        const resolvedExpression = resolveDiceExpression(auto.healExpression, playerStats, slotLevel, extraTokens);
        const maximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
        const rerollOnes = hasRerollHealingOnes(playerStats);
        const evaluated = evaluateAutoExpression(resolvedExpression, playerStats, playerStats.proficiency || 0, playerStats.level || 1, slotLevel);
        const rollResult = typeof evaluated === 'number'
            ? { total: evaluated, rolls: [evaluated], formula: resolvedExpression }
            : rollHeal(resolvedExpression, maximize, rerollOnes);
        if (!rollResult) {
            console.error(`[healingHandler] ${action.name}: rollExpression returned null for resolved expression "${resolvedExpression}" (original: "${auto.healExpression}")`);
            return null;
        }
        totalHealAmount = rollResult.total + bonusHeal;
        rollInfo = `${resolvedExpression}=${rollResult.total} (${rollDisplay(rollResult, maximize, rerollOnes)})`;
    } else if (typeof auto.healAmount === 'number') {
        totalHealAmount = auto.healAmount + bonusHeal;
        rollInfo = `${auto.healAmount}`;
    } else {
        console.error(`[healingHandler] ${action.name}: no numeric healAmount or rollable healExpression to heal with`);
        return null;
    }

    const { newHp, maxHp, actualHeal } = applyHealingDirectly(playerStats, targetName, totalHealAmount, campaignName, resolveTargetMaxHp(targetName, campaignName));

    // markFortifiedIfHealed — the shared self-lane helper (the inline
    // duplicate this replaced was the same check; the uses lane keeps its own
    // inline copy for now).
    await markFortifiedIfHealed(playerStats, campaignName, actualHeal, bonusDetails);

    // Latch stamp — the tend is spent even when the heal lands 0 (this lane's
    // spend-on-zero law: the uses lane likewise spends the use on a zero-delta
    // heal). Written BEFORE the SSE row (lane idiom: state write, then log).
    if (isHealerKitTend) {
        await setRuntimeValue(targetName, HEALER_KIT_TENDED_KEY, true, campaignName);
    }

    logHealingToSSE(campaignName, {
        targetName,
        sourceName: action.name,
        actualHeal,
        newHp,
        maxHp,
        rollInfo,
        maximize: false,
        healingName: action.name,
        bonusDetails,
    });

    return infoPopup(action, `${action.name}: ${rollInfo} — ${healDesc(actualHeal)}`);
}

async function handleUsesHealing(action, auto, playerStats, campaignName, slotLevel) {
    const maxUses = auto.usesMax ?? auto.uses;
    const usesKey = usesKeyFor(action, auto);
    const currentUses = Number(getRuntimeValue(playerStats.name, usesKey, campaignName) ?? maxUses);

    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // spellCastHandler free-cast-counter #361 precedent — same auto.usesMax
    // default shape): a non-numeric uses bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the
    // spend would write NaN−1 (both the flat leg here and the expression leg's
    // twin write). Non-finite comes from a corrupt stored counter or missing
    // automation uses data — both data defects; the default leg (auto.usesMax ??
    // auto.uses) is class/automation data. Refuse loudly with the gate's own
    // popup, ZERO writes, NO refusal-log row (a corrupt store is NOT a
    // uses-exhausted row). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[healingHandler] Refusing uses heal — stored uses bucket is not a finite number:', playerStats.name, usesKey);
        return infoPopup(action, `${action.name} has been used and cannot be used again until you finish a ${auto.recharge === 'long_rest' ? 'Long Rest' : 'Short Rest'}.`);
    }

    if (currentUses <= 0) {
        // W13=A refusal row (popup kept) — closes the in-file divergence with
        // the self lane's gateTrackedUses, which always logged this face.
        // Recharge-aware like the sibling (fixpass#586): why and BOTH popups
        // (this face and the NaN guard above) name the rest off
        // auto.recharge — the fixed Long Rest copy this gate used to carry is
        // gone. Before the decrement — nothing spent.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_uses_remaining', why: `no uses remaining (recharges on a ${auto.recharge === 'long_rest' ? 'Long Rest' : 'Short Rest'}).` });
        return infoPopup(action, `${action.name} has been used and cannot be used again until you finish a ${auto.recharge === 'long_rest' ? 'Long Rest' : 'Short Rest'}.`);
    }

    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || playerStats.name;

    if (auto.healExpression) {
        return handleUsesExpressionHealing({ action, auto, playerStats, campaignName, slotLevel, targetName, usesKey, currentUses, maxUses });
    }

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    return handleFlatHeal(action, auto, playerStats, campaignName, slotLevel);
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const auto = action.automation;
    const isSelf = auto.type === 'self_healing';
    const slotLevel = auto.slotLevel || 1;

    const expression = auto.healExpression || '';
    const isMonkHealing = expression.includes('martial_arts_die') && expression.includes('WIS');

    if (!isSelf && auto.requiresHealersKit === true && auto.healExpression) {
        return handleHealersKit(action, auto, playerStats, campaignName, _characters);
    }

    if (isMonkHealing) {
        return handleMonkHealing(action, playerStats, campaignName, isSelf, slotLevel);
    } else if (isSelf && auto.healExpression) {
        return handleSelfHealing(action, auto, playerStats, campaignName, slotLevel);
    } else if (auto.uses !== undefined && auto.uses !== null) {
        return handleUsesHealing(action, auto, playerStats, campaignName, slotLevel);
    } else {
        return handleFlatHeal(action, auto, playerStats, campaignName, slotLevel);
    }
}
