import { useCallback } from 'react';
import { setRuntimeValue, getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../services/rules/combat/damageUtils.js';
import { getDistanceFeet } from '../../../services/rules/combat/rangeValidation.js';
import { addEntry } from '../../../services/ui/logService.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../services/rules/effects/durationLadder.js';
import CreatureSelectionModal from './shared/CreatureSelectionModal.jsx';
import { addSilencedTarget } from '../../../services/rules/features/silenceService.js';

const SILENCE_KEY = 'silenceCaster';
const SILENCE_CENTER_KEY = 'silenceCenter';
const SILENCE_RADIUS_KEY = 'silenceRadius';
const SILENCE_BUFF_NAME = 'Silence';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock). Silence's
// authored duration is 'Up to 10 minutes' (disk 5e spells.json, concentration:true)
// / 'Concentration, up to 10 minutes' (2024). Component lane: the CLASS is DERIVED
// off the law-converted round count via the PURE durationLadder leaf (never a
// hardcoded marker) — 10 min ×10 = 100 rounds ⇒ sweepClassForRounds(100)='combat'.
// DOCTRINE: this clock is a BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); whichever
// seam/clock hits first ends the effect. Mirrors silenceHandler.js `silenceClock`.
const silenceClock = { rounds: 100, until: sweepClassForRounds(100) };

function hasGridPos(c) {
    return !!c && c.gridX != null && c.gridY != null;
}

async function resolveSilenceCombatants(campaignName) {
    const combatSummary = await getCombatContext(campaignName);
    return [
        ...(combatSummary?.players || []),
        ...(combatSummary?.creatures || []),
    ];
}

function resolveSilenceCenterGrid(posOf, targetedNames, casterName) {
    // "Point you choose" (manual-picker model): the first placed picked token
    // is the sphere center; fall back to the caster's grid position.
    for (const targetName of targetedNames) {
        const pickedPos = posOf(targetName);
        if (pickedPos) {
            return { gridX: pickedPos.gridX, gridY: pickedPos.gridY };
        }
    }
    const casterPos = posOf(casterName);
    if (casterPos) {
        return { gridX: casterPos.gridX, gridY: casterPos.gridY };
    }
    return null;
}

export default function SilenceModal({
    playerStats,
    campaignName,
    // Prop default mirrors the write-side RAW default (modalSpells.js
    // silenceAoeRadiusFromSize / silenceHandler.js `auto.aoeRadius || 20`):
    // display-default == write-default, and homebrew variants passing a wider
    // radius (e.g. 30) are honest in the picker copy too (fix#155 truth-law).
    aoeRadius = 20,
    onClose,
    creatureTargets,
}) {
    const allCreatures = creatureTargets || [];

    const handleConfirm = useCallback(async (selected) => {
        const casterName = playerStats.name;
        const targetedNames = Array.isArray(selected) ? selected.map(t => t.name || t) : [];

        // DEAD-BRANCH REMOVAL (census 2026-10-23, test-maintain-bugs.md:286): an
        // empty-selection RESET branch (silenceCaster=false + center/radius=null + close)
        // stood here; it could never fire. The REAL picker's toggleTarget has no keep-one
        // guard, so deselect-last does empty `selected` mid-pick — but confirm is doubly
        // gated at zero: button `disabled={selected.length === 0}`
        // (shared/CreatureSelectionModal.jsx:153; picker lane pins it in
        // shared/CreatureSelectionModal.test.jsx, modal lane in SilenceModal.test.jsx
        // "forwards the Silence config to the picker … a confirm gated at zero" —
        // its confirmButton(0).toBeDisabled() assertion) and
        // `if (selected.length === 0) return;` before onConfirm(selected) (:67-68).
        // The user's cancel path is Skip -> handleSkip (close-only, no runtime writes —
        // pinned by "closes via Skip without touching any runtime state"). Zone teardown
        // is owned by the live seams: silenceHandler.js:29 (silenceCaster=false) and the
        // clear_silence_zone/clear_runtime_value expirations granted below.

        const csAll = await resolveSilenceCombatants(campaignName);
        const posOf = name => csAll.find(c => c.name === name && hasGridPos(c));
        const centerGrid = resolveSilenceCenterGrid(posOf, targetedNames, casterName);

        setRuntimeValue(casterName, SILENCE_KEY, true, campaignName);
        setRuntimeValue(casterName, SILENCE_CENTER_KEY, centerGrid ? JSON.stringify(centerGrid) : null, campaignName);
        setRuntimeValue(casterName, SILENCE_RADIUS_KEY, aoeRadius, campaignName);

        const grantSilenceBuff = (name) => {
            const stored = getRuntimeValue(name, 'activeBuffs', campaignName) || [];
            const buffs = Array.isArray(stored) ? stored : [];
            if (buffs.some(b => b.name === SILENCE_BUFF_NAME && b.effect === 'silence')) return;
            setRuntimeValue(name, 'activeBuffs', [...buffs, {
                name: SILENCE_BUFF_NAME,
                effect: 'silence',
                duration: 'concentration',
                sourceCharacter: casterName,
            }], campaignName);
        };

        // The caster's own Silence buff feeds getSilenceSource for the V-component gate.
        grantSilenceBuff(casterName);

        const results = [];

        for (const targetName of targetedNames) {
            // With a known center, creatures provably outside the aoeRadius-ft sphere are refused.
            if (centerGrid) {
                const targetPos = posOf(targetName);
                if (targetPos) {
                    const dist = getDistanceFeet(centerGrid, targetPos);
                    if (dist != null && dist > aoeRadius) {
                        await addEntry(campaignName, {
                            type: 'automation',
                            creatureName: targetName,
                            name: SILENCE_BUFF_NAME,
                            description: `${targetName} is ${Math.round(dist)} ft from the Silence center — outside the ${aoeRadius}-foot-radius sphere, unaffected.`,
                            timestamp: Date.now(),
                        }).catch((e) => { console.error("[silence] Error logging refusal:", e); });
                        continue;
                    }
                }
            }

            const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
            const conditions = Array.isArray(storedConditions) ? storedConditions : [];
            const filtered = conditions.filter(c => String(c).toLowerCase() !== 'deafened');
            const newConditions = [...filtered, 'deafened'];
            setRuntimeValue(targetName, 'activeConditions', newConditions, campaignName);

            grantSilenceBuff(targetName);
            addSilencedTarget(casterName, targetName, campaignName);
            addExpiration({ attackerName: casterName, targetName, effects: [
                { type: 'condition', condition: 'deafened' },
                { type: 'remove_active_buff', buffName: SILENCE_BUFF_NAME },
            ], campaignName, rounds: silenceClock.rounds, until: silenceClock.until });

            await addEntry(campaignName, {
                type: 'condition',
                action: 'applied',
                characterName: targetName,
                condition: 'Deafened',
                reason: 'Silence spell',
                note: `${targetName} is Deafened by Silence and cannot hear or cast spells with Verbal components.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[silence] Error logging condition:", e); });

            results.push(`${targetName} is Deafened.`);
        }

        addExpiration({ attackerName: casterName, targetName: casterName, effects: [
            { type: 'remove_active_buff', buffName: SILENCE_BUFF_NAME },
            { type: 'clear_silence_zone', casterName },
            { type: 'clear_runtime_value', creatureName: casterName, key: SILENCE_KEY },
            { type: 'clear_runtime_value', creatureName: casterName, key: SILENCE_CENTER_KEY },
            { type: 'clear_runtime_value', creatureName: casterName, key: SILENCE_RADIUS_KEY },
        ], campaignName, rounds: silenceClock.rounds, until: silenceClock.until });

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: 'Silence',
            description: `${casterName} cast Silence — a ${aoeRadius}-foot-radius sphere of silence is created. ${results.join(' ')} Creatures inside are immune to Thunder damage. Verbal spell components cannot be used inside.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[silence] Error:", e); });

        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
        onClose();
    }, [playerStats.name, campaignName, aoeRadius, onClose]);

    const handleSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    return (
        <CreatureSelectionModal
            title="Silence"
            icon="fa-volume-xmark"
            targets={allCreatures}
            description={`For the duration, no sound can be created within or pass through a ${aoeRadius}-foot-radius sphere centered on a point you choose. Any creature you choose within range is Deafened and immune to Thunder damage. Casting a spell that includes a Verbal component is impossible there.`}
            confirmLabel="Cast Silence"
            confirmIcon="fa-volume-xmark"
            onConfirm={handleConfirm}
            onSkip={handleSkip}
        />
    );
}
