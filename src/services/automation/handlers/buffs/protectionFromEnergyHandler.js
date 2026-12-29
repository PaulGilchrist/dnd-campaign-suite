import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import storage from '../../../ui/storage.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const PROTECTION_FROM_ENERGY_KEY = 'protectionFromEnergyDamageType';

// Class A #1089 (the #1082 duration sibling — wardingBondHandler
// resolveWardingBondDuration / refuseMissingWardingBondDuration idiom, VERBATIM
// shape): the validated duration face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The disk Protection from Energy rows
// (BOTH rulesets) author 'Concentration, up to 1 hour' on the
// protection_from_energy automation, and the PRIMARY two-stage chooser lane
// (useTwoStageHandlers handleProtectionFromEnergyTypeSelect) now threads it
// onto the synthesized automation. The retired `|| 'Concentration, up to 1
// hour'` tail fabricating the duration onto the buff row + backstop clock is
// DELETED.
function resolveProtectionFromEnergyDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// Class A #1125 (S53 — the #1089 duration-guard twin on the damageTypes CHOOSER
// face): the validated chooser option set (null = corrupt/missing — the caller
// refuses loudly, never fabricates a choice). The disk Protection from Energy
// rows (BOTH rulesets — 5e spells.json 'Protection From Energy' + 2024
// spells.json 'Protection from Energy') author damageTypes
// ['Acid','Cold','Fire','Lightning','Thunder'] on the protection_from_energy
// automation, so a row without a usable face is corrupt-only: the retired
// `|| ['Acid','Cold','Fire','Lightning','Thunder']` tail FABRICATED the
// chooser's option set (the payload's damageTypes IS the picker's menu — a
// book-true literal is still a fabrication, the Death Ward lesson).
function resolveProtectionFromEnergyDamageTypes(auto) {
    const damageTypes = auto?.damageTypes;
    if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
    return damageTypes.every(t => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

// §45-hoist: the missing-damageTypes refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — shares the #1062
// refusal idiom with refuseMissingProtectionFromEnergyDuration but is NOT its
// twin (S64 note, fixpass#1175: #1157 re-shaped that duration guard to the
// POST-SPEND doctrine — console-only, no W13=A row, "— zero writes." tail;
// see its own #1153/#1119 contrast note below). This guard stays the
// PRE-SPEND W13=A shape — picker lane (handle() is the target-selection stage
// — nothing is spent here), so the W13=A refusal row is true. Returns the
// refusal popup for the caller.
function refuseMissingProtectionFromEnergyDamageTypes(action, playerStats, campaignName) {
    console.error('[protectionFromEnergyHandler] Spell row carries no usable damageTypes — refusing the picker with zero writes (never fabricate a choice):', action);
    logFeatureRefusal(campaignName, {
        featureName: action.name,
        characterName: playerStats.name,
        reason: 'damage_types_missing',
        why: "the spell row's damageTypes could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's damageTypes could not be resolved. Nothing spent.`,
        },
    };
}

// §45-hoist → S66/#1119 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// applyProtectionFromEnergy runs AFTER the SP-093 slot spend (the two-stage
// chooser lane pays via prepareSpellCast at type-select confirm, before the
// apply — useTwoStageHandlers.protectionFromEnergy.test.js pins the
// invocation order), so the W13=A refusal row (logFeatureRefusal — its
// "Nothing spent." tail at refusalLog.js:44 is TRUE only BEFORE a spend) would
// be a FALSE claim here. Loud console.error + honest popup carrying NO spend
// claim + ZERO writes — the #1153 post-spend reference shape. (Contrast: the
// handle() picker lane's damageTypes guard above stays the PRE-SPEND W13=A
// shape — handle() is the target-selection stage and spends nothing.)
function refuseMissingProtectionFromEnergyDuration(action) {
    console.error('[protectionFromEnergyHandler] Spell row carries no duration — refusing the apply with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};

    // Class A #1125 (S53): validate-first — a corrupt/missing damageTypes face
    // refuses here (loud + refusal row + popup, zero writes), so the retired
    // five-type literal never launders onto the target-selection payload as a
    // fabricated chooser menu (the #1089 duration-face idiom).
    const damageTypes = resolveProtectionFromEnergyDamageTypes(auto);
    if (!damageTypes) return refuseMissingProtectionFromEnergyDamageTypes(action, playerStats, campaignName);

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
                automation: auto,
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'protectionFromEnergy_target_selection',
            name: action.name,
            creatureTargets,
            damageTypes,
            automation: auto,
        },
    };
}

export async function applyProtectionFromEnergy(action, playerStats, campaignName, targetName, chosenDamageType) {
    if (!targetName || !chosenDamageType) {
        return null;
    }

    const auto = action.automation || {};
    // Class A #1089: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), so the retired
    // 'Concentration, up to 1 hour' never launders onto the buff row or the
    // backstop clock (the #1082 idiom).
    const duration = resolveProtectionFromEnergyDuration(auto);
    if (!duration) return refuseMissingProtectionFromEnergyDuration(action);
    const damageType = chosenDamageType.charAt(0).toUpperCase() + chosenDamageType.slice(1).toLowerCase();

    const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const existingBuff = activeBuffs.find(b => b.name === action.name);

    if (existingBuff) {
        const newBuffs = activeBuffs.filter(b => b.name !== action.name);
        newBuffs.push({
            name: action.name,
            effect: 'damage_resistance',
            duration,
            resistanceTypes: [damageType],
            sourceCharacter: playerStats.name,
        });
        setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);
    } else {
        const newBuff = {
            name: action.name,
            effect: 'damage_resistance',
            duration,
            resistanceTypes: [damageType],
            sourceCharacter: playerStats.name,
        };
        setRuntimeValue(targetName, 'activeBuffs', [...activeBuffs, newBuff], campaignName);
    }

    setRuntimeValue(targetName, PROTECTION_FROM_ENERGY_KEY, damageType, campaignName);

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
        console.error('[protectionFromEnergy] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', playerStats.name);
    } else if (!combatSummary) {
        // #481 null-guard: addConcentration derefs combatSummary.creatures
        // (concentrationService.js:99) — a null summary would TypeError. The
        // summary is a CACHE read (combatData.js getCombatSummary → `?? null`),
        // evicted by a cleared-board null echo (App.jsx syncCombatSummaryCache)
        // and null pre-load — a mid-transition edge. Loud + skip the WHOLE
        // stamp block (no addConcentration, no storage.set of a null summary,
        // no event) — the saveDc-guard sibling's shape above; the buff/key/
        // clock/log legs are unaffected.
        console.error('[protectionFromEnergy] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):', playerStats.name);
    } else {
        // SP-093: addConcentration mutates the cached summary only — persist it (fearHandler
        // pattern) so the caster's concentration is durably registered (CLA-170 family).
        addConcentration(combatSummary, playerStats.name, 'Protection from Energy', spellSaveDc, targetName);
        storage.set('combatSummary', combatSummary, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} cast ${action.name} on ${targetName} for ${damageType} resistance.`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[protectionFromEnergyHandler] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} applied to ${targetName}. They now have Resistance to ${damageType} damage.`,
            automation: auto,
        },
    };
}

export function isProtectionFromEnergyActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === 'Protection from Energy' && b.effect === 'damage_resistance');
}

export function getProtectionFromEnergyDamageType(playerName, campaignName) {
    return getRuntimeValue(playerName, PROTECTION_FROM_ENERGY_KEY, campaignName);
}
