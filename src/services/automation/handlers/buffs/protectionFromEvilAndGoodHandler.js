import { computeToggledBuffs } from '../../common/buffToggle.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getRuntimeValue, setRuntimeObject, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { rangeToFeet } from '../../../../services/rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const PROTECTION_FROM_EVIL_AND_GOOD_KEY = 'protectionFromEvilAndGoodWardedTypes';
const WARDED_CREATURE_TYPES = ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'];
const SPELL_NAME = 'Protection from Evil and Good';

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk rows (BOTH rulesets) author duration
// ('Up to 10 minutes' 5e / 'Concentration up to 10 minutes' 2024), so a row
// without one is corrupt: the retired `spell.duration || 'Concentration, up
// to 10 minutes'` tail silently fabricated the duration into the picker popup
// and the activation buff row.
function resolveProtectionDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// applyProtectionFromEvilAndGood runs AFTER the gated confirm lane pays BOTH
// the Flask of Holy Water material AND the slot (useSimpleSpellHandlers
// consumeThenApply → createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS protectionFromEvilAndGood spec), and handle()'s picker
// popup (protectionFromEvilAndGood_target_selection) has ZERO JSX consumers —
// a dead-end reached only via the slot-charging trigger/pipeline route. The
// W13=A refusal row (logFeatureRefusal — its "Nothing spent." tail at
// refusalLog.js:44 is TRUE only BEFORE a spend) would be a FALSE claim here
// (the lane is DOUBLY paid). Loud console.error + honest popup carrying NO
// spend claim + ZERO writes (no activation buff row, no clock, no log) — the
// #1153 post-spend reference shape. Shared by handle() (the picker lane) +
// applyProtectionFromEvilAndGood() (the post-spend confirm lane); both call
// sites take the console-only shape (one row class → one shape).
function refuseMissingProtectionDuration(action) {
    console.error('[protectionFromEvilAndGoodHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${SPELL_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk rows (BOTH rulesets) author range 'Touch'
// top-level, and every dispatch lane threads the sheet row (action.spell.range),
// so a row without one is corrupt: the retired `spell.range || 'Touch'` tail
// silently fabricated the range onto the picker popup. (The companion claim
// that it ALSO reached the activation buff row was FALSE against the current
// source — computeToggledBuffs enumerates the buff-row keys and never reads
// auto.range; Class E 2026-12-29 deleted the inert pass-through. See
// activateProtection.) Owner adjudication lineage (#1092 S16, 2026-12-22): the
// row is the sole author — the handler must never author ANY range (a book-true
// default is still a fabrication; the corrupt-only face refuses).
function resolveProtectionRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist → 2026-12-27 no-false-claim extension (ADJUDICATION BATCH
// 2026-12-27 #3 — the refuseMissingProtectionDuration twin, #1078/#1163
// precedent): the missing-range refusal, re-shaped to the POST-SPEND doctrine.
// applyProtectionFromEvilAndGood runs AFTER the gated confirm lane pays BOTH
// the Flask of Holy Water material AND the slot (useSimpleSpellHandlers
// consumeThenApply → createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS protectionFromEvilAndGood spec), so the W13=A refusal
// row (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is
// TRUE only BEFORE a spend) would be a FALSE claim here (the lane is DOUBLY
// paid), and refusalLog.js:7-8 keeps data-hole guards console-only. NO payment
// is lost on the live lane: the gate validates the range BEFORE arming the
// picker (spellGates gateProtectionFromEvilAndGood → refuseMissingGateRange,
// #1110 — a corrupt row refuses UNPAID; the slot is only spent at picker
// confirm, which never opens), so this guard is the corrupt-shape backstop.
// Loud console.error + honest popup carrying NO spend claim + ZERO writes —
// the #1153 post-spend reference shape. Shared by handle() (the picker lane) +
// applyProtectionFromEvilAndGood() (the post-spend confirm lane); both call
// sites take the console-only shape (one row class → one shape). The guard
// covers BOTH entry points because each lane builds its face from the row
// before any write. Range does NOT ride the activation buff row —
// computeToggledBuffs never reads auto.range, so the former pass-through into
// activateProtection was INERT and is deleted (Class E 2026-12-29); the
// #1110 refusal guards stay.
function refuseMissingProtectionRange(action) {
    console.error('[protectionFromEvilAndGoodHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${SPELL_NAME} refused: the spell row's range could not be resolved — zero writes.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};
    const casterName = playerStats.name;

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), never laundered onto the
    // picker popup or (via apply) the activation buff row.
    const duration = resolveProtectionDuration(spell);
    if (!duration) return refuseMissingProtectionDuration(action);

    // Class A #1110 (S35) → 2026-12-27 no-false-claim extension: validate-first
    // — a corrupt/missing range refuses here (loud + honest popup, NO spend
    // claim — zero writes), never laundered onto the picker popup as a
    // fabricated 'Touch'.
    const range = resolveProtectionRange(spell);
    if (!range) return refuseMissingProtectionRange(action);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, casterName) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    // Include the caster in the target list (willing creature you touch)
    const creatureTargets = allCreatures.map(c => c.name);
    if (!creatureTargets.includes(casterName)) {
        creatureTargets.unshift(casterName);
    }

    return {
        type: 'popup',
        payload: {
            type: 'protectionFromEvilAndGood_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyProtectionFromEvilAndGood(action, playerStats, campaignName, _mapName, targetName) {
    if (!targetName) {
        return null;
    }

    const spell = action.spell || {};
    const casterName = playerStats.name;

    // Class A #1078: validate-first — the fabricated duration never launders
    // into the activation buff row (the #1062 idiom; zero writes on refusal).
    // The validated duration threads into the activate/deactivate legs as a
    // bare pass-through of the caller's proven face (the #1074 faces idiom).
    const duration = resolveProtectionDuration(spell);
    if (!duration) return refuseMissingProtectionDuration(action);

    // Class A #1110 (S35) → 2026-12-27 no-false-claim extension: validate-first
    // — a corrupt/missing range refuses here with zero writes + NO spend claim
    // (the post-spend confirm lane is DOUBLY paid). Range does NOT ride the
    // activation buff row (computeToggledBuffs never reads auto.range — Class E
    // 2026-12-29 deleted the inert pass-through); the guard stays as this
    // lane's corrupt-shape backstop.
    const range = resolveProtectionRange(spell);
    if (!range) return refuseMissingProtectionRange(action);

    const combatSummary = getCombatSummary(campaignName);

    // ADJUDICATION BATCH #481 FIX #5 (SP-103 canonical — the protectionFromEnergy-
    // Handler sibling, VERBATIM doctrine): the concentration DC IS the caster's
    // spell-save DC (the cached builder value — 8 + PB + spellcasting-ability
    // mod). The retired literal `0` stamped a DC-0 concentration: every break
    // consumer compares `total >= dc` (concentrationRules.js rollConcentrationSave),
    // so a DC-0 row could NEVER fail its check — a fabricated invincible
    // concentration on the GM tracker lane, which rolls against the stamped dc
    // directly (createConcentrationHandlers). The book concentration is never
    // unbreakable. A corrupt row refuses the STAMP loudly (zero concentration
    // writes; the ward/buff/clock/log legs are unaffected — the sibling guard
    // shape).
    const spellSaveDc = playerStats.spellAbilities?.saveDc;

    // Check if already active on this target
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const wasAlreadyActive = activeBuffs.some(b => b.name === SPELL_NAME && b.effect === 'protection_from_evil_and_good');

    if (!wasAlreadyActive) {
        await activateProtection({ duration, spellSaveDc, casterName, targetName, combatSummary, campaignName });
    } else {
        await deactivateProtection({ casterName, targetName, combatSummary, campaignName, duration });
    }

    const isSelf = targetName === casterName;
    const isToggle = wasAlreadyActive;
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: SPELL_NAME,
            description: isToggle
                ? `${SPELL_NAME} deactivated on ${targetName}.`
                : `${SPELL_NAME} ${isSelf ? 'self-cast' : `cast on ${targetName}`}. Target is protected against Aberrations, Celestials, Elementals, Fey, Fiends, and Undead. Those creatures have Disadvantage on attack rolls against the target, and the target can't gain the Charmed or Frightened conditions from them. Expires on concentration loss, a new initiative roll, a short rest, or a long rest — or when the authored 10-minute ceiling matures (100 rounds at 1 round = 6 seconds), whichever seam hits first.`,
        },
    };
}

// Object-param shape (the guardianOfFaithHandler buildGuardianBuffRow /
// armorOfAgathys maybeDealAgathysCold idiom) — the Class A #1078 duration
// pass-through pushed the positional count past the eslint max-params cap.
// Class E 2026-12-29 (#1110 correction): `range` NEVER joins the pass-through
// set — computeToggledBuffs enumerates the buff-row keys and never reads
// auto.range, so the former pass-through was INERT and is deleted (the retired
// `|| 'Touch'` fabrication only ever reached the picker popup). Class A #1151
// (S67): `spell` LEAVES the param set — its only read was the retired
// casting_time face below. #481 FIX #5: `spellSaveDc` joins the pass-through
// set — the caller's resolve-first face for the concentration stamp (the
// retired literal `0`).
async function activateProtection({ duration, spellSaveDc, casterName, targetName, combatSummary, campaignName }) {
    // SP-094: activeBuffs + warded types land in ONE merged store write so they
    // persist together (§5 single-write discipline — no racing per-key POSTs).
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const { buffs: newBuffs } = computeToggledBuffs(activeBuffs, SPELL_NAME, {
        type: 'protection_from_evil_and_good',
        effect: 'protection_from_evil_and_good',
        wardedCreatureTypes: WARDED_CREATURE_TYPES,
        // Class A #1078: bare pass-through of the caller's validate-first-
        // proven duration (the retired `|| 'Concentration, up to 10 minutes'`
        // fabrication; the #1074 faces idiom).
        duration,
        // Class A #1151 (S67): the retired `casting_time: spell.casting_time ||
        // '1 action'` buff-row face is DELETED — INERT census: ZERO consumers
        // read a buff row's castingTime anywhere (the log-row entry.castingTime
        // [LogSpellEntry] and the metamagic pending.castingTime are separate
        // lanes; buff expiry is expiration/concentration-driven). The buff row
        // now carries buffToggle's honest `castingTime: ''` mapping for the
        // absent field.
        // Class E 2026-12-29 (#1110 correction): the former `range`
        // pass-through is DELETED — INERT census: computeToggledBuffs
        // (buffToggle.js) enumerates the buff-row keys and never reads
        // auto.range, so the value never reached the buff row; the comment's
        // "Range ALSO rides the activation buff row" claim was FALSE. The
        // #1110 refusal guards stay (picker-popup face + corrupt-shape
        // backstop); the range face is never authored here.
    }, casterName);
    setRuntimeObject(targetName, {
        activeBuffs: newBuffs,
        [PROTECTION_FROM_EVIL_AND_GOOD_KEY]: WARDED_CREATURE_TYPES,
    }, campaignName);

    // Register concentration — #481 FIX #5 (SP-103 canonical, the
    // protectionFromEnergyHandler sibling): stamp the caster's spell-save DC,
    // NEVER a fabricated 0. A DC-0 stamp meant every concentration-break check
    // (`total >= dc`) auto-succeeded — an invincible concentration the book
    // never grants. Corrupt row (no saveDc) → loud console.error + skip the
    // WHOLE stamp block (no addConcentration, no combatSummary write, no event
    // — the sibling #481 null-summary guard shape; the ward/buff/clock/log legs
    // are unaffected).
    if (!spellSaveDc) {
        console.error('[protectionFromEvilAndGoodHandler] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', casterName);
    } else if (combatSummary) {
        addConcentration(combatSummary, casterName, SPELL_NAME, spellSaveDc);
        setRuntimeValue('campaign', 'combatSummary', combatSummary, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    // Register target effect for badge rendering
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const existingFiltered = storedEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === 'protection_from_evil_and_good');
    });
    const newEffect = {
        target: targetName,
        effect: 'protection_from_evil_and_good',
        source: casterName,
        duration: 'concentration',
    };
    writeTargetEffectsBucket([...existingFiltered, newEffect], campaignName);

    // Register expiration — 2026-11-29 OWNER-LAW lane-5 conversion (the fix#6-era
    // Infinity+creature-anchor hold is RETIRED here): the spell HAS an authored
    // duration — disk spells.json (5e): "Up to 10 minutes"; 2024/spells.json:
    // "Concentration up to 10 minutes" — so the law's shape-(a) design-hold
    // (no authored duration) does not apply. FINITE count at 1 round = 6 seconds
    // ⇒ 100 rounds, carrying the until:'combat' sweep marker so a new initiative
    // roll, short rest, or long rest drains it even before the count matures
    // (expirationQueue.js:9-22; AGENTS.md Duration policy). Concentration is the
    // real ender (spiritualWeapon fix#32 precedent): the break lane clears the
    // caster's whole pendingExpirations list, wards and concentration
    // (concentrationService cleanupConcentrationEffects), and the toggle-off in
    // deactivateProtection removes buff/ward/te directly; the 100-round count is
    // the RAW ceiling backstop. No expireOnCreatureName anchor — the pre-law
    // anchor wrongly drained the ward at the WARDED creature's next turn.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'remove_active_buff', buffName: SPELL_NAME },
        { type: 'remove_target_effect', effectKey: 'protection_from_evil_and_good', source: casterName },
    ], campaignName, rounds: 100, until: 'combat' });

    // Log to campaign
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: SPELL_NAME,
        description: `${casterName} cast ${SPELL_NAME} on ${targetName}. Target is protected against Aberrations, Celestials, Elementals, Fey, Fiends, and Undead. Those creatures have Disadvantage on attack rolls against the target, and the target can't gain the Charmed or Frightened conditions from them.`,
    }).catch((e) => { console.error('[protectionFromEvilAndGood] Error logging:', e); });
}

async function deactivateProtection({ casterName, targetName, combatSummary, campaignName, duration }) {
    // SP-094: remove the buff and clear warded types in ONE merged store write.
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const { buffs: newBuffs } = computeToggledBuffs(activeBuffs, SPELL_NAME, {
        type: 'protection_from_evil_and_good',
        effect: 'protection_from_evil_and_good',
        wardedCreatureTypes: [],
        // Class A #1078: bare pass-through of the caller's validate-first-
        // proven duration (the remove branch never stamps it, but the face
        // stays honest — no fabricated read).
        duration,
    }, casterName);
    setRuntimeObject(targetName, {
        activeBuffs: newBuffs,
        [PROTECTION_FROM_EVIL_AND_GOOD_KEY]: [],
    }, campaignName);

    // Remove target effect
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const filtered = storedEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === 'protection_from_evil_and_good');
    });
    if (filtered.length !== storedEffects.length) {
        writeTargetEffectsBucket(filtered, campaignName, true);
    }

    // Toggle-off must also retire this target's pending ward clock (owner-law
    // lane-5 companion): the entry is now a finite 100-round backstop, so a
    // stale entry could otherwise mature onto a later re-cast of the ward on
    // the same target (animalShapesService purge idiom). Caster-keyed store.
    const expirations = getRuntimeValue(casterName, 'pendingExpirations', campaignName);
    const expList = Array.isArray(expirations) ? expirations : [];
    const filteredExp = expList.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === 'remove_active_buff' && ef.buffName === SPELL_NAME)));
    if (filteredExp.length !== expList.length) {
        setRuntimeValue(casterName, 'pendingExpirations', filteredExp, campaignName);
    }

    // Clear concentration if this was the active concentration
    if (combatSummary) {
        const creature = combatSummary.creatures.find(c => c.name === casterName);
        if (creature && creature.concentration && creature.concentration.spell === SPELL_NAME) {
            creature.concentration = null;
            setRuntimeValue('campaign', 'combatSummary', combatSummary, campaignName);
            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
        }
    }

    // Log deactivation
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: SPELL_NAME,
        description: `${casterName} deactivated ${SPELL_NAME} on ${targetName}.`,
    }).catch((e) => { console.error('[protectionFromEvilAndGood] Error logging deactivation:', e); });
}

export function getProtectionFromEvilAndGoodWardedTypes(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, PROTECTION_FROM_EVIL_AND_GOOD_KEY, campaignName);
    return Array.isArray(stored) ? stored : [];
}

export function isProtectionFromEvilAndGoodActive(playerName, campaignName) {
    const activeBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || [];
    return activeBuffs.some(b => b.name === SPELL_NAME && b.effect === 'protection_from_evil_and_good');
}

export function isCreatureWarded(creatureType, playerName, campaignName) {
    if (!creatureType || !playerName) return false;
    const wardedTypes = getProtectionFromEvilAndGoodWardedTypes(playerName, campaignName);
    if (wardedTypes.length === 0) return false;
    const lowerType = String(creatureType).toLowerCase();
    return wardedTypes.some(t => t.toLowerCase() === lowerType);
}
