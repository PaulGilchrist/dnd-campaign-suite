import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { handle as runPolymorphHandler } from './polymorphHandler.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const POLYMORPH_EFFECT = 'polymorph';

export async function applyPolymorph(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellName = (spell.name || '').toLowerCase();
    if (spellName !== 'polymorph') return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[polymorphService] applyPolymorph: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for polymorph');
    }
    // Charter Class A (B5-13 no-fallback law — #1072 handler-side slot family):
    // the retired `|| 4` tail FABRICATED Polymorph's base slot onto a corrupt
    // cast row (no paid slot, no disk level) and forwarded it as the handler's
    // spellSlotLevel. Validate-first (== null — a legal level 0 flows through),
    // loud refusal naming the defect + the corrupt row, zero dispatch.
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[polymorphService] applyPolymorph: slot level is missing (metaCtx.slotLevel and spell.level) — corrupt spell row:', spell);
        throw new Error('slot level is required for polymorph');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'polymorph',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx,
    };

    try {
        const result = await runPolymorphHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[polymorphService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}

function numOr(value, fallback) {
    return typeof value === 'number' ? value : fallback;
}

async function addPolymorphConcentration(cs, casterName, playerStats, spellName, campaignName) {
    const casterCreature = cs.creatures.find(c => c.name === casterName);
    if (!casterCreature) return;
    // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration DC
    // IS the caster's spell-save DC (the cached builder value — 8 + PB +
    // spellcasting-ability mod), never the app-invented 8+PB+CON formula that
    // drops the spellcasting-ability modifier. Class A (gated item 2): the
    // retired `|| 2` proficiency tail FABRICATED a DC on a corrupt row — loud
    // refusal + skip the stamp.
    const concentrationDc = playerStats.spellAbilities?.saveDc;
    if (!concentrationDc) {
        console.error('[polymorph] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', casterName);
        return;
    }
    addConcentration(cs, casterName, spellName, concentrationDc);
    await storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);
}

export async function confirmPolymorphTransform({ targetName, beast, casterName, spell, playerStats, campaignName }) {
    const cs = await getCombatContext(campaignName) || { creatures: [] };
    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature) {
        console.error(`[polymorphService] Target ${targetName} not found in combat.`);
        return { ok: false, reason: 'no_target' };
    }

    const spellName = spell?.name || 'Polymorph';
    const beastHp = numOr(beast.hit_points, 0);
    const beastAc = numOr(beast.armor_class, 10);

    // Recast snapshot guard (canonical idiom: animalShapesService.js
    // confirmAnimalShapesTransform isFirstTransform) — the snapshot is written
    // ONLY on the first transform. A recast onto an already-polymorphed
    // creature updates the current form values below but PRESERVES the first
    // snapshot, so revert restores the creature's TRUE original, never the
    // intermediate beast form. The tempHp/polymorphTempHp re-anchor below
    // stays unconditional — the documented recast replacement semantics.
    const isFirstTransform = !creature.polymorphOriginal;
    if (isFirstTransform) {
        creature.polymorphOriginal = {
            maxHp: creature.maxHp ?? beastHp,
            ac: creature.ac ?? beastAc,
            speed: creature.speed,
        };
    }
    creature.polymorphSource = casterName;
    creature.polymorphBeast = {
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

    setRuntimeValue(targetName, 'tempHp', beastHp, campaignName);
    setRuntimeValue(targetName, 'polymorphTempHp', beastHp, campaignName);

    await storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const cleaned = targetEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === POLYMORPH_EFFECT);
    });
    cleaned.push({
        target: targetName,
        source: casterName,
        effect: POLYMORPH_EFFECT,
        duration: 'concentration',
        beastName: beast.name,
    });
    writeTargetEffectsBucket(cleaned, campaignName, true);

    await addPolymorphConcentration(cs, casterName, playerStats, spellName, campaignName);

    const expirations = getRuntimeValue(casterName, 'pendingExpirations', campaignName);
    const expList = Array.isArray(expirations) ? expirations : [];
    const filteredExp = expList.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === POLYMORPH_EFFECT)));
    // OWNER DURATION LAW (2026-11-29, expirationQueue.js :7-22; lane D ladder
    // flip): the disk
    // authors a real duration — 5e spells.json Polymorph "Up to 1 hour"
    // (concentration: true), 2024 spells.json "Concentration, up to 1 hour" —
    // so the backstop clock is FINITE at 1 round = 6 seconds: 1 hour → 600
    // rounds, with the sweep marker DERIVED off the same count via the
    // canonical sweepClassForRounds: 600 rounds = 1 hour ⇒ 'rest' (a short
    // rest or long rest drains it earlier; a new initiative roll NEVER does;
    // whichever seam hits first wins). The retired Infinity sentinel is never
    // emitted. The clock is
    // ONLY the backstop — the concentration break machinery in
    // concentrationService (armed via addPolymorphConcentration above) is the
    // real ender and stays untouched (MA-1215).
    filteredExp.push({
        target: targetName,
        effects: [{ type: POLYMORPH_EFFECT }],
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
        description: `${targetName} is transformed into ${beast.name} (CR ${beast.challenge_rating}) by ${casterName}'s ${spellName}.`,
    }).catch((e) => { console.error("[polymorphService:log-error]", e); });

    return { ok: true };
}

function isPolymorphEffectOn(te, targetName) {
    const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
    return teTarget === targetName && te.effect === POLYMORPH_EFFECT;
}

function findPolymorphEffect(targetEffects, targetName) {
    return targetEffects.find(te => isPolymorphEffectOn(te, targetName)) || null;
}

function revertPolymorphTempHp(targetName, campaignName) {
    const polymorphTempHp = Number(getRuntimeValue(targetName, 'polymorphTempHp', campaignName) || 0);
    const playerCurrentHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    if (polymorphTempHp > 0) {
        const storedTempHp = Number(getRuntimeValue(targetName, 'tempHp', campaignName) || 0);
        const remaining = Math.max(0, storedTempHp - polymorphTempHp);
        setRuntimeValue(targetName, 'tempHp', remaining, campaignName);
        setRuntimeValue(targetName, 'polymorphTempHp', 0, campaignName);
    } else if (typeof playerCurrentHp === 'number') {
        setRuntimeValue(targetName, 'tempHp', playerCurrentHp, campaignName);
        setRuntimeValue(targetName, 'polymorphTempHp', 0, campaignName);
    }
}

function revertPolymorphCreature(cs, targetName) {
    if (!cs?.creatures) return { changed: false, caster: null };
    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature?.polymorphSource) return { changed: false, caster: null };

    const caster = creature.polymorphSource;
    const original = creature.polymorphOriginal || {};
    // All three restores guarded (ruling run2#2528/#2529 twin, truePolymorphService
    // idiom): a missing/partial snapshot must NEVER wipe current stats to undefined.
    if (original.maxHp !== undefined) creature.maxHp = original.maxHp;
    if (original.ac !== undefined) creature.ac = original.ac;
    if (original.speed !== undefined) creature.speed = original.speed;
    delete creature.polymorphSource;
    delete creature.polymorphOriginal;
    delete creature.polymorphBeast;
    delete creature.beastName;
    return { changed: true, caster };
}

export function revertPolymorph(targetName, campaignName) {
    const cs = getCombatSummary(campaignName);
    const { changed, caster } = revertPolymorphCreature(cs, targetName);
    let polymorphCaster = caster;

    if (changed && cs) {
        storage.set('combatSummary', cs, campaignName);
        setCombatSummaryCache(cs, campaignName);
    }

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const kept = targetEffects.filter(te => !isPolymorphEffectOn(te, targetName));
    if (kept.length !== targetEffects.length) {
        writeTargetEffectsBucket(kept, campaignName, true);
        if (!polymorphCaster) {
            polymorphCaster = findPolymorphEffect(targetEffects, targetName)?.source || null;
        }
    }

    revertPolymorphTempHp(targetName, campaignName);

    if (polymorphCaster) {
        const expirations = getRuntimeValue(polymorphCaster, 'pendingExpirations', campaignName);
        if (Array.isArray(expirations)) {
            const filteredExp = expirations.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === POLYMORPH_EFFECT)));
            if (filteredExp.length !== expirations.length) {
                setRuntimeValue(polymorphCaster, 'pendingExpirations', filteredExp, campaignName);
            }
        }
    }

    // Honest-copy law (ruling run2#2529 — the shapechangeService twin; owner
    // ruling Q14 2026-12-19): the reversion claim fires ONLY when the creature
    // actually reverted — a never-polymorphed face (changed=false: clock
    // maturity after an earlier revert, a manual lane at an unmarked creature)
    // emits no claim.
    if (changed) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: targetName,
            abilityName: 'Polymorph',
            description: `${targetName} reverts to their normal form.`,
        }).catch((e) => { console.error("[polymorphService:log-error]", e); });
    }

    return changed;
}
