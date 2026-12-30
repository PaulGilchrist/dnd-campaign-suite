import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { markOncePerTurn } from '../../common/oncePerTurn.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { ancestryNoUsesPopup, ancestryCorruptUsesPopup, ancestryInfoPopup, frostsChillAttackerGate, stormsThunderTargetGate, attackerRollGate, resolveAncestryUses, applyAncestryDamage, ancestryDamagePopup, applySpeedReductionEffect, logSpeedReductionCondition, stormsThunderRangeRefusal, stonesEnduranceDamageGate, stonesEnduranceRoundRefusal, stonesEnduranceCapNote, applyHillsTumbleEffect } from './giantAncestryUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

export async function handleCloudsJauntDirect(action, playerStats, campaignName) {
    const optName = "Cloud's Jaunt";
    // FENCE M lane 2 (fixpass#842 census NaN-GATE TIER-2): the inline
    // proficiency-max read was a byte-identical duplicate of
    // resolveAncestryUses — it now rides the resolver so lane 1's
    // validate-first guard closes this gate too (repo law: one canonical
    // read/guard per family). Honest-path behaviour is unchanged.
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    // W13=A part iv-d: the zero-uses refusal was an inline popup-only build
    // bypassing ancestryNoUsesPopup — now routed through the shared helper like
    // every other ancestor's uses gate (W13=G12c): byte-identical popup + the
    // logged clouds_jaunt_refused row (reason no_uses_remaining), before any spend.
    if (currentUses <= 0) return ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: "Cloud's Jaunt",
        description: `${playerStats.name} used Cloud's Jaunt to teleport up to 30 feet to an unoccupied space they can see.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: "Cloud's Jaunt",
            automationType: 'teleport',
            description: `Cloud's Jaunt: Teleported up to 30 feet to an unoccupied space they can see.`,
            automation: action.automation,
        },
    };
}

// No-fallback law (B5-13 / charter Class A — fixpass#1250 S207 batch 2, the
// #1247-H2 follow-on; fixpass#1252 S207 batch 3 landed the identical Storm's
// Thunder twins): the retired `damage || '1d10'` / `damage || '1d6'` /
// `damage || '1d8'` (formula) + `damageType || 'Fire'` / `damageType || 'Cold'`
// / `damageType || 'Thunder'` tails FABRICATED game value for a corrupt
// automation row — the formula is the
// ROLLED damage input (rollExpression → applyAncestryDamage → real HP on the
// target) and the type rides applyDamageToTarget's resistance/immunity/
// absorption/ward lanes + the log/popup copy. Producer census: the sole live
// producers author BOTH fields — the Fire Giant row authors damage "1d10" +
// damageType "Fire" (2024/races.json:548-549 — the book's "1d10 Fire damage"),
// the Frost Giant row authors damage "1d6" + damageType "Cold"
// (2024/races.json:571-572 — the book's "1d6 Cold damage"), and the Storm
// Giant row authors damage "1d8" + damageType "Thunder"
// (2024/races.json:640-641 — the book's "1d8 Thunder damage"), so a
// valueless/garbage field is corrupt-only. Guard = the #1247 envenom two-gate precedent
// (attackRiderHandler.js:779-790 — the same damage-family reach): (a) both
// fields validate-first (non-empty strings); (b) the roll result non-null +
// finite + > 0 (the #945 honest-null contract — rollExpression returns null
// ONLY on empty/junk formulas, diceRoller.js:123-125/:163-164; gate (b) also
// keeps applyAncestryDamage's `?? 0` leg — giantAncestryUtils.js:75, out of
// fence — unreachable from these handlers). Refusal = this file's
// defect-popup idiom (the #1247 face-5 ancestryInfoPopup shape —
// defect-naming copy, ZERO writes, ZERO log rows), BEFORE the uses spend (the
// roll itself writes nothing). Shared by all three guarded handlers
// (no-duplication law); fixpass#1252 landed the Storm's Thunder twins with
// the resolver call ABOVE its uses spend — its spend PRECEDED the reads,
// the structural opposite of the guard-before-spend placement, so a tail
// swap in place would have drained the spend on a corrupt face.
function resolveAncestryDamageRoll(optName, automation) {
    const formula = automation.damage;
    const damageType = automation.damageType;
    if (typeof formula !== 'string' || !formula.trim()
        || typeof damageType !== 'string' || !damageType.trim()) {
        console.error(`[giantAncestry] ${optName} automation authors no valid damage formula/damage type — refusing to fabricate the roll (B5-13):`, automation);
        return { refusal: ancestryInfoPopup(optName, `${optName} could not be used — its automation row authors no valid damage formula or damage type. Nothing was spent.`, automation) };
    }
    const damageResult = rollExpression(formula);
    if (!damageResult || !Number.isFinite(damageResult.total) || damageResult.total <= 0) {
        console.error(`[giantAncestry] ${optName} damage roll produced no valid total — refusing to fabricate damage (B5-13):`, formula);
        return { refusal: ancestryInfoPopup(optName, `${optName} could not be used — its damage roll produced no valid total. Nothing was spent.`, automation) };
    }
    return { formula, damageResult, damageType };
}

export async function handleFiresBurnDirect(action, playerStats, campaignName) {
    const optName = "Fire's Burn";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 3 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    if (currentUses <= 0) return ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = attackerRollGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = lastAttack.targetName;

    // fixpass#1250 S207 batch 2 corrupt face (the resolver guard logged the
    // defect): refuse BEFORE the uses spend — zero writes, no row (the roll
    // inside the resolver writes nothing).
    const { formula, damageResult, damageType, refusal } = resolveAncestryDamageRoll(optName, action.automation);
    if (refusal) return refusal;

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName, damageResult, damageType, campaignName, playerStats });

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'damage',
        name: optName + ' Damage',
        targetName,
        damageType,
        total: actualDamage,
        formula,
        rolls: damageResult?.rolls,
        description: `${playerStats.name} used ${optName} to deal ${actualDamage} fire damage to ${targetName}.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return ancestryDamagePopup({ optName, formula, damageResult, actualDamage, targetName, oldHp, newHp, damageType });
}

export async function handleFrostsChillDirect(action, playerStats, campaignName) {
    const optName = "Frost's Chill";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 4 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = frostsChillAttackerGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = lastAttack.targetName;

    // fixpass#1250 S207 batch 2 corrupt face (the resolver guard logged the
    // defect): refuse BEFORE the uses spend — zero writes, no row (the roll
    // inside the resolver writes nothing).
    const { formula, damageResult, damageType, refusal } = resolveAncestryDamageRoll(optName, action.automation);
    if (refusal) return refusal;

    // No-fallback law (B5-13 / charter Class A — fixpass#1247 S207 batch 1):
    // the retired `|| 10` tail FABRICATED a −10 ft Speed reduction for a
    // corrupt automation row. Producer census: the one live frosts_chill row
    // authors "10_ft" (2024/races.json:574 — the book's "reduce its Speed by
    // 10 feet"), so a valueless/garbage value is corrupt-only → validate-first
    // with the family predicate, refuse LOUDLY with the file's defect-popup
    // idiom (ancestryCorruptUsesPopup's shape — defect-naming copy, ZERO
    // writes, ZERO log rows; the guard sits before the uses spend, and the
    // roll above writes nothing).
    const speedReduction = parseInt((action.automation.value || '').replace('_ft', ''), 10);
    if (!Number.isFinite(speedReduction) || speedReduction <= 0) {
        console.error(`[giantAncestry] Frost's Chill automation authors no valid speed-reduction value — refusing to fabricate one (B5-13):`, action.automation.value);
        return ancestryInfoPopup(optName, "Frost's Chill could not be used — its automation row authors no valid speed-reduction value. Nothing was spent.", action.automation);
    }

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName, damageResult, damageType, campaignName, playerStats });

    await applySpeedReductionEffect(targetName, optName, speedReduction, campaignName, playerStats.name);

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'damage',
        name: "Frost's Chill" + ' Damage',
        targetName,
        damageType,
        total: actualDamage,
        formula,
        rolls: damageResult?.rolls,
        description: `${playerStats.name} used Frost's Chill to deal ${actualDamage} cold damage to ${targetName}.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await logSpeedReductionCondition(campaignName, playerStats, optName, targetName, speedReduction);

    return ancestryDamagePopup({ optName, formula, damageResult, actualDamage, targetName, oldHp, newHp, damageType });
}

// CLA-169: rides the shared Fire's Burn / Frost's Chill lane — the Actions-panel
// chip is always clickable; attackerRollGate refuses on click with a logged
// hills_tumble_refused (attack_missed / no_damage_dealt) and ZERO spend.
export async function handleHillsTumbleDirect(action, playerStats, campaignName) {
    const optName = "Hill's Tumble";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 5 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = attackerRollGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = lastAttack.targetName;

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    applyHillsTumbleEffect(targetName, playerStats, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} to give ${targetName} Disadvantage on their next attack roll.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await addEntry(campaignName, {
        type: 'condition',
        characterName: playerStats.name,
        targetName,
        condition: 'Disadvantage on next attack',
        source: optName,
        description: `${playerStats.name} used ${optName} to apply Disadvantage on the next attack roll to ${targetName} until the end of their next turn.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: optName,
            automationType: 'hills_tumble',
            description: `${optName}: <strong>${targetName}</strong> has Disadvantage on its next attack roll until the end of its next turn.`,
            automation: action.automation,
        },
    };
}

// FENCE M complexity relief (#295 law — fixpass#842 census FENCE M lane 6):
// the corrupt-face guard pushed handleStonesEnduranceDirect over the
// complexity ratchet; the cap-note composition (two ternaries, one concept —
// the log suffix and the popup suffix both derive from the same capNote)
// moves here unchanged: behavior-preserving extraction per the #846/#851
// complexity-forced precedent. The guard idiom and every landed hunk (the
// CLA-335 round latch, the damage gate, the spend) stay byte-identical.
function stonesEnduranceCapSuffixes(totalHeal, rawHeal, finalHeal) {
    const capNote = stonesEnduranceCapNote(totalHeal, rawHeal, finalHeal);
    return {
        logSuffix: capNote ? `, ${capNote}` : '',
        popupSuffix: capNote ? ` (${capNote})` : '',
    };
}

export async function handleStonesEnduranceDirect(action, playerStats, campaignName) {
    const optName = "Stone's Endurance";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 6 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = stonesEnduranceDamageGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    // Class E dead-tail retire (bug-list Batch #501 — verify-trace at the
    // 100%-sure bar): the retired `|| 0` tail was UNREACHABLE. The
    // stonesEnduranceDamageGate call above runs on this same record and
    // refuses every falsy/≤0 totalDamage (no_damage_dealt) before this line —
    // a passing path always carries a positive damage total (findLastAttack's
    // contract authors totalDamage as a number). The tail could never fire;
    // the direct read is behaviorally identical on every reachable face. The
    // gate's damage-direction fold is pinned by the lane's no_damage_dealt
    // wiring pin (giantAncestry-stonesEndurance.test.js).
    const totalDamage = lastAttack.totalDamage;

    // CLA-335: Reaction-economy round latch — one triggering hit can only be
    // reduced once. Mirrors the CLA-315 Slow Fall / CLA-297 Retaliation /
    // CLA-310 Shadowy Dodge recipe: stamp holder playerStats.name with a round
    // read from a FRESH getCombatContext (never the stale cs mirror, FT-082);
    // re-arms when the round advances (also cleared at initiative roll in
    // initiative.jsx / navigationHandlers.js).
    const combatContext = await getCombatContext(campaignName);
    const currentRound = combatContext?.round || 1;
    const usedRoundKey = '_Stones_Endurance_usedRound';
    // W11(a) single-shape read (#822 record-shape convergence — the
    // damageReductionHandler:160-164 twin): the stamp is the canonical
    // { round, activeCreature } record (or absent — the null leg keeps the
    // provably finite 0 default; the round-wrap / initiative-roll clear lanes
    // null this key unconditionally, so the guard below can never brick the
    // latch).
    const storedLatch = getRuntimeValue(playerStats.name, usedRoundKey, campaignName);
    const usedRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Round-latch ADDENDUM guard (fixpass#860 — the #854 cross-fence finding,
    // the round-latch family's undisputed sibling; the landed Batch A-D
    // canonical shape, the damageReductionHandler:165-182 #361 fail-open
    // LATCH mirror): a corrupt stored latch resolves to a non-finite round (a
    // non-record face has no .round; a record's .round can be NaN/'abc'), and
    // `?.round === currentRound` FAILED OPEN — the trait re-fired in the same
    // round (a DECISION leak, not a NaN write — the markOncePerTurn stamp side
    // writes a finite round). The null-leg 0 default is provably finite and
    // currentRound (`|| 1`) is never 0, so the unset baseline stays
    // byte-identical. FAIL CLOSED: loud console.error + the lane's
    // defect-naming popup — NEVER the stonesEnduranceRoundRefusal exhaustion
    // face (a corrupt store is NOT an already-used row), ZERO writes (no uses
    // spend, no latch stamp), NO stones_endurance_refused row. Finiteness,
    // not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error("[giantAncestryTraits] Refusing Stone's Endurance — stored round latch is not a finite number:", playerStats.name, usedRoundKey);
        return ancestryInfoPopup(optName, `${optName} could not be used — its stored round latch is invalid. Nothing was spent.`, action.automation);
    }
    if (usedRound === currentRound) {
        return stonesEnduranceRoundRefusal(campaignName, playerStats, optName, action.automation);
    }

    // Class A (no-fallback law) + family direct-row shape: the `|| 0` tail
    // LAUNDERED a missing/corrupt Constitution row into a finite 0 — the heal
    // (1d12 + CON) folded the fabricated 0 into the use spend + latch stamp +
    // applyHealingToTarget write. The uses/latch/damage gates above already
    // refuse before any roll/write; this guard keeps the same zero-roll,
    // zero-write placement (defect-naming popup, the corrupt-latch idiom
    // above). Rules-true 0/negative CON is finite and folds signed unchanged.
    const conRow = playerStats.abilities?.find(a => a.name === 'Constitution');
    const conMod = Number(conRow?.bonus);
    if (!Number.isFinite(conMod)) {
        console.error(`[giantAncestryTraits] Refusing ${optName} — the Constitution bonus is missing or corrupt for ${playerStats.name} (corrupt character row; never fabricate). No heal, no use spent, no latch stamp. Zero writes.`);
        return ancestryInfoPopup(optName, `${optName} could not be used — the character's Constitution bonus is missing or corrupt. Nothing was spent.`, action.automation);
    }

    const enduranceRoll = rollExpression('1d12');
    const totalHeal = enduranceRoll.total + conMod;
    const rawHeal = Math.min(totalHeal, totalDamage);

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
    // W11(a): canonical markOncePerTurn writer ({ round, activeCreature }).
    await markOncePerTurn(optName, usedRoundKey, playerStats, campaignName);

    const cs = await getCombatContext(campaignName);
    const healResult = applyHealingToTarget(cs, playerStats.name, rawHeal, campaignName);
    const finalHeal = healResult?.actualHeal ?? rawHeal;

    const capSuffixes = stonesEnduranceCapSuffixes(totalHeal, rawHeal, finalHeal);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} to heal ${finalHeal} HP (rolled ${enduranceRoll.total} + ${conMod} CON modifier = ${totalHeal}${capSuffixes.logSuffix}).`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await addEntry(campaignName, {
        type: 'healing',
        characterName: playerStats.name,
        targetName: playerStats.name,
        amount: finalHeal,
        sourceName: optName,
        description: `${playerStats.name} used ${optName} to heal ${finalHeal} HP.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: optName,
            automationType: 'stones_endurance',
            description: `${optName}: Rolled <strong>${enduranceRoll.total}</strong> + ${conMod} CON = <strong>${totalHeal}</strong>${capSuffixes.popupSuffix}. Healed <strong>${finalHeal}</strong> HP.`,
            automation: action.automation,
        },
        resolved: true, // ledger #21 Design I — heal applied + uses spent + latch stamped (committed use); charges the reaction
    };
}

export async function handleStormsThunderDirect(action, playerStats, campaignName, _mapName) {
    const optName = "Storm's Thunder";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 7 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = stormsThunderTargetGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const attackerName = lastAttack.attackerName;

    // CLA-337: 60-ft trigger gate — the attacker must be within the trait's
    // range. Canonical isWithinRange helper (rangeCheck.js): strict token
    // distances on a mapped rig, lenient true when gridless/unpositioned.
    // No-fallback law (B5-13 / charter Class A — fixpass#1254 S207 batch 4,
    // the #1252-N5 follow-on): the retired `?? 60` tail FABRICATED the 60-ft
    // gate width on a corrupt automation row instead of refusing. Producer
    // census: the sole live storms_thunder row authors range "60_ft"
    // (2024/races.json:642 — the book's "within 60 feet"), so a
    // valueless/garbage range is corrupt-only. The gate WIDTH is a game value
    // (it decides the trigger's admit/refuse AND the out-of-range refusal
    // copy). Validate-first (the family predicate: finite + > 0 — the gate
    // needs a measurable width; null/0/negative/Infinity refuse), loud
    // console.error, defect-popup refusal BEFORE the uses spend (zero writes —
    // the #1250/#1252 defect idiom).
    const rangeFt = rangeToFeet(action.automation.range);
    if (!Number.isFinite(rangeFt) || rangeFt <= 0) {
        console.error(`[giantAncestry] ${optName} automation authors no valid range — refusing to fabricate the trigger gate (B5-13):`, action.automation.range);
        return ancestryInfoPopup(optName, `${optName} could not be used — its automation row authors no valid range. Nothing was spent.`, action.automation);
    }
    const inRange = await isWithinRange(attackerName, playerStats.name, rangeFt);
    if (!inRange) {
        return stormsThunderRangeRefusal({
    campaignName,
    playerStats,
    optName,
    automation: action.automation,
    attackerName,
    rangeFt,
});
    }

    // fixpass#1252 S207 batch 3 corrupt face (the resolver guard logged the
    // defect): refuse BEFORE the uses spend — zero writes, no row (the roll
    // inside the resolver writes nothing). Storm's Thunder's spend PRECEDED
    // the damage reads, so the resolver call lands above the spend — the
    // "resource never spent on a corrupt face" law (#1148/#1161; the #1250
    // resolver's before-the-spend placement).
    const { formula, damageResult, damageType, refusal } = resolveAncestryDamageRoll(optName, action.automation);
    if (refusal) return refusal;

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName: attackerName, damageResult, damageType, campaignName, playerStats });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} against ${attackerName} (${currentUses - 1} uses remaining), dealing ${actualDamage} ${damageType} damage.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'damage',
        name: optName + ' Damage',
        targetName: attackerName,
        damageType,
        total: actualDamage,
        formula,
        rolls: damageResult?.rolls,
        description: `${playerStats.name} used ${optName} to deal ${actualDamage} thunder damage to ${attackerName}.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return ancestryDamagePopup({ optName, formula, damageResult, actualDamage, targetName: attackerName, oldHp, newHp, damageType });
}
