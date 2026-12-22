import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rollExpression, canRollExpression } from '../../../dice/diceRoller.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const USES_KEY = 'searingVengeanceUses';

function getRealMaxHp(creature, campaignName) {
    if (creature.type === 'player') {
        // combatSummary player entries are 1/1 placeholders — runtime hitPoints is real max HP
        return getRuntimeValue(creature.name, 'hitPoints', campaignName) ?? creature.maxHp ?? 0;
    }
    return creature.maxHp || 0;
}

function getRealCurrentHp(creature, campaignName) {
    if (creature.type === 'player') {
        // runtime currentHitPoints is HP truth; combatSummary player entries are 1/1 placeholders
        return getRuntimeValue(creature.name, 'currentHitPoints', campaignName) ?? creature.currentHp ?? 0;
    }
    return creature.currentHp ?? 0;
}

async function findCreaturesAtZero(cs, playerName, campaignName, allyRangeFt) {
    const zeroCreatures = [];
    for (const creature of cs.creatures) {
        if (Number(getRuntimeValue(creature.name, 'isDead', campaignName) || 0) > 0) continue;
        if (getRealCurrentHp(creature, campaignName) > 0) continue;
        if (await isWithinRange(playerName, creature.name, allyRangeFt)) {
            zeroCreatures.push(creature);
        }
    }
    return zeroCreatures;
}

async function findBurstTargets(cs, targetName, playerName, rangeFt) {
    const creatureTargets = [];
    for (const creature of cs.creatures) {
        if (creature.name === targetName || creature.name === playerName) continue;
        if (await isWithinRange(targetName, creature.name, rangeFt)) {
            creatureTargets.push({
                name: creature.name,
                type: creature.type,
                currentHp: creature.currentHp,
                maxHp: creature.maxHp,
            });
        }
    }
    return creatureTargets;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // 1. Check resource usage
    const storedUses = getRuntimeValue(playerName, USES_KEY, campaignName);
    // No-fallback law (charter Class A — fixpass#1107 residual tail family,
    // face 3b): the retired `auto.usesMax || 1` tail laundered a
    // missing/zero/non-numeric cap into a fabricated single use (see
    // resolveRowUsesCap). The disk row sources usesMax 1, so the
    // bucket-absent face's only honest source is a positive finite cap.
    const currentUses = storedUses != null ? Number(storedUses) : resolveRowUsesCap(auto);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric uses bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the
    // confirm lane's `currentUses - 1` spend would write NaN into the runtime
    // store. Refuse loudly naming the defect, ZERO writes, no refusal-log row
    // (a corrupt store is NOT a W13=A exhaustion row). Finite faces untouched —
    // finiteness, not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error('[searingVengeance] Refusing uses spend — stored uses bucket is not a finite number:', playerName, USES_KEY, storedUses);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no uses remaining. Must finish a Long Rest to regain.`,
                automation: auto,
            },
        };
    }
    // Corrupt-cap guard (the bucket-absent face): currentUses is null only
    // when the bucket is absent AND the row's cap is corrupt — a present
    // bucket coerces to a number or NaN, and NaN already refused above. A
    // corrupt ROW is a refusal row (the landed data-hole sibling idiom),
    // unlike a corrupt STORE. Loud console.error + refusal row + popup, zero
    // writes, BEFORE any combat read.
    if (currentUses == null) {
        console.error('[searingVengeance] Refusing — automation row carries no usable uses cap (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'uses_cap_invalid', why: "the automation row's uses cap could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: the automation row's uses cap could not be resolved. Nothing spent.`,
                automation: auto,
            },
        };
    }
    if (currentUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only; log the '<feature>_refused' row before the popup.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (must finish a Long Rest to regain).' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no uses remaining. Must finish a Long Rest to regain.`,
                automation: auto,
            },
        };
    }

    // 2. Validate the row's authored ranges BEFORE any combat read —
    // no-fallback law (charter Class A — fixpass#1107 residual tail family,
    // face 3a; see resolveAutomationRangeFeet): the retired caller ternaries
    // (`auto.allyRange ? rangeToFeet(...) : 60` / `auto.range ? ... : 30`)
    // and rangeToFeet's fabrication tails only ever fired on a corrupt row
    // (the disk row sources allyRange "60_ft" and range "30_ft"). Unparseable
    // → loud refusal + refusal row + popup, zero writes.
    const allyRangeFt = resolveAutomationRangeFeet(auto.allyRange);
    if (allyRangeFt == null) {
        console.error('[searingVengeance] Refusing — automation row carries no parseable allyRange (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'ally_range_unparseable', why: "the automation row's ally range could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: the automation row's ally range could not be resolved. Nothing spent.`,
                automation: auto,
            },
        };
    }
    const rangeFt = resolveAutomationRangeFeet(auto.range);
    if (rangeFt == null) {
        console.error('[searingVengeance] Refusing — automation row carries no parseable range (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'range_unparseable', why: "the automation row's burst range could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: the automation row's burst range could not be resolved. Nothing spent.`,
                automation: auto,
            },
        };
    }

    // 3. Get combat context
    const cs = await getCombatContext(campaignName);
    if (!cs) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No combat active.',
                automation: auto,
            },
        };
    }

    // 4. Find creatures at 0 HP within ally range — RAW: "you or ally within 60 feet", self included
    const creaturesAtZero = await findCreaturesAtZero(cs, playerName, campaignName, allyRangeFt);

    if (creaturesAtZero.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No creatures within ${allyRangeFt} feet are at 0 HP.`,
                automation: auto,
            },
        };
    }

    // 5. Heal target: first creature at 0 HP, half its real max HP (regular HP, applied on confirm)
    const target = creaturesAtZero[0];
    const targetMaxHp = getRealMaxHp(target, campaignName);
    if (targetMaxHp <= 0) {
        console.error('[searingVengeance] Cannot resolve real max HP for', target.name);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Cannot determine ${target.name}'s maximum Hit Points — Searing Vengeance not used.`,
                automation: auto,
            },
        };
    }
    const healAmount = Math.floor(targetMaxHp / 2);

    // 6. Burst targets within 30 feet, centered on the healed creature ("Creature regains HP... Each creature within 30 feet")
    const creatureTargets = await findBurstTargets(cs, target.name, playerName, rangeFt);

    return {
        type: 'modal',
        modalName: 'searingVengeance',
        payload: {
            name: action.name,
            creatureTargets: creatureTargets,
            targetName: target.name,
            targetMaxHp: targetMaxHp,
            healAmount: healAmount,
            automation: auto,
        },
    };
}

// No-fallback law (charter Class A — fixpass#1107 residual tail family,
// face 3a): the validated feet for a row-authored range field (null =
// missing/unparseable — the caller refuses loudly, never fabricates). The
// retired rangeToFeet fabrication tails (`!rangeStr` → 30 — a DEAD branch,
// both callers guarded truthiness — and the no-match → 30) laundered a
// corrupt row field into fabricated feet; the caller ternaries' absent-field
// tails (`: 60` / `: 30`) did the same. The disk row (2024/classes.json —
// the ONLY row that authors this feature) sources allyRange "60_ft" and
// range "30_ft", so every tail only ever fired on a corrupt row — and a
// corrupt allyRange laundered to 30, NOT 60: an inconsistent fabrication.
function resolveAutomationRangeFeet(rangeStr) {
    if (typeof rangeStr !== 'string') return null;
    const match = rangeStr.match(/^(\d+)[_ ]?ft$/i);
    return match ? parseInt(match[1], 10) : null;
}

// No-fallback law (charter Class A — the #1074 spell-face sibling, the
// confirm-lane face; guardianOfFaithHandler resolveGuardianBuffFaces twin):
// the validated damage type for the burst (null = corrupt/missing — the
// caller refuses loudly, never fabricates; out-of-line to keep
// confirmSearingVengeance inside the eslint complexity budget — the §45 hoist
// precedent this file's own describeBurstBlinded follows). The disk row
// (2024/classes.json — the ONLY ruleset that authors this feature) sources
// damageType "Radiant", so a row without one is corrupt — the retired
// `|| 'Radiant'` tail laundered a fabricated type into the engine
// application, the roll row's damageType byte, and every copy word.
function resolveAutomationDamageType(automation) {
    const damageType = automation?.damageType;
    return typeof damageType === 'string' && damageType.trim() !== '' ? damageType : null;
}

// No-fallback law (charter Class A — fixpass#1107 residual tail family,
// face 3b): the validated uses cap for the bucket-absent face (null =
// corrupt/missing — the caller refuses loudly, never fabricates). The
// retired `usesMax || 1` tails (handle + confirm) laundered a
// missing/zero/non-numeric cap into a fabricated single use: a `usesMax: 0`
// row even GRANTED a use from zero, and a truthy non-numeric cap ('abc')
// rode the ternary into confirm's spend as NaN (the confirm NaN gate checks
// the STORED bucket only). The disk row sources usesMax 1 ("Once per Long
// Rest" — uses 1, recharge long_rest), so the bucket-absent face's only
// honest source is a positive finite cap; anything else is a corrupt row.
// Strict typeof (unlike the STORED-bucket gate's finiteness-not-typeof
// discipline): no pinned coercion face exists for the ROW cap — the disk row
// authors a number.
function resolveRowUsesCap(automation) {
    const usesMax = automation?.usesMax;
    return typeof usesMax === 'number' && Number.isFinite(usesMax) && usesMax >= 1 ? usesMax : null;
}

// No-fallback law (charter Class A — fixpass#1107 residual tail family,
// faces 1+2+2b+3b as ONE guard): the confirm lane's row-data validation —
// { ok: true, damageExpr, diceBase, usesCap } on a healthy row, or the first
// corrupt face's { ok: false, reason, why } for the caller's refusal. The
// retired tails: `automation.damageExpression || '2d8 + CHA modifier'` (face
// 1), the `diceBase ... || '2d8'` strip tail (face 2 — the disk row's
// "2d8 + CHA modifier" decomposes to dice base "2d8", so the tail only ever
// fired on a row whose expression yields no dice, e.g. "CHA modifier"
// alone), and `automation.usesMax || 1` (face 3b, via resolveRowUsesCap).
// The disk row sources all three, so every tail only ever fired on a corrupt
// row — laundering fabricated dice into the roll and every damage claim.
// Out-of-line as ONE resolver for the family: confirmSearingVengeance is at
// the eslint complexity budget (the §45 hoist precedent this file's own
// resolveAutomationDamageType follows).
// Face 2b (fixpass#1111 face [e]): the engine's OWN rollability predicate —
// a non-empty dice base that cannot roll ("banana+5" passed the retired
// non-empty check) now refuses HERE with a clear reason, before any combat
// read or spend, instead of riding into rollExpression's null + the retired
// `|| 0` fabrication tail. canRollExpression rejects junk (anchored
// parseExpression) and accepts the disk row's "2d8".
function resolveConfirmRowFaces(automation) {
    const damageExpression = automation?.damageExpression;
    if (typeof damageExpression !== 'string' || damageExpression.trim() === '') {
        return { ok: false, reason: 'damage_expression_missing', why: "the automation row's damage expression could not be resolved" };
    }
    const diceBase = damageExpression.replace(/\s*\+?\s*CHA modifier\b/i, '').trim();
    if (diceBase === '') {
        return { ok: false, reason: 'dice_base_unresolvable', why: "the automation row's damage expression carries no dice base" };
    }
    if (!canRollExpression(diceBase)) {
        return { ok: false, reason: 'dice_base_unrollable', why: "the automation row's damage expression carries no rollable dice" };
    }
    const usesCap = resolveRowUsesCap(automation);
    if (usesCap == null) {
        return { ok: false, reason: 'uses_cap_invalid', why: "the automation row's uses cap could not be resolved" };
    }
    return { ok: true, damageExpr: damageExpression, diceBase, usesCap };
}

// No-fallback law (charter Class A — fixpass#1111 faces [e]+[f], ONE resolver
// for the spend-readiness family — the §45 hoist precedent this file's own
// resolveConfirmRowFaces follows; confirmSearingVengeance is at the eslint
// complexity budget). Faces:
// [f] the confirm lane's MISSING `<= 0` spend gate — a stored bucket of 0
//     (genuine exhaustion landing between modal-open and confirm: the shared
//     runtime store is multi-writer) spent to -1. The handle-lane exhaustion
//     gate's twin: W13 row + popup, ZERO writes, nothing rolled — no
//     console.error (a legitimate rules refusal is NOT a data hole; the
//     handle gate's byte shape).
// [e] the burst roll rides HERE (pure — row expression + CHA modifier) and a
//     NULL roll result refuses with NOTHING SPENT: the retired
//     `damageResult?.total || 0` tail fabricated a 0-damage roll + "dealt 0
//     Radiant damage" claims whenever rollExpression returned null for an
//     unrollable expression. The canRollExpression dice-base gate in
//     resolveConfirmRowFaces refuses junk BEFORE the combat read; this guard
//     is the residual face (a dice base that canRoll-passes — e.g. an
//     all-junk plus-chain — whose CHA-composed expression still rolls null).
function resolveBurstSpendReadiness(currentUses, rowFaces, playerStats, { campaignName, name, playerName, automation }) {
    if (currentUses <= 0) {
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (must finish a Long Rest to regain).' });
        return {
            refusal: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name,
                    description: `${name} has no uses remaining. Must finish a Long Rest to regain.`,
                    automation,
                },
            },
        };
    }
    const roll = rollSearingDamage(rowFaces, playerStats);
    if (!roll.damageResult) {
        console.error("[searingVengeance] Refusing confirm — the automation row's damage expression could not be rolled (never fabricate):", automation);
        logFeatureRefusal(campaignName, {
            featureName: name,
            characterName: playerName,
            reason: 'damage_roll_unrollable',
            why: "the automation row's damage expression could not be rolled",
        });
        return {
            refusal: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name,
                    description: `${name} refused: the automation row's damage expression could not be rolled. Nothing spent.`,
                    automation,
                },
            },
        };
    }
    return { roll };
}

// The confirm-time heal faces, out-of-line for the eslint complexity budget
// (the §45 hoist precedent this file's own resolveConfirmRowFaces follows —
// confirmSearingVengeance is at the budget): the payload's authored
// healAmount/targetMaxHp ride verbatim; the honest re-derivation (runtime
// max-HP truth, floor(half)) fills an absent face. Behavior-identical hoist —
// the heal-lane quad file pins the math.
function resolveConfirmHealFaces(payload, cs, targetName, campaignName) {
    const targetMaxHp = payload.targetMaxHp ?? getRealMaxHp(cs.creatures.find(c => c.name === targetName) || {}, campaignName);
    const healAmount = payload.healAmount ?? Math.floor(targetMaxHp / 2);
    return { targetMaxHp, healAmount };
}

export async function confirmSearingVengeance({ automation, playerStats, campaignName, characters, payload }) {
    const playerName = playerStats.name;
    const targetName = payload.targetName;
    const name = payload.name;

    const selectedTargets = payload.selectedTargets;
    if (!selectedTargets || selectedTargets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name,
                description: `${name} used — no creatures selected for damage.`,
                automation,
            },
        };
    }

    // No-fallback law (charter Class A — the #1074 spell-face sibling): the
    // retired `automation.damageType || 'Radiant'` tail fabricated the burst's
    // damage type for a corrupt/missing automation row. Validate-first with
    // the guardianOfFaith data-hole sibling shape (press-facing refusal):
    // loud console.error + refusal row + popup, ZERO writes — no use spend,
    // no heal, no damage, no logs beyond the refusal row.
    const damageType = resolveAutomationDamageType(automation);
    if (!damageType) {
        console.error('[searingVengeance] Refusing confirm — automation row carries no damageType (never fabricate):', automation);
        logFeatureRefusal(campaignName, {
            featureName: name,
            characterName: playerName,
            reason: 'damage_type_missing',
            why: "the automation row's damage type could not be resolved",
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name,
                description: `${name} refused: the automation row's damage type could not be resolved. Nothing spent.`,
                automation,
            },
        };
    }

    // No-fallback law (charter Class A — fixpass#1107 residual tail family):
    // the retired `automation.damageExpression || '2d8 + CHA modifier'` tail,
    // the `diceBase ... || '2d8'` strip tail, and the `automation.usesMax || 1`
    // cap tail each fabricated a game value for a corrupt/missing row (the
    // disk row — 2024/classes.json, the ONLY row that authors this feature —
    // sources all three: "2d8 + CHA modifier" decomposing to dice base "2d8",
    // usesMax 1). ONE validate-first guard for the family (resolveConfirmRowFaces
    // — the §45 hoist precedent; confirmSearingVengeance is at the complexity
    // budget): the resolver names the first corrupt face; loud console.error +
    // refusal row + popup, ZERO writes — fires BEFORE the combat read and the
    // use spend, the landed damageType data-hole sibling idiom.
    const rowFaces = resolveConfirmRowFaces(automation);
    if (!rowFaces.ok) {
        console.error(`[searingVengeance] Refusing confirm — automation row data hole (${rowFaces.reason}, never fabricate):`, automation);
        logFeatureRefusal(campaignName, {
            featureName: name,
            characterName: playerName,
            reason: rowFaces.reason,
            why: rowFaces.why,
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name,
                description: `${name} refused: ${rowFaces.why}. Nothing spent.`,
                automation,
            },
        };
    }

    // Get combat context for heal + damage application
    const cs = await getCombatContext(campaignName);
    if (!cs) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name,
                description: 'No combat active.',
                automation,
            },
        };
    }

    // Consume the resource
    const storedUses = getRuntimeValue(playerName, USES_KEY, campaignName);
    // No-fallback law (charter Class A — fixpass#1107 residual tail family,
    // face 3b): the retired `automation.usesMax || 1` tail is gone — the
    // bucket-absent face rides the rowFaces-validated cap (positive finite,
    // pre-validated by the guard above), never a fabricated default.
    const currentUses = storedUses != null ? Number(storedUses) : rowFaces.usesCap;
    // Validate-first guard (fixpass#18 NaN-GATE family idiom): the confirm lane
    // re-reads the store and spends with NO gate of its own — a corrupt bucket
    // would write NaN-1 (NaN) straight into the runtime store. Same idiom as the
    // handle() gate: loud console.error, the same refusal popup, ZERO writes.
    // Finite faces untouched — finiteness, not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error('[searingVengeance] Refusing uses spend — stored uses bucket is not a finite number:', playerName, USES_KEY, storedUses);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name,
                description: `${name} has no uses remaining. Must finish a Long Rest to regain.`,
                automation,
            },
        };
    }

    // No-fallback law (charter Class A — fixpass#1111 faces [e]+[f], the
    // resolveBurstSpendReadiness family resolver): placement is load-bearing —
    // AFTER the NaN gate (a corrupt bucket refuses there first — nothing
    // rolled) and BEFORE the spend (an exhausted bucket or an unrollable roll
    // refuses with NOTHING SPENT — the W13=A law: every refusal site sits
    // before its resource spend).
    const burst = resolveBurstSpendReadiness(currentUses, rowFaces, playerStats, { campaignName, name, playerName, automation });
    if (burst.refusal) return burst.refusal;
    const { damageResult, damageAmount, rollDisplay } = burst.roll;

    await setRuntimeValue(playerName, USES_KEY, currentUses - 1, campaignName);

    // Heal the target half its real max HP (canonical heal path: resets death saves 0→positive)
    const { targetMaxHp, healAmount } = resolveConfirmHealFaces(payload, cs, targetName, campaignName);
    const healResult = applyHealingToTarget(cs, targetName, healAmount, campaignName);
    const actualHeal = healResult?.actualHeal ?? 0;

    // "ends Pending condition" — clear conditions on the healed creature
    await setRuntimeValue(targetName, 'activeConditions', [], campaignName);

    // Apply damage and blinded condition to each selected creature — the
    // per-target outcome (the #34(i) immunity verdict) rides back up for the
    // summary's per-target accurate Blinded clause. The validated damageType
    // rides too: the engine application, the roll row, and the roll row's
    // copy all state the ROW-SOURCED type, never a fabricated default.
    const burstOutcomes = [];
    for (const creatureName of selectedTargets) {
        burstOutcomes.push(await applySearingVengeanceToCreature(cs, {
            creatureName,
            damageAmount,
            damageResult,
            damageExpr: rowFaces.damageExpr,
            damageType,
            campaignName,
            characters,
            playerName,
            name,
        }));
    }

    // Log healing
    await logSearingHeal({ campaignName, playerName, targetName, healResult, actualHeal, targetMaxHp });

    // Log ability use with heal + burst amounts
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: name,
        description: `${name} used on ${targetName} — healed for ${actualHeal} HP. ${selectedTargets.length} creatures take ${damageAmount} ${damageType} damage${describeBurstBlinded(burstOutcomes)}`,
    }).catch((e) => { console.error("[searingVengeance] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            automationType: automation.type,
            description: `${playerName} unleashes Searing Vengeance! ${targetName} regains ${actualHeal} HP. ${selectedTargets.length} creatures take ${damageAmount} ${damageType} damage ${rollDisplay}${describeBurstBlinded(burstOutcomes)}`,
            automation,
        },
    };
}

// The summary's per-target accurate Blinded clause (Class D copy honesty — the
// same summary row class makes the same honest claim): the #34(i)
// condition-immunity gate makes mixed bursts a real face — an immune target
// takes the burst damage but is NOT Blinded, so the uniform "and are Blinded"
// tail would over-claim for it. The damage leg stays the shared roll amount
// (ONE roll for the whole burst; the lane's roll/hp_change rows claim the
// roll too, and per-target mitigation is disclosed by the engine's own
// resistance rows). Uniform face: the byte-identical historical tail;
// divergent faces name each target's outcome. Each tail carries its own
// leading connector (the templates join with no gap).
function describeBurstBlinded(burstOutcomes) {
    const blinded = burstOutcomes.filter(o => !o.immuneToBlinded).map(o => o.name);
    const immune = burstOutcomes.filter(o => o.immuneToBlinded).map(o => o.name);
    if (immune.length === 0) return ' and are Blinded until end of the current turn.';
    if (blinded.length === 0) return `; immune to Blinded: ${immune.join(', ')}.`;
    return `; Blinded until end of the current turn: ${blinded.join(', ')}. Immune to Blinded: ${immune.join(', ')}.`;
}

async function logSearingHeal({ campaignName, playerName, targetName, healResult, actualHeal, targetMaxHp }) {
    // fixpass#542 HP-KEY ALIAS trace — ALIVE, keep. `healResult.newHp` is the
    // canonical post-write truth but is NOT unconditionally stamped:
    // applyHealingToTarget returns null when the target row is gone from the
    // board (modal-open→confirm window) or hpModifier refuses a corrupt face.
    // On that face NO write happened, so the stored `currentHitPoints` bucket
    // is the best-effort audit value; setRuntimeValue commits memory
    // synchronously, so whenever healResult exists the bucket re-read equals
    // newHp — the two legs never disagree. `?? 0` terminal mirrors the
    // actualHeal `?? 0` tolerance at the caller.
    await addEntry(campaignName, {
        type: 'hp_change',
        characterName: playerName,
        targetName: targetName,
        delta: actualHeal,
        currentHp: healResult?.newHp ?? getRuntimeValue(targetName, 'currentHitPoints', campaignName) ?? 0,
        maxHp: healResult?.maxHp ?? targetMaxHp,
        isHealing: true,
    }).catch((e) => { console.error("[searingVengeance] Error:", e); });
}

// The burst roll: diceBase + CHA modifier. BOTH inputs are
// resolveConfirmRowFaces-validated BEFORE the spend (the retired
// `damageExpression || '2d8 + CHA modifier'` and `diceBase ... || '2d8'`
// fabrication tails are gone — fixpass#1107 faces 1+2; the canRollExpression
// dice-base gate — fixpass#1111 face [e] — refuses junk dice there too);
// damageExpr rides unchanged as the roll row's formula byte.
// No-fallback law (charter Class A — fixpass#1111 face [e]): the retired
// `damageResult?.total || 0` tail fabricated a 0-damage roll whenever
// rollExpression returned NULL for an unrollable expression. The null face
// rides back to the caller (resolveBurstSpendReadiness refuses loudly with
// NOTHING SPENT) — never a fabricated 0, never a dishonest claim.
function rollSearingDamage({ damageExpr, diceBase }, playerStats) {
    const chaModRaw = evaluateAutoExpression('CHA modifier', playerStats);
    const chaMod = typeof chaModRaw === 'number' && !isNaN(chaModRaw) ? chaModRaw : 0;
    if (typeof chaModRaw !== 'number') {
        console.error('[searingVengeance] CHA modifier did not resolve to a number:', chaModRaw);
    }
    const resolvedExpression = chaMod >= 0 ? `${diceBase}+${chaMod}` : `${diceBase}${chaMod}`;
    const damageResult = rollExpression(resolvedExpression);
    if (!damageResult) {
        return { damageExpr, damageResult: null, damageAmount: null, rollDisplay: '' };
    }
    const damageAmount = damageResult.total;
    const rollDisplay = damageResult.rolls?.length > 0 ? `(${damageResult.rolls.join(', ')})` : '';
    return { damageExpr, damageResult, damageAmount, rollDisplay };
}

async function applySearingVengeanceToCreature(cs, { creatureName, damageAmount, damageResult, damageExpr, damageType, campaignName, characters, playerName, name }) {
    // fixpass#630 (census :1163): ASYNC engine (applyDamage.js:1286). Un-awaited,
    // TWO races hit the handler: (1) the engine's own condition writes
    // (removeCombatConditionsOnDamage strips frightened/charmed on damage —
    // applyDamage.js:762) raced the read-modify-write of activeConditions below —
    // the handler's stale read could RESURRECT the stripped condition (the #1207
    // last-writer-wins class); (2) the hp_change row's currentHp read (:352) reads
    // the SHARED cs object the engine mutates mid-flight — timing-dependent stale
    // (pre-damage) HP. Awaited, both reads see the post-damage state.
    await applyDamageToTarget(cs, creatureName, damageAmount, [damageType], { campaignName, characters: characters || [], ignoreResistance: false, attackerName: playerName });

    // Ruling #34(i) (owner DECIDED, SESSION 34 wave 2 — ledger #34(i) deferred lane):
    // the 2024 GENERAL condition-immunity rule (2024 PHB p.28) — a creature immune to
    // a condition is NOT affected by it, REGARDLESS of the resolution lane.
    // Searing Vengeance applies Blinded on DAMAGE with NO SAVE, so the #1037 SAVE-lane
    // auto-success face does not fit: consult the SAME oracle #1040/#1048/#1049/#1053
    // use (isConditionImmune2024 — per #1053 it also recognizes feature-declared
    // conditional immunity), with the THREADED `characters` roster (the computedCharacters,
    // NEVER the writer-less runtime 'characters' bucket — #1040's key finding). If the
    // target is immune, SKIP the condition application: zero condition writes, no
    // expiration, no condition log row — there is no save to auto-succeed, so no
    // save_result row either. The damage still resolves — all-or-nothing per #34(iv)
    // applies to the CONDITION, not the damage.
    const immuneToBlinded = await isConditionImmune2024({ name: creatureName }, characters, 'blinded');

    if (!immuneToBlinded) {
        const storedConditions = getRuntimeValue(creatureName, 'activeConditions', campaignName) || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const hasBlinded = conditions.some(c => String(c).toLowerCase() === 'blinded');
        if (!hasBlinded) {
            await setRuntimeValue(creatureName, 'activeConditions', [...conditions, 'blinded'], campaignName);
        }

        // Blinded lasts until end of the current turn (expires next round) per conditionDuration: until_end_of_current_turn
        await addExpiration({ attackerName: playerName, targetName: creatureName, effects: [
            { type: 'condition', condition: 'blinded' },
        ], campaignName, rounds: 1 });
    }

    // Log damage roll — the row's damageType byte and copy word state the
    // validate-first-proven ROW-SOURCED type (the retired
    // `|| 'Radiant'` fabrication is gone).
    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'damage',
        name: name + ' Damage',
        targetName: creatureName,
        damageType,
        total: damageAmount,
        formula: damageExpr,
        rolls: damageResult?.rolls,
        description: `${name} dealt ${damageAmount} ${damageType} damage to ${creatureName}.`,
    }).catch((e) => { console.error("[searingVengeance] Error:", e); });

    // Log hp change
    await addEntry(campaignName, {
        type: 'hp_change',
        characterName: playerName,
        targetName: creatureName,
        delta: -damageAmount,
        currentHp: cs.creatures.find(c => c.name === creatureName)?.currentHp ?? 0,
        maxHp: cs.creatures.find(c => c.name === creatureName)?.maxHp ?? 0,
        isHealing: false,
    }).catch((e) => { console.error("[searingVengeance] Error:", e); });

    // Log blinded condition — skipped when the immunity gate above suppressed the
    // condition (a condition row must never claim a condition that was not applied).
    if (!immuneToBlinded) {
        await addEntry(campaignName, {
            type: 'condition',
            characterName: creatureName,
            condition: 'blinded',
            source: name,
            description: `${creatureName} is Blinded until end of the current turn.`,
        }).catch((e) => { console.error("[searingVengeance] Error:", e); });
    }

    // The per-target outcome the summary's Blinded clause needs: the #34(i)
    // immunity verdict — an immune target takes the damage but is NOT Blinded,
    // so the summary must never claim Blinded for it (Class D copy honesty).
    return { name: creatureName, immuneToBlinded };
}

export async function skipSearingVengeance(automation, playerStats, campaignName, payload) {
    const playerName = playerStats.name;
    const name = payload.name;

    // Declining the reaction: RAW the reaction is not taken — no heal, no damage, no use expended
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: name,
        description: `${playerName} declined ${name} — reaction not taken, no use expended.`,
    }).catch((e) => { console.error("[searingVengeance] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            description: `${playerName} declined ${name} — no use expended.`,
            automation,
        },
    };
}
