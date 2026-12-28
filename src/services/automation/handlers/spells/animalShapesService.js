import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { is2024 } from '../../../rules/rules-helpers.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const ANIMAL_SHAPES_EFFECT = 'animal_shapes';
const ANIMAL_SHAPES_SPELL_NAME = 'Animal Shapes';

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

// DUAL-RULESET CONCENTRATION (owner ruling 2026-11-29, ledger Q10→OPTION A,
// superseding the L4-2 "no machinery armed" note): the textbook rows diverge
// BY design — 5e spells.json Animal Shapes is "Concentration, up to 24 hours"
// (concentration: true) while 2024 Essentials dropped it ("Duration:
// 24 hours", concentration: false) — both anchored BY-name in
// animalShapesSpellData.test.js:71-83. Concentration arms ONLY for a
// 5e-ruleset caster, keyed off the casting character's own `rules` field
// (AGENTS.md dual-ruleset architecture) through the canonical reader
// is2024 (rules-helpers.js:13, explicit-wins, defaults '5e'). The 2024 face
// arms NOTHING — byte-identical to the fix#34 tree.
// Canonical helper + DC idiom reused from the closest shape twin
// (shapechangeService.js:45-54 stampShapechangeConcentration — SP-103
// caster-spell-save-DC-first, fallback 8 + proficiency; caster-not-in-combat
// skip); no second mechanism invented. Cooperation keeps it minimal: the cast
// lane's prepareSpellCast (spellPreparationService.js
// resolveConcentrationChange/applyConcentrationTracking) already BREAKS +
// purges any replaced concentration from the same per-ruleset
// spell.concentration flag, so this arm fires only into an EMPTY caster
// slot — never a silent clobber — and is idempotent-skip once armed (a
// multi-target cast arms once; a subsequent-turn re-form keeps the ORIGINAL
// cast's stamp, shapechange form-change doctrine). The 2024 face is equally
// data-driven there: its row's concentration:false makes the generic lane
// inert too. A 5e break reverts every target through the SHARED expiry-revert
// arm — breakConcentration nulls the slot (createConcentrationHandlers.js:106-
// 115), then cleanupConcentrationEffects' clearPendingExpirations
// (concentrationService.js:289-296) routes each armed animal_shapes entry to
// clearExpirationEffects.js:570 → revertAnimalShapes. (Module cycle
// concentrationService → expirations → clearExpirationEffects → this file is
// pre-existing — the truePolymorphService edge — and safe: hoisted functions,
// call-time only.)
function stampAnimalShapesConcentration({ cs, casterName, spell, playerStats }) {
    const casterCreature = cs.creatures.find(c => c.name === casterName);
    if (is2024(playerStats) || !casterCreature || casterCreature.concentration) return;
    // SP-103 canonical (shapechangeService twin): the concentration DC IS the
    // caster's spell-save DC (the cached builder value), never an invented
    // formula. Class A (gated item 2): the retired `|| 8 + (proficiency || 2)`
    // tail FABRICATED a DC on a corrupt row — loud refusal + skip the stamp.
    const concentrationDc = playerStats?.spellAbilities?.saveDc;
    if (!concentrationDc) {
        console.error('[animalShapes] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', casterName);
        return;
    }
    addConcentration(cs, casterName, spell?.name || ANIMAL_SHAPES_SPELL_NAME, concentrationDc);
}

export async function applyAnimalShapes({ targetBeastMap, casterName, spell, playerStats, campaignName }) {
    if (!targetBeastMap || typeof targetBeastMap !== 'object') {
        console.error('[animalShapesService] No targetBeastMap provided.');
        return { ok: false, reason: 'no_targets' };
    }

    const targetNames = Object.keys(targetBeastMap);
    // B3-3 honest-failure law (owner ruling, fixpass#830 follow-on): nothing
    // attempted must NEVER aggregate to {ok:true} — [].every(...) is
    // vacuously true. An empty map takes the SAME 'no_targets' refusal the
    // null guard above carries (the host's copy already exists: "No allies
    // were selected").
    if (targetNames.length === 0) {
        return { ok: false, reason: 'no_targets' };
    }

    const cs = await getCombatContext(campaignName) || { creatures: [] };
    const results = [];

    for (const targetName of targetNames) {
        const beast = targetBeastMap[targetName];
        const creature = cs.creatures.find(c => c.name === targetName);
        if (!creature || !beast) {
            console.error(`[animalShapesService] Target ${targetName} or beast not found.`);
            // B3-3: a skipped target lands in the ledger as an honest
            // per-target refusal (confirm's no_target twin below; no_beast for
            // a creature with no beast selected) — never a silent vanish. An
            // all-skipped cast therefore aggregates to {ok:false} and a
            // partial skip no longer hides behind {ok:true}; the host's
            // refuse copy (CharSheet.jsx:312-319) already surfaces both.
            results.push({ ok: false, reason: creature ? 'no_beast' : 'no_target' });
            continue;
        }

        const result = await confirmAnimalShapesTransform({
            targetName,
            beast,
            casterName,
            spell,
            playerStats,
            campaignName,
        });
        results.push(result);
    }

    const allOk = results.every(r => r.ok);
    return { ok: allOk, results };
}

export async function confirmAnimalShapesTransform({ targetName, beast, casterName, spell, playerStats, campaignName }) {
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

    // DUAL-RULESET CONCENTRATION (owner ruling 2026-11-29, ledger Q10→OPTION A,
    // superseding the L4-2 "no machinery armed" note): see
    // stampAnimalShapesConcentration above — 5e rows read "Concentration, up to
    // 24 hours", 2024 dropped it; the arm rides the SAME storage.set persist
    // below so the transform and its concentration land in one write.
    stampAnimalShapesConcentration({ cs, casterName, spell, playerStats });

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
    writeTargetEffectsBucket(cleaned, campaignName, true);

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
    // initiative roll). The retired Infinity sentinel is never emitted. On a
    // 5e caster the concentration break (armed above) is the real ender and
    // this clock is only the RAW 24-hour ceiling; on a 2024 caster (row
    // dropped concentration) the matured clock, the re-cast filter above, and
    // the anchor are the ONLY enders. The expireOnCreatureName anchor (target
    // death reverts the shape) rides alongside — anchor + clock + marker, never
    // a wall-clock timer.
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
    // All three restores guarded (owner ruling Q14 2026-12-19 — third twin of
    // the truePolymorphService revertObjectTruePolymorph idiom, the
    // polymorphService/shapechangeService twins): a missing/partial snapshot
    // must NEVER wipe current stats to undefined.
    if (original.maxHp !== undefined) creature.maxHp = original.maxHp;
    if (original.ac !== undefined) creature.ac = original.ac;
    if (original.speed !== undefined) creature.speed = original.speed;
    delete creature.animalShapesSource;
    delete creature.animalShapesBeast;
    delete creature.beastName;
    delete creature.polymorphOriginal;
    return { changed: true, caster };
}

// SP-103 twin (shapechangeService.js:213-214 "revert must also clear the
// concentration stamp it ends"): a 5e caster's Animal Shapes stamp dies with
// the spell — but ONE concentration covers ALL targets (RAW), so it clears
// only when this revert took the caster's LAST animal_shapes te. A
// break-driven revert finds the slot already null (breakConcentration runs
// before cleanupConcentrationEffects reaches the revert arm), so this write
// fires only on clock maturity or a manual GM revert. 2024 casters never hold
// the stamp — the guard is inert on that face, keeping its revert bytes
// unchanged.
function clearCasterConcentrationStamp(cs, animalShapesCaster, remainingEffects, campaignName) {
    if (!animalShapesCaster || !cs?.creatures) return;
    if (remainingEffects.some(te => te.effect === ANIMAL_SHAPES_EFFECT && te.source === animalShapesCaster)) return;
    const casterCreature = cs.creatures.find(c => c.name === animalShapesCaster);
    if (casterCreature?.concentration?.spell !== ANIMAL_SHAPES_SPELL_NAME) return;
    casterCreature.concentration = null;
    storage.set('combatSummary', cs, campaignName);
    setCombatSummaryCache(cs, campaignName);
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
        writeTargetEffectsBucket(filtered, campaignName, true);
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

    // Concentration-stamp lifecycle per the SP-103 twin above: only the
    // caster's LAST animal_shapes target reverting ends the 5e stamp.
    clearCasterConcentrationStamp(cs, animalShapesCaster, filtered, campaignName);

    clearCasterAnimalShapesExpiration(animalShapesCaster, targetName, campaignName);

    // Honest-copy law (ruling run2#2529 — the shapechangeService twin; owner
    // ruling Q14 2026-12-19): the reversion claim fires ONLY when the creature
    // actually reverted — a never-animal-shaped face (changed=false: clock
    // maturity after an earlier revert, a manual lane at an unmarked creature)
    // emits no claim.
    if (changed) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: targetName,
            abilityName: 'Animal Shapes',
            description: `${targetName} reverts to their normal form.`,
        }).catch((e) => { console.error("[animalShapesService:log-error]", e); });
    }

    return changed;
}
