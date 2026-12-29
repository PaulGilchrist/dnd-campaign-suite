import { resolveTarget, resolveMapPositions } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getActiveCreatureName, getCombatSummary, getCurrentCombatRound, loadCombatSummary } from '../../../encounters/combatData.js';
import { createSaveListener } from '../../common/savePrompt.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { applyTeleportTokenMove } from '../../../combat/teleportService.js';
import { rollD20, rollDie } from '../../../dice/diceRoller.js';
import { parseMagicItemName } from '../../../rules/core/attackWeaponUtils.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { isRageActive } from '../../../shared/isRageActive.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// Reverse the original damage when an attack that hit is turned into a miss.
function reverseHitDamage(combatSummary, attackResult, defenderName, nowMisses, campaignName) {
    let defenderHp = null;
    let healedAmount = 0;
    if (nowMisses && defenderName) {
        const healAmount = attackResult.totalDamage || attackResult.primaryDamage || 0;
        if (healAmount > 0) {
            const healResult = applyHealingToTarget(combatSummary, defenderName, healAmount, campaignName);
            defenderHp = healResult?.newHp ?? null;
            healedAmount = healResult?.actualHeal ?? 0;
        }
    }
    return { defenderHp, healedAmount };
}

function hitOutcomeLabel(hit) {
    return hit == null ? 'N/A' : hit ? 'HIT' : 'MISS';
}

function attackRollHtml(label, d20, bonus, ac, outcome) {
    return `${label} d20(${d20}) + ${bonus} = ${d20 + bonus} vs AC ${ac != null ? ac : '—'} → <b>${outcome}</b><br/>`;
}

function appendAttackOutcomeLines(description, hit, finalHit, defenderName, healedAmount) {
    if (hit === true && finalHit === true) {
        description += `<br/><i>Attack still hits.</i>`;
    } else if (hit === true && finalHit === false) {
        description += `<br/><i>The attack now misses!</i>`;
        if (healedAmount > 0) {
            description += `<br/>${defenderName} healed for ${healedAmount} HP.`;
        } else if (defenderName) {
            description += `<br/><i>No damage event found to reverse for ${defenderName}.</i>`;
        }
    } else if (hit === false) {
        description += `<br/><i>The attack already missed — no effect.</i>`;
    }
    return description;
}

async function handleAttackRollDebuff({ action, campaignName, attackerName, bardicDieSize, biDieRoll, combatSummary }) {
    const auto = action.automation;

    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    if (!attackEvent || attackResult.attackerName !== attackerName) {
        return infoPopup(action.name, `No recent attack roll found for ${attackerName}. ${action.name} can only be used shortly after an attack roll.`, auto);
    }

    const { d20, bonus, targetName, targetAc, hit, effectiveAc } = attackEvent;
    const ac = effectiveAc ?? targetAc;
    const reducedD20 = Math.max(1, d20 - biDieRoll);
    const reducedHit = ac != null ? (reducedD20 + bonus >= ac) : null;
    const defenderName = targetName;

    const { defenderHp, healedAmount } = reverseHitDamage(combatSummary, attackResult, defenderName, hit === true && reducedHit === false, campaignName);

    let description = `<b>${action.name}</b><br/>Attacker: ${attackerName}<br/>Bardic Inspiration die: 1d${bardicDieSize} = <b>${biDieRoll}</b><br/>`;
    description += attackRollHtml('Attack roll:', d20, bonus, ac, hit ? 'HIT' : 'MISS');
    description += attackRollHtml('Reduced:', reducedD20, bonus, ac, hitOutcomeLabel(reducedHit));
    description = appendAttackOutcomeLines(description, hit, reducedHit, defenderName, healedAmount);

    // ledger #21 Design I — the debuff COMMITTED (damage reversed / attack reduced);
    // the resolution marker charges the reaction at CharReactions' result seam.
    return infoPopup(action.name, description, auto, { defenderHp, resolved: true });
}

async function handleDamageDebuff({ action, campaignName, attackerName, bardicDieSize, biDieRoll, combatSummary }) {
    const auto = action.automation;

    const attackResult = await findLastAttack(campaignName);
    const lastEvent = attackResult.attackEvent;
    // G2 (owner ruling 2026-12-15 session 10): the !totalDamage conjunct is
    // dropped — shape-identical to the attack-roll lane's guard above (:66).
    // The shared isDamageLane gate (:671, untouched) already routed a
    // damageTypes-stamped 0-damage hit here; the conjunct refused it under
    // false "No recent damage" copy while the spend/latch had already baked.
    if (!lastEvent || attackResult.attackerName !== attackerName) {
        return infoPopup(action.name, `No recent damage event found for ${attackerName}. ${action.name} can only be used shortly after a damage roll.`, auto);
    }

    const defenderName = lastEvent.targetName;

    // G2 floor (same ruling): no-op on every verified non-negative path
    // (immunity/resistance/feature-reduction already floor at 0); makes the
    // negative inverse face render the same honest floored copy. Pinned as a
    // pass-face — formula-level reachability is unverified, not claimed.
    const originalDamage = Math.max(0, attackResult.totalDamage);
    const reducedDamage = Math.max(0, originalDamage - biDieRoll);
    const healAmount = originalDamage - reducedDamage;

    let defenderHp = null;
    if (healAmount > 0) {
        const healResult = applyHealingToTarget(combatSummary, defenderName, healAmount, campaignName);
        defenderHp = healResult?.newHp ?? null;
    }

    const description = `<b>${action.name}</b><br/>Attacker: ${attackerName}<br/>Defender: ${defenderName}<br/>Bardic Inspiration die: 1d${bardicDieSize} = <b>${biDieRoll}</b><br/>Original damage: ${originalDamage}<br/>Reduced damage: <b>${reducedDamage}</b><br/>${healAmount > 0 ? `Healed ${defenderName} for ${healAmount} HP.` : ''}${defenderHp != null ? `<br/>${defenderName} HP: ${defenderHp}` : ''}`;

    return infoPopup(action.name, description, auto, { defenderHp, resolved: true }); // ledger #21 Design I — committed use
}

async function handleDisadvantageDebuff({ action, campaignName, attackerName, combatSummary }) {
    const auto = action.automation;

    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    if (!attackEvent || attackResult.attackerName !== attackerName) {
        return infoPopup(action.name, `No recent attack roll found for ${attackerName}. ${action.name} can only be used shortly after an attack roll.`, auto);
    }

    const { d20, bonus, targetName, targetAc, hit, effectiveAc } = attackEvent;
    const ac = effectiveAc ?? targetAc;
    const defenderName = targetName;

    // Canonical d20 lane (fix#169 recipe): the disadvantage second die rolls
    // through diceRoller so global dice-seeding and the GM overlay see it.
    const secondD20 = rollD20();
    const finalD20 = Math.min(d20, secondD20);
    const finalHit = ac != null ? (finalD20 + bonus >= ac) : null;

    const { defenderHp, healedAmount } = reverseHitDamage(combatSummary, attackResult, defenderName, hit === true && finalHit === false, campaignName);

    let description = `<b>${action.name}</b><br/>Attacker: ${attackerName}<br/>`;
    description += attackRollHtml('Attack roll:', d20, bonus, ac, hit ? 'HIT' : 'MISS');
    description += attackRollHtml(`Disadvantage (second d20: ${secondD20}):`, finalD20, bonus, ac, hitOutcomeLabel(finalHit));
    description = appendAttackOutcomeLines(description, hit, finalHit, defenderName, healedAmount);

    return infoPopup(action.name, description, auto, { defenderHp, defenderName, healedAmount, resolved: true }); // ledger #21 Design I — committed use
}

function areCreaturesPositioned(playerCreature, targetCreature) {
    return playerCreature?.gridX != null && playerCreature?.gridY != null &&
        targetCreature?.gridX != null && targetCreature?.gridY != null;
}

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2,
// reaction-automation shape): the validated range face (null = corrupt/missing
// — the caller refuses loudly, never fabricates). The 2024 Branches of the
// Tree row authors range '30 ft', so a block without one is corrupt: the
// retired `auto.range || '30_ft'` tail inside gateBranchesInRange fabricated
// the range onto the out-of-range gate. The ROW is the sole author (#1092 S16
// lineage — a book-true default is still a fabrication; the corrupt-only face
// refuses). (The wardingFlareRangeGate '30_ft' tail is a SEPARATE face — its
// 2024 row authors NO range, so that tail is load-bearing on the healthy lane
// and was reported, not forced.)
function resolveBranchesRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// Class A #1125 (S53 — the #1115 range-guard twin on the teleportRange face):
// the validated teleport-distance face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The sole disk producer (2024/classes.json
// Path of the World Tree — Branches of the Tree, the only teleport_and_slow row
// in either ruleset) authors teleportRange '5 ft', so a missing/blank/
// unparseable/non-positive face is corrupt-only: the retired
// `rangeToFeet(auto.teleportRange || '5 ft') || 5` DOUBLE tail fabricated the
// teleport distance onto the failed-save write (the te marker value + the
// token-move maxFeet + the advisory copy) — a book-true literal is still a
// fabrication (#1092 S16 lineage). Out-of-line for the eslint complexity budget
// (§45 hoist precedent — this file's own resolveBranchesRange/
// resolveBardicInspirationDie siblings); string discipline mirrors
// resolveBranchesRange (typeof string + non-blank), parseability via the real
// rangeToFeet + positive-finite finiteness (Infinity 'sight' faces refuse).
function resolveTeleportRangeFeet(auto) {
    const text = typeof auto?.teleportRange === 'string' && auto.teleportRange.trim() !== '' ? auto.teleportRange : null;
    if (text == null) return null;
    const feet = rangeToFeet(text);
    if (feet == null || !Number.isFinite(feet) || feet <= 0) return null;
    return feet;
}

// Class C family tightening — the DIRECT-ROW STR modifier read (family shape:
// resolveEnergyRedirectionSaveDc / resolveToppleSaveDc inspect the ability ROW
// directly, never a laundering resolver). Hoisted out-of-line for the eslint
// complexity budget (§45 hoist precedent — this file's own resolveBranchesRange
// / resolveTeleportRangeFeet siblings): the two `?.` faces (a missing abilities
// array, a missing STR row) would otherwise push handleTeleportAndSlow over the
// complexity ratchet. A missing row or an undefined bonus coerces
// Number(undefined) → NaN, and a corrupt non-finite bonus coerces to NaN too —
// both refuse at the areSaveDcInputsValid finiteness gate. (The retired
// getAbilityModifier read laundered BOTH faces: its `?? 0` tail turned a
// missing/corrupt row into a legal-looking finite 0 that PASSED the gate —
// fabricating a LOWER DC — while a corrupt bonus passed through verbatim:
// 'abc' → string DC '8abc3', NaN → NaN DC, {} → object DC.) The
// `Number(null) === 0` edge is a recorded FAMILY-WIDE theoretical question,
// outside this lane's fence — NOT tightened here, so this lane stays exactly as
// strict as the rest of the family.
function resolveStrModifier(playerStats) {
    const strRow = playerStats.abilities?.find(a => a.name === 'Strength');
    return Number(strRow?.bonus);
}

// Class A — save-DC input validation (the retired `proficiency || 0` tail's
// replacement): PB is a positive integer per the books; the STR modifier is
// FINITE (negative modifiers are LEGAL — do NOT require > 0 for the modifier).
// The STR modifier arrives from resolveStrModifier's DIRECT ROW INSPECTION
// (family shape), so a missing row or an undefined bonus coerces to NaN and the
// finiteness gate below REFUSES it. Out-of-line for the eslint complexity
// budget (§45 hoist precedent — this file's own resolveBranchesRange /
// resolveTeleportRangeFeet siblings). Finiteness, not typeof.
function areSaveDcInputsValid(prof, strMod) {
    return Number.isInteger(prof) && prof > 0 && Number.isFinite(strMod);
}

async function gateBranchesInRange({ featureName, auto, playerName, activeCreatureName, campaignName, _mapName }) {
    // Class A #1115 (S43): the retired `|| '30_ft'` fabrication tail is gone —
    // the sole caller (handleTeleportAndSlow) validate-firsts auto.range
    // before this gate, so the read below only ever sees the row's authored
    // range.
    const rangeFt = rangeToFeet(auto.range);
    const activeMapName = getRuntimeValue('__map__', 'activeMapName');

    if (!activeMapName || !_mapName) return null;
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) return null;

    const playerCreature = combatSummary.players?.find(p => p.name === playerName);
    const targetCreature = combatSummary.creatures?.find(c => c.name === activeCreatureName);

    if (!areCreaturesPositioned(playerCreature, targetCreature)) return null;

    const inRange = await isWithinRange(playerName, activeCreatureName, rangeFt);
    if (inRange) return null;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${activeCreatureName} is out of range.`,
            automation: auto,
        },
    };
}

// CLA-041: trigger "creature_starts_turn_within_30ft_while_raging" — the
// Reaction is inert unless Rage is active (shared isRageActive name-match —
// W15(a) fleet unification).
function isPlayerRaging(playerName) {
    const storedBuffs = getRuntimeValue(playerName, 'activeBuffs') || [];
    return Array.isArray(storedBuffs) && isRageActive(storedBuffs);
}

// CLA-041: refusals log automation + branches_of_the_tree_refused + reason
// token, zero spend, zero prompt (CLA-383 handleWardingFlare refuse shape).
function branchesRefuse({ campaignName, playerName, featureName, action, auto, description, reason }) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'branches_of_the_tree_refused',
        name: featureName,
        description,
        reason,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[branchesOfTheTree] Error:", e); });
    return refused(infoPopup(action.name, description, auto));
}

// CLA-041 defect 1: the failed save must ACTUALLY teleport the target. There
// is no grid token-movement consumer app-wide (§70 playbook) — the verified
// model is CLA-384 warping_implosion_teleport / CLA-320 psychic teleport:
// register a teleport marker te (value = RAW teleportRange 5 ft) alongside
// speed_reduction in ONE merged write (§38) + record advisory log.
async function applyBranchesFailedSave({ campaignName, playerName, activeCreatureName, featureName, saveDc, teleportRangeFt }) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? [...storedEffects] : [];
    effects.push({
        effect: 'branches_of_the_tree_teleport',
        target: activeCreatureName,
        source: featureName,
        value: teleportRangeFt,
        duration: 'instant',
    });
    effects.push({
        effect: 'speed_reduction',
        target: activeCreatureName,
        source: featureName,
        value: 1000,
    });
    await writeTargetEffectsBucket(effects, campaignName);

    addExpiration({ attackerName: playerName, targetName: activeCreatureName, effects: [
        { type: 'remove_target_effect', effectKey: 'speed_reduction', source: featureName, target: activeCreatureName }
    ], campaignName, rounds: 1 });

    // L5-003 §8.1: the RAW destination is "an unoccupied space you can see
    // within {range} feet of you" — mover = the active creature, anchor =
    // this player, so teleportService can resolve it honestly. Off ⇒
    // moved:false and the advisory wording below stays exactly as today.
    const move = await applyTeleportTokenMove({
        campaignName,
        mapName: null,
        creatureName: activeCreatureName,
        anchorName: playerName,
        maxFeet: teleportRangeFt,
    });
    const moveNote = move.moved
        ? ` Token moved (${move.from.gridX},${move.from.gridY}) → (${move.to.gridX},${move.to.gridY}).`
        : ' — token position GM-enforced gridless.';

    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'branches_of_the_tree_teleported',
        name: featureName,
        targetName: activeCreatureName,
        description: `${activeCreatureName} is teleported to an unoccupied space you can see within ${teleportRangeFt} feet of ${playerName} (or the nearest unoccupied space visible)${moveNote}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[branchesOfTheTree] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: playerName,
        targetName: activeCreatureName,
        saveDc,
        saveType: 'STR',
        success: false,
        description: `${activeCreatureName} failed STR save. ${activeCreatureName} is teleported and speed reduced to 0 until end of current turn.`,
    }).catch((e) => { console.error("[branchesOfTheTree] Error:", e); });
}

async function handleTeleportAndSlow(action, playerStats, campaignName, _mapName, combatSummary) {
    const auto = action.automation;
    const featureName = action.name || 'Branches of the Tree';
    const playerName = playerStats.name;
    const refuse = (description, reason) => branchesRefuse({ campaignName, playerName, featureName, action, auto, description, reason });

    if (!isPlayerRaging(playerName)) {
        return refuse(`${featureName} refused — Rage is not active. This Reaction triggers only while your Rage is active.`, 'not_raging');
    }

    await loadCombatSummary(campaignName);
    // CLA-041 defect 2: campaign-root activeCreatureName is the truth — the
    // cached cs mirror lags (useCharActionsAttackHandlers.js:119 seam;
    // bug CLA-044 family: Next writes only top-level activeCreatureName).
    const activeCreatureName = getRuntimeValue('campaign', 'activeCreatureName') || getActiveCreatureName(campaignName);
    if (!activeCreatureName) {
        return refuse(`No active creature found. ${featureName} triggers when a creature starts its turn within 30 feet.`, 'no_active_creature');
    }

    // CLA-041 defect 5: once-per-round Reaction latch (_Warding_Flare_usedRound,
    // CLA-383 shape); re-armed at round wrap via PLAYER_ROUND_LATCH_KEYS
    // (navigationHandlers.js) + Initiative.jsx clear.
    const latchKey = '_' + featureName.replace(/\s+/g, '_') + '_usedRound';
    const currentRound = combatSummary?.round ?? getCurrentCombatRound(campaignName);
    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    const storedLatch = getRuntimeValue(playerName, latchKey);
    const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Validate-first guard (fixpass#849 census F1 — ROUND-LATCH FAMILY FIX WAVE
    // BATCH B, the damageReductionHandler:165-182 #361 fail-open LATCH mirror):
    // a corrupt stored latch resolves to a non-finite round (a non-record face
    // has no .round; a record's .round can be NaN/'abc'), and `?.round ===
    // currentRound` FAILED OPEN — the teleport+slow reaction re-fired in the
    // same round with the Reaction left unspent (a DECISION leak, not a NaN
    // write — the stamp side writes a finite round). The null-leg 0 default is
    // provably finite and the round never is 0, so the unset baseline stays
    // byte-identical. FAIL CLOSED: loud console.error + this lane's refusal
    // popup face with defect-naming copy, ZERO writes (no save prompt, no
    // latch stamp), NO branches_of_the_tree_refused row (developer guard — a
    // corrupt store is NOT an already-used row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — stored round latch is not a finite number:', playerName, latchKey);
        return refused(infoPopup(action.name, `${featureName} could not be used — its stored round latch is invalid. Nothing was spent.`, auto));
    }
    if (latchRound === currentRound) {
        return refuse(`${featureName} has already been used this round — a Reaction can only be taken once per round. It re-arms when the next round begins.`, 'reaction_spent');
    }

    // Class A #1115 (S43): validate-first, BEFORE the gate call so the
    // gate's refusal row stays purely the out_of_range face: loud
    // console.error + this lane's refusal popup face with defect-naming
    // copy, ZERO writes (the latch stamp below never runs), NO
    // branches_of_the_tree_refused row (developer guard — a corrupt
    // automation block is NOT a rules refusal row; refusalLog law W13-A
    // keeps developer-only data-hole guards console-only; the owner ruling
    // 2026-12-29 aligned this face off the refuse() row channel — the
    // rule-blocked faces keep their rows).
    const rangeText = resolveBranchesRange(auto);
    if (!rangeText) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — automation block carries no range; corrupt row, zero writes (never fabricate):', auto);
        return refused(infoPopup(action.name, `${featureName} could not be used — its automation block carries no range. Nothing was spent.`, auto));
    }

    // Class A #1125 (S53): validate-first via resolveTeleportRangeFeet (see
    // the resolver for the full census), same placement law as the range guard
    // above (before the gate, so the gate's refusal row stays purely the
    // out_of_range face). PRE-SPEND (the latch stamp + save prompt below never
    // run — "Nothing was spent." is true), this lane's refusal popup face with
    // defect-naming copy — NO branches_of_the_tree_refused row (developer
    // guard — refusalLog law W13-A keeps developer-only data-hole guards
    // console-only; the owner ruling 2026-12-29 aligned this face off the
    // refuse() row channel, retiring its 'teleport_range_missing' machine
    // token with the row).
    const teleportRangeFt = resolveTeleportRangeFeet(auto);
    if (teleportRangeFt == null) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — automation block carries no usable teleportRange; corrupt row, zero writes (never fabricate):', auto);
        return refused(infoPopup(action.name, `${featureName} could not be used — its automation block carries no usable teleport range. Nothing was spent.`, auto));
    }

    const outOfRange = await gateBranchesInRange({ featureName, auto, playerName, activeCreatureName, campaignName, _mapName });
    if (outOfRange) {
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'branches_of_the_tree_refused',
            name: featureName,
            description: `${outOfRange.payload.description} — ${featureName} requires the creature starting its turn to be within 30 feet. Nothing spent.`,
            reason: 'out_of_range',
            timestamp: Date.now(),
        }).catch((e) => { console.error("[branchesOfTheTree] Error:", e); });
        return refused(outOfRange);
    }

    // Validate-first guard (Class A — save-DC fabrication): the retired
    // `proficiency || 0` tail laundered a corrupt/missing proficiency bonus to
    // 0, fabricating a LOWER save DC that flowed into the save prompt + the
    // round-latch stamp + the ability_use log row. FAIL CLOSED: loud
    // console.error + this lane's refusal popup face with defect-naming copy,
    // ZERO writes (no save prompt, no latch stamp, no ability_use row), NO
    // branches_of_the_tree_refused row (developer guard — a corrupt store is
    // NOT an already-used row; refusalLog law W13-A keeps developer-only
    // data-hole guards console-only). The validation itself (PB positive
    // integer, STR modifier FINITE) lives in areSaveDcInputsValid — §45 hoist
    // precedent, off the complexity budget.
    // Class C family tightening (missing-row laundering): the sibling lane's
    // getAbilityModifier read LAUNDERED a missing/corrupt STR row to a finite 0
    // (abilityLookup.js:22 `?? 0`), so a MISSING STR row (or a `bonus:
    // undefined` row) PASSED the finiteness gate and proceeded with a fabricated
    // LOWER DC (8 + 0 + PB) instead of refusing. The STR modifier now arrives
    // from resolveStrModifier's DIRECT ROW INSPECTION (family shape —
    // resolveEnergyRedirectionSaveDc / resolveToppleSaveDc): a missing row or
    // undefined bonus coerces Number(undefined) → NaN → the gate refuses. (The
    // full census + the `Number(null) === 0` family-wide fence note live on
    // resolveStrModifier.)
    const strMod = resolveStrModifier(playerStats);
    const prof = playerStats.proficiency;
    if (!areSaveDcInputsValid(prof, strMod)) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — save DC inputs are corrupt (proficiency must be a positive integer, STR modifier must be finite); zero writes (never fabricate):', playerName, { proficiency: prof, strMod });
        return refused(infoPopup(action.name, `${featureName} could not be used — its save DC inputs are invalid. Nothing was spent.`, auto));
    }
    const saveDc = 8 + strMod + prof;
    // teleportRangeFt: validated at the lane entry (Class A #1125 — above),
    // never re-fabricated here (the retired double tail is deleted).

    const { promptId } = createSaveListener(campaignName, {
        targetName: activeCreatureName,
        saveType: 'STR',
        saveDc,
        attackerName: playerName,
    });

    // Reaction is spent when the save prompt is committed — stamp the latch
    // awaited BEFORE consumers re-read (§39).
    // W11(a): canonical { round, activeCreature } record shape.
    await setRuntimeValue(playerName, latchKey, { round: currentRound, activeCreature: playerName }, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} — ${activeCreatureName} must make STR save (DC ${saveDc}) or be teleported and have speed reduced to 0.`,
        promptId,
    }).catch((e) => { console.error("[branchesOfTheTree] Error:", e); });

    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;

        if (!event.detail.success) {
            await applyBranchesFailedSave({ campaignName, playerName, activeCreatureName, featureName, saveDc, teleportRangeFt });
        } else {
            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                targetName: activeCreatureName,
                saveDc,
                saveType: 'STR',
                success: true,
                description: `${activeCreatureName} succeeded on STR save. ${featureName} has no effect.`,
            }).catch((e) => { console.error("[branchesOfTheTree] Error:", e); });
        }

        window.removeEventListener('save-result', handleSaveResult);
    };

    window.addEventListener('save-result', handleSaveResult);

    return applied({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            targetName: activeCreatureName,
            description: `${activeCreatureName} must make a STR saving throw (DC ${saveDc}) or be teleported and have speed reduced to 0.`,
        },
        resolved: true, // ledger #21 Design I — save prompt armed (committed use); charges the reaction
    });
}

async function applyImprovedWardingFlare(playerStats, campaignName, defenderName) {
    const allFeatures = [
        ...(playerStats.characterAdvancement || []),
        ...(playerStats.specialActions || []),
    ];
    const improvedWf = allFeatures.find(
        f => f.name === 'Improved Warding Flare' && f.automation?.tempHpExpression
    );
    if (!improvedWf) return null;

    const wis = playerStats.abilities?.find(a => a.name === 'Wisdom');
    // Validate-first guard (charter Class A no-fallback law — the modifier-
    // laundering face): the retired `wis?.bonus ?? 0` tail laundered a
    // missing/corrupt Wisdom row to a finite +0, fabricating the 2d6+0
    // temp-HP grant that flowed into the resolving setRuntimeValue(tempHp)
    // write + the temp_hp log row — and a corrupt non-numeric bonus rode
    // through `?? 0` VERBATIM ('abc' string-concatenated into the amount,
    // '5abc' sailing past the `<= 0` gate into the write). DIRECT-ROW
    // inspection (family shape — resolveStrModifier / resolveSparkSaveDc): a
    // missing row or undefined bonus coerces Number(undefined) → NaN, a
    // corrupt non-finite bonus coerces to NaN → refuse. FAILS CLOSED: loud
    // console.error + null (no grant — ZERO writes from this face: no tempHp
    // write, no temp_hp row, no tail copy), NO refusal-log row (W13-A
    // data-hole-guard law — console-only). The flare's own commits (te →
    // latch → spend — handleWardingFlare) are a SEPARATE face and stay
    // untouched; only the temp-HP sub-grant refuses. Validate-first BEFORE
    // the dice (a refused grant consumes none). 0/negative modifiers are
    // RULES-TRUE and pass (the amount <= 0 discard below is unchanged). The
    // `Number(null) === 0` edge is the recorded family-wide fence note
    // (resolveStrModifier) — not tightened here.
    const wisMod = Number(wis?.bonus);
    if (!Number.isFinite(wisMod)) {
        console.error('[reactionDebuffHandler] Refusing Improved Warding Flare temp-HP grant — Wisdom bonus missing/corrupt (corrupt character row; never fabricate):', playerStats.name, { wisdomBonus: wis?.bonus });
        return null;
    }

    // Same-class census (fix#169 lane): the 2d6 improved-flare dice join the
    // canonical diceRoller scalar-die lane (rollDie), distribution-identical.
    const roll1 = rollDie(6);
    const roll2 = rollDie(6);
    const amount = roll1 + roll2 + wisMod;
    if (amount <= 0) return null;

    setRuntimeValue(defenderName, 'tempHp', amount, campaignName);
    return amount;
}

function hasShield(playerStats) {
    const equipped = playerStats.inventory?.equipped || [];
    for (const itemName of equipped) {
        if (!itemName || typeof itemName !== 'string') continue;
        const { baseName } = parseMagicItemName(itemName);
        const item = playerStats.equipment?.find(e => e.name === baseName);
        if (item) {
            if (item.armor_category === 'Shield') return true;
        }
    }
    return false;
}

function resolveUsesBudget(auto, playerStats, featureName) {
    const usesKey = getRuntimeUsesKey(featureName);
    const usesMax = auto.uses_expression
        ? (typeof auto.uses_expression === 'number'
            ? auto.uses_expression
            : evaluateAutoExpression(auto.uses_expression, playerStats))
        : 0;

    // W1(a) minimum-1 floor (B3-2; owner ruling SESSION 20 — the #690
    // mantleUsesGate precedent: "at CHA≤0 the check was silently skipped and
    // [the feature] had unlimited uses"). The tracked bardic row is the
    // OWNERSHIP signal — owned-only seed (trackedResources.js
    // addChannelAndInspiration: class Bard ONLY, max = Math.max(charisma?.bonus
    // || 0, 1) — the W1(a) floor the seed now carries, so a CHA≤10 bard seeds
    // the floored 1); the pre-floor RAW read seeded {0,0} ({-1,-1} below 10)
    // and made effectiveUsesMax ≤ 0:
    // BOTH the exhaustion check and the spend skipped → unlimited Cutting
    // Words. The class's own text (classes.json Bardic Inspiration): "a
    // number of times equal to your Charisma modifier (a minimum of once)"
    // — the budget floors at 1. Row ABSENT stays 0 = free/unlimited,
    // unchanged (the non-bard holders of uses-less reaction_debuff features —
    // Branches of the Tree, Protection — carry no uses in their text).
    const bardicSeed = playerStats?._trackedResources?.bardicInspirationUses;
    const bardicUsesMax = !auto.uses_expression && bardicSeed != null
        ? Math.max(1, bardicSeed.max ?? 0)
        : 0;

    const effectiveUsesMax = usesMax || bardicUsesMax;
    const effectiveUsesKey = bardicUsesMax > 0 ? 'bardicInspirationUses' : usesKey;

    return { effectiveUsesMax, effectiveUsesKey };
}

function currentUsesFor(playerName, budget) {
    return Number(getRuntimeValue(playerName, budget.effectiveUsesKey) ?? budget.effectiveUsesMax);
}

async function spendUse(playerName, budget, campaignName) {
    const currentUses = currentUsesFor(playerName, budget);
    await setRuntimeValue(playerName, budget.effectiveUsesKey, currentUses - 1, campaignName);
}

const refused = (response) => ({ refused: true, response });
const applied = (response, attackerName = null, extra = null) => ({ refused: false, response, attackerName, ...(extra || {}) });

// CLA-071: one merged patch (latch + attack marker + BI spend) written through a
// single channel so racing full-store POSTs (§39) cannot resurrect stale values.
function buildBardicStampPatch({ gate, auto, playerStats, playerName, featureName }) {
    const patch = {};
    // W11(a): the latch rides the canonical { round, activeCreature } record.
    patch[gate.latchKey] = { round: gate.currentRound, activeCreature: playerName };
    patch[gate.appliedAttackKey] = gate.attackIdentity;
    const budget = resolveUsesBudget(auto, playerStats, featureName);
    if (budget.effectiveUsesMax > 0) {
        patch[budget.effectiveUsesKey] = Math.max(0, currentUsesFor(playerName, budget) - 1);
    }
    return patch;
}

// handleAttacksVsAlly preamble gate trio, in lane order, all evaluated BEFORE
// any write: (1) no recent attack, (2) undeterminable defender, (3) self-
// exclusion — Protection RAW fires only when a creature attacks "a target
// other than you" (defender-side analog of handleWardingFlare's attacker-side
// self-attack refusal). Returns the refusal, or null when all gates pass;
// helper form keeps handleAttacksVsAlly inside the complexity budget.
function attacksVsAllyPreambleRefusal({ action, auto, attackEvent, defenderName, playerName, campaignName }) {
    // #803 rollType gate (owner ruling 2026-12-19 :1119 BATCH 2): the Protection
    // fighting style is an ATTACK-ONLY lane — 5e fighting-styles.json "when a
    // creature you can see attacks a target other than you" + 2024 the same
    // (rules-fightingStyles.js). The save lane stamps attackerName + targetName,
    // so without the discriminator an enemy-forced save against the holder's ally
    // could fire Protection. A non-attack stamp or a missing rollType is refused
    // — fail-closed, #689 canonical shape, same refusal face as the missing record.
    if (!attackEvent || attackEvent.rollType !== 'attack') {
        // W13=A (unlogged-refusal family, tail-B): terminal denial of the
        // reaction-row press (routeCtPassiveOrReaction → CharReactions row →
        // handleReactionClick → executeHandler — PP32 trace) = Face-D. This
        // lane has NO refusal helper of its own (bare refused() popups), so the
        // row routes through the fleet refusalLog canon (PP32 interception
        // precedent: no lane helper → fleet canon, never bespoke). Token
        // 'no_recent_attack' REUSED (fleet — attackEvent null ⟺ no lastAttack
        // record, findLastAttack:16-18). Row before the unchanged popup,
        // nothing spent.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack found.' });
        return refused(infoPopup(action.name, `No recent attack found. ${action.name} can only be used after an attack roll.`, auto));
    }
    if (!defenderName) {
        // W13=A (tail-B): Face-D, same lane + seam. Token 'no_defender' REUSED
        // (in-file canon — gateBardicReaction: record exists, targetName
        // missing; the blocker is the missing defender field, not a missing
        // record — the PP33 field-semantics law).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_defender', why: 'could not determine who was attacked.' });
        return refused(infoPopup(action.name, `Could not determine who was attacked. Cannot apply ${action.name}.`, auto));
    }
    if (defenderName === playerName) {
        // W13=A (tail-B): Face-D, same lane + seam. Token 'self_is_target'
        // MINTED — direction adjudication per the PP33 direction-split law:
        // IV-B 'self_attack' (reactionDamageHandler) is the ATTACKER direction
        // (attackerName === playerName — "the triggering attack must come from
        // another creature"); THIS gate is the TARGET direction (defenderName ===
        // playerName — the triggering attack targeted the holder). Cross-
        // direction reuse is forbidden; the target-direction self shape gets its
        // own token.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'self_is_target', why: 'you are the one attacked — it can only be used when a creature attacks a target other than you.' });
        return refused(infoPopup(action.name, `${action.name} cannot be used when you are the one attacked. It can only be used when a creature attacks a target other than you.`, auto));
    }
    return null;
}

// Class A #1141 (S78 — the owner-ruled #10→(b) Protection-lane
// redefinition, the no-fallback half): the validated ALLY-PROXIMITY range
// face (null = corrupt/missing — the caller refuses loudly, never
// fabricates). The BOOK trigger (both editions — 2014 PHB Protection
// fighting style + 2024 PHB Protection) is "when a creature you can see
// attacks a target other than you that is within 5 feet of you": the
// 5-ft condition attaches to the ATTACKED ALLY's proximity to the holder;
// the attacker's distance is NOT part of the trigger. The retired
// `auto.range ? parseInt(auto.range.replace(/[^0-9]/g, '')) || 5 : 5`
// DOUBLE tail fabricated the gate value onto the wrong pair (holder↔
// ATTACKER). Census: all three healthy producers AUTHOR the range (#1141
// step 1 — the fighting-style synth both rulesets — rules-fightingStyles.js
// — + the 2024 Protection feat row — 2024/feats.json), so a
// missing/blank/unparseable/non-positive face is corrupt-only (#1092 S16
// lineage — a book-true 5 is still a fabrication; the corrupt-only face
// refuses). Parse discipline mirrors resolveTeleportRangeFeet (#1125): the
// real rangeToFeet + positive-finite finiteness (Infinity 'sight' faces
// refuse). Out-of-line for the eslint complexity budget (the §45 hoist
// precedent — this file's own resolveBranchesRange/
// resolveTeleportRangeFeet/resolveBardicInspirationDie siblings).
function resolveAttacksVsAllyRangeFeet(auto) {
    const text = typeof auto?.range === 'string' && auto.range.trim() !== '' ? auto.range : null;
    if (text == null) return null;
    const feet = rangeToFeet(text);
    if (feet == null || !Number.isFinite(feet) || feet <= 0) return null;
    return feet;
}

// Class A #1147 (S81-F1 — the THIRD tail on the Protection face, #1141's
// census): the validated duration face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The retired
// `auto.duration || 'until_start_of_next_turn'` tail fabricated the te stamp
// for a row that declared none. Census: all three healthy producers AUTHOR
// duration 'until_start_of_next_turn' (the fighting-style synth both rulesets
// — rules-fightingStyles.js — + the 2024 Protection feat row —
// 2024/feats.json), so the tail is corrupt-only (#1092 S16 lineage — a
// book-true authored default is still a fabrication). Shape mirrors
// resolveWardingFlareRange (#1122) — absence-only guard; the token rides
// verbatim when authored.
function resolveAttacksVsAllyDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

async function handleAttacksVsAlly({ action, auto, playerName, campaignName, _mapName, combatSummary }) {
    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    const defenderName = attackEvent?.targetName;
    const gateRefusal = attacksVsAllyPreambleRefusal({ action, auto, attackEvent, defenderName, playerName, campaignName });
    if (gateRefusal) return gateRefusal;

    const lastAttackerName = attackResult.attackerName;

    // Class A #1141 (S78 — owner ruling #10→(b), validate-first placement
    // law): BEFORE the range gate so the gate's refusal row stays purely the
    // out_of_range face (the branches/wardingFlare corrupt-range placement
    // law). Loud console.error + this lane's refusal popup face with
    // defect-naming copy, ZERO writes (the te/spend below never run —
    // "Nothing was spent." is true, the spend lands in handle() only after
    // this route returns non-refused), NO logFeatureRefusal row (developer
    // guard — refusalLog law W13-A keeps developer-only data-hole guards
    // console-only; the owner ruling 2026-12-29 aligned this data-hole face
    // off the row channel — the rule-blocked faces keep their rows).
    const rangeFt = resolveAttacksVsAllyRangeFeet(auto);
    if (rangeFt == null) {
        console.error('[reactionDebuffHandler] Refusing ' + action.name + ' — automation block carries no usable range; corrupt row, zero writes (never fabricate):', auto);
        return refused(infoPopup(action.name, `${action.name} could not be used — its automation block carries no usable range. Nothing was spent.`, auto));
    }

    // Class A #1147 (S81-F1 — validate-first placement law, same seam as the
    // range guard): the duration face validates BEFORE the gate so the gate's
    // refusal rows stay purely range faces. Loud console.error + this lane's
    // refusal popup face with defect-naming copy, ZERO writes (the te/spend
    // below never run — "Nothing was spent." is true pre-spend), NO
    // logFeatureRefusal row (developer guard — refusalLog law W13-A keeps
    // developer-only data-hole guards console-only; the owner ruling
    // 2026-12-29 aligned this data-hole face off the row channel, retiring
    // its 'duration_missing' machine token with the row).
    const duration = resolveAttacksVsAllyDuration(auto);
    if (duration == null) {
        console.error('[reactionDebuffHandler] Refusing ' + action.name + ' — automation block carries no usable duration; corrupt row, zero writes (never fabricate):', auto);
        return refused(infoPopup(action.name, `${action.name} could not be used — its automation block carries no usable duration. Nothing was spent.`, auto));
    }

    // Class A #1141 (S78 — owner ruling #10→(b), the book-true gate): the
    // BOOK trigger's range is the ATTACKED ALLY's proximity to the holder —
    // "when a creature you can see attacks a target other than you that is
    // within 5 feet of you" (2014 PHB Protection fighting style + 2024 PHB
    // Protection). The pre-redefinition gate measured holder↔ATTACKER — the
    // wrong pair in BOTH directions (a distant attacker shooting a nearby
    // ally did NOT trigger, book-wrong; a nearby attacker shooting a distant
    // ally DID, book-wrong inverted). The ally's identity rides the attack
    // record (attackEvent.targetName — verify-first #1141: the record
    // carries it; no upstream plumbing), isWithinRange is the standing-law
    // range face, and the attacker's distance is NOT part of the trigger.
    if (_mapName) {
        const positions = await resolveMapPositions(campaignName, _mapName, playerName);
        if (positions?.attackerPos && positions?.targetPos) {
            const inRange = await isWithinRange(playerName, defenderName, rangeFt);
            if (!inRange) {
                // W13=A (tail-B): range refusal on the same press lane (Face-D),
                // fleet refusalLog seam (no in-lane helper). Token 'out_of_range'
                // REUSED (fleet reaction-family range token — the in-file
                // bardicRangeRefusal + CLA-071 comment twins; boonOfFate :57 and
                // interception :140 landed siblings). Row before the unchanged
                // popup, nothing spent. NOTE (fixpass#420, 2026-12-17): the
                // former 2-arg call (attacksVsAlly.test.js KNOWN DEFECT #1)
                // made this refusal unreachable live; the call now passes the
                // full 3-arg shape (campaignName, _mapName, playerName — the
                // bardicRangeRefusal twin), so the gate is live-reachable.
                // #1141: the refused face is now the ALLY (defenderName) — the
                // book's 5-ft condition is the ally's proximity, not the
                // attacker's.
                logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'out_of_range', why: `${defenderName} is out of range.` });
                return refused(infoPopup(action.name, `${defenderName} is out of range.`, auto));
            }
        }
    }

    // Class A #1147 (S81-F1): the retired `auto.duration || 'until_start_of_next_turn'`
    // fabrication tail is GONE — the validated duration face resolved above
    // (validate-first, before the gate) only ever sees the row's authored token.
    const storedEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const protectionEffect = {
        effect: 'protection',
        target: defenderName,
        source: playerName,
        duration: duration,
        timestamp: Date.now(),
    };
    const existingIndex = storedEffects.findIndex(
        te => te.effect === 'protection' && te.target === defenderName
    );
    if (existingIndex === -1) {
        storedEffects.push(protectionEffect);
    } else {
        storedEffects[existingIndex] = protectionEffect;
    }
    await writeTargetEffectsBucket(storedEffects, campaignName);

    const result = await handleDisadvantageDebuff({ action, campaignName, attackerName: lastAttackerName, combatSummary });
    return applied(result);
}

// Class A #1122 (S52 — the #1115 branchesOfTheTree twin, warding-flare
// face): the validated range face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The 2024 Warding Flare row now authors
// range '30 ft' (the book's figure in BOTH editions: 2014 "within 30 feet
// of you", 2024 "within 30 feet of yourself"), so a block without one is
// corrupt: the retired `auto.range || '30_ft'` tail inside
// wardingFlareRangeGate fabricated the range onto the out-of-range gate.
// The ROW is the sole author (#1092 S16 lineage — a book-true default is
// still a fabrication; the corrupt-only face refuses).
function resolveWardingFlareRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// CLA-383: attacks resolve atomically (no pre-roll reaction seam), so a
// post-roll second-d20 simulation never touches the real attack roll and
// re-fired unlimited times on one resolved attack. Adjudicate instead like
// the verified pre-hit te producers (CLA-377 Vicious Mockery, Sap, Tumble):
// gate the trigger, spend one use, and write te disadvantage_next_attack so
// the attacker's next attack roll resolves with forcedMode:'disadvantage'.
async function wardingFlareRangeGate({ auto, playerName, attackAttackerName, featureName, campaignName, _mapName }) {
    // Class A #1122 (S52): the retired `|| '30_ft'` fabrication tail is gone —
    // the sole caller (handleWardingFlare) validate-firsts auto.range before
    // this gate, so the read below only ever sees the row's authored range.
    const rangeFt = rangeToFeet(auto.range);
    if (!_mapName) return null;
    const positions = await resolveMapPositions(campaignName, _mapName, playerName);
    if (!(positions?.attackerPos && positions?.targetPos)) return null;
    const inRange = await isWithinRange(playerName, attackAttackerName, rangeFt);
    if (inRange) return null;
    return `${attackAttackerName} is out of range of ${playerName} — ${featureName} requires the attacker to be within ${rangeFt} feet.`;
}

async function handleWardingFlare({ action, auto, playerName, featureName, campaignName, _mapName, combatSummary }) {
    const refusalTag = featureName.toLowerCase().replace(/\s+/g, '_') + '_refused';
    // Class A #1122 (S52): the optional `reason` parameter rides the #1115
    // twin's machine-token shape (branchesRefuse) — every EXISTING refusal
    // call site passes description only, so their rows stay byte-identical.
    const refuse = (description, reason) => {
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: refusalTag,
            name: featureName,
            description,
            ...(reason ? { reason } : {}),
            timestamp: Date.now(),
        }).catch((e) => { console.error("[reactionDebuff] Error:", e); });
        return refused(infoPopup(action.name, description, auto));
    };

    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    // #803 rollType gate (owner ruling 2026-12-19 :1119 BATCH 2): Warding Flare is
    // an ATTACK-ONLY lane — 2014 "when you are attacked by a creature within 30 feet
    // of you that you can see" + 2024 "when a creature that you can see within 30
    // feet of yourself makes an attack roll". A non-attack stamp (save, spell-save,
    // check, …) or a missing rollType is refused — fail-closed, #689 canonical shape.
    if (!attackEvent || attackEvent.rollType !== 'attack') {
        return refuse(`No recent attack roll found. ${featureName} can only be used in reaction to an attack roll.`);
    }

    const attackAttackerName = attackResult.attackerName;
    if (!attackAttackerName || attackAttackerName === playerName) {
        return refuse(`${featureName} cannot be used against your own attack rolls.`);
    }

    const flareDefenderName = attackEvent.targetName;
    const currentRound = combatSummary.round || 1;

    // Class A #1122 (S52): validate-first, BEFORE the gate call so the
    // gate's refusal row stays purely the out_of_range face: loud
    // console.error + this lane's refusal popup face with defect-naming
    // copy, ZERO writes (the te/latch/spend below never runs), NO
    // warding_flare_refused row (developer guard — refusalLog law W13-A
    // keeps developer-only data-hole guards console-only; the owner ruling
    // 2026-12-29 aligned this data-hole face off the refuse() row channel,
    // retiring its 'range_missing' machine token with the row — the
    // rule-blocked faces keep their rows). The 2024 disk row authors '30 ft',
    // so a block without one is corrupt.
    const rangeText = resolveWardingFlareRange(auto);
    if (!rangeText) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — automation block carries no range; corrupt row, zero writes (never fabricate):', auto);
        return refused(infoPopup(action.name, `${featureName} could not be used — its automation block carries no range. Nothing was spent.`, auto));
    }

    const rangeRefusal = await wardingFlareRangeGate({ auto, playerName, attackAttackerName, featureName, campaignName, _mapName });
    if (rangeRefusal) return refuse(rangeRefusal);

    const latchKey = '_' + featureName.replace(/\s+/g, '_') + '_usedRound';
    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    const storedLatch = getRuntimeValue(playerName, latchKey);
    const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Validate-first guard (fixpass#849 census F1 — ROUND-LATCH FAMILY FIX WAVE
    // BATCH B, the damageReductionHandler:165-182 #361 fail-open LATCH mirror):
    // a corrupt stored latch resolves to a non-finite round (a non-record face
    // has no .round; a record's .round can be NaN/'abc'), and `?.round ===
    // currentRound` FAILED OPEN — the disadvantage-next-attack te re-applied in
    // the same round with the Reaction left unspent (a DECISION leak, not a NaN
    // write — the stamp side writes a finite round). The null-leg 0 default is
    // provably finite and the round never is 0, so the unset baseline stays
    // byte-identical. FAIL CLOSED: loud console.error + this lane's refusal
    // popup face with defect-naming copy, ZERO writes (no te, no latch stamp),
    // NO warding_flare_refused row (developer guard — a corrupt store is NOT
    // an already-used row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — stored round latch is not a finite number:', playerName, latchKey);
        return refused(infoPopup(action.name, `${featureName} could not be used — its stored round latch is invalid. Nothing was spent.`, auto));
    }
    if (latchRound === currentRound) {
        return refuse(`${featureName} has already been used this round — a Reaction can only be taken once per round. It re-arms when the next round begins.`);
    }

    const flareEffects = [...(getRuntimeValue('campaign', 'targetEffects') || [])];
    const flareEffect = {
        effect: 'disadvantage_next_attack',
        target: attackAttackerName,
        source: playerName,
        duration: 'until_used',
        appliedRound: currentRound,
        timestamp: Date.now(),
    };
    const flareIndex = flareEffects.findIndex(
        te => te.effect === 'disadvantage_next_attack' && te.target === attackAttackerName && te.source === playerName
    );
    if (flareIndex === -1) {
        flareEffects.push(flareEffect);
    } else {
        flareEffects[flareIndex] = flareEffect;
    }
    await writeTargetEffectsBucket(flareEffects, campaignName);

    // W11(a): canonical { round, activeCreature } record shape.
    await setRuntimeValue(playerName, latchKey, { round: currentRound, activeCreature: playerName }, campaignName);

    addExpiration({ attackerName: playerName, targetName: attackAttackerName, effects: [
        { type: 'remove_target_effect', effectKey: 'disadvantage_next_attack', source: playerName },
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

    let flareDescription = `<b>${action.name}</b><br/>Light flares between ${flareDefenderName || 'the target'} and ${attackAttackerName}.<br/>`;
    flareDescription += `${attackAttackerName} has Disadvantage on its next attack roll (until used, or until the start of ${playerName}'s next turn).`;

    return applied(infoPopup(action.name, flareDescription, auto, { defenderName: flareDefenderName, attackerName: attackAttackerName, resolved: true }), attackAttackerName); // ledger #21 Design I — te written (committed use)
}

// Class A (ADJUDICATION BATCH 2026-12-27 item #1 — the bardicRangeRefusal
// conversion, the resolveAttacksVsAllyRangeFeet #1141 template): the validated
// BARDIC range face (null = corrupt/missing — the caller refuses loudly, never
// fabricates). The retired
// `auto.range ? parseInt(auto.range.replace(/[^0-9]/g, '')) || 60 : 60` DOUBLE
// tail fabricated the 60-ft gate onto BOTH corrupt faces (missing range → the
// `: 60` leg; unparseable → parseInt('') → NaN → the `|| 60` leg). Census:
// every healthy producer AUTHORS the range (Cutting Words — classes.json Bard
// L3, 5e :1482 + 2024 classes.json :2038, both "60 ft", the book's figure:
// 2014 "within 60 feet of you", 2024 "within 60 feet of yourself"; plus the
// test-campaign bard's parseable row), so a missing/blank/unparseable/
// non-positive face is corrupt-only (#1092 S16 lineage — a book-true 60 is
// still a fabrication; the corrupt-only face refuses). Parse discipline
// mirrors resolveAttacksVsAllyRangeFeet (#1141): the real rangeToFeet +
// positive-finite finiteness (Infinity 'sight' faces refuse). The test
// fixtures' '60_ft' underscore face parses through the real normalizer.
function resolveBardicRangeFeet(auto) {
    const text = typeof auto?.range === 'string' && auto.range.trim() !== '' ? auto.range : null;
    if (text == null) return null;
    const feet = rangeToFeet(text);
    if (feet == null || !Number.isFinite(feet) || feet <= 0) return null;
    return feet;
}

// CLA-071: range gate returns the refusal descriptor (gateBardicReaction shape) so
// the caller routes it through bardicRefuse — out-of-range refusals log a
// <feature>_refused row with the fleet 'out_of_range' reason token (branches lane
// :298 / countercharmHandler.js:44 census), zero spend, zero stamp.
// Class A (ADJUDICATION BATCH 2026-12-27 item #1): the gate consumes the
// VALIDATED range face — handleBardicRoll validate-firsts
// resolveBardicRangeFeet before this call, so the retired `|| 60` / `: 60`
// fabrication tail is gone and the read below only ever sees the row's
// authored range.
async function bardicRangeRefusal({ rangeFt, campaignName, playerName, attackerName, _mapName }) {
    if (!_mapName) return null;
    const positions = await resolveMapPositions(campaignName, _mapName, playerName);
    if (!positions?.attackerPos || !positions?.targetPos) return null;
    const inRange = await isWithinRange(playerName, attackerName, rangeFt);
    if (inRange) return null;
    return { description: `${attackerName} is out of range.`, reason: 'out_of_range' };
}

// CLA-071: attack-instance identity (CLA-310 shape) — the same resolved
// lastAttack must never be subtracted from twice within the round.
function bardicAttackIdentity(attackEvent, attackerName) {
    if (attackEvent?.timestamp != null) return String(attackEvent.timestamp);
    return `d20:${attackEvent?.d20 ?? '?'}+${attackEvent?.bonus ?? 0}:${attackerName ?? ''}`;
}

// CLA-071: refusals log automation + cutting_words_refused + reason token,
// zero spend, zero stamp (CLA-383 / playbook §5 shape). title defaults to
// action.name (every pre-W13=A caller); the handleBardicRoll gate faces pass
// featureName (action.name || 'Feature') so their popups stay byte-identical.
function bardicRefuse({ campaignName, playerName, featureName, action, auto, description, reason, title = action.name }) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: featureName.toLowerCase().replace(/\s+/g, '_') + '_refused',
        name: featureName,
        description,
        reason,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[reactionDebuff] Error:", e); });
    return refused(infoPopup(title, description, auto));
}

// CLA-071: Reaction economy round latch (CLA-383 handleWardingFlare shape;
// re-armed at round wrap via PLAYER_ROUND_LATCH_KEYS + Initiative.jsx clear)
// + per-attack-instance marker so one trigger roll subtracts only once.
function gateBardicReaction({ attackEvent, attackResult, attackerName, campaignName, featureName, playerName, combatSummary }) {
    const isDamageLane = !!(attackEvent.damageTypes?.length || attackResult.totalDamage > 0);
    const latchKey = '_' + featureName.replace(/\s+/g, '_') + '_usedRound';
    const appliedAttackKey = '_' + featureName.replace(/\s+/g, '_') + '_appliedAttack';
    const currentRound = combatSummary.round || 1;
    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    const storedLatch = getRuntimeValue(playerName, latchKey, campaignName);
    const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Validate-first guard (fixpass#849 census F1 — ROUND-LATCH FAMILY FIX WAVE
    // BATCH B, the damageReductionHandler:165-182 #361 fail-open LATCH mirror):
    // a corrupt stored latch resolves to a non-finite round (a non-record face
    // has no .round; a record's .round can be NaN/'abc'), and `?.round ===
    // currentRound` FAILED OPEN — the bardic bonus was subtracted again in the
    // same round with the Reaction left unspent (a DECISION leak, not a NaN
    // write — the stamp side writes a finite round). The null-leg 0 default is
    // provably finite and the round never is 0, so the unset baseline stays
    // byte-identical. FAIL CLOSED: loud console.error + the corrupt marker the
    // caller routes to this lane's popup refusal face WITHOUT a
    // cutting_words_refused row (developer guard — a corrupt store is NOT an
    // already-used row), ZERO writes (no BI spend, no latch stamp), corrupt
    // face never repaired. Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — stored round latch is not a finite number:', playerName, latchKey);
        return { corrupt: true, refusal: `${featureName} could not be used — its stored round latch is invalid. Nothing was spent.` };
    }
    if (latchRound === currentRound) {
        return { refusal: `${featureName} has already been used this round — a Reaction can only be taken once per round. It re-arms when the next round begins.`, reason: 'reaction_spent' };
    }
    const attackIdentity = bardicAttackIdentity(attackEvent, attackerName);
    if (getRuntimeValue(playerName, appliedAttackKey, campaignName) === attackIdentity) {
        return { refusal: `${featureName} has already been applied to this roll — one trigger roll can only be subtracted once. Nothing spent.`, reason: 'attack_already_debuffed' };
    }
    if (isDamageLane && !attackEvent.targetName) {
        return { refusal: `Could not determine who ${attackerName} damaged. Cannot apply ${featureName}.`, reason: 'no_defender' };
    }
    return { latchKey, appliedAttackKey, currentRound, attackIdentity, isDamageLane };
}

// Owner ruling 1.5 (2026-12-21, Theme-1 die family): the `|| 6` is DELETED.
// DUAL-KEY read per ruleset — 2024 authors `bardic_die` flat on every Bard
// row, 5e authors `class_specific.bardic_inspiration_die` (the 5e Lore rows'
// bardic_inspiration_die debuffExpression routes through this lane — the old
// flat-only read fabricated a d6 for every 5e bard). The disk holds the
// per-level ladder, so the code never duplicates it and never fabricates a
// flat d6. VALIDATE-FIRST (B5-13 / charter Class A, the #935 shape): the
// authored face (first key present — undefined means absent; an authored
// null/0 IS corrupt) is Number-normalized + finite-and-positive, else loud
// console.error + null. The host refuses with the corrupt-latch face's shape
// (popup, NO refusal row — a missing/corrupt die is NOT an already-used row),
// ZERO spend, zero stamp. Finiteness, not typeof. File-local resolver per the
// fleet idiom; extracted to stay at the complexity ratchet.
function resolveBardicInspirationDie(classLevel, featureName, playerName) {
    const rawFlat = classLevel?.bardic_die;
    const rawSpecific = classLevel?.class_specific?.bardic_inspiration_die;
    const rawDie = rawFlat !== undefined ? rawFlat : rawSpecific;
    const die = Number(rawDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — Bardic Inspiration die is missing or corrupt:', playerName, rawDie);
        return null;
    }
    return die;
}

async function handleBardicRoll({ action, auto, playerStats, playerName, featureName, campaignName, _mapName, combatSummary }) {
    const targetInfo = await resolveTarget(campaignName, playerName);
    if (!targetInfo?.target) {
        // W13=A (unlogged-refusal family): terminal denial of the reaction-row
        // press (CharReactions.handleReactionClick → handleAutomationReaction →
        // executeHandler → setPopupHtml — nothing returned is discarded) = Face-D;
        // row before the unchanged popup via this lane's OWN refusal helper
        // (bardicRefuse canon — the range + gateBardicReaction faces already
        // route through it). Token 'no_armed_target' REUSED — the registry
        // no-target token (reactionDamageHandler :255 twin: same
        // resolveTarget→getTargetFromAttacker-null shape + copy); the item's
        // proposed 'no_target' is not the fleet token for this shape.
        return bardicRefuse({ campaignName, playerName, featureName, action, auto, title: featureName, reason: 'no_armed_target', description: `${featureName} requires a target. Select a creature in combat and try again.` });
    }

    const attackerName = targetInfo.target.name;

    // Class A (ADJUDICATION BATCH 2026-12-27 item #1 — the #1141 validate-first
    // placement law): BEFORE the range gate so the gate's refusal row stays
    // purely the out_of_range face. The retired `|| 60` / `: 60` DOUBLE tail
    // inside bardicRangeRefusal fabricated the gate onto any corrupt row.
    // Loud console.error + this lane's refusal popup face with defect-naming
    // copy, ZERO writes (the stamp never bakes — "Nothing was spent." is true
    // pre-spend), NO bardicRefuse row (developer guard — refusalLog law W13-A
    // keeps developer-only data-hole guards console-only; the owner ruling
    // 2026-12-29 aligned this data-hole face off the bardicRefuse row
    // channel, retiring its 'range_missing' machine token with the row —
    // the rule-blocked faces keep their rows).
    const rangeFt = resolveBardicRangeFeet(auto);
    if (rangeFt == null) {
        console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — automation block carries no usable range; corrupt row, zero writes (never fabricate):', auto);
        return refused(infoPopup(action.name, `${featureName} could not be used — its automation block carries no usable range. Nothing was spent.`, auto));
    }

    const rangeRefusal = await bardicRangeRefusal({ rangeFt, campaignName, playerName, attackerName, _mapName });
    if (rangeRefusal) {
        return bardicRefuse({ campaignName, playerName, featureName, action, auto, reason: rangeRefusal.reason, description: rangeRefusal.description });
    }

    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;

    if (!attackEvent || attackResult.attackerName !== attackerName) {
        // W13=A (unlogged-refusal family): Face-D on the same press lane (row
        // before the unchanged popup, lane canon). Token 'no_recent_roll'
        // MINTED — no twin exists: fleet 'no_recent_attack' is attack-specific
        // (every site gates on attackEvent), but this gate + its copy are
        // roll-generic (lastAttack rollType: attack/check/skill/save; the
        // popup says "attack, damage, or ability check"). Item proposal
        // validated; no roll-token twin found repo-wide.
        return bardicRefuse({ campaignName, playerName, featureName, action, auto, title: featureName, reason: 'no_recent_roll', description: `No recent roll found for ${attackerName} (attack, damage, or ability check). ${featureName} must be used shortly after the roll.` });
    }

    const gate = gateBardicReaction({ attackEvent, attackResult, attackerName, campaignName, featureName, playerName, combatSummary });
    // BATCH B corrupt-latch face (fixpass#849 census F1): gateBardicReaction
    // flagged a non-finite stored round latch — route to this lane's popup
    // refusal face WITHOUT the bardicRefuse row (a corrupt store is NOT an
    // already-used row; the loud console.error already fired at the gate).
    // Zero spend, zero stamp, corrupt face never repaired.
    if (gate.corrupt) {
        return refused(infoPopup(action.name, gate.refusal, auto));
    }
    if (gate.refusal) {
        return bardicRefuse({ campaignName, playerName, featureName, action, auto, reason: gate.reason, description: gate.refusal });
    }

    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const bardicDieSize = resolveBardicInspirationDie(classLevel, featureName, playerName);
    if (bardicDieSize === null) {
        return refused(infoPopup(action.name, `${featureName} could not be used — its stored Bardic Inspiration die is missing or corrupt. Nothing was spent.`, auto));
    }
    // Same-class census (fix#169 lane): the bardic inspiration die rolls
    // through the canonical diceRoller scalar-die lane (rollDie).
    const biDieRoll = rollDie(bardicDieSize);

    // CLA-071 §39 single-channel writes: bake latch + marker + BI spend into the
    // client store BEFORE dispatch (skipSync = store only, no racing POST), so the
    // rollback heal's own full-store snapshot carries the final economy values.
    // Refusals above never bake, so they cost nothing.
    const stampPatch = buildBardicStampPatch({ gate, auto, playerStats, playerName, featureName });
    setRuntimeObject(playerName, stampPatch, campaignName, true);

    let result;
    if (gate.isDamageLane) {
        result = await handleDamageDebuff({ action, campaignName, attackerName, bardicDieSize, biDieRoll, combatSummary });
    } else {
        result = await handleAttackRollDebuff({ action, campaignName, attackerName, bardicDieSize, biDieRoll, combatSummary });
    }

    // Flush the baked store after dispatch: the no-heal lanes issue no other POST,
    // and on heal lanes this body is byte-identical for the economy keys, so
    // network reordering (§39) cannot resurrect a stale BI spend.
    const flushKey = '_' + featureName.replace(/\s+/g, '_') + '_flushTs';
    await setRuntimeObject(playerName, { ...stampPatch, [flushKey]: Date.now() }, campaignName);

    return applied(result, attackerName, { preSpent: true });
}

async function logAttacksVsAllyTail(playerName, featureName, campaignName, result) {
    const defenderName = result?.defenderName || 'the target';
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: result.payload.description,
        targetName: defenderName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[reactionDebuff] Error:", e); });
    return result;
}

async function logWardingFlareTail({ action: _action, playerStats, playerName, featureName, campaignName, attackerName, result }) {
    const defenderName = result?.defenderName;
    if (defenderName) {
        const tempHpAmount = await applyImprovedWardingFlare(playerStats, campaignName, defenderName);
        if (tempHpAmount) {
            // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
            // digest #7; ruling 4.5 conversion): temp HP is neither the heal
            // hp_change family nor a bare ability_use — the Improved Warding
            // Flare grant rides temp_hp with the family's canonical stamps.
            // The ability_use/condition rows below keep the reaction event;
            // this is the sibling grant row. Reaction charging is untouched.
            addEntry(campaignName, {
                type: 'temp_hp',
                targetName: defenderName,
                amount: tempHpAmount,
                sourceName: 'Improved Warding Flare',
                description: `${defenderName} gains ${tempHpAmount} temporary hit points from Improved Warding Flare.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[reactionDebuff:log-error]', e); });
            result.payload.description += `<br/><br/>${defenderName} gains ${tempHpAmount} Temporary Hit Points from Improved Warding Flare.`;
        }
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} to give ${attackerName} Disadvantage on their next attack roll.`,
        targetName: attackerName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[reactionDebuff] Error:", e); });

    addEntry(campaignName, {
        type: 'condition',
        characterName: playerName,
        targetName: attackerName,
        condition: 'Disadvantage on next attack',
        source: featureName,
        description: `${attackerName} has Disadvantage on its next attack roll (from ${playerName}'s ${featureName}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[reactionDebuff] Error:", e); });

    return result;
}

function rechargeLabel(auto) {
    return auto.recharge === 'short_rest' ? 'Short or Long Rest' : 'Long Rest';
}

// Effect → runner/tail-logger routes (dispatched by auto.effect).
const EFFECT_ROUTES = {
    disadvantage_on_attacks_vs_ally: {
        run: (ctx) => handleAttacksVsAlly({ action: ctx.action, auto: ctx.auto, playerStats: ctx.playerStats, playerName: ctx.playerName, campaignName: ctx.campaignName, _mapName: ctx._mapName, combatSummary: ctx.combatSummary }),
        tail: (ctx) => logAttacksVsAllyTail(ctx.playerName, ctx.featureName, ctx.campaignName, ctx.outcome.response),
    },
    disadvantage_on_attack_roll: {
        run: (ctx) => handleWardingFlare({ action: ctx.action, auto: ctx.auto, playerName: ctx.playerName, featureName: ctx.featureName, campaignName: ctx.campaignName, _mapName: ctx._mapName, combatSummary: ctx.combatSummary }),
        tail: (ctx) => logWardingFlareTail({ action: ctx.action, playerStats: ctx.playerStats, playerName: ctx.playerName, featureName: ctx.featureName, campaignName: ctx.campaignName, attackerName: ctx.outcome.attackerName, result: ctx.outcome.response }),
    },
    teleport_and_slow: {
        run: async (ctx) => await handleTeleportAndSlow(ctx.action, ctx.playerStats, ctx.campaignName, ctx._mapName, ctx.combatSummary),
        // CLA-041 defect 6: the handler logs its own ability_use spend row
        // with promptId — suppress the generic tail to stop duplicate entries.
        skipUseLogTail: true,
        tail: null,
    },
};

const DEFAULT_EFFECT_ROUTE = {
    run: (ctx) => handleBardicRoll({ action: ctx.action, auto: ctx.auto, playerStats: ctx.playerStats, playerName: ctx.playerName, featureName: ctx.featureName, campaignName: ctx.campaignName, _mapName: ctx._mapName, combatSummary: ctx.combatSummary }),
    tail: null,
};

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Feature';

    if (auto.requiresShield && !hasShield(playerStats)) {
        // W13=A (unlogged-refusal family, tail-B): equipment-prerequisite refusal
        // at the handle() front door (press lane: routeCtPassiveOrReaction →
        // CharReactions row → handleReactionClick → executeHandler — PP32
        // trace) = Face-D; row before the unchanged popup via the fleet
        // refusalLog seam this file's uses-gate below already routes. Token
        // 'no_shield_equipped' MINTED — no fleet equipment-prerequisite token
        // exists (the damageReductionHandler:151 shape twin — identical popup
        // copy — does not log; grep-proven).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_shield_equipped', why: 'you must be holding a Shield to use this Reaction.' });
        return infoPopup(featureName, `${featureName}: You must be holding a Shield to use this Reaction.`, auto);
    }

    const budget = resolveUsesBudget(auto, playerStats, featureName);

    if (budget.effectiveUsesMax > 0) {
        // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
        // #690 mantleUsesGate precedent — B3-2): currentUsesFor coerces the
        // stored bucket through Number() — a non-numeric string, a grant-token
        // OBJECT (the {current,max} shape bardicInspirationHandler writes onto
        // a granted target's key), or an infinite value → NaN/Infinity — and
        // `NaN <= 0` is FALSE, so the exhaustion check below would PASS and
        // BOTH spend channels (buildBardicStampPatch + spendUse) would write
        // NaN−1 into the bucket. The ?? default leg is provably finite (the
        // W1(a)-floored bardic max or the expression max), so non-finite can
        // ONLY be a corrupt stored bucket. FAIL CLOSED: loud console.error +
        // this lane's popup refusal face with defect-naming copy (the
        // in-file latch-guard canon — handleWardingFlare /
        // gateBardicReaction corrupt faces), ZERO writes, NO
        // no_uses_remaining refusal-log row (a corrupt store is NOT a
        // uses-exhausted row — the refusalLog header's developer-guard law).
        // Finiteness, not typeof.
        const currentUses = currentUsesFor(playerName, budget);
        if (!Number.isFinite(currentUses)) {
            console.error('[reactionDebuffHandler] Refusing ' + featureName + ' — stored uses bucket is not a finite number:', playerName, budget.effectiveUsesKey);
            return infoPopup(featureName, `${featureName} could not be used — its stored uses bucket is invalid. Nothing was spent.`, auto);
        }
        if (currentUses <= 0) {
            // W13=G12c promotion (G11-b list): press-path zero-uses refusal was
            // popup-only; log before the popup (nothing spent).
            logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: `no uses remaining (recharges on a ${rechargeLabel(auto)}).` });
            return infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a ${rechargeLabel(auto)}.`, auto);
        }
    }

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        // W13=A (unlogged-refusal family, tail-B): no-combat-context refusal at
        // the front door (same press lane, Face-D). Token 'no_combat_context'
        // REUSED (fleet PP19 — reactionDamageHandler:806 byte-structural twin:
        // the pure !cs gate). Row before the unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_combat_context', why: 'no combat context found.' });
        return infoPopup(featureName, `No combat context found. Cannot apply ${featureName}.`, auto);
    }

    const route = EFFECT_ROUTES[auto.effect || ''] || DEFAULT_EFFECT_ROUTE;
    const outcome = await route.run({ action, auto, playerStats, playerName, featureName, campaignName, _mapName, combatSummary });

    if (outcome.refused) return outcome.response;

    if (budget.effectiveUsesMax > 0 && !outcome.preSpent) {
        await spendUse(playerName, budget, campaignName);
    }

    if (route.tail) {
        return route.tail({ action, auto, playerStats, playerName, featureName, campaignName, _mapName, combatSummary, outcome });
    }

    if (route.skipUseLogTail) return outcome.response;

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: outcome.response.payload.description,
        targetName: outcome.attackerName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[reactionDebuff] Error:", e); });

    return outcome.response;
}
