import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';

const STONE_SKIN_KEY = 'stoneSkinDamageTypes';

// Class A #1089 (the #1082 duration sibling — wardingBondHandler
// resolveWardingBondDuration / refuseMissingWardingBondDuration idiom, VERBATIM
// shape): the validated duration face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The 2024 'Stone Skin' disk row authors
// 'Concentration, up to 1 hour' on its automation, and the gate+confirm lane
// (useCustomHandlers handleStoneSkinConfirm — the ONLY production dispatch)
// now reads that byte off the row instead of hardcoding it. The retired
// `|| 'Concentration, up to 1 hour'` tail is DELETED — a row without a
// duration is corrupt and refuses.
function resolveStoneSkinDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// Class A #1153 (S26 — the #1089 duration-face sibling; the #1131 gate-lane
// resolver shape VERBATIM — spellGates resolveGateProtectionFromEnergyDamageTypes):
// the validated damageTypes face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). Census at current bytes (post-S126/#1206): BOTH
// disk rows carry DURATION-ONLY automation — the 5e 'Stoneskin' block is
// {duration} (#1143) and the 2024 'Stone Skin' block mirrors that same shape
// (#1206 — same spell, same handler); the gate+confirm lane
// (useCustomHandlers handleStoneSkinConfirm — the ONLY production dispatch)
// stamps the book-true B/P/S trio as a lane constant. The
// `|| ['Bludgeoning', 'Piercing', 'Slashing']` tail was CORRUPT-ONLY (the
// lane always stamps) — DELETED: the handler never authors the resistance
// types (a book-true default is still a fabrication — the Death Ward lesson).
// Note the retired `||` never caught an EMPTY array ([] is truthy) — this
// validator does (length === 0 refuses).
function resolveStoneSkinDamageTypes(auto) {
    const damageTypes = auto?.damageTypes;
    if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
    return damageTypes.every(t => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

// §45-hoist → S66/#1119 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// The confirm lane pays the lv4 slot + Diamond Dust (consumeStoneSkinSlot /
// consumeMaterial at useCustomHandlers.js) BEFORE calling applyStoneSkin, so
// the W13=A refusal row (logFeatureRefusal — its "Nothing spent." tail at
// refusalLog.js:44 is TRUE only BEFORE a spend) would be a FALSE claim here.
// Loud console.error + honest popup carrying NO spend claim + ZERO writes —
// the #1153 post-spend reference shape (the refuseMissingStoneSkinDamageTypes
// sibling below). Corrupt-only face — production never fires it (the disk rows
// author the duration).
function refuseMissingStoneSkinDuration(action) {
    console.error('[stoneSkinHandler] Spell row carries no duration — refusing the apply with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// §45-hoist: the missing-damageTypes refusal. POST-SPEND SITE — the confirm
// lane pays the lv4 slot + Diamond Dust (consumeStoneSkinSlot / consumeMaterial)
// BEFORE calling applyStoneSkin, so the W13=A refusal row (logFeatureRefusal —
// its "Nothing spent." tail at refusalLog.js:44 is TRUE only BEFORE a spend;
// the #1119/S66 doctrine + the W13=A header: developer-only data-hole guards
// stay console-only) would be a FALSE claim here. Loud console.error + honest
// popup carrying NO spend claim + ZERO writes (no buff, no key, no clock, no
// concentration, no log row). Corrupt-only face — production never fires it
// (the confirm lane always stamps the trio).
function refuseMissingStoneSkinDamageTypes(action) {
    console.error('[stoneSkinHandler] Automation carries no usable damageTypes — refusing the apply with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the automation carries no usable damageTypes — zero writes.`,
        },
    };
}

// Class D #1153 (S26 prose face — same row class → same stamps/claims): the
// resistance claim DERIVES from the PROVEN damageTypes (the exact bytes
// stamped onto the buff row + the stoneSkinDamageTypes key) — never the
// retired hardcoded 'Bludgeoning, Piercing, and Slashing' string (a variant
// row would make the log claim types the ward does not grant). Oxford join
// keeps the production trio byte-identical ("Bludgeoning, Piercing, and
// Slashing damage.").
function formatResistanceTypes(types) {
    if (types.length === 1) return types[0];
    if (types.length === 2) return `${types[0]} and ${types[1]}`;
    return `${types.slice(0, -1).join(', ')}, and ${types[types.length - 1]}`;
}

export async function applyStoneSkin(action, playerStats, campaignName, targetName) {
    if (!targetName) {
        return null;
    }

    const auto = action.automation || {};
    // Class A #1089: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), so the retired fabricated
    // 'Concentration, up to 1 hour' never launders onto the buff row or the
    // backstop clock (the #1082 idiom).
    const duration = resolveStoneSkinDuration(auto);
    if (!duration) return refuseMissingStoneSkinDuration(action);
    // Class A #1153 (S26): validate-first — a corrupt/missing damageTypes
    // refuses here (loud + honest popup, zero writes), so the retired
    // fabricated B/P/S trio never launders onto the buff row or the
    // stoneSkinDamageTypes key (the #1089 duration-guard sibling; the #1131
    // gate-lane validator shape).
    const damageTypes = resolveStoneSkinDamageTypes(auto);
    if (!damageTypes) return refuseMissingStoneSkinDamageTypes(action);
    const resistanceClaim = formatResistanceTypes(damageTypes);

    const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const existingBuff = activeBuffs.find(b => b.name === action.name);

    const newBuff = {
        name: action.name,
        effect: 'damage_resistance',
        duration,
        resistanceTypes: damageTypes,
        sourceCharacter: playerStats.name,
    };

    let newBuffs;
    if (existingBuff) {
        newBuffs = activeBuffs.filter(b => b.name !== action.name);
        newBuffs.push(newBuff);
    } else {
        newBuffs = [...activeBuffs, newBuff];
    }

    setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);
    setRuntimeValue(targetName, STONE_SKIN_KEY, damageTypes, campaignName);

    // G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): the
    // authored `duration` literal above (5e 'Up to 1 hour' / 2024
    // 'Concentration, up to 1 hour', both concentration:true) is PARSED by the
    // canonical law parser at 1 round = 6 seconds ⇒ {rounds:600, until:'rest'}.
    // BACKSTOP ONLY — CONCENTRATION remains the primary ender
    // (clearPendingExpirations, concentrationService.js:289, untouched); first
    // seam wins (a new initiative roll must never drain this hour-scale clock).
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_active_buff', buffName: action.name }
    ], campaignName, ...clauseDurationClock(duration) });

    // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration DC
    // IS the caster's spell-save DC (the cached builder value — 8 + PB +
    // spellcasting-ability mod), never the silent `|| 8 + proficiency` rung
    // that drops the ability modifier (and fabricates NaN on a missing PB).
    // Class A (gated item 2): loud refusal + skip the stamp on a corrupt row.
    const spellSaveDc = playerStats.spellAbilities?.saveDc;
    const combatSummary = getCombatSummary(campaignName);
    if (!spellSaveDc) {
        console.error('[stoneSkin] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', playerStats.name);
    } else if (!combatSummary) {
        // #481 null-guard: addConcentration derefs combatSummary.creatures
        // (concentrationService.js:99) — a null summary would TypeError. The
        // summary is a CACHE read (combatData.js getCombatSummary → `?? null`),
        // evicted by a cleared-board null echo (App.jsx syncCombatSummaryCache)
        // and null pre-load — a mid-transition edge. Loud + skip the stamp
        // (the saveDc-guard sibling's shape above); the buff/key/clock/log legs
        // are unaffected.
        console.error('[stoneSkin] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):', playerStats.name);
    } else {
        addConcentration(combatSummary, playerStats.name, 'Stone Skin', spellSaveDc, targetName);
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} cast ${action.name} on ${targetName}. Target has Resistance to ${resistanceClaim} damage.`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[stoneSkinHandler] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} applied to ${targetName}. They now have Resistance to ${resistanceClaim} damage.`,
            automation: auto,
        },
    };
}

export function getStoneSkinDamageTypes(playerName, campaignName) {
    return getRuntimeValue(playerName, STONE_SKIN_KEY, campaignName);
}
