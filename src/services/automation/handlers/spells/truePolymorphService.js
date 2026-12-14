import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import { handle as runTruePolymorphHandler } from './truePolymorphHandler.js';
import { revertPolymorph } from './polymorphService.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const TRUE_POLYMORPH_EFFECT = 'true_polymorph';
const OBJECT_TRANSFORM_EFFECT = 'object_transform';

export function getActiveTruePolymorphs(campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.filter(te => te.effect === TRUE_POLYMORPH_EFFECT);
}

export function getActiveObjectTransforms(campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.filter(te => te.effect === OBJECT_TRANSFORM_EFFECT);
}

export function getTruePolymorphCaster(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const effect = effects.find(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return teTarget === targetName && te.effect === TRUE_POLYMORPH_EFFECT;
    });
    return effect?.source || null;
}

export function getObjectTransformCaster(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const effect = effects.find(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return teTarget === targetName && te.effect === OBJECT_TRANSFORM_EFFECT;
    });
    return effect?.source || null;
}

export async function applyTruePolymorph(spell, metaCtx, playerStats, campaignName, mapName) {
    if (!spell) {
        console.error('[truePolymorphService] applyTruePolymorph called without a spell (confirm wiring broken?)');
        return null;
    }
    const spellName = (spell.name || '').toLowerCase();
    if (spellName !== 'true polymorph') return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    const slotLevel = metaCtx?.slotLevel || spell.level || 9;

    const action = {
        name: spell.name,
        automation: {
            type: 'true_polymorph',
            saveDc: spellSaveDc,
            saveType: 'WIS',
            mode: metaCtx?.truePolymorphPath,
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx,
    };

    try {
        const result = await runTruePolymorphHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[truePolymorphService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}

function resolveSummonInitiative(casterName, campaignName) {
    const cs = getCombatSummary(campaignName);
    if (!cs?.creatures) return 0;
    const casterCreature = cs.creatures.find(c => c.name === casterName);
    let initiativeValue = 0;
    if (casterCreature?.initiative !== '' && casterCreature?.initiative !== undefined) {
        initiativeValue = parseInt(casterCreature.initiative, 10) || 0;
    }
    const casterInitBonus = casterCreature?.initiativeBonus || 0;
    return initiativeValue || (Math.floor(Math.random() * 20) + 1 + casterInitBonus);
}

async function addCasterConcentration(cs, casterName, concentrationSpellName, playerStats, campaignName) {
    const concentrationDc = 8 + (playerStats.proficiency || 2) + getAbilityModifier(playerStats.abilities, 'CON');
    addConcentration(cs, casterName, concentrationSpellName, concentrationDc);
    await storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);
}

function applyCreatureForm(creatureObj, creature, targetName, casterName, campaignName) {
    const creatureHp = typeof creature.hit_points === 'number' ? creature.hit_points : 0;
    const creatureAc = typeof creature.armor_class === 'number' ? creature.armor_class : 10;

    // Recast snapshot guard (canonical idiom: animalShapesService.js
    // confirmAnimalShapesTransform isFirstTransform) — the snapshot is written
    // ONLY on the first transform. A recast onto an already-transformed
    // creature updates the current form values below but PRESERVES the first
    // snapshot, so revert restores the creature's TRUE original, never an
    // intermediate form. The tempHp/polymorphTempHp re-anchor below stays
    // unconditional — the documented recast replacement semantics.
    const isFirstTransform = !creatureObj.polymorphOriginal;
    if (isFirstTransform) {
        creatureObj.polymorphOriginal = {
            maxHp: creatureObj.maxHp ?? creatureHp,
            ac: creatureObj.ac ?? creatureAc,
            speed: creatureObj.speed,
        };
    }
    creatureObj.polymorphSource = casterName;
    creatureObj.polymorphBeast = {
        name: creature.name,
        index: creature.index,
        size: creature.size,
        hitPoints: creatureHp,
        armorClass: creatureAc,
        speed: creature.speed,
        challengeRating: creature.challenge_rating,
    };
    creatureObj.beastName = creature.name;
    creatureObj.maxHp = creatureHp;
    creatureObj.ac = creatureAc;
    creatureObj.speed = creature.speed;

    setRuntimeValue(targetName, 'tempHp', creatureHp, campaignName);
    setRuntimeValue(targetName, 'polymorphTempHp', creatureHp, campaignName);
}

function stampTruePolymorphEffect(targetName, casterName, creature, mode, campaignName) {
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const cleaned = targetEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && (te.effect === TRUE_POLYMORPH_EFFECT || te.effect === 'polymorph'));
    });
    cleaned.push({
        target: targetName,
        source: casterName,
        effect: TRUE_POLYMORPH_EFFECT,
        duration: 'concentration',
        beastName: creature.name,
        mode: mode || 'creature_to_creature',
    });
    writeTargetEffectsBucket(cleaned, campaignName, true);
}

export async function confirmTruePolymorphTransform({ targetName, creature, casterName, spell, playerStats, campaignName, mode }) {
    if (mode === 'object_into_creature' && !targetName) {
        const initiativeValue = resolveSummonInitiative(casterName, campaignName);
        return await summonCreatureFromObject({
    monsterIndex: creature.index,
    casterName,
    initiativeValue,
    slotLevel: spell.level || 9,
    playerStats,
    campaignName,
});
    }

    const cs = await getCombatContext(campaignName);
    const creatureObj = cs.creatures.find(c => c.name === targetName);
    if (!creatureObj) {
        console.error(`[truePolymorphService] Target ${targetName} not found in combat.`);
        return { ok: false, reason: 'no_target' };
    }

    applyCreatureForm(creatureObj, creature, targetName, casterName, campaignName);

    await storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);

    stampTruePolymorphEffect(targetName, casterName, creature, mode, campaignName);

    const casterCreature = cs.creatures.find(c => c.name === casterName);
    if (casterCreature) {
        await addCasterConcentration(cs, casterName, spell?.name || 'True Polymorph', playerStats, campaignName);
    }

    const expirations = getRuntimeValue(casterName, 'pendingExpirations', campaignName);
    const expList = Array.isArray(expirations) ? expirations : [];
    const filteredExp = expList.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === TRUE_POLYMORPH_EFFECT)));
    // OWNER DURATION LAW (2026-11-29, expirationQueue.js :7-22; lane D ladder
    // flip): the disk
    // authors a real duration — 5e spells.json True Polymorph "Up to 1 hour"
    // (concentration: true), 2024 spells.json "Concentration, up to 1 hour" —
    // so the backstop clock is FINITE at 1 round = 6 seconds: 1 hour → 600
    // rounds, with the sweep marker DERIVED off the same count via the
    // canonical sweepClassForRounds: 600 rounds = 1 hour ⇒ 'rest' (a short
    // rest or long rest drains it earlier; a new initiative roll NEVER does;
    // whichever seam hits first wins). The retired Infinity sentinel is never
    // emitted. The clock is
    // ONLY the backstop — the concentration break machinery (addCaster-
    // Concentration above) is the real ender and stays untouched (MA-1215).
    filteredExp.push({
        target: targetName,
        effects: [{ type: TRUE_POLYMORPH_EFFECT }],
        appliedRound: getCurrentCombatRound(campaignName),
        expiryRounds: 600,
        expireOnCreatureName: null,
        until: sweepClassForRounds(600),
    });
    setRuntimeValue(casterName, 'pendingExpirations', filteredExp, campaignName);

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-polymorph',
        targetName,
        saveDc: 0,
        saveType: 'WIS',
        success: false,
        description: `${targetName} is transformed into ${creature.name} (CR ${creature.challenge_rating}) by ${casterName}'s True Polymorph.`,
    }).catch((e) => { console.error("[truePolymorphService:log-error]", e); });

    return { ok: true };
}

export async function applyObjectTransform({ targetName, objectType, casterName, spell, campaignName, playerStats }) {
    const cs = await getCombatContext(campaignName);
    const creatureObj = cs.creatures.find(c => c.name === targetName);
    if (!creatureObj) {
        console.error(`[truePolymorphService] Target ${targetName} not found in combat for object transform.`);
        return { ok: false, reason: 'no_target' };
    }

    const objectIcons = {
        stone_block: 'fa-cube',
        iron_chain: 'fa-link',
        wooden_crate: 'fa-box',
        iron_bars: 'fa-grip-lines',
        glass_vial: 'fa-flask',
        leather_book: 'fa-book',
        bronze_statue: 'fa-statue',
        other: 'fa-circle',
    };

    const originalHp = creatureObj.maxHp;
    const originalAc = creatureObj.ac;
    const originalSpeed = creatureObj.speed;

    creatureObj.polymorphSource = casterName;
    // Recast snapshot guard (canonical idiom: animalShapesService.js
    // confirmAnimalShapesTransform isFirstTransform) — snapshot ONLY on the
    // first transform. A recast (e.g. an object transform landing on an
    // already creature-transformed target) PRESERVES the first snapshot, so
    // revert restores the TRUE original, never the intermediate form's stats.
    const isFirstTransform = !creatureObj.polymorphOriginal;
    if (isFirstTransform) {
        creatureObj.polymorphOriginal = {
            maxHp: originalHp,
            ac: originalAc,
            speed: originalSpeed,
        };
    }
    creatureObj.polymorphObject = {
        type: objectType,
        icon: objectIcons[objectType] || 'fa-circle',
    };
    creatureObj.objectType = objectType;

    const activeConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const hasIncapacitated = activeConditions.includes('incapacitated');
    if (!hasIncapacitated) {
        setRuntimeValue(targetName, 'activeConditions', [...activeConditions, 'incapacitated'], campaignName);
    }

    await storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const cleaned = targetEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && (te.effect === OBJECT_TRANSFORM_EFFECT || te.effect === TRUE_POLYMORPH_EFFECT || te.effect === 'polymorph'));
    });
    cleaned.push({
        target: targetName,
        source: casterName,
        effect: OBJECT_TRANSFORM_EFFECT,
        duration: 'concentration',
        objectType: objectType,
    });
    writeTargetEffectsBucket(cleaned, campaignName, true);

    const casterCreature = cs.creatures.find(c => c.name === casterName);
    if (casterCreature) {
        await addCasterConcentration(cs, casterName, spell?.name || 'True Polymorph', playerStats, campaignName);
    }

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-polymorph',
        targetName,
        saveDc: 0,
        saveType: 'WIS',
        success: false,
        description: `${targetName} is transformed into an ${objectType} by ${casterName}'s True Polymorph.`,
    }).catch((e) => { console.error("[truePolymorphService:log-error]", e); });

    return { ok: true };
}

export async function summonCreatureFromObject({ monsterIndex, casterName, initiativeValue, playerStats, campaignName }) {
    const monsters = await loadMonsters();
    const monster = monsters.find(m => m.index === monsterIndex);
    if (!monster) {
        console.error(`[truePolymorphService] Monster "${monsterIndex}" not found in monsters.json`);
        return { ok: false, reason: 'no_monster' };
    }

    const baseAc = typeof monster.armor_class === 'number' ? monster.armor_class : 10;
    const baseHp = monster.hit_points || 10;

    // 43g: AC does not slot-scale — canonical AC is monsters.json armor_class.
    const ac = baseAc;
    const hp = baseHp;

    const cs = getCombatSummary(campaignName);
    if (!cs) {
        return { ok: false, reason: 'no_combat' };
    }

    const creature = {
        name: monster.name,
        type: 'npc',
        monsterType: monster.type,
        initiative: String(initiativeValue - 0.1),
        targetName: null,
        ac,
        resistances: monster.damage_resistances || [],
        immunities: monster.damage_immunities || [],
        concentration: null,
        maxHp: hp,
        currentHp: hp,
        saveBonuses: getMonsterSaveBonuses(monster),
        monsterIndex: monster.index,
        size: monster.size || 'Medium',
        speed: monster.speed || { walk: '30 ft.' },
        actions: monster.actions || [],
        summonedBy: casterName,
        summonSource: 'true_polymorph',
    };

    cs.creatures.push(creature);

    await addCasterConcentration(cs, casterName, 'True Polymorph', playerStats, campaignName);

    // Sequential await (§6-#18): te POST lands after the cs persist so a racing
    // combatSummary snapshot cannot resurrect a stale targetEffects list.
    let targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const existingSummoned = targetEffects.find(
        te => te.target === creature.name && te.effect === 'summoned' && te.source === casterName
    );
    if (!existingSummoned) {
        targetEffects = [...targetEffects, { target: creature.name, source: casterName, effect: 'summoned', duration: 'concentration' }];
        writeTargetEffectsBucket(targetEffects, campaignName, true);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'True Polymorph',
        description: `${casterName} transforms an object into ${creature.name}. The creature is friendly to you and your companions.`,
    }).catch((e) => { console.error("[truePolymorphService:log-error]", e); });

    return { ok: true, creatureName: creature.name };
}

function getCurrentCombatRound(campaignName) {
    const cs = getCombatSummary(campaignName);
    return cs?.round || 1;
}

function getMonsterSaveBonuses(monster) {
    const saveBonuses = {};
    if (monster.ability_scores) {
        const stats = monster.ability_scores;
        const prof = monster.proficiency_bonus || 2;
        const saves = monster.special_abilities || [];
        saveBonuses.str = Math.floor((stats.str - 10) / 2) + (saves.some(s => String(s?.name || '').toLowerCase().includes('str')) ? prof : 0);
        saveBonuses.dex = Math.floor((stats.dex - 10) / 2) + (saves.some(s => String(s?.name || '').toLowerCase().includes('dex')) ? prof : 0);
        saveBonuses.con = Math.floor((stats.con - 10) / 2) + (saves.some(s => String(s?.name || '').toLowerCase().includes('con')) ? prof : 0);
        saveBonuses.int = Math.floor((stats.int - 10) / 2) + (saves.some(s => String(s?.name || '').toLowerCase().includes('int')) ? prof : 0);
        saveBonuses.wis = Math.floor((stats.wis - 10) / 2) + (saves.some(s => String(s?.name || '').toLowerCase().includes('wis')) ? prof : 0);
        saveBonuses.cha = Math.floor((stats.cha - 10) / 2) + (saves.some(s => String(s?.name || '').toLowerCase().includes('cha')) ? prof : 0);
    }
    return saveBonuses;
}

function revertSummonedTruePolymorph(cs, targetName, campaignName) {
    const updated = { ...cs, creatures: cs.creatures.filter(c => c.name !== targetName) };
    storage.set('combatSummary', updated, campaignName);
    setCombatSummaryCache(updated, campaignName);

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const filtered = targetEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === 'summoned');
    });
    if (filtered.length !== targetEffects.length) {
        writeTargetEffectsBucket(filtered, campaignName, true);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: 'True Polymorph',
        description: `${targetName} fades away as the True Polymorph spell ends.`,
    }).catch((e) => { console.error("[truePolymorphService:log-error]", e); });

    return true;
}

function revertObjectTruePolymorph(cs, creature, targetName, campaignName) {
    const original = creature.polymorphOriginal || {};
    if (original.maxHp !== undefined) creature.maxHp = original.maxHp;
    if (original.ac !== undefined) creature.ac = original.ac;
    if (original.speed !== undefined) creature.speed = original.speed;
    delete creature.polymorphObject;
    delete creature.objectType;
    delete creature.polymorphSource;
    delete creature.polymorphOriginal;

    const activeConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const filteredConds = activeConditions.filter(c => String(c).toLowerCase() !== 'incapacitated');
    if (filteredConds.length !== activeConditions.length) {
        setRuntimeValue(targetName, 'activeConditions', filteredConds, campaignName);
    }

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const filtered = targetEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === OBJECT_TRANSFORM_EFFECT);
    });
    if (filtered.length !== targetEffects.length) {
        writeTargetEffectsBucket(filtered, campaignName, true);
    }

    const updated = { ...cs, creatures: cs.creatures };
    storage.set('combatSummary', updated, campaignName);
    setCombatSummaryCache(updated, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: 'True Polymorph',
        description: `${targetName} reverts to their normal form.`,
    }).catch((e) => { console.error("[truePolymorphService:log-error]", e); });

    return true;
}

export function revertTruePolymorph(targetName, campaignName) {
    const cs = getCombatSummary(campaignName);
    if (!cs?.creatures) {
        return false;
    }

    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature) {
        return false;
    }

    if (creature.summonSource === 'true_polymorph') {
        return revertSummonedTruePolymorph(cs, targetName, campaignName);
    }

    if (creature.polymorphSource && creature.polymorphObject) {
        return revertObjectTruePolymorph(cs, creature, targetName, campaignName);
    }

    if (creature.polymorphSource) {
        return revertPolymorph(targetName, campaignName);
    }

    return false;
}
