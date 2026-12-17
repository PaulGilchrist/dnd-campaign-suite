import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import cloneDeep from 'lodash/cloneDeep.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { getMonsterSaveBonuses, getNextUniqueMonsterName } from '../../../encounters/encounterToInitiative.js';
import { infoPopup } from '../../common/infoPopup.js';
import { resolveEnforcement } from '../../../combat/canTakeAction.js';
import { registerCompanion } from '../../../combat/turnState.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { rollD20 } from '../../../dice/diceRoller.js';

const MAX_TARGETS_KEY = 'animateDeadMaxTargets';

function getTargetEffects() {
    const stored = getRuntimeValue('campaign', 'targetEffects');
    return stored || [];
}

function getSlotLevel(action) {
    const auto = action.automation;
    if (auto?.slotLevel) return auto.slotLevel;
    if (action.metaCtx?.slotLevel) return action.metaCtx.slotLevel;
    if (action.spell?.level) return action.spell.level;
    return 3;
}

function getMaxTargets(slotLevel) {
    const upcast = { 3: 1, 4: 3, 5: 5, 6: 7, 7: 9, 8: 11, 9: 13 };
    return upcast[slotLevel] || 1;
}

async function loadMonsterData(monsterIndex) {
    const monsters = await loadMonsters();
    const monster = monsters.find(m => m.index === monsterIndex);
    if (!monster) {
        console.error(`[animateDead] Monster "${monsterIndex}" not found in monsters.json`);
        return null;
    }
    return monster;
}

function buildCreatureEntry(name, monster, initiativeValue) {
    const npcHp = monster.hit_points || 10;
    return {
        name,
        type: 'npc',
        monsterType: monster.type || 'Undead',
        initiative: String(initiativeValue),
        targetName: null,
        ac: typeof monster.armor_class === 'number' ? monster.armor_class : 10,
        resistances: monster.damage_resistances || [],
        immunities: monster.damage_immunities || [],
        concentration: null,
        maxHp: npcHp,
        currentHp: npcHp,
        saveBonuses: getMonsterSaveBonuses(monster),
        monsterIndex: monster.index,
    };
}

export async function handle(action, playerStats, campaignName) {
    const slotLevel = getSlotLevel(action);
    const maxTargets = getMaxTargets(slotLevel);

    const stored = action.metadata?.[MAX_TARGETS_KEY];
    if (stored === maxTargets) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: ${maxTargets} undead creature(s) created.`,
                automation: action.automation,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'animateDead',
        payload: {
            action,
            playerStats,
            campaignName,
            maxTargets,
        },
    };
}

function summonSwarm({ combatSummary, summonedMarkers, creatureNames, baseName, monster, initiativeValue, count, casterName }) {
    for (let i = 0; i < (count || 0); i++) {
        const name = getNextUniqueMonsterName(baseName, combatSummary.creatures);
        const creature = buildCreatureEntry(name, monster, initiativeValue);
        combatSummary.creatures.push(creature);
        summonedMarkers.push({ target: name, source: casterName, effect: 'summoned' });
        creatureNames.push(name);
    }
}

function pluralCountLabel(count, singular) {
    return count > 0 ? `${count} ${singular}${count > 1 ? 's' : ''}` : '';
}

// Summoned creatures share the caster's initiative when they have one;
// otherwise roll fresh with the caster's initiative bonus.
function resolveCasterInitiative(casterCreature) {
    const stated = casterCreature?.initiative;
    if (stated !== '' && stated !== undefined) {
        const parsed = parseInt(stated, 10) || 0;
        if (parsed) return parsed;
    }
    // Canonical d20 lane (fix#169 recipe, primalCompanionHandler twin): the
    // undead initiative fallback rolls through diceRoller so global
    // dice-seeding and the GM overlay see it — never raw Math.random
    // (fixpass#448 family; the value IS a d20 roll, the engine is the lane).
    return rollD20() + (casterCreature?.initiativeBonus || 0);
}

function byInitiativeDesc(a, b) {
    const val = (c) => (c.initiative === '' || c.initiative === undefined ? 0 : parseInt(c.initiative, 10));
    return val(b) - val(a);
}

export async function confirmAnimateDead(action, playerStats, campaignName, { zombieCount, skeletonCount }) {
    const slotLevel = getSlotLevel(action);
    const maxTargets = getMaxTargets(slotLevel);
    const total = (zombieCount || 0) + (skeletonCount || 0);

    if (total <= 0) {
        return infoPopup(action.name, 'No undead created.', action.automation);
    }

    const casterName = playerStats.name;
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        return infoPopup(action.name, 'Failed to load combat summary.', action.automation);
    }

    const casterCreature = combatSummary.creatures.find(c => c.name === casterName);
    const initiativeValue = resolveCasterInitiative(casterCreature);

    const skeletonMonster = await loadMonsterData('skeleton');
    if (!skeletonMonster) {
        return infoPopup(action.name, 'Failed to load skeleton monster data.', action.automation);
    }

    const zombieMonster = await loadMonsterData('zombie');
    if (!zombieMonster) {
        return infoPopup(action.name, 'Failed to load zombie monster data.', action.automation);
    }

    const creatureNames = [];
    const summonedMarkers = [];

    summonSwarm({ combatSummary, summonedMarkers, creatureNames, baseName: 'Skeleton', monster: skeletonMonster, initiativeValue, count: skeletonCount, casterName });
    summonSwarm({ combatSummary, summonedMarkers, creatureNames, baseName: 'Zombie', monster: zombieMonster, initiativeValue, count: zombieCount, casterName });

    combatSummary.creatures.sort(byInitiativeDesc);

    const targetEffects = [...getTargetEffects(), ...summonedMarkers];

    await storage.set('combatSummary', cloneDeep(combatSummary), campaignName);
    await writeTargetEffectsBucket(targetEffects, campaignName);
    // §18 D2: with enforcement.turnLock engaged, the animated undead are
    // LINKED to the caster's turn — the turn-lock admits them while the
    // caster is active, and their economy charges their own entries.
    // Off ⇒ zero writes (byte parity with today's summon flow).
    if (resolveEnforcement(getRuntimeValue('campaign', 'enforcement', campaignName)).turnLock) {
        let ts = cloneDeep(getRuntimeValue('campaign', 'turnState', campaignName) || {});
        for (const name of creatureNames) ts = registerCompanion(ts, name, casterName);
        await storage.set('turnState', ts, campaignName);
    }
    // Mid-combat summon = PURE board refresh (owner decision 2026-11-10,
    // see monsterSummon.js): benign adoption event, never `initiative-rolled`.
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    const zombieLabel = pluralCountLabel(zombieCount, 'Zombie');
    const skeletonLabel = pluralCountLabel(skeletonCount, 'Skeleton');
    const creatureList = [zombieLabel, skeletonLabel].filter(Boolean).join(' and ');

    await addEntry(campaignName, {
        type: 'summons',
        characterName: casterName,
        summonName: 'Animate Dead',
        description: `${casterName} casts Animate Dead (slot level ${slotLevel}), creating ${total} undead creature(s).`,
        summonedCreatures: creatureNames,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[animateDeadHandler:log-error]", e); });

    action.metadata = { ...action.metadata, [MAX_TARGETS_KEY]: maxTargets };

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${casterName} casts Animate Dead, creating ${creatureList}. They act on your turn, right after you.`,
            automation: action.automation,
        },
        logEntries: [{
            type: 'summons',
            characterName: casterName,
            summonName: 'Animate Dead',
            description: `${casterName} casts Animate Dead (slot level ${slotLevel}), creating ${total} undead creature(s).`,
            summonedCreatures: creatureNames,
            timestamp: Date.now(),
        }],
    };
}
