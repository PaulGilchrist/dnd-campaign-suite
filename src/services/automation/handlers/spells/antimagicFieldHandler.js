import { toggleBuff } from '../../common/buffToggle.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Antimagic
// Field authored 'Up to 1 hour' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 1 hour' ⇒ canonical parser ×600 ⇒ {rounds:600,
// until:'rest'} (≥1 h < 24 h rung: a short OR long rest sweeps it — a new
// initiative roll NEVER drains an hour-scale clock; maturity at +600 is the
// whichever-first partner). BACKSTOP ONLY — CONCENTRATION remains the primary
// ender (clearPendingExpirations, concentrationService.js:289, untouched); the
// toggle-off lane stays; first seam wins.
const ANTIMAGIC_BACKSTOP_AUTHORED_DURATION = 'Up to 1 hour'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

const AMF_EFFECT = 'antimagic_field';
const AMF_BUFF_NAME = 'Antimagic Field';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const casterName = playerStats.name;
    const buffName = action.name;
    const selectedCreatures = action.metaCtx?.creatures || [];

    const { wasActive } = toggleBuff(
        casterName,
        buffName,
        { ...auto, effect: 'antimagic_field' },
        campaignName
    );

    if (!wasActive) {
        const combatSummary = getCombatSummary(campaignName);
        if (combatSummary) {
            const concentrationDc = playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
            addConcentration(combatSummary, casterName, 'Antimagic Field', concentrationDc);
            storage.set('combatSummary', combatSummary, campaignName);
            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
        }

        addExpiration({ attackerName: casterName, targetName: casterName, effects: [
            { type: 'remove_active_buff', buffName }
        ], campaignName, ...clauseDurationClock(ANTIMAGIC_BACKSTOP_AUTHORED_DURATION) });

        await applyAntimagicField(selectedCreatures, casterName, campaignName);

        const creatureList = selectedCreatures.join(', ');
        const popupDescription = selectedCreatures.length > 0
            ? `${buffName} activated — a 10-foot Emanation surrounds you. No magic works here, only weapon attacks.<br>Creatures affected: ${creatureList}`
            : `${buffName} activated — no creatures selected.`;

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: buffName,
                automationType: auto.type,
                description: popupDescription,
                automation: auto,
            },
        };
    } else {
        await removeAntimagicField(casterName, campaignName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: buffName,
                description: `${buffName} ended`,
            },
        };
    }
}

async function applyAntimagicField(creatures, casterName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = [...storedEffects];
    let affectedCount = 0;

    for (const creatureName of creatures) {
        const existingIndex = effects.findIndex(
            te => te.target === creatureName && te.effect === AMF_EFFECT && te.source === casterName
        );
        const amfEffect = {
            target: creatureName,
            effect: AMF_EFFECT,
            source: casterName,
            duration: 'concentration',
        };
        if (existingIndex >= 0) {
            effects[existingIndex] = amfEffect;
        } else {
            effects.push(amfEffect);
        }

        await addEntry(campaignName, {
            type: 'automation',
            creatureName: casterName,
            name: AMF_BUFF_NAME,
            description: `${creatureName} is affected by Antimagic Field.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[antimagicFieldHandler:log-error]", e); });
        affectedCount++;
    }

    writeTargetEffectsBucket(effects, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: AMF_BUFF_NAME,
        description: `${casterName} casts Antimagic Field! ${affectedCount} creature(s) affected. Only weapon attacks allowed.`,
    }).catch((e) => { console.error("[antimagicFieldHandler:log-error]", e); });
}

async function removeAntimagicField(casterName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const affectedCreatures = storedEffects
        .filter(te => te.effect === AMF_EFFECT && te.source === casterName)
        .map(te => te.target);

    const filtered = storedEffects.filter(
        te => !(te.effect === AMF_EFFECT && te.source === casterName)
    );
    writeTargetEffectsBucket(filtered, campaignName);

    if (affectedCreatures.length > 0) {
        await addEntry(campaignName, {
            type: 'automation',
            creatureName: casterName,
            name: AMF_BUFF_NAME,
            description: `Antimagic Field ended. Affected creatures: ${affectedCreatures.join(', ')}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[antimagicFieldHandler:log-error]", e); });
    }
}

export function isAntimagicFieldActive(playerName, campaignName) {
    const activeBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || [];
    return activeBuffs.some(b => b.name === AMF_BUFF_NAME && b.effect === 'antimagic_field');
}

export function isCreatureAffectedByAntimagicField(creatureName, _campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? storedEffects : [];
    return effects.some(te => te.target === creatureName && te.effect === AMF_EFFECT);
}

export { applyAntimagicField, removeAntimagicField };
