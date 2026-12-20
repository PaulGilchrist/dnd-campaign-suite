import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../encounters/combatData.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// fixpass#842 NaN-GATE TIER-2 FENCE B (lanes 2-3, SAME key): both
// Encouraging Song legs (handle's entry gate + confirmEncouragingSong's
// commit-time re-check) read the SAME tracked-uses bucket with the SAME
// `?? maxUses` default — ONE canonical guard shape per file, extracted here
// instead of duplicated. The default leg reads automation data (auto.usesMax
// ?? 0 — not provably finite from this expression), so the TWO-operand
// presence form applies (the celestialRevelationHandler fence-S precedent):
// only a PRESENT non-finite stored bucket is refused ('abc' → NaN,
// `NaN <= 0` FALSE → the zero gate fails open and the confirm spend would
// write NaN−1 = infinite uses); an absent key keeps the rules-true maxUses
// baseline. Corrupt face: loud console.error naming the defect + ZERO writes
// + honest refusal (developer guard — a corrupt store is NOT an exhaustion
// face, no refusal-log row). Finiteness, not typeof. Returns null on the
// corrupt face; the finite currentUses otherwise.
function readEncouragingSongUses(playerName, usesKey, maxUses) {
    const stored = getRuntimeValue(playerName, usesKey);
    const currentUses = Number(stored ?? maxUses);
    if (stored != null && !Number.isFinite(currentUses)) {
        console.error(`[encouragingSongHandler] Refusing Encouraging Song uses gate — stored ${usesKey} is not a finite number:`, playerName, stored);
        return null;
    }
    return currentUses;
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const maxUses = auto.usesMax ?? 0;
    const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
    const currentUses = readEncouragingSongUses(playerName, usesKey, maxUses);

    // Validate-first guard — see readEncouragingSongUses. Scoped to the
    // tracked-uses gate's domain (maxUses > 0): the unlimited face (usesMax
    // 0) never gates or spends the bucket, so a corrupt bucket there is
    // inert and the modal opens unchanged.
    if (maxUses > 0 && currentUses === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    if (maxUses > 0 && currentUses <= 0) {
        // Economy-exhausted refusal leaves a campaign log row (every-automation-
        // logs constitution; W13=A fleet pattern via logFeatureRefusal — same
        // no_uses_remaining token the sibling tracked-uses gates carry, why
        // mirroring the popup's short-or-long-rest recharge copy).
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'no_uses_remaining',
            why: 'no uses remaining (recharges on a Short or Long Rest).',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has been used and cannot be used again until a short or long rest.`,
                automation: auto,
            },
        };
    }

    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = combatSummary?.creatures
        ? combatSummary.creatures
            .map(c => ({ name: c.name, type: c.type || 'player', currentHp: c.currentHp || 0, maxHp: c.maxHp || 0 }))
        : [];

    return {
        type: 'modal',
        modalName: 'encouragingSongTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            maxTargets: playerStats.proficiency || 0,
        },
    };
}

export async function confirmEncouragingSong(action, playerStats, campaignName, selectedTargets) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const maxUses = auto.usesMax ?? 0;
    // Slice BEFORE the uses gate: the latch below stamps only on a NON-EMPTY
    // slice, so a zero-target confirm spends nothing (owner ruling
    // 2026-12-17; FT-046 slice-then-latch idiom from the sibling
    // confirmBolsteringPerformance in tempHpBuffHandler.js).
    const finalTargets = (selectedTargets || []).slice(0, playerStats.proficiency || 0);

    if (maxUses > 0) {
        const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
        const currentUses = readEncouragingSongUses(playerName, usesKey, maxUses);
        // Validate-first guard — see readEncouragingSongUses (one canonical
        // shape per file). The commit-time re-check refuses the WHOLE grant
        // on the corrupt face: fail-closed, zero writes (no uses spend, no
        // hasInspiration latches), no log row.
        if (currentUses === null) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                    automation: auto,
                },
            };
        }
        if (currentUses <= 0) {
            // Same fleet refusal row as handle()'s gate — the commit-time re-check
            // is a player-facing refusal too (W13=A via logFeatureRefusal).
            logFeatureRefusal(campaignName, {
                featureName: action.name,
                characterName: playerName,
                reason: 'no_uses_remaining',
                why: 'no uses remaining (recharges on a Short or Long Rest).',
            });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: `${action.name} has been used and cannot be used again until a short or long rest.`,
                    automation: auto,
                },
            };
        }
        if (finalTargets.length > 0) {
            await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
        }
    }

    for (const targetName of finalTargets) {
        await setRuntimeValue(targetName, 'hasInspiration', true, campaignName);
    }

    const targetList = finalTargets.length > 0 ? finalTargets.join(', ') : 'no targets selected';
    const targetDetail = finalTargets.length !== 1 ? 'allies' : 'ally';
    const description = `${action.name}: Granted Heroic Inspiration to ${finalTargets.length} ${targetDetail} (${targetList}).`;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name} to grant Heroic Inspiration to ${finalTargets.length} ${targetDetail}: ${targetList}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[encouragingSongHandler] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

export async function skipEncouragingSong(action, playerStats, campaignName) {
    const playerName = playerStats.name;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} skipped using ${action.name}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[encouragingSongHandler] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation.type,
            description: `${action.name}: No allies selected.`,
            automation: action.automation,
        },
    };
}
