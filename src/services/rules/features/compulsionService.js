// compulsionService — Compulsion (SP-027) confirm-side service. Live lane (#1348, 2026-10-22):
// spellGates.gateCompulsion → pendingCompulsion → handleCompulsionConfirm → applyCompulsionEffect.
// The former triggerCompulsion export was DEAD (zero production callers; the real sheet cast never
// builds a type-'compulsion' action envelope — disk spell rows carry no automation.type) and also
// double-fetched getCombatContext (:11/:36) and stamped app-fabricated automation.advantage
// (old :37/:48). Disk law (public/data/spells.json + 2024/spells.json, read 2026-10-22): the
// Compulsion prose grants NO advantage on either ruleset — straight WIS save; 5e prose adds only
// "A target automatically succeeds on this saving throw if it can't be charmed" (B2-4
// charm-immunity-service-law, W12(a) precedent: now SERVICE-LAW — the automatic-success gate at the
// top of the target loop below; formerly GM-adjudicated at the prompt seam. Not an advantage
// flag). The live stamp below is
// advantage:false / disadvantage:false, matching the prose. compulsionHandler.js is no
// longer registered in HANDLER_MAP (#932 B-2 deleted its dead registration) and has no
// in-repo envelope producer.
import { getCombatContext } from '../combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addEntry } from '../../ui/logService.js';
import { addExpiration } from '../effects/expirations.js';
import { clauseDurationClock } from '../effects/zoneDurationClock.js';
import { addCondition } from '../../combat/conditions/conditionSaveService.js';
import { isCharmedImmune } from './charmImmunity.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Compulsion
// authored 'Up to 1 minute' (disk 5e/2024, concentration:true) ⇒ {rounds:10,
// until:'combat'} via the canonical parser. BACKSTOP ONLY — CONCENTRATION stays
// the primary ender (concentrationService.js:289, untouched); first seam wins.
// Mirrors the shared recipe in compulsionHandler.js.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

function defaultSpellSaveDc(playerStats) {
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    const spellSaveDc = playerStats.spellAbilities?.saveDc;
    if (!spellSaveDc) {
        console.error('[compulsionService] defaultSpellSaveDc: spell save DC is missing (spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for compulsion');
    }
    return spellSaveDc;
}

// #34(ii) roster transport: `characters` (the App roster) is the trailing input
// the picker-confirm runner threads in, so the charm-immunity gate below can
// consult the PLAYER face. The dead `mapName` positional (the sole caller passed
// null; the body never read it) was dropped to keep the signature at the
// max-params ceiling — `targetNames` stays the plain array the guard/loop expect.
export async function applyCompulsionEffect(spell, playerStats, campaignName, targetNames, characters) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spellSaveDc = defaultSpellSaveDc(playerStats);
    const casterName = playerStats.name;

    const logTargets = [];

    for (const targetName of targetNames) {
        // B2-4 charm-immunity-service-law (W12(a) precedent — sleepService.js
        // isSleepImmune): the 5e Compulsion text ("A target automatically
        // succeeds on this saving throw if it can't be charmed") is SERVICE-LAW —
        // a charm-immune target in 5e context AUTOMATICALLY SUCCEEDS (no prompt,
        // no Charmed), not a GM reminder. The 2024 text carries no charm clause
        // (is5eCharmContext skips it). NAME-BASED oracle ({ name }): this lane's
        // fetch-times-1 ledger pin (compulsionEffect.test.js:198/:238) forbids an
        // extra getCombatContext read before the save, so no cs row is fetched
        // here. #34(ii) roster transport (the #1002 threading shape): the
        // picker-confirm lane THREADS the App roster in (characters — the
        // runner's trailing roster arg), so the oracle's PLAYER face (the
        // character row's own rules + immunities) is consultable alongside the
        // monster face (monsters.json condition_immunities). The roster is
        // PASSED IN, never fetched — the fetch-times-1 pin holds.
        if (await isCharmedImmune({ name: targetName }, characters)) {
            addEntry(campaignName, {
                type: 'save_result',
                characterName: casterName,
                rollType: 'save-compulsion',
                targetName,
                saveDc: spellSaveDc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} automatically succeeds on the save against Compulsion (immune to being charmed).`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[compulsionService] Error logging auto-save:', e); });
            logTargets.push({ name: targetName, saved: true });
            continue;
        }

        const { promise, promptId } = createSaveListener(campaignName, {
            targetName,
            saveType: 'WIS',
            saveDc: spellSaveDc,
            dcSuccess: 'none',
            advantage: false,
            disadvantage: false,
            condition: 'charmed',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: 'Compulsion',
            description: `${casterName} casts Compulsion on ${targetName}! ${targetName} must make a WIS save (DC ${spellSaveDc}) or become Charmed.`,
            promptId,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[compulsionService] Error logging cast:', e); });

        const saveResult = await promise;

        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-compulsion',
            targetName,
            saveDc: spellSaveDc,
            saveType: 'WIS',
            success: saveResult.success,
            description: `${targetName} ${saveResult.success ? 'succeeded' : 'failed'} on WIS save against Compulsion (DC ${spellSaveDc}).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[compulsionService] Error logging save:', e); });

        if (!saveResult.success) {
            const cs = await getCombatContext(campaignName);
            const conditionDef = { key: 'charmed', label: 'Charmed' };
            addCondition({ combatSummary: cs, creatureName: targetName, conditionDef, dc: spellSaveDc, ability: 'WIS', getRuntimeValue, setRuntimeValue, campaignName, playerStats });

            // G2 D1=B fix#32-Hex backstop clock — authored 'Up to 1 minute'
            // (disk 5e/2024) ⇒ {rounds:10, until:'combat'} via canonical parser
            // clauseDurationClock. BACKSTOP ONLY: concentration stays the
            // primary ender (concentrationService.js:289, untouched); first seam wins.
            addExpiration({ attackerName: casterName, targetName, effects: [
                { type: 'charmed', condition: 'charmed' },
            ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

            logTargets.push({ name: targetName, saved: false });

            addEntry(campaignName, {
                type: 'condition',
                action: 'applied',
                characterName: targetName,
                condition: 'Charmed',
                reason: 'Compulsion spell',
                note: `${targetName} is Charmed by ${casterName}. As a bonus action on each of its turns, ${targetName} must use its movement to travel to the nearest space that is furthest away from ${casterName}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[compulsionService] Error logging condition:', e); });
        } else {
            logTargets.push({ name: targetName, saved: true });
        }
    }

    const failedTargets = logTargets.filter(t => !t.saved).map(t => t.name);
    const succeededTargets = logTargets.filter(t => t.saved).map(t => t.name);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Compulsion',
        description: `Compulsion cast: ${failedTargets.length} of ${targetNames.length} target(s) affected. Targets: ${targetNames.join(', ')}. ${succeededTargets.length} succeeded on WIS save.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[compulsionService] Error logging summary:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Compulsion',
            description: `${failedTargets.length} of ${targetNames.length} target(s) affected by Compulsion and became Charmed.`,
        },
    };
}
