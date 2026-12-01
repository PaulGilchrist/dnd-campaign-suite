import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { handle as runShapechangeHandler } from './shapechangeHandler.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const SHAPECHANGE_EFFECT = 'shapechange';

export function getActiveShapechanges(campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.filter(te => te.effect === SHAPECHANGE_EFFECT);
}

export function getShapechangeCaster(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const effect = effects.find(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return teTarget === targetName && te.effect === SHAPECHANGE_EFFECT;
    });
    return effect?.source || null;
}

export async function applyShapechange(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellName = (spell.name || '').toLowerCase();
    if (spellName !== 'shapechange') return null;

    const action = {
        name: spell.name,
        spell,
        spellSlotLevel: metaCtx?.slotLevel || spell.level || 9,
        metaCtx,
    };

    try {
        const result = await runShapechangeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[shapechangeService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}

async function stampShapechangeConcentration({ cs, casterName, spell, playerStats, campaignName }) {
    const casterCreature = cs.creatures.find(c => c.name === casterName);
    if (!casterCreature) return;
    // SP-103: stamp the caster's spell-save DC (WIS for druids), the app-wide
    // canonical pattern (polymorph/truePolymorph/antimagicField twins) — not 8+prof+CON.
    const concentrationDc = playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    addConcentration(cs, casterName, spell?.name || 'Shapechange', concentrationDc);
    await storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);
}

export async function confirmShapechangeTransform({ targetName, form, casterName, spell, playerStats, campaignName, formChange }) {
    const cs = await getCombatContext(campaignName) || { creatures: [] };
    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature) {
        console.error(`[shapechangeService] Target ${targetName} not found in combat.`);
        return { ok: false, reason: 'no_target' };
    }

    const formHp = typeof form.hit_points === 'number' ? form.hit_points : 0;
    const formAc = typeof form.armor_class === 'number' ? form.armor_class : 10;

    // SP-103: shapechangeOriginal is the single source of truth for "this spell's
    // transform is already running" (animalShapesService isFirstTransform twin). A form
    // change swaps stat blocks only — originals, first-form THP, concentration and the
    // expiry clock all stay anchored to the original cast.
    const isFormChange = !!creature.shapechangeOriginal;
    if (formChange && !isFormChange) {
        console.error(`[shapechangeService] Form change requested but ${targetName} is not transformed.`);
        return { ok: false, reason: 'not_shapechanged' };
    }

    if (!isFormChange) {
        creature.shapechangeOriginal = {
            maxHp: creature.maxHp ?? formHp,
            ac: creature.ac ?? formAc,
            speed: creature.speed,
        };
        // RAW: THP equal to the Hit Points of the FIRST form — never re-granted.
        setRuntimeObject(targetName, { tempHp: formHp, shapechangeTempHp: formHp }, campaignName);
    }
    creature.shapechangeSource = casterName;
    creature.shapechangeForm = {
        name: form.name,
        index: form.index,
        size: form.size,
        hitPoints: formHp,
        armorClass: formAc,
        speed: form.speed,
        challengeRating: form.challenge_rating,
        type: form.type,
    };
    creature.formName = form.name;
    creature.maxHp = formHp;
    creature.ac = formAc;
    creature.speed = form.speed;

    await storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const cleaned = targetEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && (te.effect === SHAPECHANGE_EFFECT || te.effect === 'polymorph' || te.effect === 'true_polymorph'));
    });
    cleaned.push({
        target: targetName,
        source: casterName,
        effect: SHAPECHANGE_EFFECT,
        duration: 'concentration',
        formName: form.name,
    });
    writeTargetEffectsBucket(cleaned, campaignName, true);

    if (!isFormChange) {
        await stampShapechangeConcentration({ cs, casterName, spell, playerStats, campaignName });
    }

    if (!isFormChange) {
        // OWNER DURATION LAW (2026-11-29, AGENTS.md Duration policy +
        // expirationQueue.js :7-22 — supersedes the 2026-10/16 T3
        // "≥1 minute ⇒ combat-scoped Infinity sentinel" program and the even
        // older §37 hours×600 laundering; lane D ladder flip): the disk
        // authors a real duration —
        // 5e spells.json Shapechange "Up to 1 hour" (concentration: true),
        // 2024 spells.json "Concentration, up to 1 hour" — so the backstop
        // clock is FINITE at 1 round = 6 seconds: 1 hour → 600 rounds, and it
        // ALSO carries the sweep marker DERIVED off the same count via the
        // canonical sweepClassForRounds: 600 rounds = 1 hour ⇒ 'rest' (a short
        // rest or long rest drains it earlier — a new initiative roll NEVER
        // does — whichever seam
        // hits first wins). The count matures at round seams via
        // processExpirationList, running the shapechange clear effect
        // (clearExpirationEffects.js → revertShapechange). The clock is ONLY
        // the backstop — the concentration break machinery
        // (stampShapechangeConcentration above) is the real ender and stays
        // untouched (MA-1215).
        const expirations = getRuntimeValue(casterName, 'pendingExpirations', campaignName);
        const expList = Array.isArray(expirations) ? expirations : [];
        const filteredExp = expList.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === SHAPECHANGE_EFFECT)));
        filteredExp.push({
            target: targetName,
            effects: [{ type: SHAPECHANGE_EFFECT }],
            appliedRound: getCurrentCombatRound(campaignName),
            expiryRounds: 600,
            expireOnCreatureName: null,
            until: sweepClassForRounds(600),
        });
        setRuntimeValue(casterName, 'pendingExpirations', filteredExp, campaignName);
    }

    if (isFormChange) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: targetName,
            abilityName: 'Shapechange',
            description: `${targetName} shape-shifts into ${form.name} (CR ${form.challenge_rating}) using Shapechange. No spell slot expended.`,
        }).catch((e) => { console.error("[shapechangeService:log-error]", e); });
    } else {
        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-shapechange',
            targetName,
            saveDc: 0,
            saveType: 'WIS',
            success: false,
            description: `${targetName} uses Shapechange to transform into ${form.name} (CR ${form.challenge_rating}) cast by ${casterName}.`,
        }).catch((e) => { console.error("[shapechangeService:log-error]", e); });
    }

    return { ok: true };
}

function isShapechangeEffectOn(te, targetName) {
    const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
    return teTarget === targetName && te.effect === SHAPECHANGE_EFFECT;
}

function findShapechangeEffect(targetEffects, targetName) {
    return targetEffects.find(te => isShapechangeEffectOn(te, targetName)) || null;
}

function revertShapechangeTempHp(targetName, campaignName) {
    const shapechangeTempHp = Number(getRuntimeValue(targetName, 'shapechangeTempHp', campaignName) || 0);
    const playerCurrentHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    if (shapechangeTempHp > 0) {
        const storedTempHp = Number(getRuntimeValue(targetName, 'tempHp', campaignName) || 0);
        const remaining = Math.max(0, storedTempHp - shapechangeTempHp);
        setRuntimeValue(targetName, 'tempHp', remaining, campaignName);
        setRuntimeValue(targetName, 'shapechangeTempHp', 0, campaignName);
    } else if (typeof playerCurrentHp === 'number') {
        setRuntimeValue(targetName, 'tempHp', playerCurrentHp, campaignName);
        setRuntimeValue(targetName, 'shapechangeTempHp', 0, campaignName);
    }
}

function revertShapechangeCreature(cs, targetName) {
    if (!cs?.creatures) return { changed: false, caster: null };
    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature?.shapechangeSource) return { changed: false, caster: null };

    const caster = creature.shapechangeSource;
    const original = creature.shapechangeOriginal || {};
    creature.maxHp = original.maxHp;
    creature.ac = original.ac;
    if (original.speed !== undefined) creature.speed = original.speed;
    delete creature.shapechangeSource;
    delete creature.shapechangeOriginal;
    delete creature.shapechangeForm;
    delete creature.formName;
    // SP-103 / SP-086 twin: badge-revert must also clear the concentration stamp it ends.
    if (creature.concentration?.spell === 'Shapechange') delete creature.concentration;
    return { changed: true, caster };
}

export function revertShapechange(targetName, campaignName) {
    const cs = getCombatSummary(campaignName);
    const { changed, caster } = revertShapechangeCreature(cs, targetName);
    let shapechangeCaster = caster;

    if (changed && cs) {
        storage.set('combatSummary', cs, campaignName);
        setCombatSummaryCache(cs, campaignName);
    }

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const kept = targetEffects.filter(te => !isShapechangeEffectOn(te, targetName));
    if (kept.length !== targetEffects.length) {
        writeTargetEffectsBucket(kept, campaignName, true);
        if (!shapechangeCaster) {
            shapechangeCaster = findShapechangeEffect(targetEffects, targetName)?.source || null;
        }
    }

    revertShapechangeTempHp(targetName, campaignName);

    if (shapechangeCaster) {
        const expirations = getRuntimeValue(shapechangeCaster, 'pendingExpirations', campaignName);
        if (Array.isArray(expirations)) {
            const filteredExp = expirations.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === SHAPECHANGE_EFFECT)));
            if (filteredExp.length !== expirations.length) {
                setRuntimeValue(shapechangeCaster, 'pendingExpirations', filteredExp, campaignName);
            }
        }
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: 'Shapechange',
        description: `${targetName} reverts to their normal form.`,
    }).catch((e) => { console.error("[shapechangeService:log-error]", e); });

    return changed;
}
