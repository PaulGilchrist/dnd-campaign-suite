import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { loadManeuvers } from '../../../ui/dataLoader.js';
import { getKnownManeuvers, checkSuperiorityDice } from './combatSuperiorityUtils.js';

const allManeuversCache = new Map();

export async function getManeuversForRules(rules) {
    const key = rules || '2024';
    if (!allManeuversCache.has(key)) {
        const maneuvers = await loadManeuvers(key);
        allManeuversCache.set(key, maneuvers);
    }
    return allManeuversCache.get(key);
}

export function getManeuversByType(playerStats, campaignName, knownNames, actionType, attackInfo) {
    const allManeuvers = allManeuversCache.get(`${playerStats.rules || '2024'}`) || [];
    const ctx = {
        attackInfo,
        isWeaponAttack: attackInfo?.weaponType === 'melee' || attackInfo?.weaponType === 'ranged' || attackInfo?.isUnarmedStrike,
        isMeleeAttack: attackInfo?.weaponType === 'melee' || attackInfo?.isUnarmedStrike,
    };
    return allManeuvers.filter(m => {
        if (!knownNames.includes(m.name)) return false;
        if (actionType && m.actionType !== actionType) return false;
        // MN-014: the trigger matcher (built for MN-018) is the single source
        // of truth here. The old gate only checked weapon/melee TYPE, so
        // attack_roll_miss maneuvers (Precision Attack) failed open on HITS.
        if (attackInfo) return matchesManeuverTrigger(m, ctx);
        return true;
    });
}

export function getAvailableAttackRiderManeuvers(playerStats, campaignName, attackInfo) {
    const knownNames = getKnownManeuvers(playerStats, campaignName);
    if (knownNames.length === 0) return [];

    // fixpass#335: mirror the executor's checkSuperiorityDice (executeAttackRider) —
    // Relentless (BM lv15) rolls a FREE d8 at 0 dice, so an empty pool must not
    // block an offer the executor would still roll. Non-Relentless 0-dice stays blocked.
    const { hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);
    if (!hasDiceRemaining) return [];

    return getManeuversByType(playerStats, campaignName, knownNames, 'attack_rider', attackInfo);
}

const TRIGGER_MATCHERS = {
    // MN-018: HIT-triggered riders must ALSO require the attack to have hit.
    // Previously these branches only checked weapon/melee type, so a melee
    // MISS still offered Sweeping Attack / the weapon_attack_hit riders.
    weapon_attack_hit: (ctx) => ctx.isWeaponAttack && ctx.attackInfo?.hit === true,
    melee_weapon_attack_hit: (ctx) => ctx.isMeleeAttack && ctx.attackInfo?.hit === true,
    attack_roll_miss: (ctx) => ctx.attackInfo?.hit === false,
    melee_attack_miss: (ctx) => ctx.isMeleeAttack && ctx.attackInfo?.hit === false,
    melee_damage_taken: (ctx) => ctx.isMeleeAttack,
    melee_attack_straight_line: (ctx) => ctx.isMeleeAttack,
    replace_attack: (ctx) => ctx.attackInfo?.replacingAttack === true,
};

function matchesManeuverTrigger(m, ctx) {
    if (!m.trigger || m.trigger === 'any') return true;
    // MN-018: default must be FALSE. A trigger we don't recognise must not
    // be offered generically (this default-true is what failed open on misses).
    const matcher = TRIGGER_MATCHERS[m.trigger];
    return matcher ? matcher(ctx) : false;
}

export function getAvailableAttackRiderManeuversByTrigger(playerStats, campaignName, attackInfo) {
    const knownNames = getKnownManeuvers(playerStats, campaignName);
    if (knownNames.length === 0) return [];

    // fixpass#334: mirror the executor's checkSuperiorityDice (executeAttackRider) —
    // Relentless (BM lv15) rolls a FREE d8 at 0 dice, so an empty pool must not
    // block an offer the executor would still roll. Non-Relentless 0-dice stays blocked.
    const { hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);
    if (!hasDiceRemaining) return [];

    // MN-014: getManeuversByType now applies matchesManeuverTrigger itself —
    // one filter, both entry points identical.
    return getManeuversByType(playerStats, campaignName, knownNames, 'attack_rider', attackInfo);
}

export function getAvailableSkillCheckManeuvers(playerStats, campaignName, skillName, isInitiative) {
    const knownNames = getKnownManeuvers(playerStats, campaignName);
    if (knownNames.length === 0) return [];

    // fixpass#335: mirror the executor's checkSuperiorityDice (executeSkillCheckManeuver)
    // — same Relentless free-d8 window as the attack-rider gates above. This gate is
    // STACKED inside handleSkillCheckPrompt, which mirrors it too: both must align or
    // the prompt lane stays blocked.
    const { hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);
    if (!hasDiceRemaining) return [];

    const allManeuvers = allManeuversCache.get(`${playerStats.rules || '2024'}`) || [];

    return allManeuvers.filter(m => {
        if (!knownNames.includes(m.name)) return false;
        if (m.actionType !== 'skill_check') return false;
        if (m.initiativeBonus && isInitiative) return true;
        if (m.skills && m.skills.length > 0) {
            const skillLower = skillName?.toLowerCase() || '';
            return m.skills.some(s => s.toLowerCase().includes(skillLower) || skillLower.includes(s.toLowerCase()));
        }
        return false;
    });
}

export function getSkillCheckManeuversForSkill(playerStats, campaignName, skillName, isInitiative) {
    const maneuvers = getAvailableSkillCheckManeuvers(playerStats, campaignName, skillName, isInitiative);
    return maneuvers.map(m => ({
        name: m.name,
        dieExpression: m.dieExpression || 'superiority_die',
        skills: m.skills || [],
        isInitiative: !!m.initiativeBonus,
    }));
}

// FS-010: prompt payloads must carry the character's OWN superiority die
// expression — the Superior Technique style grants a concrete 'd6'
// (rules-fightingStyles.js), while the Battle Master row keeps the
// level-table-driven 'superiority_die' token.
function characterSuperiorityDieExpression(playerStats) {
    const specialAction = (playerStats?.specialActions || []).find(a => a.type === 'combat_superiority');
    return specialAction?.automation?.dieExpression || 'superiority_die';
}

// MN-020: mirror the die-expression passthrough for the SAVE spec — poller legs
// rebuild their own action, so the raw 'ability' token + STR/DEX saveAbility must
// survive the trip to executeAttackRiderManeuver/buildSaveDc (never a baked number).
function characterSuperioritySaveSpec(playerStats) {
    const specialAction = (playerStats?.specialActions || []).find(a => a.type === 'combat_superiority');
    return {
        // ?? not ||: an authored numeric saveDc: 0 must ride through to
        // buildSaveDc as 0 (savePrompt.js contract — #495 idiom); only
        // null/undefined take the 'ability' default.
        saveDc: specialAction?.automation?.saveDc ?? 'ability',
        saveAbility: specialAction?.automation?.saveAbility || ['STR', 'DEX'],
    };
}

export async function handleAttackRiderPrompt(action, playerStats, campaignName, _mapName) {
    const pending = getRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', campaignName);
    if (!pending || !pending.attackContext) { return null; }

    const attackContext = pending.attackContext;
    const knownNames = getKnownManeuvers(playerStats, campaignName);
    if (knownNames.length === 0) {
        setRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', null, campaignName);
        return null;
    }

    // fixpass#334: same executor mirror as getAvailableAttackRiderManeuversByTrigger
    // above — a Relentless holder at 0 dice keeps the prompt (the free d8 is still rollable).
    const { hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);
    if (!hasDiceRemaining) {
        setRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', null, campaignName);
        return null;
    }

    await getManeuversForRules(playerStats.rules || '2024');

    const available = getAvailableAttackRiderManeuversByTrigger(playerStats, campaignName, attackContext);
    if (available.length === 0) {
        setRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', null, campaignName);
        return null;
    }

    return {
        type: 'modal',
        modalName: 'combatSuperiority',
        payload: {
            action: {
                automation: {
                    type: 'combat_superiority',
                    dieExpression: characterSuperiorityDieExpression(playerStats),
                    ...characterSuperioritySaveSpec(playerStats),
                },
            },
            playerStats,
            campaignName,
            knownManeuvers: available.map(m => m.name),
            availableManeuvers: available,
            maxOptions: available.length,
            selectionMode: false,
            attackContext,
            // ?? not ||: an authored numeric attackContext saveDc: 0 must ride
            // through to the payload as 0 (savePrompt.js contract — #495
            // idiom, the sibling in characterSuperioritySaveSpec above); only
            // null/undefined fall back to the character's own save spec. The
            // old || demoted an authored 0 to the character spec.
            saveDc: attackContext?.saveDc ?? characterSuperioritySaveSpec(playerStats).saveDc,
            saveType: attackContext?.saveType || null,
        },
    };
}

export async function handleSkillCheckPrompt(action, playerStats, campaignName, _mapName) {
    const pending = getRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', campaignName);
    if (!pending || !pending.skillContext) return null;

    const skillContext = pending.skillContext;
    const knownNames = getKnownManeuvers(playerStats, campaignName);
    if (knownNames.length === 0) return null;

    // fixpass#335: same executor mirror as handleAttackRiderPrompt — the free d8 is
    // still rollable at 0 dice, so a Relentless holder keeps the modal. The stacked
    // gate inside getAvailableSkillCheckManeuvers mirrors this one as well.
    const { hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);
    if (!hasDiceRemaining) return null;

    await getManeuversForRules(playerStats.rules || '2024');

    const available = getAvailableSkillCheckManeuvers(playerStats, campaignName, skillContext?.skillName, skillContext?.isInitiative);
    if (available.length === 0) return null;

    return {
        type: 'modal',
        modalName: 'combatSuperiority',
        payload: {
            action: {
                automation: {
                    type: 'combat_superiority',
                    dieExpression: characterSuperiorityDieExpression(playerStats),
                },
            },
            playerStats,
            campaignName,
            knownManeuvers: available.map(m => m.name),
            availableManeuvers: available,
            maxOptions: available.length,
            selectionMode: false,
            skillContext,
            saveDc: null,
            saveType: null,
        },
    };
}
