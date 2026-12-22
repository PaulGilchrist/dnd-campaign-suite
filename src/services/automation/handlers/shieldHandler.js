import { toggleBuff } from '../common/buffToggle.js';
import { addExpiration } from '../../rules/effects/expirations.js';
import { getCombatContext } from '../../rules/combat/damageUtils.js';
import { findAttackRollAgainstTarget, rollbackDamage } from '../common/damageRollback.js';
import { addEntry } from '../../ui/logService.js';

async function rollbackNegatedAttack(playerName, buffName, campaignName, attackResult) {
    if (!attackResult.attackEvent) return;

    const { d20, bonus, targetAc } = attackResult.attackEvent;
    const rollTotal = d20 + bonus;
    const wouldMissWithShield = targetAc != null && (rollTotal < targetAc + 5);

    if (!wouldMissWithShield || !attackResult.attackerName) return;

    const rawDamage = attackResult.attackEvent.rawDamage || 0;
    if (rawDamage <= 0) return;

    const healResult = await rollbackDamage(attackResult.attackerName, playerName, campaignName, buffName);
    if (healResult <= 0) return;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: buffName,
        description: `${buffName} retroactively negates ${attackResult.attackerName}'s attack — ${playerName} is healed for ${healResult} HP.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[shield] Error:", e); });
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const buffName = action.name;

    const { wasActive } = toggleBuff(
        playerName,
        buffName,
        { ...auto, effect: 'shield' },
        campaignName
    );

    if (!wasActive) {
        addExpiration({ attackerName: playerName, targetName: playerName, effects: [
            { type: 'remove_active_buff', buffName }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

        const cs = await getCombatContext(campaignName);
        if (cs) {
            const attackResult = await findAttackRollAgainstTarget(playerName, campaignName);
            await rollbackNegatedAttack(playerName, buffName, campaignName, attackResult);
        }
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: buffName,
            automationType: auto.type,
            description: wasActive
                ? `${buffName} expired`
                : `${buffName} activated — +5 AC until start of your next turn, immune to Magic Missile`,
            automation: auto,
        },
        // ledger #21 Design I — the toggle COMMITTED (buff state written either
        // direction); the resolution marker charges the reaction.
        resolved: true,
    };
}
