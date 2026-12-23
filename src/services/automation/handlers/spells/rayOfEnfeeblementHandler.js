import { rollD20 } from '../../../dice/diceRoller.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Ray of
// Enfeeblement authored 'Up to 1 minute' (disk 5e spells.json,
// concentration:true) / 2024 'Concentration, up to 1 minute' ⇒ {rounds:10,
// until:'combat'} (canonical parser ×10 — the pre-fix '1 minute = 10 rounds
// default' comment is now actually TRUE). BACKSTOP ONLY — CONCENTRATION remains
// the primary ender (clearPendingExpirations, concentrationService.js:289,
// untouched); the end-of-turn repeat-CON-save lane ends it earlier by RAW; the
// anchored disadvantage_next_attack leg below keeps its expireOnCreatureName
// shape (not a hold — untouched); first seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)


export async function handle(action, playerStats, campaignName, _mapName) {
    // fixpass#1276 (S247 FACE 1, owner ruling 2026-12-23 — "all book written
    // rules must be honestly implemented and accurate to those rules"): FACE
    // DISPATCH on the row's own book-true discriminator — attack_type. The 5e
    // row carries "ranged" (the 2014 attack face, PHB p.269 — book-correct per
    // #1257 §1, KEPT-with-evidence by #1264); the 2024 row carries null + dc
    // CON (the CON-save face, PHB'24 p.311). The #1263 validate-first refusal
    // on attack-face rows is RETIRED — handleAttackFace below IS the 2014 model
    // (the owner ordered the book rule BUILT, not left refused/GM-adjudicated).
    // Every row shape this name-keyed handler can receive is buildable (attack
    // face / save face), so no refusal leg remains; the gate (triggerSpells.js
    // → index.js:469) routes BOTH rulesets' casts here and each rides its own
    // face. A corrupt valueless stamp (attack_type '') is falsy → the save
    // face, whose buildSaveDc seam refuses a dc-less row loudly (sentinel
    // idiom) — the census names exactly two row faces ('ranged' / null), both
    // covered; no unbuildable face exists to refuse.
    const spell = action.spell;
    if (spell?.attack_type) {
        return await handleAttackFace(action, playerStats, campaignName);
    }

    // 2024 CON-save face (PHB'24 p.311) — the control lane, unchanged.
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    storeSpellLastAttack(campaignName, {
        casterName: playerStats.name,
        spellName: 'Ray of Enfeeblement',
        saveType: 'CON',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetName = auto.targetName || 'Unknown';

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Ray of Enfeeblement',
        description: `${playerStats.name} casts Ray of Enfeeblement on ${targetName}. ${targetName} must make a CON save (DC ${dc}).`,
        promptId,
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    const saveResult = await promise;

    if (saveResult.success) {
        return await handleRaySaveSuccess({ playerStats, campaignName, targetName, dc, saveResult });
    }

    // ── Failed save: apply debuffs via targetEffects ──

    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'ray_of_enfeeble_debuff' && te.source === playerStats.name
    );

    const rayEffect = {
        target: targetName,
        effect: 'ray_of_enfeeble_debuff',
        source: playerStats.name,
        slotLevel: auto.slotLevel || 2,
        duration: 'concentration',
        dc,
        strCheckDisadvantage: true,
        rayOfEnfeebleDamageReduction: true,
    };

    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = rayEffect;
    } else {
        allTargetEffects.push(rayEffect);
    }

    writeTargetEffectsBucket(allTargetEffects, campaignName);

    // Store effect metadata with DC and ability for the end-of-turn repeat CON save (badge-click model)
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        ray_of_enfeeble_debuff: {
            ...(existingMeta.ray_of_enfeeble_debuff || {}),
            dc,
            ability: 'con',
        },
    }, campaignName);

    // Set concentration tracking on the caster
    const combatSummary = getCombatSummary(campaignName);
    if (combatSummary) {
        addConcentration(combatSummary, playerStats.name, 'Ray of Enfeeblement', dc);
        storage.set('combatSummary', combatSummary, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    // Apply expiration (concentration handles duration; authored 1 minute is the
    // backstop clock {10,'combat'} — see concentrationBackstopClock doc)
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'ray_of_enfeeble_debuff', source: playerStats.name },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Ray of Enfeeblement debuff',
        reason: 'Ray of Enfeeblement (failed save)',
        note: `${targetName} has Disadvantage on Strength-based d20 tests and subtracts 1d8 from all damage rolls (Concentration, up to 1 minute). Target repeats CON save at end of each turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['ray_of_enfeeble_debuff'],
        appliedDamage: 0,
    });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Ray of Enfeeblement',
            targetName,
            description: `${targetName} failed the CON save. ${targetName} has Disadvantage on Strength-based d20 tests and subtracts 1d8 from all damage rolls (Concentration, up to 1 minute). ${targetName} repeats the save at the end of each turn.`,
            automation: auto,
        },
    };
}

// fixpass#1276 (S247 FACE 1, owner ruling 2026-12-23): the 2014 ATTACK face —
// PHB p.269 (the 5e row's attack_type:"ranged", book-correct per #1257 §1 /
// #1264 KEPT-with-evidence). Book structure, multi-mirror verified (SRD 5.1
// dandwiki verbatim · dnd.plus SRD 5.1/5.2 verbatim · the app's own 5e row
// verbatim · tabrpg/nessy/eldritch-foundry/tabletopjoab/lumenvtt/the-dungeon-
// masters snippets):
//   - RANGED SPELL ATTACK against the target — NO cast save (the #1263 refusal
//     is retired; this leg IS the 2014 model).
//   - HIT: "the target deals only half damage with weapon attacks that use
//     Strength until the spell ends" — te `ray_of_enfeeble_half_damage`
//     (registry; the B1-3 resistance_save_bonus same-spell-second-face
//     precedent). The 2024 key's name-keyed consumers (handlePlainDamage
//     rollRayOfEnfeebleReduction 1d8-on-all-damage, MonsterCardModal
//     STR-check-disadvantage) key on `ray_of_enfeeble_debuff` and NEVER fire on
//     this key — so the 2014 face carries NO 2024 rider (no strCheckDisadvantage,
//     no rayOfEnfeebleDamageReduction): reusing the 2024 key would fabricate
//     those riders on a 2014 face (the exact wrong-ruleset defect #1263
//     refused). The half-damage consumer itself has no existing te consumer for
//     that semantics (#1263 F1) — a follow-on; until it lands the te is the
//     GM-facing record + registry-described badge (reported, not fabricated).
//   - "At the end of each of the target's turns, it can make a constitution
//     saving throw against the spell. On a success, the spell ends." — the
//     book's end-of-turn save: its DC (the spell save DC, buildSaveDc — the
//     fleet's DC-resolution machinery) stamps on the te + activeConditionMeta
//     (the 2024 face's shape). The removal lane (createRollConditionSaveHandler
//     SUCCESS_CLEANUPS) is keyed to the 2024 sibling until the lane follow-on
//     lands — until then the GM ends the spell by badge-× removal, concentration
//     break (clearCasterConcentrationTargetEffects is source+duration keyed and
//     covers this te), or the backstop clock (reported).
// Attack-roll machinery REUSED: the warMagicSpellHandler handler-side spell-
// attack shape — rollD20 + spellAbilities.toHit + combat-summary AC with the
// PP39 tri-state verdict (natural 1 = definitive miss; nullish AC = null
// verdict, never a fabricated AC, never a hit claim on an unconfirmed roll).
// The hub's rollAttack lane is UI-driven (useLoggedDiceRoll) and unreachable
// from the handler — the cast is swallowed by the name-keyed service arm
// (index.js:469), so the handler-side precedent IS the machinery here.
// NO cast-save face is stamped: no save prompt, no storeSpellLastAttack
// spell-save snapshot (rollType 'spell-save' + saveType would fabricate a save
// this face does not have), no addTargetResult save record — the attack-roll
// log is the resolution record.
const HALF_DAMAGE_TE = 'ray_of_enfeeble_half_damage';

// PP39 tri-state verdict — complexity-budget hoist (the §45/BATCH-2 extraction
// idiom, #959/#969 precedent): the AC lookup + verdict computation. The
// combat-summary row's ac is the handler-side AC source (warMagicSpellHandler.
// js:554 shape) — monster rows carry it; player rows do not (the character
// record is the player-AC source, targetAcComputation.js — a hub/UI-lane
// resolver the handler cannot reach). Natural 1 is a definitive miss (rules
// auto-miss, AC-independent); a nullish AC makes the verdict NULL — no hit
// claim, no effect, never a fabricated AC (warMagicSpellHandler.js:555).
function resolveAttackVerdict(combatSummary, targetName, d20, toHit) {
    const targetAc = combatSummary?.creatures?.find(c => c.name === targetName)?.ac ?? null;
    const hit = d20 === 1 ? false : (targetAc != null ? (d20 + toHit) >= targetAc : null);
    return { targetAc, hit };
}

async function handleAttackFace(action, playerStats, campaignName) {
    const auto = action.automation || {};
    const targetName = auto.targetName || 'Unknown';
    // The book's end-of-turn save DC (the spell save DC) — the 2024 face's own
    // DC seam, reused.
    const dc = buildSaveDc(auto, playerStats);
    const toHit = playerStats.spellAbilities?.toHit ?? 0;
    const combatSummary = getCombatSummary(campaignName);
    const d20 = rollD20();
    // PP39 tri-state verdict — complexity-budget hoist (resolveAttackVerdict
    // above): the combat-summary AC lookup + natural-1 auto-miss + nullish-AC
    // null verdict.
    const { targetAc, hit } = resolveAttackVerdict(combatSummary, targetName, d20, toHit);

    addEntry(campaignName, {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'attack',
        name: 'Ray of Enfeeblement (spell attack)',
        rolls: [d20],
        total: d20 + toHit,
        bonus: toHit,
        isNatural20: d20 === 20,
        isNatural1: d20 === 1,
        targetName,
        targetAc,
        hit,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    if (hit !== true) {
        // Miss (hit === false) or null verdict (AC unknown — PP39 honest face,
        // not a defect: no console.error, the roll row records the null).
        const description = hit === false
            ? `The ranged spell attack missed ${targetName} (d20 ${d20} + ${toHit} vs AC ${targetAc}). Ray of Enfeeblement has no effect.`
            : `The ranged spell attack against ${targetName} could not be resolved — the target's AC is not on the combat summary. No effect; the GM adjudicates.`;
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Ray of Enfeeblement',
                targetName,
                description,
            },
        };
    }

    // ── Hit: the book's effect — te + duration + the end-of-turn save record ──

    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === HALF_DAMAGE_TE && te.source === playerStats.name
    );

    const rayEffect = {
        target: targetName,
        effect: HALF_DAMAGE_TE,
        source: playerStats.name,
        duration: 'concentration',
        dc,
    };

    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = rayEffect;
    } else {
        allTargetEffects.push(rayEffect);
    }

    writeTargetEffectsBucket(allTargetEffects, campaignName);

    // The book's end-of-turn CON save (DC = the spell save DC) — meta stamp,
    // the 2024 face's shape; the removal lane follows in the follow-on.
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        [HALF_DAMAGE_TE]: {
            ...(existingMeta[HALF_DAMAGE_TE] || {}),
            dc,
            ability: 'con',
        },
    }, campaignName);

    // Caster concentration (hit ⟹ combatSummary truthy — the AC came from it;
    // the guard mirrors the 2024 face's shape and documents the dependency).
    if (combatSummary) {
        addConcentration(combatSummary, playerStats.name, 'Ray of Enfeeblement', dc);
        storage.set('combatSummary', combatSummary, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    // Backstop clock — the authored 'Up to 1 minute' (the 5e disk row's
    // duration) parsed at cast time via clauseDurationClock → finite
    // {rounds: 10, until: 'combat'} (the G2 D1=B shape, shared constant).
    // CONCENTRATION remains the primary ender; first seam wins.
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: HALF_DAMAGE_TE, source: playerStats.name },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Ray of Enfeeblement (half damage)',
        reason: 'Ray of Enfeeblement (attack hit)',
        note: `${targetName} deals only half damage with weapon attacks that use Strength until the spell ends (Concentration, up to 1 minute). At the end of each of its turns it can make a Constitution saving throw (DC ${dc}) to end the spell.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Ray of Enfeeblement',
            targetName,
            description: `${targetName} was hit by the ranged spell attack. ${targetName} deals only half damage with weapon attacks that use Strength until the spell ends (Concentration, up to 1 minute). At the end of each of its turns it can make a Constitution saving throw (DC ${dc}) to end the spell.`,
            automation: auto,
        },
    };
}

async function handleRaySaveSuccess({ playerStats, campaignName, targetName, dc, saveResult }) {
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'success',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });
    addEntry(campaignName, {
        type: 'save_result',
        characterName: playerStats.name,
        rollType: 'save-ray-of-enfeeblement',
        targetName,
        saveDc: dc,
        saveType: 'CON',
        success: true,
        description: `${targetName} succeeded on CON save against Ray of Enfeeblement.`,
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    // Successful save: target has Disadvantage on next attack roll until start of caster's next turn
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'disadvantage_next_attack' && te.source === playerStats.name
    );

    const nextAttackEffect = {
        target: targetName,
        source: playerStats.name,
        effect: 'disadvantage_next_attack',
    };

    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = nextAttackEffect;
    } else {
        allTargetEffects.push(nextAttackEffect);
    }

    writeTargetEffectsBucket(allTargetEffects, campaignName);

    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'disadvantage_next_attack', source: playerStats.name },
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });

    addEntry(campaignName, {
        type: 'automation_info',
        action: 'applied',
        characterName: targetName,
        effect: 'Disadvantage on next attack roll',
        reason: 'Ray of Enfeeblement (successful save)',
        note: `${targetName} has Disadvantage on the next attack roll until the start of ${playerStats.name}'s next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Ray of Enfeeblement',
            description: `${targetName} succeeded on the CON save. ${targetName} has Disadvantage on the next attack roll until the start of ${playerStats.name}'s next turn.`,
        },
    };
}
