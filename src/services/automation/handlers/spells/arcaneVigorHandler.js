import { getHitDieSize } from '../../../rules/effects/restRules.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';

// SP-007: read the paid slot level off the forwarded metaCtx (stamped by the
// cast lane) and fall back to the prepared spell's effective level — upcasts
// must resolve dice/level at the slot actually consumed, not the base 2.
// No-fallback law (charter Class A — fixpass#1044, Class C family extension of
// #1042's proven shape): the trailing `|| 2` is DELETED. The five real sources
// cover every honest cast — the cast lane stamps metaCtx.slotLevel
// (useConfirmableFlow.js:104) and 2024 spells.json ships level 2 on every
// Arcane Vigor row — so the default could only fire on a CORRUPT row carrying
// no slot/level state at all, fabricating slot level 2 straight into the write
// vector (modal → heal, die spend, log rows). Validate-first, the
// resolveDiceCount shape below: no usable slot level → loud console.error
// naming the defect + the corrupt row, null back, and the host refuses honestly
// with ZERO writes. The slot level is never fabricated.
function resolveSlotLevel(action) {
    const slotLevel = action.metaCtx?.slotLevel || action.metaCtx?.modifiedSpell?.level || action.metaCtx?.upcastLevel
        || action.spell?.upcastLevel || action.spell?.level;
    if (!slotLevel) {
        console.error('[arcaneVigor] Refusing — the action carries no usable slot level (metaCtx.slotLevel / modifiedSpell.level / upcastLevel / spell.upcastLevel / spell.level all absent; a fabricated slot level is forbidden):', action.name, action.metaCtx, action.spell);
        return null;
    }
    return slotLevel;
}

// No-fallback law (charter Class A — fixpass#1042): the `|| '2 short rest dice'`
// row fabrication AND the `parseInt(...) || 2` clamp are DELETED. The dice cap
// is authored state — it must come from a usable heal_at_slot_level row for the
// resolved slot (2024 spells.json ships "<N> short rest dice" for every paid
// slot 2..9). A missing row or unusable text (NaN/0/negative — the old `|| 2`
// clamped 0 but leaked negatives into the modal's soft-lock, old AV-Q1) is a
// corrupt face: loud console.error naming the defect + the corrupt row, null
// back, and the host refuses honestly with ZERO writes. The cap is never
// fabricated.
function resolveDiceCount(action, slotLevel) {
    const diceText = action.spell?.heal_at_slot_level?.[String(slotLevel)] ?? action.action?.heal_at_slot_level?.[String(slotLevel)];
    const diceCount = parseInt(diceText, 10);
    if (!Number.isInteger(diceCount) || diceCount <= 0) {
        console.error('[arcaneVigor] Refusing — heal_at_slot_level carries no usable dice row for slot level', slotLevel, '(a fabricated dice cap is forbidden):', action.name, diceText);
        return null;
    }
    return diceCount;
}

export function handle(action, playerStats, campaignName, _mapName) {
    const slotLevel = resolveSlotLevel(action);
    const hitDieSize = getHitDieSize(playerStats);

    // The refusal face is the terminal surface: zero writes, no modal (the
    // modal is the write vector — heal, die spend, and log rows all live there).
    const refusal = (description) => ({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: 'arcane_vigor',
            description,
        },
    });

    // No-fallback law (charter Class A — fixpass#1044): resolveSlotLevel logged
    // the corrupt row and returned null — refuse here, ZERO writes (the modal
    // is the write vector).
    if (slotLevel === null) {
        return refusal(`Error: Could not determine the spell slot level for ${action.name}.`);
    }

    if (!hitDieSize) {
        console.error(`[arcaneVigor] Could not determine hit die size for ${playerStats.name}`);
        return refusal(`Error: Could not determine hit die size for ${playerStats.name}.`);
    }

    // No-fallback law (charter Class A — fixpass#1042): the `|| 'INT'` default
    // is DELETED — it fabricated an ability for a caster whose stored face was
    // missing/corrupt, fatal for this spell's actual class list (2024
    // spells.json: Sorcerer (CHA) / Wizard (INT)): a CHA caster would have
    // healed with an INT modifier. The heal rides the caster's STORED ability —
    // validate-first, absent/corrupt refuses LOUD (spellCalc #1032 honest
    // no-ability precedent: never fabricate an ability).
    // fixpass#1070 (owner ruling 2026-12-22 — DATA > CODE): the stored face is
    // read under the CANONICAL camelCase key `spellCastingAbility` — the key
    // every player producer writes (spellCalc.js:158/:289, spellCalc2024.js:
    // 198/:874). The former snake_case read never resolved for real players
    // (snake_case `spellcasting_ability` lives only on MONSTER action rows —
    // a different lane, read directly off the row by monsterUtilitySpellCast.js,
    // never on spellAbilities), which turned #1042's honest refusal into a
    // blanket refusal. NO dual-reader: the snake_case key is DELETED, not kept
    // as a fallback (no-legacy law).
    // SP-007: spellCastingAbility carries shorthand ('INT') while playerStats.abilities
    // names are full words ('Intelligence') — resolve via the canonical abilityLookup
    // (same seam automationExpressions uses live) so the modifier is never silently 0.
    const spellcastingAbility = playerStats.spellAbilities?.spellCastingAbility;
    if (typeof spellcastingAbility !== 'string' || spellcastingAbility.trim() === '') {
        console.error("[arcaneVigor] Refusing — playerStats.spellAbilities carries no spellCastingAbility (a fabricated default ability is forbidden — the heal rides the caster's stored ability):", playerStats.name, playerStats.spellAbilities);
        return refusal(`Error: Could not determine a spellcasting ability for ${playerStats.name}.`);
    }
    const spellcastingAbilityModifier = getAbilityModifier(playerStats.abilities, spellcastingAbility);

    const diceCount = resolveDiceCount(action, slotLevel);
    if (diceCount === null) {
        return refusal(`Error: Could not determine the dice cap for slot level ${slotLevel}.`);
    }

    return {
        type: 'modal',
        modalName: 'ArcaneVigor',
        payload: {
            hitDieSize,
            spellcastingAbility,
            spellcastingAbilityModifier,
            diceCount,
            slotLevel,
            playerName: playerStats.name,
            campaignName,
        },
    };
}
