import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';


export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    storeSpellLastAttack(campaignName, {
        casterName: playerStats.name,
        spellName: 'Friends',
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetName = auto.targetName || 'Unknown';

    // Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
    // rule (2024 PHB p.28): a 2024 creature immune to the Charmed condition
    // AUTOMATICALLY SUCCEEDS on effects imposing it, REGARDLESS of spell text.
    // Friends carries NO per-spell immunity clause in either edition (the B2-4
    // charm clause covers Compulsion/Enthrall/Irresistible Dance/Mass
    // Suggestion/Suggestion only), so this 2024 gate STANDS ALONE (no 5e clause
    // precedes it). Auto-success face mirrors suggestionHandler's landed 5.7
    // gate: save_result success + null-roll ledger, immune popup, ZERO condition
    // writes, no prompt — and the active-Friends tracking key is never set for a
    // suppressed target (the spell has no effect on it).
    if (await isConditionImmune2024({ name: targetName }, characters, 'charmed')) {
        await addTargetResult(campaignName, {
            targetName,
            saveResult: 'success',
            roll: null,
            total: null,
            conditions: [],
            appliedDamage: 0,
        });
        addEntry(campaignName, {
            type: 'save_result',
            characterName: playerStats.name,
            rollType: 'save-friends',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} automatically succeeds on the save against Friends (immune to the Charmed condition).`,
        }).catch((e) => { console.error("[friends] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Friends',
                description: `${targetName} is immune to the Charmed condition — Friends has no effect.`,
            },
        };
    }

    // Track active Friends for early-end conditions
    const activeKey = `_activeFriends_${playerStats.name}`;
    setRuntimeValue('campaign', activeKey, targetName, campaignName);

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerStats.name,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: !!action.metaCtx?.metamagicHeighten,
        condition: 'charmed',
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Friends',
        description: `${playerStats.name} casts Friends on ${targetName}. ${targetName} must make a WIS save (DC ${dc}) or be Charmed.`,
        promptId,
    }).catch((e) => { console.error("[friends] Error:", e); });

    const saveResult = await promise;

    if (saveResult.success) {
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
            rollType: 'save-friends',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} succeeded on WIS save against Friends.`,
        }).catch((e) => { console.error("[friends] Error:", e); });

        // Clear active Friends tracking since spell had no effect
        setRuntimeValue('campaign', activeKey, null, campaignName);

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Friends',
                description: `${targetName} succeeded on the Wisdom save. Friends has no effect.`,
            },
        };
    }

    // ── Failed save: apply Charmed ──

    const condKey = 'charmed';
    const conditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== condKey);
    setRuntimeValue(targetName, 'activeConditions', [...filtered, condKey], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['charmed'],
        appliedDamage: 0,
    });

    // Apply expiration (2 rounds = 12 seconds minimum; concentration handles the rest)
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'condition', condition: condKey },
    ], campaignName, rounds: 2 });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed',
        reason: 'Friends cantrip',
        note: `${targetName} is Charmed by ${playerStats.name} (Concentration, up to 1 minute). The spell ends if concentration is lost, on initiative roll, short rest, or long rest.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[friends] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Friends',
            targetName,
            description: `${targetName} failed the WIS save and is Charmed (Concentration, up to 1 min). The spell ends if concentration is lost, on initiative roll, short rest, or long rest. When the spell ends, ${targetName} will know it was Charmed by you.`,
            automation: auto,
        },
    };
}
