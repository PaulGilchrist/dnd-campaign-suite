import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';

const ANIMAL_SHAPES_EFFECT = 'animal_shapes';

export function getActiveAnimalShapes(campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.filter(te => te.effect === ANIMAL_SHAPES_EFFECT);
}

export function getAnimalShapesCaster(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const effect = effects.find(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return teTarget === targetName && te.effect === ANIMAL_SHAPES_EFFECT;
    });
    return effect?.source || null;
}

export async function applyAnimalShapes({ targetBeastMap, casterName, spell, _playerStats, campaignName }) {
    if (!targetBeastMap || typeof targetBeastMap !== 'object') {
        console.error('[animalShapesService] No targetBeastMap provided.');
        return { ok: false, reason: 'no_targets' };
    }

    const cs = await getCombatContext(campaignName) || { creatures: [] };
    const targetNames = Object.keys(targetBeastMap);
    const results = [];

    for (const targetName of targetNames) {
        const beast = targetBeastMap[targetName];
        const creature = cs.creatures.find(c => c.name === targetName);
        if (!creature || !beast) {
            console.error(`[animalShapesService] Target ${targetName} or beast not found.`);
            continue;
        }

        const result = await confirmAnimalShapesTransform({
            targetName,
            beast,
            casterName,
            spell,
            campaignName,
        });
        results.push(result);
    }

    const allOk = results.every(r => r.ok);
    return { ok: allOk, results };
}

export async function confirmAnimalShapesTransform({ targetName, beast, casterName, spell, _playerStats, campaignName }) {
    const cs = await getCombatContext(campaignName) || { creatures: [] };
    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature) {
        console.error(`[animalShapesService] Target ${targetName} not found in combat.`);
        return { ok: false, reason: 'no_target' };
    }

    const beastHp = typeof beast.hit_points === 'number' ? beast.hit_points : 0;
    const beastAc = typeof beast.armor_class === 'number' ? beast.armor_class : 10;

    const isFirstTransform = !creature.polymorphOriginal;
    if (isFirstTransform) {
        creature.polymorphOriginal = {
            maxHp: creature.maxHp ?? beastHp,
            ac: creature.ac ?? beastAc,
            speed: creature.speed,
        };
    }
    creature.animalShapesSource = casterName;
    creature.animalShapesBeast = {
        name: beast.name,
        index: beast.index,
        size: beast.size,
        hitPoints: beastHp,
        armorClass: beastAc,
        speed: beast.speed,
        challengeRating: beast.challenge_rating,
    };
    creature.beastName = beast.name;
    creature.maxHp = beastHp;
    creature.ac = beastAc;
    creature.speed = beast.speed;

    if (isFirstTransform) {
        setRuntimeObject(targetName, { tempHp: beastHp, animalShapesTempHp: beastHp }, campaignName);
    }

    await storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const cleaned = targetEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === ANIMAL_SHAPES_EFFECT);
    });
    cleaned.push({
        target: targetName,
        source: casterName,
        effect: ANIMAL_SHAPES_EFFECT,
        duration: '24hours',
        beastName: beast.name,
    });
    setRuntimeValue('campaign', 'targetEffects', cleaned, campaignName, true);

    const expirations = getRuntimeValue(casterName, 'pendingExpirations', campaignName);
    const expList = Array.isArray(expirations) ? expirations : [];
    const filteredExp = expList.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === ANIMAL_SHAPES_EFFECT)));
    // OWNER DURATION LAW (2026-11-29, expirationQueue.js :207-234
    // SWEEP_CLASS_SEAMS; fix#40 producer flip): the disk authors a real
    // duration — 5e spells.json Animal Shapes "Up to 24 hours" (concentration:
    // true), 2024 spells.json "24 hours" — so the backstop clock is FINITE at
    // 1 round = 6 seconds: 24 hours → 14,400 rounds, with the DAY-SCALE sweep
    // marker until:'longRest' (AGENTS.md names Animal Shapes in the ≥24-hour
    // class — cleared ONLY by a long rest, count maturity, or a manual GM
    // action; a new initiative roll or short rest must NEVER drain it — the
    // old until:'combat' blanket wiped the RAW 24-hour shape at the next
    // initiative roll). The retired Infinity sentinel is never emitted. The
    // concentration break remains the real ender; the expireOnCreatureName
    // anchor (target death reverts the shape) rides alongside — anchor + clock
    // + marker, never a wall-clock timer.
    filteredExp.push({
        target: targetName,
        effects: [{ type: ANIMAL_SHAPES_EFFECT }],
        appliedRound: getCurrentCombatRound(campaignName),
        expiryRounds: 14400,
        expireOnCreatureName: targetName,
        until: 'longRest',
    });
    setRuntimeValue(casterName, 'pendingExpirations', filteredExp, campaignName);

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-animal-shapes',
        targetName,
        saveDc: 0,
        saveType: 'WIS',
        success: false,
        description: `${targetName} is transformed into ${beast.name} (CR ${beast.challenge_rating}) by ${casterName}'s ${spell?.name || 'Animal Shapes'}.`,
    }).catch((e) => { console.error("[animalShapesService:log-error]", e); });

    return { ok: true };
}

function clearCasterAnimalShapesExpiration(animalShapesCaster, targetName, campaignName) {
    if (!animalShapesCaster) return;
    const expirations = getRuntimeValue(animalShapesCaster, 'pendingExpirations', campaignName);
    if (!Array.isArray(expirations)) return;
    const filteredExp = expirations.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === ANIMAL_SHAPES_EFFECT)));
    if (filteredExp.length === expirations.length) return;
    setRuntimeValue(animalShapesCaster, 'pendingExpirations', filteredExp, campaignName);
}

function revertAnimalShapesCreature(cs, targetName) {
    if (!cs?.creatures) return { changed: false, caster: null };
    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature?.animalShapesSource) return { changed: false, caster: null };

    const caster = creature.animalShapesSource;
    const original = creature.polymorphOriginal || {};
    creature.maxHp = original.maxHp;
    creature.ac = original.ac;
    if (original.speed !== undefined) creature.speed = original.speed;
    delete creature.animalShapesSource;
    delete creature.animalShapesBeast;
    delete creature.beastName;
    delete creature.polymorphOriginal;
    return { changed: true, caster };
}

export function revertAnimalShapes(targetName, campaignName) {
    const cs = getCombatSummary(campaignName);
    const { changed, caster } = revertAnimalShapesCreature(cs, targetName);
    let animalShapesCaster = caster;

    if (changed && cs) {
        storage.set('combatSummary', cs, campaignName);
        setCombatSummaryCache(cs, campaignName);
    }

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const filtered = targetEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === ANIMAL_SHAPES_EFFECT);
    });
    if (filtered.length !== targetEffects.length) {
        setRuntimeValue('campaign', 'targetEffects', filtered, campaignName, true);
        if (!animalShapesCaster) {
            const effect = targetEffects.find(te => {
                const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
                return teTarget === targetName && te.effect === ANIMAL_SHAPES_EFFECT;
            });
            animalShapesCaster = effect?.source || null;
        }
    }

    const animalShapesTempHp = Number(getRuntimeValue(targetName, 'animalShapesTempHp', campaignName) || 0);
    const storedTempHp = Number(getRuntimeValue(targetName, 'tempHp', campaignName) || 0);
    if (animalShapesTempHp > 0) {
        const remaining = Math.max(0, storedTempHp - animalShapesTempHp);
        setRuntimeObject(targetName, { tempHp: remaining, animalShapesTempHp: 0 }, campaignName);
    }

    clearCasterAnimalShapesExpiration(animalShapesCaster, targetName, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: 'Animal Shapes',
        description: `${targetName} reverts to their normal form.`,
    }).catch((e) => { console.error("[animalShapesService:log-error]", e); });

    return changed;
}
