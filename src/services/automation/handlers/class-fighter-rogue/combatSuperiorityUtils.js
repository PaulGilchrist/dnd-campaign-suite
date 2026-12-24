import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from '../buffs/tempHpService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { resolveAppliedDamage } from '../../../../hooks/combat/handlers/damageHandlerUtils.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { loadManeuvers } from '../../../ui/dataLoader.js';
import { computeSuperiorityDiceMax } from '../../../rules/trackedResources.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

export function applyConditionToTarget({ targetName, conditionKey, campaignName, combatSummary, saveDc, saveType, playerStats }) {
    if (!combatSummary) {
        console.error(`[combatSuperiority] Failed to get combatSummary for applying ${conditionKey} to ${targetName}`);
        return;
    }
    const conditionDef = { key: conditionKey, label: conditionKey.charAt(0).toUpperCase() + conditionKey.slice(1) };
    addCondition({ combatSummary, creatureName: targetName, conditionDef, dc: saveDc, ability: saveType, getRuntimeValue, setRuntimeValue, campaignName, playerStats });
}

export function hasRelentless(playerStats) {
    return (playerStats.automation?.passives || []).some(p => p.type === 'passive_rule' && p.effect === 'relentless');
}

export function getRelentlessUsedRound(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, 'relentlessUsedRound', campaignName);
}

export function setRelentlessUsed(playerStats, campaignName, currentRound) {
    const round = currentRound ?? getCurrentCombatRound(campaignName);
    // W11(a): canonical { round, activeCreature } record shape.
    setRuntimeValue(playerStats.name, 'relentlessUsedRound', { round, activeCreature: playerStats.name }, campaignName);
}

export function getKnownManeuvers(playerStats, campaignName) {
    const stored = getRuntimeValue(playerStats.name, 'BattleMasterManeuvers_selection', campaignName);
    return Array.isArray(stored) ? stored : [];
}

// FS-010: when the runtime key is null (fresh mount or post-rest re-arm),
// derive the character's ACTUAL max — Battle Master level table or 1 for a
// pure Superior Technique fighter — never a flat 4 (a style-only fighter could
// otherwise fuel 4 maneuvers per short rest).
export function getMaxSuperiorityDice(playerStats) {
    const trackedMax = playerStats?._trackedResources?.superiorityDice?.max;
    if (trackedMax != null) return Number(trackedMax);
    return computeSuperiorityDiceMax(playerStats);
}

export function getSuperiorityDice(playerStats, campaignName) {
    const usesKey = 'superiorityDice';
    const stored = getRuntimeValue(playerStats.name, usesKey, campaignName);
    if (stored != null) return Number(stored);
    return getMaxSuperiorityDice(playerStats);
}

export function computeMaxOptions(playerStats, auto) {
    const base = auto.maxOptions || 3;
    const scaling = auto.maxOptionsScaling || {};
    let total = base;
    const level = playerStats.level || 0;
    const sortedLevels = Object.keys(scaling)
        .map(Number)
        .filter(l => !isNaN(l))
        .sort((a, b) => a - b);
    for (const scaleLevel of sortedLevels) {
        if (level >= scaleLevel) {
            total += scaling[scaleLevel];
        }
    }
    return total;
}

export function rollManeuverDie(maneuver, playerStats, campaignName, featureDieExpression) {
    const relentless = hasRelentless(playerStats);
    // S261 ruleset split (the dual-ruleset architecture — 2014 PHB vs 2024 PHB
    // are DIFFERENT features sharing one passive effect key): the CLA-286
    // free-d8 roll is the 2024 face ONLY ("Once per turn, when you use a
    // maneuver, roll 1d8 and use the number instead of expending a Superiority
    // Die" — 2024/classes.json Battle Master lv15). The 2014 Relentless is an
    // initiative-time POOL REGAIN — "When you roll initiative and have no
    // superiority dice remaining, you regain one superiority die"
    // (public/data/classes.json:6082) — implemented at the initiative seam
    // (useInitiativeEffects regainRelentlessDie), never a free roll at press.
    // rules:'5e' therefore NEVER rides the latch; every other ruleset value
    // (the app-wide `rules || '2024'` default included) does.
    const freeRollFace = relentless && playerStats.rules !== '5e';
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record.
    const storedRound = getRelentlessUsedRound(playerStats, campaignName);
    const currentRound = getCurrentCombatRound(campaignName);
    // CLA-286: round-keyed self-re-arming latch (CLA-109 pattern) — free use
    // once per round; re-arms automatically when the round advances.
    const relentlessUsed = freeRollFace && storedRound != null && Number(storedRound.round) >= Number(currentRound);

    let dieValue;
    let dieDescription;
    let expendedDie = true;

    // FS-010: honor a concrete numeric die face supplied by the feature that
    // armed the roll (Superior Technique style grants '6'); the Battle Master
    // 'superiority_die' token stays level-table-driven.
    const explicitFace = Number(featureDieExpression);
    const superiorityDieSize = (Number.isFinite(explicitFace) && explicitFace > 0)
        ? explicitFace
        : evaluateAutoExpression(maneuver.dieExpression || 'superiority_die', playerStats);

    if (freeRollFace && !relentlessUsed) {
        // CLA-286: canonical Relentless rolls a fixed d8, not the superiority die size.
        // B7 dead-code deletion: the formula is the constant literal '1d8' — always
        // parseable, so rollExpression can never return null here and the old
        // `|| 8` fabrication tail was unreachable. No fallback (A13's guard applies
        // to the DATA-derived face in the else branch only).
        const relentlessRoll = rollExpression('1d8');
        dieValue = relentlessRoll.total;
        dieDescription = `Rolled d8 for ${dieValue} (Relentless).`;
        setRelentlessUsed(playerStats, campaignName, currentRound);
        expendedDie = false;
    } else {
        const dieRoll = rollExpression(`1d${superiorityDieSize}`);
        // No-fallback law (B5-13 family / charter Class A — A13 roll-tail wave,
        // the A8 rollProtectiveFieldDie / rollPsionicDamage guards as template):
        // validate-first on the roll RESULT. The die face is DATA-derived — the
        // explicit-face gate above admits ANY finite positive number (a
        // NON-INTEGER face like 6.5 passes it), and the token path can hand back
        // a corrupt string (evaluateAutoExpression returns an unparseable
        // expression verbatim after its warn) — and any face that makes
        // `1d<face>` unparseable (the parse contract's integer-sides requirement
        // refuses it) returns null. The old `|| superiorityDieSize` tail
        // FABRICATED the die size as the roll value into the damage bonus, the
        // caller's spend, and every log row. A null/invalid roll is refused
        // LOUDLY (the error names the face + the roll face) — the lane family's
        // established DATA-DEFECT idiom (naturesSanctuaryHandler
        // sanctuaryDurationToExpiry and the duration throw family):
        // console.error + throw, resolved BEFORE any state write. Every caller
        // rolls BEFORE its spend leg, so the throw refuses the maneuver with
        // zero writes; CharSheet.handlers.js's own try/catch converts it to
        // that lane's null refusal signal.
        const rolledValue = dieRoll?.total;
        if (!Number.isFinite(rolledValue)) {
            console.error('[combatSuperiorityUtils] superiority die roll returned no valid result — refusing to fabricate a roll value:', superiorityDieSize, dieRoll);
            throw new Error(`combatSuperiorityUtils: superiority die roll returned no valid result for die face ${superiorityDieSize} — refusing to substitute the die size for the roll`);
        }
        dieValue = rolledValue;
        dieDescription = `Rolled d${superiorityDieSize} for ${dieValue}.`;
    }

    return { dieValue, dieDescription, expendedDie, relentlessUsed, superiorityDieSize };
}

export async function findManeuver(maneuverName, rules) {
    const allManeuvers = await loadManeuvers(rules || '2024');
    return allManeuvers.find(m => m.name === maneuverName) || null;
}

// S227 (#1261) — the damage-reduction ability source is the ROW's
// modifierAbility, never a hardcoded STR/DEX max. BOOK: 2014 PHB Parry adds
// "your Dexterity modifier" (DEX ONLY — archive.org 2014 PHB full text,
// Maneuvers section, verbatim); 2024 PHB Parry adds "your Strength or
// Dexterity modifier (your choice)" — the 2024 row authors
// modifierAbility: ["STR", "DEX"] (2024/maneuvers.json) and the 5e row
// authors ["DEX"] (public/data/maneuvers.json). A multi-code list is the
// player's choice set → the BEST listed ability wins (the lane's existing
// pickBestSaveAbility semantics for the same "STR or DEX (your choice)"
// formula — automationInfoBuilder/combatSuperiority.js); a single-code list
// resolves that ability only. Modifier resolution reuses the app-wide
// getAbilityModifier standard (shared/abilityLookup.js — the same oracle
// pickBestSaveAbility consumes). Validate-first (B5-13 / charter Class A):
// a row without a non-empty array of the six ability codes is corrupt —
// return null and the executor refuses LOUDLY before any roll/spend/stamp
// (never silently fabricate a max or a zero modifier from a bad row).
const MANEUVER_MODIFIER_ABILITY_CODES = new Set(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);

export function resolveManeuverModifierAbility(maneuver, playerStats) {
    const raw = maneuver.modifierAbility;
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const codes = [];
    for (const entry of raw) {
        if (typeof entry !== 'string') return null;
        const code = entry.replace(/\s+/g, '').toUpperCase();
        if (!MANEUVER_MODIFIER_ABILITY_CODES.has(code)) return null;
        codes.push(code);
    }
    const abilities = playerStats.abilities || [];
    let mod = -Infinity;
    for (const code of codes) {
        const value = getAbilityModifier(abilities, code);
        if (value > mod) mod = value;
    }
    return { mod, label: codes.join('/') };
}

export function checkSuperiorityDice(playerStats, campaignName) {
    const superiorityDice = getSuperiorityDice(playerStats, campaignName);
    const relentless = hasRelentless(playerStats);
    // S261: the latch rescue is the 2024 free-d8 face ONLY (the rollManeuverDie
    // mirror — rules:'5e' never rides the latch). A 5e character at 0 dice is
    // REFUSED here: the 2014 Relentless regains the pool at the initiative seam,
    // so an empty 5e pool genuinely blocks the offer (no free-d8 rescue).
    const freeRollFace = relentless && playerStats.rules !== '5e';
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record.
    const storedRound = getRelentlessUsedRound(playerStats, campaignName);
    const currentRound = getCurrentCombatRound(campaignName);
    // CLA-286: mirror the self-re-arming latch used by rollManeuverDie.
    const relentlessUsed = freeRollFace && storedRound != null && Number(storedRound.round) >= Number(currentRound);
    const hasDiceRemaining = superiorityDice > 0 || (freeRollFace && !relentlessUsed);
    return { superiorityDice, relentless, relentlessUsed, hasDiceRemaining };
}

export async function expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice) {
    if (expendedDie) {
        await setRuntimeValue(playerStats.name, 'superiorityDice', superiorityDice - 1, campaignName);
    }
}

export function buildManeuverNotFoundPopup(actionName, maneuverName) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: actionName,
            description: `Maneuver "${maneuverName}" not found.`,
        },
    };
}

export function buildNoDiceRemainingPopup(maneuverName) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description: `${maneuverName}: No Superiority Dice remaining. Recharges on a Short or Long Rest.`,
        },
    };
}

export async function processManeuverSaveResult({ maneuver, targetName, saveDc, success, playerStats, campaignName }) {
    let description = '';
    if (!success) {
        if (maneuver.effect === 'frightened') {
            description += ` ${targetName} is Frightened until the end of your next turn.`;
            const cs = await getCombatContext(campaignName);
            applyConditionToTarget({ targetName, conditionKey: 'frightened', campaignName, combatSummary: cs, saveDc, saveType: maneuver.saveType, playerStats });
            await addExpiration({ attackerName: playerStats.name, targetName, effects: [
                { type: 'condition', condition: 'frightened' },
            ], campaignName, rounds: 2 });
        } else if (maneuver.effect === 'disarm') {
            description += ` ${targetName} dropped the object it was holding.`;
        } else if (maneuver.effect === 'push') {
            // No-fallback law (B5-13 / charter Class A — fixpass#1229 face (f4)): the
            // `|| 15` tail FABRICATED a 15 ft push distance for a maneuver row that
            // authored no valid value, laundering it into the post-save description +
            // the ability_use log. Producer census (current bytes): the push branch is
            // reached only by rows with effect 'push' — the sole push maneuver is
            // Pushing Attack (2024/maneuvers.json:139-151), which authors value: 15
            // (the book distance "pushed up to 15 feet directly away from you"); both
            // callers (executeManeuver / executeAttackRider) source the maneuver via
            // loadManeuvers name-lookup, and since fixpass#1258 BOTH rulesets ship a
            // maneuvers.json whose sole push row (Pushing Attack) authors value: 15
            // (5e: public/data/maneuvers.json — "push the target up to 15 feet away";
            // 2024: 2024/maneuvers.json). Absence is reachable only by a corrupt row
            // → corrupt-only. The die spend
            // + the save roll already happened upstream, so this is the #1224 face (b2)
            // honest-log shape, NOT a full refusal: the push effect still fired (save
            // failed → pushed — the headline effect of THIS maneuver, unlike #1224's
            // Prone-carried rider), so the honest log keeps the push claim and drops
            // only the fabricated distance; the developer gets a loud console.error.
            const hasPushDistance = Number.isFinite(maneuver.value) && maneuver.value > 0;
            if (!hasPushDistance) {
                console.error(`[combatSuperiorityUtils] maneuver "${maneuver.name}" authors no valid push distance — refusing to fabricate one:`, maneuver.value);
            }
            description += hasPushDistance
                ? ` ${targetName} was pushed ${maneuver.value} feet away.`
                : ` ${targetName} was pushed away.`;
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: maneuver.name,
                description: hasPushDistance
                    ? `${playerStats.name} pushed ${targetName} ${maneuver.value} feet away.`
                    : `${playerStats.name} pushed ${targetName} away.`,
                targetName: targetName,
            }).catch((e) => { console.error("[combatSuperiorityUtils:log-error]", e); });
        } else if (maneuver.effect === 'goad') {
            description += ` ${targetName} has Disadvantage on attacks against targets other than you.`;
            const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
            const newEffect = {
                target: targetName,
                source: playerStats.name,
                effect: 'taunting_step',
                duration: 'until_end_of_user_next_turn',
            };
            const updatedEffects = [...storedEffects, newEffect];
            writeTargetEffectsBucket(updatedEffects, campaignName);
        } else if (maneuver.effect === 'prone') {
            description += ` ${targetName} fell Prone.`;
            const cs = await getCombatContext(campaignName);
            applyConditionToTarget({ targetName, conditionKey: 'prone', campaignName, combatSummary: cs, saveDc, saveType: maneuver.saveType, playerStats });
        } else if (maneuver.conditionInflicted) {
            description += ` ${targetName} gained the ${maneuver.conditionInflicted} condition.`;
        } else {
            description += ` The effect was applied to ${targetName}.`;
        }
    }
    return description;
}

export function buildManeuverSaveDescription(maneuver, saveDc) {
    let description = ` Target must make a ${maneuver.saveType} save DC ${saveDc}`;
    if (maneuver.conditionInflicted) {
        description += ` or gain ${maneuver.conditionInflicted} condition`;
    } else if (maneuver.effect === 'disarm') {
        description += ` or drop one object it's holding`;
    } else if (maneuver.effect === 'push') {
        // No-fallback law (B5-13 / charter Class A — fixpass#1229 face (f4)): the
        // sibling `|| 15` tail — the IDENTICAL laundering as processManeuverSaveResult's
        // push branch (charter Class-C family extension within this file; census at
        // that guard). The pre-save description honestly drops the fabricated distance
        // for a corrupt row (the push effect is still claimed — this maneuver's
        // headline); loud console.error.
        const hasPushDistance = Number.isFinite(maneuver.value) && maneuver.value > 0;
        if (!hasPushDistance) {
            console.error(`[combatSuperiorityUtils] maneuver "${maneuver.name}" authors no valid push distance — refusing to fabricate one:`, maneuver.value);
        }
        description += hasPushDistance
            ? ` or be pushed ${maneuver.value} feet away (no lingering effect)`
            : ` or be pushed away (no lingering effect)`;
    } else if (maneuver.effect === 'goad') {
        description += ` or have Disadvantage on attacks against targets other than you`;
    } else {
        description += ` or suffer the effect`;
    }
    description += '.';
    return description;
}

export { filterMeleeAttacks } from '../../../combat/filterMeleeAttacks.js';

export async function executeBaitAndSwitchChoice(action, playerStats, campaignName, chosenName) {
    if (!chosenName || !playerStats || !campaignName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Bait and Switch',
                description: 'No target selected for Bait and Switch AC bonus.',
            },
        };
    }

    const dieValue = action.dieValue;
    const maneuverName = action.maneuverName || 'Bait and Switch';

    await setRuntimeValue(chosenName, 'baitAndSwitchActive', true, campaignName);
    await setRuntimeValue(chosenName, 'baitAndSwitchBonus', dieValue, campaignName);
    await setRuntimeValue(chosenName, 'baitAndSwitchSource', maneuverName, campaignName);
    await addExpiration({ attackerName: playerStats.name, targetName: chosenName, effects: [
        { type: 'bait_and_switch_clear' }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });

    const description = `${maneuverName}: ${chosenName} gains +${dieValue} AC until the start of ${playerStats.name}'s next turn.`;

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuverName,
        description,
    };

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description,
        },
        logEntries: [logEntry],
    };
}

export async function executeCommanderStrikeChoice(action, playerStats, campaignName, chosenName) {
    if (!chosenName || !playerStats || !campaignName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: "Commander's Strike",
                description: 'No target selected for Commander\'s Strike damage bonus.',
            },
        };
    }

    const dieValue = action.dieValue;
    const maneuverName = action.maneuverName || "Commander's Strike";

    await setRuntimeValue(chosenName, 'commanderStrikeActive', true, campaignName);
    await setRuntimeValue(chosenName, 'commanderStrikeBonus', dieValue, campaignName);
    await setRuntimeValue(chosenName, 'commanderStrikeSource', maneuverName, campaignName);

    const description = `${maneuverName}: ${chosenName} will add ${dieValue} to their next attack's damage roll.`;

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuverName,
        description,
    };

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description,
        },
        logEntries: [logEntry],
    };
}

// S252 F2 — Evasive Footwork (2014) turn-end "stopped moving" consumer.
// BOOK (2014 PHB p.73, verified 2026-12-23): "When you move, you can expend
// one superiority die, rolling the die and adding the number rolled to your
// AC until you stop moving." The app has NO mid-turn movement-stop observer
// (turnState.hasMoved is a one-way per-turn latch — spendMovement sets it,
// resetForTurn clears it at turn start, turnState.js; the map-drag lane has
// no stop event) — the holder's turn END is the tightest observable "stopped
// moving" seam: the holder cannot move again until their next turn, and the
// previous envelope (the creature-anchored bait_and_switch_clear clock at the
// holder's NEXT turn start) let the bonus ride through opponents' turns —
// attacks against a stationary holder. Clears the 5e ac_bonus_while_moving AC
// trio (the baitAndSwitch surface) at the outgoing creature's turn end;
// idempotent — only writes when the trio is actually armed (the
// next-turn-start clock stays as the backstop — second-turn entries skip
// the turn-end pass).
// RULESET-GATED: the 2024 ac_bonus_disengage twin (same row name, same trio
// surface) has a DIFFERENT book duration — "until the start of your next
// turn" (2024/maneuvers.json Evasive Footwork) — and its next-turn-start
// clock is book-true. The holder's rules field discriminates (strict '5e';
// a record without the field keeps the existing envelope — no fabricated
// ruleset, no-fallback law).
export async function applyEvasiveFootworkTurnEnd(campaignName, outgoingName, rules) {
    if (!outgoingName) return;
    if (rules !== '5e') return;
    const source = getRuntimeValue(outgoingName, 'baitAndSwitchSource', campaignName);
    if (source !== 'Evasive Footwork') return;
    if (!getRuntimeValue(outgoingName, 'baitAndSwitchActive', campaignName)) return;
    await setRuntimeValue(outgoingName, 'baitAndSwitchActive', null, campaignName);
    await setRuntimeValue(outgoingName, 'baitAndSwitchBonus', null, campaignName);
    await setRuntimeValue(outgoingName, 'baitAndSwitchSource', null, campaignName);
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'evasive_footwork_stopped_moving',
        characterName: outgoingName,
        description: `${outgoingName} stopped moving at the end of their turn — Evasive Footwork's AC bonus ends (book: "until you stop moving").`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[evasiveFootworkTurnEnd] Error:', e); });
}

// MN-003 miss-persistence hygiene: a commanderStrikeBonus armed on an ally
// that never landed a hit by the END of that ally's own turn lapses — mirrors
// the applyOutgoingTurnEndPasses cleanup family (stinking cloud / sleep shapes),
// called from navigationHandlers.handleNextCreature + the sseHandlers echo
// (skipSync there — server already holds the clear). Idempotent: only writes
// when an armed bonus is actually present.
export async function applyCommanderStrikeTurnEnd(campaignName, outgoingName, skipSync = false) {
    if (!outgoingName) return;
    const bonus = Number(getRuntimeValue(outgoingName, 'commanderStrikeBonus', campaignName) ?? 0);
    if (!(bonus > 0)) return;
    await setRuntimeValue(outgoingName, 'commanderStrikeBonus', null, campaignName, skipSync);
    await setRuntimeValue(outgoingName, 'commanderStrikeActive', null, campaignName, skipSync);
    await setRuntimeValue(outgoingName, 'commanderStrikeSource', null, campaignName, skipSync);
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'commanders_strike_lapsed',
        characterName: outgoingName,
        description: `Commander's Strike bonus lapsed: ${outgoingName} ended their turn without a hit. The ${bonus} Superiority Die bonus is spent.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[commanderStrikeTurnEnd] Error:', e); });
}

export async function executeRallyChoice({ action, playerStats, campaignName, chosenName, totalHp, extraHp: _extraHp, description }) {
    if (!chosenName || !playerStats || !campaignName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Rally',
                description: 'No target selected for Rally.',
            },
        };
    }

    const dieValue = action.dieValue;
    const maneuverName = action.maneuverName || 'Rally';

    setTempHp(chosenName, totalHp, campaignName);

    await addExpiration({ attackerName: playerStats.name, targetName: chosenName, effects: [
        { type: 'rally_clear' }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): temp HP is neither the heal hp_change family nor a bare ability_use —
    // the grant rides temp_hp with the family's canonical stamps
    // (targetName/amount/sourceName/description); the die face stays as the
    // row's event detail.
    const logEntry = {
        type: 'temp_hp',
        targetName: chosenName,
        amount: totalHp,
        sourceName: maneuverName,
        description: `${maneuverName}: ${chosenName} gains ${totalHp} temporary hit points.`,
        d10Roll: dieValue,
    };

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description,
        },
        logEntries: [logEntry],
    };
}

export async function executeSweepingAttack(action, playerStats, campaignName, secondaryTargetName) {
    const pendingData = getRuntimeValue(playerStats.name, 'pendingSweepingAttack', campaignName);

    if (!pendingData) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Sweeping Attack',
                description: 'No pending data. Use from an attack rider.',
            },
        };
    }

    // MN-018: consume the pending payload up-front — a chooser confirm is one-shot.
    await setRuntimeValue(playerStats.name, 'pendingSweepingAttack', null, campaignName);

    const rawSecondary = Array.isArray(pendingData.secondaryTargets) ? pendingData.secondaryTargets : [];
    const secondaryTarget = rawSecondary.find(t => t && t.name === secondaryTargetName);
    if (!secondaryTarget) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Sweeping Attack',
                description: `${secondaryTargetName} is not a valid secondary target.`,
            },
        };
    }

    const dieValue = pendingData.dieValue;
    const targetName = pendingData.primaryTarget || pendingData.targetName;
    const originalLabel = targetName || 'the original target';
    const damageType = pendingData.damageType || (console.error('[MN-018] Sweeping Attack: original attack damageType missing'), 'Slashing');
    const maneuverName = action.maneuverName || 'Sweeping Attack';

    // MN-018: reuse the ORIGINAL attack roll vs the SECOND creature's AC.
    const attackTotal = Number(pendingData.originalTotal)
        || ((Number(pendingData.originalD20Roll) || 0) + (Number(pendingData.attackBonus) || 0));
    const secondAc = Number(secondaryTarget.ac ?? secondaryTarget.armor_class ?? 10);

    // MN-018: 5 ft of the original target gate (gridless resolves LENIENT per §7 —
    // the gate is genuinely consulted the moment a positioned map exists).
    const inRange = await isWithinRange(targetName, secondaryTargetName, 5);

    let description;

    if (!inRange) {
        description = `${secondaryTargetName} is not within 5 feet of ${originalLabel} — no creature is swept.`;
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuverName,
            description: `${maneuverName}: ${secondaryTargetName} is not within 5 feet of ${originalLabel} — no damage.`,
        }).catch((e) => { console.error('[MN-018:log-error]', e); });
    } else if (attackTotal >= secondAc) {
        description = (await sweepSecondTarget({ playerStats, campaignName, secondaryTargetName, targetName, dieValue, damageType, attackTotal, secondAc, maneuverName })).description;
    } else {
        description = `Original attack roll ${attackTotal} vs AC ${secondAc} — misses ${secondaryTargetName}. No damage.`;
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuverName,
            description: `${maneuverName}: original attack roll ${attackTotal} vs AC ${secondAc} misses ${secondaryTargetName} — no damage.`,
        }).catch((e) => { console.error('[MN-018:log-error]', e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Sweeping Attack',
            description,
        },
        logEntries: [],
    };
}

// MN-018: original attack roll hits the second creature — apply damage,
// track the secondary_damage targetEffect, and log the hit.
async function sweepSecondTarget({ playerStats, campaignName, secondaryTargetName, targetName, dieValue, damageType, attackTotal, secondAc, maneuverName }) {
    const cs = await getCombatContext(campaignName);
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    const applyResult = await applyDamageToTarget(cs, secondaryTargetName, dieValue, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerStats.name });
    // fixpass#660 (??-raw face — the #628/#646/#652 family law): the old
    // `applyResult?.finalDamage ?? dieValue` claimed the RAW superiority die on
    // an engine REFUSAL (null applyResult) or an INTERCEPTED row (finalDamage
    // absent — damageDealt carries the applied amount), fabricating the
    // 'takes N damage' popup + log claim and stamping a secondary_damage te row
    // with the fabricated value. Honest read: resolveAppliedDamage — null on
    // refusal (loud engine contract), damageDealt on intercept, the applied
    // number otherwise; the te row and the damage claim gate on != null so a
    // refusal claims NO damage (the engine's own refusal row carries the fact).
    const actualDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);

    if (actualDamage != null) {
        const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        storedEffects.push({
            target: secondaryTargetName,
            source: 'Sweeping Attack',
            option: 'Sweeping Attack',
            effect: 'secondary_damage',
            value: actualDamage,
            damageType: damageType,
            duration: 'instant',
            saveType: null,
            saveDc: null,
            saveAbility: null,
        });
        writeTargetEffectsBucket(storedEffects, campaignName);
    }

    const description = actualDamage != null
        ? `Original attack roll ${attackTotal} vs AC ${secondAc} hits ${secondaryTargetName}, which takes ${actualDamage} ${damageType} damage (same type as the original attack).`
        : `Original attack roll ${attackTotal} vs AC ${secondAc} hits ${secondaryTargetName} — no damage applied.`;
    const logClaim = actualDamage != null
        ? `${actualDamage} ${damageType} damage (same type as the attack on ${targetName || 'the original target'})`
        : 'no damage applied';
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuverName,
        description: `${maneuverName}: original attack roll ${attackTotal} vs AC ${secondAc} hits ${secondaryTargetName} — ${logClaim}.`,
    }).catch((e) => { console.error('[MN-018:log-error]', e); });

    return { description, actualDamage };
}
