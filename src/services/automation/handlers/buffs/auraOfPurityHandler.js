import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { addEntry } from '../../../ui/logService.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import storage from '../../../ui/storage.js';

const AURA_OF_PURITY_BUFF_NAME = 'Aura of Purity';
const SAVE_ADVANTAGE_CONDITIONS_KEY = 'auraOfPuritySaveAdvantageConditions';

// SP-008 family (#1189/S171 — Class C family extension of the SP-008
// adjudication for aura_of_life, commit 87a0f78b8): RAW duration is
// Concentration, up to 10 minutes — 10 rounds per minute (§37 minutes×10);
// single rounds:100 clock, NO round anchor (the retired anchor shape fired at
// the caster's round-2 turn-start and truncated the aura to ~1 round). Owner
// ruling D5 shape: the clock arms with the class DERIVED via
// sweepClassForRounds (⇒ 'combat') as a backstop; concentration is the
// primary ender.
const AURA_OF_PURITY_DURATION_ROUNDS = 100;

// Class A #1131 (S46 — the #1089 duration-guard / #1125 damageTypes-guard
// twins on the Aura of Purity automation faces): the validated faces (null =
// corrupt/missing — the caller refuses loudly, never fabricates). The disk 2024
// Aura of Purity row (the spell is 2024-only — no 5e row exists) authors BOTH
// faces on the aura_of_purity automation: resistanceTypes ['poison'] + the
// 7-condition saveAdvantageConditions list. A row missing either is
// corrupt-only: the retired `|| ['Poison']` tail FABRICATED the resistance
// grant onto the buff row (applyDamage.addBuffResistances folds it into live
// damage resistance), and the retired `|| []` tail silently half-applied the
// spell — the condition save-advantage leg (conditionSaveService
// rollConditionSave) vanished with zero signal. A book-true default is still a
// fabrication (the Death Ward lesson); `|| []` fabricated the ABSENCE of a
// book leg. Empty arrays are equally corrupt (the disk authoring is
// non-empty; the consumers fold [] as "no effect" — a silent no-op leg).
function resolveAuraOfPurityResistanceTypes(auto) {
    const resistanceTypes = auto?.resistanceTypes;
    if (!Array.isArray(resistanceTypes) || resistanceTypes.length === 0) return null;
    return resistanceTypes.every(t => typeof t === 'string' && t.trim() !== '') ? resistanceTypes : null;
}

function resolveAuraOfPuritySaveAdvantageConditions(auto) {
    const saveAdvantageConditions = auto?.saveAdvantageConditions;
    if (!Array.isArray(saveAdvantageConditions) || saveAdvantageConditions.length === 0) return null;
    return saveAdvantageConditions.every(c => typeof c === 'string' && c.trim() !== '') ? saveAdvantageConditions : null;
}

// §45-hoist: the corrupt-automation refusal shared by both faces (validate-first
// guard + loud console.error naming the defect + the corrupt row + honest null
// refusal). applyAuraOfPurity runs POST-SPEND on the gated confirm lane
// (useConfirmableFlow createConfirmHandler consumes the slot via
// prepareSpellCast BEFORE applyFn), so the refusal stays CONSOLE-ONLY —
// refusalLog.js:7-8 keeps data-hole guards off the W13=A rows ("Nothing
// spent." would be a false claim post-spend). Zero writes on refusal: no buff
// row, no conditions key, no te, no clock, no concentration, no log.
function refuseMissingAuraOfPurityFace(action, why) {
    console.error(`[auraOfPurityHandler] applyAuraOfPurity: refusing the apply — ${why}; corrupt cast row ${JSON.stringify(action)} (developer/data issue — console-only per family law). No buff, no conditions key, no writes.`);
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const combatSummary = await getCombatSummary(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            creatureTargets,
            maxTargets: 5,
            automation: action.automation || {},
        },
    };
}

export async function applyAuraOfPurity(action, playerStats, campaignName, mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const auto = action.automation || {};
    const casterName = playerStats.name;

    // Class A #1131: validate-first — both automation faces refuse corrupt rows
    // here (BEFORE any per-target write), so neither the fabricated ['Poison']
    // resistance nor the silently-dropped condition-advantage leg can launder
    // onto the buff row / the auraOfPuritySaveAdvantageConditions key.
    const resistanceTypes = resolveAuraOfPurityResistanceTypes(auto);
    if (!resistanceTypes) return refuseMissingAuraOfPurityFace(action, 'the automation carries no usable resistanceTypes');
    const saveAdvantageConditions = resolveAuraOfPuritySaveAdvantageConditions(auto);
    if (!saveAdvantageConditions) return refuseMissingAuraOfPurityFace(action, 'the automation carries no usable saveAdvantageConditions');

    const appliedTargets = [];

    for (const targetName of targetNames) {
        const buffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const existingAura = buffs.some(b => b.name === AURA_OF_PURITY_BUFF_NAME);
        if (!existingAura) {
            buffs.push({
                name: AURA_OF_PURITY_BUFF_NAME,
                effect: 'aura_of_purity',
                // S69 [1] census-match KEEP (the valve: "the census decides"):
                // Aura of Purity is 2024-only — the single disk row authors duration
                // 'Concentration, up to 10 minutes' at BOTH top-level and on the
                // automation block, byte-identical to this label. Display-only: the
                // aura's expiry is concentration-driven with the SP-008-family
                // rounds:100 'combat' backstop clock below (NO caster anchor), NOT
                // driven by this field, so the clauseDuration/zoneDurationRounds
                // clock-threading idiom does not apply. Landed twin
                // circleOfPowerHandler (#1129, intentionally unchanged per #1092)
                // keeps the identical hardcode.
                duration: 'Concentration, up to 10 minutes',
                sourceCharacter: casterName,
                resistanceTypes,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        registerTargetEffect(campaignName, targetName, 'aura_of_purity', casterName);

        // S241 (book: BOTH auras apply — the multi-caster face): the second
        // caster's write ADDS to the first's; it must never CLOBBER it. The
        // key is a flat condition list with NO caster stamp (#1193's census:
        // "The key carries no caster stamp"), so the merged set is the UNION
        // of the surviving key's conditions and this caster's validated row:
        // existing-first, deduped via the codebase-wide union idiom (the
        // multi-source aura merge at avengingAngelHandler.js:333 is the
        // closest precedent). The existing contribution rides the lane's OWN
        // reader (getAuraOfPuritySaveAdvantageConditions — its pinned
        // non-array→[] fold: a folded bucket contributes nothing, consistent
        // with the enforcement face), validated entry-wise with this file's
        // condition-string predicate (#1131 resolver shape): a junk entry is
        // not a caster's condition contribution — excluded from the union,
        // LOUD (the no-silent-mutation law: neither silently laundered nor
        // silently dropped). The caster's own validated cast is never refused
        // over a pre-existing corrupt bucket. Single-caster face unchanged:
        // no prior key → the union IS the validated row. The removal lane
        // needs NO new shape — the #1193 liveness gate already scopes the key
        // clear on the SURVIVING purity buff rows (no row left → aura dead →
        // dead record cleared; a surviving row → the union stands).
        // conditionSaveService's membership contract (saveAdvConditions
        // .includes) is union-agnostic and survives byte-identical.
        const existingSaveAdvantageConditions = getAuraOfPuritySaveAdvantageConditions(targetName, campaignName);
        const validExistingConditions = existingSaveAdvantageConditions.filter(
            c => typeof c === 'string' && c.trim() !== ''
        );
        if (validExistingConditions.length !== existingSaveAdvantageConditions.length) {
            console.error(`[auraOfPurityHandler] applyAuraOfPurity: the target's ${SAVE_ADVANTAGE_CONDITIONS_KEY} bucket carries non-condition entries — excluded from the S241 union (never silently laundered); corrupt bucket for ${targetName}: ${JSON.stringify(existingSaveAdvantageConditions)}`);
        }
        const mergedSaveAdvantageConditions = [...new Set([...validExistingConditions, ...saveAdvantageConditions])];
        setRuntimeValue(
            targetName,
            SAVE_ADVANTAGE_CONDITIONS_KEY,
            mergedSaveAdvantageConditions,
            campaignName
        );

        // SP-008 family (#1189/S171): explicit 10-minute clock (rounds 100),
        // NO caster round anchor — the anchor leg expired at the caster's next
        // turn-start, truncating the aura to ~1 round (the exact shape SP-008
        // retired for aura_of_life, 87a0f78b8). The single expiry leg strips
        // buff + te badge + conditions key together via the
        // ACTIVE_BUFF_NAME_CLEANUP 'Aura of Purity' entry (#1189/S170). Owner
        // ruling D5 shape: the clock carries the sweep class DERIVED via
        // sweepClassForRounds(100) ⇒ 'combat' as a BACKSTOP only —
        // CONCENTRATION stays the primary ender (break clears the clock and
        // the aura); the marker just prunes a stale aura across combats.
        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'remove_active_buff', buffName: AURA_OF_PURITY_BUFF_NAME },
        ], campaignName, rounds: AURA_OF_PURITY_DURATION_ROUNDS, until: sweepClassForRounds(AURA_OF_PURITY_DURATION_ROUNDS) });

        const combatSummary = getCombatSummary(campaignName);
        if (!combatSummary) {
            // #481 null-guard: addConcentration derefs combatSummary.creatures
            // (concentrationService.js:99) — a null summary would TypeError. The
            // summary is a CACHE read (combatData.js getCombatSummary → `?? null`),
            // evicted by a cleared-board null echo (App.jsx syncCombatSummaryCache)
            // and null pre-load — a mid-transition edge. Loud + skip the WHOLE
            // stamp block (no addConcentration, no storage.set of a null summary,
            // no event) — the protectionFromEnergyHandler sibling's shape.
            // POST-SPEND: this target's buff/te/conditions-key/clock legs already
            // landed — the guard refuses the stamp, never fabricates, never rolls
            // back; the remaining targets + log legs are unaffected.
            console.error('[auraOfPurityHandler] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):', casterName);
        } else {
            addConcentration(combatSummary, casterName, 'Aura of Purity', 10 + Math.floor(playerStats.concentrationBonus || 0));
            storage.set('combatSummary', combatSummary, campaignName);
            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
        }

        appliedTargets.push(targetName);

        // Class A #1131: the guard above guarantees both faces non-empty —
        // the retired `: 'Resistance to Poison damage'` / `: ''` empty-leg
        // branches were dead the moment the fabrication tails went.
        const resistanceDesc = `Resistance to ${resistanceTypes.join(' and ')} damage`;
        const saveAdvDesc = ` Advantage on saves vs ${saveAdvantageConditions.join(', ')} conditions`;

        await addEntry(campaignName, {
            type: 'spell_effect',
            characterName: casterName,
            spellName: action.name,
            targetName,
            effects: [`${resistanceDesc}${saveAdvDesc}`],
            timestamp: Date.now(),
        }).catch((e) => { console.error('[auraOfPurity] Error:', e); });
    }

    // S69 [3] Class D copy-honesty (S20 shape — "honest today, a variant row
    // would make it lie"): interpolate the VALIDATED row faces verbatim ("copy
    // follows the data", the S19/S20 precedent). The retired hardcoded book list
    // ("Poison" + the 7 title-case conditions) was accurate for the production
    // 2024 row ONLY — a variant row (fewer conditions, extra resistance types)
    // would have the popup claim effects the spell does not grant. The log row
    // already interpolated these faces (resistanceDesc/saveAdvDesc in the loop
    // above); the popup now matches, joins mirroring the log idiom, values used
    // verbatim per the S19 resolveAutomationDamageType shape (no re-capitalization).
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${appliedTargets.length} target(s) gained resistance to ${resistanceTypes.join(' and ')} damage and Advantage on saving throws against ${saveAdvantageConditions.join(', ')} conditions from ${action.name}.`,
            automation: auto,
        },
    };
}

export function getAuraOfPuritySaveAdvantageConditions(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, SAVE_ADVANTAGE_CONDITIONS_KEY, campaignName);
    return Array.isArray(stored) ? stored : [];
}

export function isAuraOfPurityActive(targetName, campaignName) {
    const buffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    return buffs.some(b => b.name === AURA_OF_PURITY_BUFF_NAME && b.effect === 'aura_of_purity');
}
