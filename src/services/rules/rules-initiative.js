import { evaluateAutoExpression } from '../combat/automation/automationService.js';

/**
 * Compute initiative for a character.
 */
export function computeInitiative(playerStats) {
    // Apex guard (#204-class): loud posture — this function's whole contract is WRITING
    // initiative onto playerStats; with no apex there is no neutral return to claim
    // (silent undefined would fake success). :20 `?? []` stays automation-tolerant.
    // Consumer rules.js:562 is pre-gated (stats object built earlier in getPlayerStats).
    // Golden pins intact: with an apex present, the :17-18 dexAbility.bonus crash boundary
    // remains console-untouched (rules.ft047-keenMind.test.js quirk lock).
    if (!playerStats) {
        console.error('rules: missing playerStats for computeInitiative');
        throw new Error('Missing playerStats: computeInitiative');
    }
    const dexAbility = playerStats.abilities.find((ability) => ability.name === 'Dexterity');
    playerStats.initiative = dexAbility.bonus;

    const passives = playerStats.automation?.passives ?? [];

    // Add Dread Ambush initiative bonus (WIS modifier) for Gloom Stalkers
    const dreadAmbushPassive = passives.find(
        p => p.type === 'passive_rule' && p.effect === 'dread_ambush_initiative'
    );
    if (dreadAmbushPassive) {
        const wisAbility = playerStats.abilities.find((ability) => ability.name === 'Wisdom');
        // Class A (no-fallback law) + family direct-row shape: the dreadAmbushPassive gate
        // above confirms the passive is present, so a non-finite here can ONLY be a
        // corrupt/missing Wisdom row — never a legit absent-passive 0. Validate-first:
        // Number()-normalize; non-finite → loud console.error + honest refusal (the Dread
        // Ambush adder is forfeited; the dex-base initiative this function's contract writes
        // still rides), zero extra writes, no refusal-log row. Rules-true 0/negative WIS is
        // finite and adds signed unchanged. (The :17-18 dexAbility.bonus crash boundary is a
        // SEPARATE golden quirk — console-untouched TypeError, rules.ft047-keenMind pin —
        // and is NOT laundered here.)
        const wisBonus = Number(wisAbility?.bonus);
        if (!Number.isFinite(wisBonus)) {
            console.error(`rules: Dread Ambush initiative adder refused — Wisdom modifier is missing or corrupt on player "${playerStats.name}"; adder forfeited, dex-base initiative rides.`);
        } else {
            playerStats.initiative += wisBonus;
        }
    }

    // Add initiative_bonus from passive_buff (e.g., Alert feat)
    const initiativeBonusPassives = passives.filter(
        p => p.type === 'passive_buff' && p.effect === 'initiative_bonus'
    );
    for (const passive of initiativeBonusPassives) {
        const bonus = evaluateAutoExpression(passive.bonusExpression || '0', playerStats);
        if (typeof bonus === 'number' && !isNaN(bonus)) {
            playerStats.initiative += bonus;
        }
    }
    playerStats.initiativeAdvantage = passives.some(
        p => p.type === 'passive_rule' && p.effect === 'initiative_advantage'
    );

    // Alert: can't be surprised while conscious
    playerStats.noSurprise = passives.some(
        p => p.type === 'passive_buff' && p.effect === 'no_surprise'
    );

    // Alert: unseen attackers don't gain advantage on attacks against you
    playerStats.unseenAttackerAdvantageNegate = passives.some(
        p => p.type === 'passive_buff' && p.effect === 'unseen_attacker_advantage_negate'
    );
}
