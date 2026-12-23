import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget, computeDamageAfterSave } from '../../../rules/combat/applyDamage.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

/**
 * Prismatic Spray spell handler (2024 ruleset).
 * Mechanics:
 * - 60-foot Cone AoE
 * - DEX save (dc_success: none — all effects happen on fail)
 * - For each target, roll 1d8 to determine ray effect (8 = two rays, re-roll 8s):
 *   1=Red: 12d6 Fire damage (half on save)
 *   2=Orange: 12d6 Acid damage (half on save)
 *   3=Yellow: 12d6 Lightning damage (half on save)
 *   4=Green: 12d6 Poison damage (half on save)
 *   5=Blue: 12d6 Cold damage (half on save)
 *   6=Indigo: Restrained; recurring CON saves (3 successes=end, 3 failures=Petrified)
 *   7=Violet: Blinded; WIS save at start of caster's next turn (success=end, fail=banished)
 */

// #34(iii) disposition (fixpass #1046, SESSION 34 wave 2 — ORCHESTRATOR
// ADJUDICATION LEDGER): immunity on this lane is resolved PER-RAY AT
// APPLICATION — BOOK-backed, and it CANNOT be pre-gated. BOOK: each ray is an
// independent effect with its own save (the Prismatic Rays table), so a
// creature's immunity is decided per-ray where that ray is applied, never by a
// single spell-level "is this target immune to Prismatic Spray" pre-check (a
// target can be fire-immune yet fully vulnerable to the cold/indigo/violet
// rays). The damage rays (1-5) already implement this: queueRaySave reads the
// target's per-type immunities and skips ONLY the matching ray. BOTH-editions
// lane as of fixpass #1145 (B4 sub-option-damage schema): the 5e spells.json
// Prismatic Spray row joined this handler's automation shape (the 2024 twin's
// proven shape — {type:'prismatic_spray', damage:'10d6', saveType:'DEX',
// saveDc:'spell_save_dc'}; the row's typeless damage face retired to null,
// mirroring the 2024 twin), so BOTH editions' Prismatic Spray casts dispatch
// here with per-ray typed 10d6/12d6 rays — the auto.damage byte carries the
// edition's book formula. Do NOT add a spell-level immunity pre-gate in
// handle(); immunity belongs at the per-ray application seam. The
// Indigo/Violet status rays' condition-immunity consult
// — filed here by fixpass #1046 as a follow-on — was ADJUDICATED in fixpass
// #1049 (SESSION 34 wave 2): condition immunity is EDITION-WIDE (2024 PHB
// p.28), so the status rays consult isConditionImmune2024 at this SAME
// application seam (queueRaySave) with the #1037 auto-success face — see the
// gate inside queueRaySave.

const PRISMATIC_RAYS = {
    1: { name: 'Red', type: 'fire', damage: '12d6', saveType: 'DEX' },
    2: { name: 'Orange', type: 'acid', damage: '12d6', saveType: 'DEX' },
    3: { name: 'Yellow', type: 'lightning', damage: '12d6', saveType: 'DEX' },
    4: { name: 'Green', type: 'poison', damage: '12d6', saveType: 'DEX' },
    5: { name: 'Blue', type: 'cold', damage: '12d6', saveType: 'DEX' },
    6: { name: 'Indigo', type: 'restrained', saveType: 'DEX' },
    7: { name: 'Violet', type: 'banished', saveType: 'DEX' },
};

const DAMAGE_RAY_TYPES = new Set(['fire', 'acid', 'lightning', 'poison', 'cold']);

const STATUS_RAY_META = {
    restrained: { label: 'Indigo', outcome: 'Restrained', type: 'indigo' },
    banished: { label: 'Violet', outcome: 'Blinded', type: 'violet' },
};

// Immunity summary noun per ray: damage rays name the damage type, status rays
// name the IMPOSED CONDITION (Violet's ray.type is 'banished', but the
// condition the ray imposes at this seam is Blinded — banishment is the
// follow-on WIS-save outcome, not the ray's condition).
function rayImmunityNoun(ray) {
    const statusMeta = STATUS_RAY_META[ray.type];
    return statusMeta ? statusMeta.outcome : ray.type;
}

function rollD7() {
    return Math.floor(Math.random() * 7) + 1;
}

// Roll 1d8 — if 8, re-roll 2d7 for two separate rays
function pickRays() {
    const firstRoll = Math.floor(Math.random() * 8) + 1;
    if (firstRoll === 8) {
        const rayRolls = [rollD7(), rollD7()];
        return {
            rays: rayRolls.map(r => PRISMATIC_RAYS[r]),
            rollDescription: `rolled 8, then 2d7 (${rayRolls.join(',')})`,
        };
    }
    return {
        rays: [PRISMATIC_RAYS[firstRoll]],
        rollDescription: `rolled ${firstRoll}`,
    };
}

// Use selected targets from CreatureSelectionModal if provided, otherwise all creatures except caster
function selectSprayTargets(action, cs, casterName) {
    const selected = action.metaCtx?.selectedTargets;
    if (Array.isArray(selected) && selected.length > 0) return selected;
    return cs.creatures.filter(c => c.name !== casterName).map(c => c.name);
}

async function queueRaySave(ctx) {
    const { action, auto, campaignName, casterName, targetName, ray, rollDescription, immunityList, dc, savePromises, saveResults, roster } = ctx;
    // fixpass#1158 (S84a): the `|| '12d6'` fabrication tail is RETIRED — the
    // handle() ENTRY guard validates the row face before any write (the
    // production-dead census + the flipped pin are recorded in
    // prismaticSprayHandler.damage-regression.test.js).
    const damageFormula = auto.damage;

    if (DAMAGE_RAY_TYPES.has(ray.type)) {
        // Check elemental immunity for damage rays (1-5)
        if (immunityList.includes(ray.type)) return true;

        // DEX save for half damage
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'DEX',
            saveDc: dc,
            dcSuccess: 'half',
            damageFormula,
            damageType: ray.type,
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Prismatic Spray! ${targetName} hit by ${ray.name} ray (${rollDescription}) — DEX save (DC ${dc}) or take ${damageFormula} ${ray.type} damage.`,
            promptId,
        }).catch((e) => { console.error(`[prismaticSpray] Error:`, e); });

        savePromises.push(promise);
        saveResults.push({ targetName, ray, dc, type: 'damage', damageFormula });
        return false;
    }

    const statusMeta = STATUS_RAY_META[ray.type];
    if (statusMeta) {
        // #34(iii) follow-on #1 (fixpass #1049, SESSION 34 wave 2 —
        // ORCHESTRATOR ruling): condition immunity is EDITION-WIDE (2024 PHB
        // p.28) — a creature immune to a condition automatically succeeds on
        // effects imposing it, regardless of the resolution lane. The
        // Indigo/Violet status rays impose Restrained/Blinded through this DEX
        // save, so they consult per-ray condition immunity AT THIS application
        // seam — mirroring the damage rays' per-ray elemental immunity above —
        // with the #1037 auto-success face: an immune save_result row naming
        // the condition, zero condition writes, no save prompt, all-or-nothing
        // per #34(iv) (the whole ray is suppressed; the cast continues with the
        // remaining rays/targets). Oracle = isConditionImmune2024; the roster
        // is the THREADED one (handleGenericAutomation → executeHandler 5-arg),
        // NEVER the writer-less runtime 'characters' bucket (#1040's key
        // finding). The condition named is the ray's IMPOSED condition
        // (STATUS_RAY_META.outcome — Violet's is Blinded, not banished).
        if (await isConditionImmune2024({ name: targetName }, roster, statusMeta.outcome)) {
            addEntry(campaignName, {
                type: 'save_result',
                characterName: casterName,
                rollType: 'save-prismatic-spray',
                targetName,
                saveDc: dc,
                saveType: 'DEX',
                success: true,
                description: `${targetName} automatically succeeds on the save against the ${statusMeta.label} ray (immune to the ${statusMeta.outcome} condition).`,
            }).catch((e) => { console.error(`[prismaticSpray] Error:`, e); });
            return true;
        }

        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'DEX',
            saveDc: dc,
            dcSuccess: 'none',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Prismatic Spray! ${targetName} hit by ${statusMeta.label} ray (${rollDescription}) — DEX save (DC ${dc}) or become ${statusMeta.outcome}.`,
            promptId,
        }).catch((e) => { console.error(`[prismaticSpray] Error:`, e); });

        savePromises.push(promise);
        saveResults.push({ targetName, ray, dc, type: statusMeta.type });
    }
    return false;
}

async function applyRayDamage({ cs, campaignName, characters, casterName, targetName, ray, damageFormula, succeeded }) {
    const dmgResult = rollExpression(damageFormula);
    if (!dmgResult) return;
    const finalDamage = computeDamageAfterSave(dmgResult.total, succeeded, 'half');
    if (finalDamage > 0) {
        await applyDamageToTarget(cs, targetName, finalDamage, [ray.type], { campaignName, characters: characters, ignoreResistance: false, attackerName: casterName });
    }
}

function spraySaveDescription(targetName, ray, type, damageFormula, success) {
    if (type !== 'damage') return `${targetName} ${success ? 'succeeded' : 'failed'} DEX save against ${ray.name} ray.`;
    return `${targetName} ${success ? 'succeeded' : 'failed'} DEX save against ${ray.name} ray, taking ${success ? 'half' : 'full'} ${damageFormula} ${ray.type} damage.`;
}

async function resolveSpraySaveOutcome(ctx) {
    const { campaignName, casterName, cs, characters, dc, info, saveResult, results } = ctx;
    const { targetName, ray, type, damageFormula } = info;

    if (saveResult.success) {
        await addTargetResult(campaignName, {
            targetName,
            saveResult: 'success',
            roll: saveResult.roll ?? 0,
            total: saveResult.total ?? 0,
            conditions: [],
            appliedDamage: saveResult.appliedDamage || 0,
        });
        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-prismatic-spray',
            targetName,
            saveDc: dc,
            saveType: 'DEX',
            success: true,
            description: spraySaveDescription(targetName, ray, type, damageFormula, true),
        }).catch((e) => { console.error(`[prismaticSpray] Error:`, e); });

        // Apply half damage for damage rays
        if (type === 'damage' && cs) {
            await applyRayDamage({ cs, campaignName, characters, casterName, targetName, ray, damageFormula, succeeded: true });
        }

        results.push(`${targetName}: ${ray.name} ray (saved DEX save).`);
        return;
    }

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: saveResult.appliedDamage || 0,
    });
    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-prismatic-spray',
        targetName,
        saveDc: dc,
        saveType: 'DEX',
        success: false,
        description: spraySaveDescription(targetName, ray, type, damageFormula, false),
    }).catch((e) => { console.error(`[prismaticSpray] Error:`, e); });

    // Apply full damage for damage rays
    if (type === 'damage' && cs) {
        await applyRayDamage({ cs, campaignName, characters, casterName, targetName, ray, damageFormula, succeeded: false });
    }

    // Apply ray-specific effects on save failure
    if (type === 'indigo') {
        await applyIndigoEffect(targetName, dc, casterName, campaignName);
        results.push(`${targetName}: ${ray.name} ray (failed DEX save, Restrained).`);
    } else if (type === 'violet') {
        await applyVioletEffect(targetName, dc, casterName, campaignName);
        results.push(`${targetName}: ${ray.name} ray (failed DEX save, Blinded).`);
    } else {
        results.push(`${targetName}: ${ray.name} ray (failed DEX save, full damage).`);
    }
}

async function applyIndigoEffect(targetName, dc, casterName, campaignName) {
    // Apply Restrained condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'restrained');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'restrained'], campaignName);

    // Store condition metadata for recurring CON saves
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        restrained: {
            ...(existingMeta.restrained || {}),
            dc,
            ability: 'con',
        },
    }, campaignName);

    // Register prismatic_spray targetEffect for Indigo ray tracking
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'prismatic_spray_indigo' && te.source === casterName
    );
    const indigoEffect = {
        target: targetName,
        effect: 'prismatic_spray_indigo',
        source: casterName,
        dc,
    };
    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = indigoEffect;
    } else {
        allTargetEffects.push(indigoEffect);
    }
    writeTargetEffectsBucket(allTargetEffects, campaignName);

    // Set up recurring save tracking
    const saveTrackingKey = `_prismaticSprayIndigo_${targetName.replace(/\s+/g, '_')}`;
    setRuntimeValue('campaign', saveTrackingKey, {
        successes: 0,
        failures: 0,
        dc,
        casterName,
    }, campaignName);

    // LANE G1 (owner ruling D4 batch, 2026-11-29): the spell authors
    // 'Instantaneous' duration on disk — Indigo/Violet are NOT clocked
    // effects, they are RECURRING-SAVE effects. The former ghost
    // addExpiration here (no rounds/no until) was DEAD RESIDUE: an immortal
    // un-sweepable queue entry no seam drained. The tracking lane is the
    // contract and clears exactly what this producer writes —
    // saveResultHandlers.js:139-151/:192-196 (Indigo: 3 CON successes or 3
    // failures strip `restrained` + the prismatic_spray_indigo te + the
    // `_prismaticSprayIndigo_*` key; petrification replaces restrained on the
    // 3-fail leg) and :259-269/:293-299 (Violet: WIS save at the caster's
    // next turn strips `blinded` + the prismatic_spray_violet te + the
    // `_prismaticSprayViolet_*` key), plus the rest/initiative purge
    // clearAllExpirationEffects.js:157-196 (cleanPrismaticSprayTracking).
    // No clock ⇒ nothing left to delete: instantaneous means no clock.
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Restrained',
        reason: 'Prismatic Spray (Indigo ray)',
        note: `${targetName} is Restrained by Prismatic Spray. At end of each turn, make CON save (DC ${dc}). 3 successes = spell ends. 3 failures = Petrified.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[prismaticSpray] Error:`, e); });
}

async function applyVioletEffect(targetName, dc, casterName, campaignName) {
    // Apply Blinded condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'blinded');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'blinded'], campaignName);

    // Register prismatic_spray_violet targetEffect for WIS save tracking
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'prismatic_spray_violet' && te.source === casterName
    );
    const violetEffect = {
        target: targetName,
        effect: 'prismatic_spray_violet',
        source: casterName,
        dc,
    };
    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = violetEffect;
    } else {
        allTargetEffects.push(violetEffect);
    }
    writeTargetEffectsBucket(allTargetEffects, campaignName);

    // Track violet ray banishment timing
    const violetTrackingKey = `_prismaticSprayViolet_${targetName.replace(/\s+/g, '_')}`;
    setRuntimeValue('campaign', violetTrackingKey, {
        casterName,
        dc,
        blindedAt: Date.now(),
    }, campaignName);

    // LANE G1 (owner ruling D4 batch, 2026-11-29): Violet is likewise
    // 'Instantaneous' — the ghost addExpiration here (no rounds/no until)
    // was DEAD RESIDUE; see the Indigo leg above for the full byte-cited
    // tracking-lane proof (saveResultHandlers.js:259-269 success /
    // :293-299 fail-and-banish strip `blinded` + the violet te + the
    // `_prismaticSprayViolet_*` key; clearAllExpirationEffects.js:157-196
    // purges them at rest/initiative seams). No clock, no queue entry.
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Blinded',
        reason: 'Prismatic Spray (Violet ray)',
        note: `${targetName} is Blinded by Prismatic Spray. At start of ${casterName}'s next turn, make WIS save (DC ${dc}). Success = blinded ends. Failure = banished to another plane.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[prismaticSpray] Error:`, e); });
}

export function isPrismaticSprayBlocked(attackerName, targetName, _campaignName) {
    if (!attackerName || !targetName) return false;

    const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];

    const attackerHasEffect = allTargetEffects.some(
        te => te.target === attackerName && (te.effect === 'prismatic_spray_indigo' || te.effect === 'prismatic_spray_violet')
    );
    const targetHasEffect = allTargetEffects.some(
        te => te.target === targetName && (te.effect === 'prismatic_spray_indigo' || te.effect === 'prismatic_spray_violet')
    );

    if (!attackerHasEffect && !targetHasEffect) return false;
    if (attackerHasEffect && targetHasEffect) {
        const attackerSources = allTargetEffects
            .filter(te => te.target === attackerName && (te.effect === 'prismatic_spray_indigo' || te.effect === 'prismatic_spray_violet'))
            .map(te => te.source);
        const targetSources = allTargetEffects
            .filter(te => te.target === targetName && (te.effect === 'prismatic_spray_indigo' || te.effect === 'prismatic_spray_violet'))
            .map(te => te.source);
        // Blocked if they don't share the same caster
        return !attackerSources.some(s => targetSources.includes(s));
    }
    return true;
}

async function processSpraySaves({ campaignName, casterName, cs, characters, dc, savePromises, saveResults, results, creaturesThatSaved, creaturesThatFailed }) {
    let saveIndex = 0;
    for (const promise of savePromises) {
        const saveResult = await promise;
        const info = saveResults[saveIndex];
        if (saveResult.success) {
            creaturesThatSaved.add(info.targetName);
        } else {
            creaturesThatFailed.add(info.targetName);
        }
        await resolveSpraySaveOutcome({ campaignName, casterName, cs, characters, dc, info, saveResult, results });
        saveIndex++;
    }
}

function resolveTargetImmunityList(targetCreature) {
    const targetImmunities = targetCreature?.weaknessesAndResistivities?.immunities || [];
    return Array.isArray(targetImmunities) ? targetImmunities.map(i => String(i).toLowerCase()) : [];
}

// The 5th arg `roster` is the THREADED characters roster (App computedCharacters
// via handleGenericAutomation → executeHandler) — the ONLY roster the
// condition-immunity oracle may read (#1040's key finding: the runtime
// 'characters' bucket below has NO writer and feeds the damage-resistance lane
// only). The handler-local runtime read stays byte-identical for that lane.
export async function handle(action, playerStats, campaignName, _mapName, roster) {
    const auto = action.automation || {};

    // No-fallback law (charter Class A — fixpass#1158 S84a): the retired
    // queueRaySave `auto.damage || '12d6'` tail fabricated the 2024 book
    // formula for any row lacking automation.damage. 100%-sure-bar census:
    // production-dead since #1145 — BOTH disk rows author auto.damage (2024
    // '12d6' / 5e '10d6', the 5e row having joined this lane), the token
    // exists in no other data row, and the handler's sole importer is the
    // HANDLER_MAP dispatch. The tail is corrupt-only, so bare deletion was
    // rejected (undefined would flow into the save prompt + the log copy —
    // a silent corrupt face on a GAME-VALUE path): validate-first at handle()
    // ENTRY (the beguilingDefenses S49 placement canon — before the combat
    // read and every write; storeSpellLastAttack is the first write). A
    // corrupt row refuses loud + zero writes — nothing rolled, no save prompt,
    // no lastAttack stamp (the press-facing corrupt-row shape:
    // spellCastHandler:568 + the beguiling entry guard).
    if (!auto.damage) {
        console.error('[prismaticSpray] Refusing — automation row carries no damage formula (never fabricate):', auto);
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'damage_missing',
            why: 'the automation row carries no per-ray damage formula',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: the automation row carries no damage formula. Nothing rolled, nothing spent.`,
            },
        };
    }

    const dc = buildSaveDc(auto, playerStats);
    const casterName = playerStats.name;
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures in combat. Prismatic Spray has no effect.',
            },
        };
    }

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'DEX',
        saveDc: dc,
        attackScope: 'aoe',
    });

    const targetNames = selectSprayTargets(action, cs, casterName);

    if (targetNames.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures selected. Prismatic Spray has no effect.',
            },
        };
    }

    let immuneCount = 0;
    const results = [];
    const savePromises = [];
    const saveResults = [];
    const creaturesThatSaved = new Set();
    const creaturesThatFailed = new Set();

    for (const targetName of targetNames) {
        const targetCreature = cs.creatures.find(c => c.name === targetName);
        const immunityList = resolveTargetImmunityList(targetCreature);
        // B7-A #30 — dead metaCtx.heightenTarget byte removed (S268 family sweep):
        // the lane's producer (useSimpleSpellHandlers prismatic_spray spec →
        // handleGenericAutomation) stamps metaCtx { selectedTargets } — no heightenTarget;
        // the queueRaySave disadvantage threading died with the read.

        const { rays, rollDescription } = pickRays();

        for (const ray of rays) {
            const immune = await queueRaySave({ action, auto, campaignName, casterName, targetName, ray, rollDescription, immunityList, dc, savePromises, saveResults, roster });
            if (immune) {
                immuneCount++;
                const noun = rayImmunityNoun(ray);
                results.push(`${targetName} is immune to ${ray.name} ray (${noun.charAt(0).toUpperCase() + noun.slice(1)} immunity).`);
            }
        }
    }

    // Process all save results
    await processSpraySaves({ campaignName, casterName, cs, characters, dc, savePromises, saveResults, results, creaturesThatSaved, creaturesThatFailed });

    const affectedCreatures = creaturesThatFailed.size;
    const savedCreatures = creaturesThatSaved.size;
    const immuneNote = immuneCount > 0 ? `${immuneCount} ray(s) immune.` : '';
    const summary = affectedCreatures > 0
        ? `Prismatic Spray affects ${affectedCreatures} creature(s). ${results.join(' ')} ${savedCreatures} creature(s) saved. ${immuneNote}`
        : `No creatures affected by Prismatic Spray. ${savedCreatures} creature(s) saved. ${immuneNote}`;
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
