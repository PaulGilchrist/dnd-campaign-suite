import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

import { executeHandler } from '../../index.js';

function resolveNumericPool(raw, fallback) {
    if (typeof raw === 'object' && raw !== null) {
        const n = Number(raw.current);
        return Number.isFinite(n) ? n : 0;
    }
    if (raw != null) {
        const n = Number(raw);
        return Number.isFinite(n) ? n : 0;
    }
    return fallback;
}

// Owner ruling 1.5 (2026-12-21, Theme-1 die family): the `|| 6` tail is
// DELETED. DUAL-KEY read per ruleset — 2024 authors `bardic_die` flat on
// every Bard row, 5e authors `class_specific.bardic_inspiration_die`; the
// disk holds the per-level ladder, so the code never duplicates it and never
// fabricates a flat d6. VALIDATE-FIRST (B5-13 / charter Class A, the #935
// getMartialArtsDie shape): the authored face (first key present — undefined
// means absent; an authored null/0 IS corrupt) is Number-normalized +
// finite-and-positive, else loud console.error + null. The consumer refuses
// honestly (popup, zero writes). Finiteness, not typeof.
function resolveBardicDieSize(playerStats) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const rawFlat = classLevel?.bardic_die;
    const rawSpecific = classLevel?.class_specific?.bardic_inspiration_die;
    const rawDie = rawFlat !== undefined ? rawFlat : rawSpecific;
    const die = Number(rawDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) {
        console.error('[bardicInspirationHandler] Refusing Bardic Inspiration grant — Bardic Inspiration die is missing or corrupt:', playerStats.name, 'level:', playerStats.level, rawDie);
        return null;
    }
    return die;
}

function buildCreatureTargets(creatures, playerStats, hasCombatOptions) {
    return creatures
        .filter(c => c.name !== playerStats.name || hasCombatOptions)
        .map(c => ({
            name: c.name,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            size: c.size,
            type: c.type,
        }));
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const usesMax = auto.uses_expression
        ? evaluateAutoExpression(auto.uses_expression, playerStats)
        : 0;

    if (usesMax > 0) {
        const currentUses = resolveNumericPool(getRuntimeValue(playerStats.name, 'bardicInspirationUses', campaignName), usesMax);
        if (!(currentUses > 0)) {
            addEntry(campaignName, {
                type: 'automation',
                characterName: playerStats.name,
                automationType: 'bardic_inspiration_refused',
                name: action.name,
                description: `${action.name}: no uses remaining. Recharges on a Long Rest.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[bardicInspirationHandler:refusal-log-error]', e); });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: 'bardic_inspiration_refused',
                    description: `${action.name} has no uses remaining. Recharges on a Long Rest.`,
                    automation: auto,
                },
            };
        }
    }

    const dieSize = resolveBardicDieSize(playerStats);
    // Owner ruling 1.5 validate-first refusal (the resolver already fired the
    // loud console.error): defect-naming popup, ZERO writes (no uses spend, no
    // die stamp, no expiration, no log row — a missing/corrupt die is NOT a
    // feature row), before the modal and every write below.
    if (dieSize === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: the stored Bardic Inspiration die is missing or corrupt — the grant could not be prepared. Nothing changed.`,
                automation: auto,
            },
        };
    }

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary || !combatSummary.creatures || combatSummary.creatures.length === 0) {
        // W13=A (unlogged-refusal family, tail-B): target-picker denial on the
        // bonus-action press lane (routeCtPassiveBonusOrAction → bonusActions
        // row → useCharActionsAutomation:502 executeHandler → :505
        // dispatchAutomationResult → setPopupHtml; the success modal defers the
        // spend to applyBardicInspiration) = Face-D. Token 'no_armed_target'
        // REUSED — the psionicStrikeHandler composite twin (cs-null →
        // target-null → no_armed_target; near-verbatim popup copy) owns this
        // shape: no target can be armed, whether combat context is absent or
        // the roster is empty. Lane-idiom ruling (this dispatch): fleet canon —
        // the file's only log idiom is the bespoke uses-gate row above (no
        // reason field, '<feature>:'-prefixed description), which stays
        // byte-identical; extending an existing row's shape is a compatibility
        // question, not this dispatch's (PP31 precedent).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_armed_target', why: 'requires a target. Select a creature in combat and try again.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires a target. Select a creature in combat and try again.`,
                automation: auto,
            },
        };
    }

    const hasCombatOptions = (playerStats.automation?.passives || []).some(
        p => p.effect === 'bardic_inspiration_combat_options'
    );

    const creatureTargets = buildCreatureTargets(combatSummary.creatures, playerStats, hasCombatOptions);

    if (creatureTargets.length === 0) {
        // W13=A (tail-B): same press lane, seam, and token as the gate above —
        // the roster exists but self-exclusion leaves zero valid targets ("no
        // target available" — the no_armed_target shape law). Row before the
        // unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_armed_target', why: 'no valid targets available. There must be another creature in combat.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No valid targets available. There must be another creature in combat.',
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'bardicInspirationTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            dieSize,
            hasCombatOptions,
        },
    };
}

export async function applyBardicInspiration({ action, playerStats, campaignName, targetName, dieSize, hasCombatOptions }) {
    const auto = action.automation;
    const usesMax = auto.uses_expression
        ? evaluateAutoExpression(auto.uses_expression, playerStats)
        : 0;

    if (usesMax > 0) {
        const currentUses = resolveNumericPool(getRuntimeValue(playerStats.name, 'bardicInspirationUses', campaignName), usesMax);
        await setRuntimeValue(playerStats.name, 'bardicInspirationUses', currentUses - 1, campaignName);
    }

    await setRuntimeValue(targetName, 'bardicInspirationDie', String(dieSize), campaignName);
    await setRuntimeValue(targetName, 'bardicInspirationGrantedBy', playerStats.name, campaignName);
    // Self-grant: the target key shares the bard's numeric pool namespace —
    // writing the {current,max} grant token there would clobber the pool and
    // crash the sheet. The numeric pool (already decremented above) plus the
    // die/grantedBy keys are the self-grant state; granted-token consumers
    // fall back to the bard pool.
    if (targetName !== playerStats.name) {
        await setRuntimeValue(targetName, 'bardicInspirationUses', { current: 1, max: 1 }, campaignName);
    }

    if (hasCombatOptions) {
        const options = auto.options || ['defense_add_to_ac', 'offense_add_to_damage'];
        await setRuntimeValue(targetName, 'bardicInspirationCombatOptions', JSON.stringify(options), campaignName);
        if (targetName !== playerStats.name) {
            await setRuntimeValue(playerStats.name, 'bardicInspirationDie', String(dieSize), campaignName);
            await setRuntimeValue(playerStats.name, 'bardicInspirationGrantedBy', playerStats.name, campaignName);
            await setRuntimeValue(playerStats.name, 'bardicInspirationCombatOptions', JSON.stringify(options), campaignName);
        }
    }

    // LANE G1 (owner ruling D4=A 2026-11-29): classes.json Bardic Inspiration
    // authors "Once within the next 10 minutes, the creature can roll the
    // die" (classes.json:660; no concentration) ⇒ FINITE 100-round clock at
    // 1 round = 6 seconds + the class DERIVED via sweepClassForRounds
    // (100 ⇒ 'combat': a new initiative roll, short rest, or long rest drains
    // it earlier; whichever seam hits first). The SPEND lanes are the PRIMARY
    // enders and stay untouched — CharSheet.handlers.js:185/:230 and
    // AttackResultPopup.jsx:110 clear the die/grantedBy/combatOptions keys on
    // use; this clock is the elapsed-time backstop for an unspent die AND the
    // fix for the pre-fix ghost shape (no rounds/no until = an immortal grant
    // token — permanent bard-store residue the remove_bardic_inspiration
    // drain leg finally makes sweepable).
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_bardic_inspiration' }
    ], campaignName, rounds: 100, until: sweepClassForRounds(100) });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} granted Bardic Inspiration (d${dieSize}) to ${targetName}.`,
    }).catch((e) => { console.error("[bardicInspirationHandler] Error:", e); });

    const hasAgileStrikes = (playerStats.automation?.passives || []).some(
        p => p.type === 'passive_rule' && p.effect === 'agile_strike'
    );

    if (hasAgileStrikes) {
        const agileStrikeAction = {
            name: 'Agile Strikes',
            automation: {
                type: 'agile_strike',
                bardicDie: dieSize,
            },
        };
        const strikeResult = await executeHandler(agileStrikeAction, playerStats, campaignName, null);
        if (strikeResult && strikeResult.type === 'popup') {
            return strikeResult;
        }
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} (d${dieSize}) granted to ${targetName}. They can roll it on one ability check.`,
            automation: auto,
        },
    };
}
