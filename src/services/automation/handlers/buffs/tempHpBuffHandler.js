import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from './tempHpService.js';
import { evaluateAutoExpression, resolveDiceExpression } from '../../../combat/automation/automationService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { resolveFeatChosenAbility } from '../../../shared/abilityLookup.js';
import { isRageActive } from '../../../shared/isRageActive.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

// Owner ruling 1.5 (2026-12-21, Theme-1 die family): the `|| 6` is DELETED.
// DUAL-KEY read per ruleset — 2024 authors `bardic_die` flat on every Bard
// row, 5e authors `class_specific.bardic_inspiration_die`; the disk holds the
// per-level ladder, so the code never duplicates it and never fabricates a
// flat d6. VALIDATE-FIRST (B5-13 / charter Class A, the #935 getMartialArtsDie
// shape): the authored face (first key present — undefined means absent; an
// authored null/0 IS corrupt) is Number-normalized + finite-and-positive, else
// loud console.error + null. The consumer (handleMantleOfInspiration) refuses
// honestly. Finiteness, not typeof.
function getBardicDieSize(playerStats) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const rawFlat = classLevel?.bardic_die;
    const rawSpecific = classLevel?.class_specific?.bardic_inspiration_die;
    const rawDie = rawFlat !== undefined ? rawFlat : rawSpecific;
    const die = Number(rawDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) {
        console.error('[tempHpBuffHandler] Refusing Mantle of Inspiration — Bardic Inspiration die is missing or corrupt:', playerStats.name, rawDie);
        return null;
    }
    return die;
}

function getAbilityModifier(playerStats, abilityName) {
    const abil = playerStats.abilities?.find(a => a.name === abilityName);
    if (!abil) return 0;
    const score = abil.score ?? abil.totalScore;
    if (score == null) return 0;
    return Math.floor((score - 10) / 2);
}

function rollDie(sides) {
    return Math.floor(Math.random() * sides) + 1;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    if (auto.craftCount && auto.tempHpExpression) {
        return handleBolsteringTreats(action, playerStats, campaignName, _mapName);
    }

    if (auto.bonusMovement && auto.tempHpExpression && auto.tempHpExpression.includes('bardic_inspiration_die')) {
        return handleMantleOfInspiration(action, playerStats, campaignName, _mapName);
    }

    if (auto.multiTargetAlly) {
        return handleMultiTargetAllyTempHp(action, playerStats, campaignName);
    }

    if (auto.ongoingHealingExpression && auto.healingStartOfTurn) {
        return handleVitalityOfTheTree(action, playerStats, campaignName, _mapName);
    }

    // Bare-lane disk census (2026-12-15 wiring fix): the ONLY type temp_hp_buff
    // rows that dispatch here without a special-route marker are the 5e Dark
    // One's Blessing (classes.json) and Inspiring Leader (feats.json) — both
    // carry `buffExpression`, no `tempHpExpression`. The 2024 `tempHpExpression`
    // rows all route to the fixed lanes above. ONE canonical field per the
    // census (no dual-read fallback).
    const buffExpression = auto.buffExpression || '';
    if (!buffExpression) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: No temp HP expression defined.`,
                automation: auto,
            },
        };
    }

    const amount = evaluateAutoExpression(buffExpression, playerStats);
    // !Number.isFinite subsumes the former typeof arm — refuses NaN AND
    // Infinity (the evaluator's 1/0 face) — at the same decision count:
    // handle sits at the complexity ratchet (cf. grantTempHpOnRage below).
    if (!Number.isFinite(amount) || amount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Could not calculate temp HP (${buffExpression}).`,
                automation: auto,
            },
        };
    }

    setTempHp(playerName, amount, campaignName);

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
    // digest #7; ruling 4.5 conversion): temp HP is neither the heal hp_change
    // family nor a bare ability_use — the bare-lane grant rides temp_hp with
    // the family's canonical stamps (targetName/amount/sourceName/description).
    await addEntry(campaignName, {
        type: 'temp_hp',
        targetName: playerName,
        amount,
        sourceName: action.name,
        description: `${playerName} gains ${amount} temporary hit points from ${action.name}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[tempHpBuffHandler:log-error]', e); });

    let description = `Gained ${amount} temporary hit points from ${action.name}.`;
    if (auto.ongoingHealingExpression) {
        description += ` At the start of each turn while raging, can grant temp HP to a creature within ${auto.healingRange || '10 ft'}.`;
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

// FT-046: the row action.name is the BENEFIT name ("Bolstering Performance") —
// featAbilityChoices keys are "<Feat>-<idx>" ("Inspiring Leader-0"), so the
// featName threaded from featBuffService/rules.js must drive the lookup;
// resolveFeatChosenAbility prefix-match then finds the Wisdom/CHA assignment.
export const INSPIRING_LEADER_LATCH_KEY = 'inspiringLeaderUsedSinceRest';

function resolveInspiringLeaderTempHp(action, playerStats) {
    const featName = action.featName || action.name || 'Inspiring Leader';
    const chosenAbility = resolveFeatChosenAbility(featName, playerStats.featAbilityChoices);

    // 2024 face — the book formula IS the feat's OWN ability increase:
    // "Temporary Hit Points equal to your character level plus the modifier of
    // the ability you increased with this feat" (2024 PHB, Bolstering
    // Performance — web-verified 2026-12-23: dnd2024.wikidot.com, Roll20
    // compendium, cinket.com). The recorded ASI choice drives the modifier.
    if (chosenAbility) {
        const modifier = getAbilityModifier(playerStats, chosenAbility);
        return (playerStats.level || 1) + modifier;
    }

    // 5e face — "temporary hit points equal to your level + your Charisma
    // modifier" (2014 PHB p.167 — web-verified 2026-12-23: Internet Archive
    // PHB text, dnd5e.wikidot.com, aidedd.org, assortedmeeples). The 5e row
    // authors the formula in its OWN buffExpression ("level + CHA modifier",
    // public/data/feats.json 'inspiring-leader'); the 2024 row authors
    // tempHpExpression. The code carries NO formula of its own: fixpass#758
    // added the buffExpression read (closing the PP60 "never reads
    // buffExpression" gap), and fixpass#1262 (B5-13 / charter Class A)
    // RETIRES the last code-side formula — the hardcoded level +
    // max(CHA,WIS) fallback fabricated the 2024 formula for ANY cast whose
    // row face was absent/corrupt, so a 5e cast could receive the 2024
    // formula's temp HP. Validate-first: an absent face is refused LOUDLY
    // here (console.error + NaN); a failed evaluation returns as-is; both
    // land on handleMultiTargetAllyTempHp's Number.isFinite guard, which
    // refuses with a popup and ZERO writes. Never a silent second formula.
    const buffExpression = action.automation?.buffExpression || '';
    if (buffExpression) {
        return evaluateAutoExpression(buffExpression, playerStats);
    }

    const tempHpExpression = action.automation?.tempHpExpression || '';
    if (!tempHpExpression) {
        console.error('[tempHpBuffHandler] Refusing Inspiring Leader — the row carries neither buffExpression nor tempHpExpression; no amount may be fabricated:', action.name);
        return NaN;
    }
    return evaluateAutoExpression(tempHpExpression, playerStats);
}

async function handleMultiTargetAllyTempHp(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // FT-046: RAW once per Short or Long Rest — refuse while latched, zero
    // runtime change (latch cleared on rest completion: SHORT_REST_NULL_FLAG_KEYS
    // + LONG_REST_RESOURCES, CLA-226 memorizeSpellUsedSinceRest precedent).
    if (getRuntimeValue(playerName, INSPIRING_LEADER_LATCH_KEY)) {
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'inspiring_leader_refused',
            characterName: playerName,
            name: action.name,
            description: `${action.name} refused — already used since your last rest. Available again after a Short or Long Rest.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[inspiringLeader] Error logging refusal:', e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Already used this rest. You can inspire again after finishing a Short or Long Rest.`,
                automation: auto,
            },
        };
    }

    const amount = resolveInspiringLeaderTempHp(action, playerStats);
    if (!Number.isFinite(amount) || amount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Could not calculate temp HP.`,
                automation: auto,
            },
        };
    }

    const maxTargets = auto.targets || 6;
    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = combatSummary?.creatures
        ? combatSummary.creatures.map(c => ({ name: c.name }))
        : [];

    return {
        type: 'modal',
        modalName: 'bolsteringPerformanceTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            tempHp: amount,
            maxTargets,
        },
    };
}

// fixpass#1272 (queue S231 face b) — the feat's book range face, ENFORCED:
// "within 30 feet of you" (2014 PHB p.167) / "within 30 feet of yourself"
// (2024 PHB, Bolstering Performance); both disk rows author range: "30 ft".
// REUSE the universal mechanism (rangeCheck.js: "ALL range checks in the
// codebase must go through this function") at CONFIRM — the
// confirmVitalityOfTheTree precedent in this file: per-target check +
// refusal log row + skip. The caster is EXEMPT: self-distance is 0, so the
// caster trivially satisfies the feat's own range face ("which can include
// yourself"); routing the caster through the map's unplaced-token contract
// would refuse the caster's OWN book-granted grant. An absent/unparseable
// range face yields rangeFt === null — the mechanism's own documented
// "null means always in range" contract (rangeCheck.js:11), never a
// fabricated figure (B5-13). Returns the GRANTED slice (latch/rows/summary
// consume it; a fully-refused selection grants and spends nothing — the
// confirmVitalityOfTheTree zero-granted precedent).
async function resolveInspiringLeaderInRangeTargets(action, playerStats, campaignName, finalTargets) {
    const playerName = playerStats.name;
    const rangeFt = rangeToFeet(action.automation.range);
    const grantedTargets = [];
    for (const targetName of finalTargets) {
        if (targetName === playerName) {
            grantedTargets.push(targetName);
            continue;
        }
        const inRange = await isWithinRange(playerName, targetName, rangeFt);
        if (!inRange) {
            await addEntry(campaignName, {
                type: 'automation',
                automationType: 'inspiring_leader_refused',
                characterName: playerName,
                name: action.name,
                description: `${action.name} refused — ${targetName} is not within ${rangeFt} feet.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[inspiringLeader] Error logging refusal:', e); });
            continue;
        }
        grantedTargets.push(targetName);
    }
    return grantedTargets;
}

export async function confirmBolsteringPerformance(action, playerStats, campaignName, selectedTargets, tempHp) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const finalTargets = (selectedTargets || []).slice(0, auto?.targets || 6);

    const grantedTargets = await resolveInspiringLeaderInRangeTargets(action, playerStats, campaignName, finalTargets);

    for (const targetName of grantedTargets) {
        if (targetName === playerName) continue;
        setTempHp(targetName, tempHp, campaignName);
    }

    // FT-046: stamp the once-per-rest latch on a successful grant. When the
    // bard is also a target, merge the tempHp (replace-if-larger) into the
    // SINGLE awaited write to their store — two un-awaited same-endpoint POSTs
    // can reorder network-side and drop a key (playbook §39). The gate is the
    // GRANTED slice (fixpass#1272): a selection the range gate fully refuses
    // grants nothing and spends nothing — the confirmVitalityOfTheTree
    // zero-granted precedent; the feat is RAW only once it actually inspires.
    if (grantedTargets.length > 0) {
        const bardUpdates = { [INSPIRING_LEADER_LATCH_KEY]: true };
        if (grantedTargets.includes(playerName)) {
            const existingTempHp = Number(getRuntimeValue(playerName, 'tempHp') || 0);
            bardUpdates.tempHp = Math.max(existingTempHp, tempHp);
        }
        await setRuntimeObject(playerName, bardUpdates, campaignName);
    }

    // fixpass#1272: a NON-EMPTY selection fully refused by the range gate gets
    // the honest zero-granted popup (confirmVitalityOfTheTree precedent) — the
    // summary row must never claim grants that did not happen. An EMPTY
    // selection keeps the summary shape below ("no targets selected").
    if (finalTargets.length > 0 && grantedTargets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: No targets granted.`,
                automation: auto,
            },
        };
    }

    const targetList = grantedTargets.length > 0 ? grantedTargets.join(', ') : 'no targets selected';
    const description = `${action.name}: Granted ${tempHp} temporary hit points to ${grantedTargets.length} creature${grantedTargets.length !== 1 ? 's' : ''} (${targetList}).`;

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): PER-TARGET grant rows — the temp_hp class stamps ONE recipient per
    // row (the summary-row shape can't carry the family's stamps). Every
    // grantedTarget receives tempHp (non-casters via setTempHp above; the caster
    // via the merged write above) — one row each. The popup keeps the summary.
    for (const targetName of grantedTargets) {
        await addEntry(campaignName, {
            type: 'temp_hp',
            targetName,
            amount: tempHp,
            sourceName: action.name,
            description: `${playerStats.name} grants ${tempHp} temporary hit points to ${targetName}.`,
        }).catch((e) => { console.error("[tempHpBuffHandler:log-error]", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

// Shared uses gate for Mantle of Inspiration (handle + confirm) — the
// celestialRevelationGates idiom under W10(a) SPEND ON CONFIRM (artifact-678
// rank 88 fleet audit): handle() passes consumeUses=false (gate only — the
// picker-open leg is zero-write, a cancelled pick wastes nothing);
// confirmMantleOfInspiration() passes consumeUses=true (gate + decrement at
// confirm, the ONE spend leg for the whole press). W1(a) minimum-1 floor
// (owner ruling, SESSION 20): uses = max(1, CHA modifier). The former raw-
// modifier gate made the uses check itself conditional — at CHA≤0 the check
// was silently skipped and Mantle of Inspiration had unlimited uses. The
// disk row spends one Bardic Inspiration use per activation, and every bard
// has at least one. Returns a refusal popup, or null when the use may be
// spent (decremented when consumeUses).
async function mantleUsesGate(action, playerStats, campaignName, consumeUses) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const usesMax = Math.max(1, getAbilityModifier(playerStats, 'Charisma'));

    const currentUses = Number(getRuntimeValue(playerName, 'bardicInspirationUses') ?? usesMax);

    // NaN-GATE validate-first guard (fixpass#18 family idiom, radianceOfDawn/
    // zealousPresence siblings): the resolver coerces a non-numeric
    // bardicInspirationUses bucket to NaN through Number(), and `NaN <= 0` is
    // FALSE — the gate below would PASS and the spend would write NaN−1. The
    // default leg is provably finite (max(1, CHA mod)), so non-finite can
    // ONLY be a corrupt stored bucket. Refuse loudly naming the defect with
    // the leg's own popup, ZERO writes, no refusal-log row (a corrupt store
    // is NOT a uses-exhausted row). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[mantleOfInspiration] Refusing Bardic Inspiration spend — stored bardicInspirationUses is not a finite number:', playerName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no uses remaining. Recharges on a Long Rest.`,
                automation: auto,
            },
        };
    }

    if (currentUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-Bardic-uses
        // refusal was popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no uses remaining. Recharges on a Long Rest.`,
                automation: auto,
            },
        };
    }

    if (consumeUses) {
        await setRuntimeValue(playerName, 'bardicInspirationUses', currentUses - 1, campaignName);
    }
    return null;
}

export async function handleMantleOfInspiration(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): the
    // picker-open leg GATES ONLY — zero writes. The decrement lives in
    // confirmMantleOfInspiration (mantleUsesGate consumeUses=true), so a
    // cancelled pick (onSkip) wastes nothing.
    const refusal = await mantleUsesGate(action, playerStats, campaignName, false);
    if (refusal) return refusal;

    const bardicDieSize = getBardicDieSize(playerStats);
    // Owner ruling 1.5 validate-first refusal (the resolver already fired the
    // loud console.error): defect-naming popup, ZERO writes (no temp HP, no
    // stamps, no expirations, no log row — a missing/corrupt die is NOT a
    // feature row), before the roll and every write below.
    if (bardicDieSize === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: the stored Bardic Inspiration die is missing or corrupt — the temp HP could not be rolled. Nothing changed.`,
                automation: auto,
            },
        };
    }
    // Owner ruling 2026-12-19 Q4 (FIELD-AWARE, #758 class): the row's
    // tempHpExpression ('2 * bardic_inspiration_die') is the ONE canonical
    // amount shape — the former hardcoded 2*dieRoll yields to the row. The
    // lane ROLLS the Bardic Inspiration die (the row's own description: "two
    // times the number rolled"), and the rolled face binds to the token
    // through the house extraTokens idiom (healerKit precedent,
    // healingHandler.js:882-888) — the evaluator's raw bardic_inspiration_die
    // value is the die SIZE, never the roll. Unresolvable → loud refusal with
    // nothing spent (NO-FALLBACK: no hardcoded amount).
    const dieRoll = rollDie(bardicDieSize);
    const resolvedExpression = resolveDiceExpression(auto.tempHpExpression, playerStats, undefined, { bardicDie: dieRoll });
    const tempHp = evaluateAutoExpression(resolvedExpression, playerStats);
    if (!Number.isFinite(tempHp) || tempHp <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Could not calculate temp HP (${auto.tempHpExpression}).`,
                automation: auto,
            },
        };
    }

    // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): NO spend
    // here — the picker-open leg is zero-write. The decrement lives in
    // confirmMantleOfInspiration (mantleUsesGate consumeUses=true).

    const chaMod = getAbilityModifier(playerStats, 'Charisma');
    const maxTargets = Math.max(1, chaMod);

    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = combatSummary?.creatures
        ? combatSummary.creatures
            .map(c => ({ name: c.name }))
        : [];

    return {
        type: 'modal',
        modalName: 'mantleOfInspirationTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            tempHp,
            dieRoll,
            bardicDieSize,
            maxTargets,
        },
    };
}

export async function confirmMantleOfInspiration({ action, playerStats, campaignName, selectedTargets, dieRoll, bardicDieSize, tempHp }) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const finalTargets = (selectedTargets || []).slice(0, Math.max(1, getAbilityModifier(playerStats, 'Charisma')));

    // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): this is
    // the ONE spend leg for the whole press — handleMantleOfInspiration
    // gates only, so a cancelled pick wastes nothing. FT-046 slice-then-gate
    // (owner ruling 2026-12-17; siblings confirmZealousPresence /
    // confirmEncouragingSong / activateNaturesSanctuary): the spend AND the
    // per-target grants gate on a NON-EMPTY target slice — a zero-target
    // confirm spends no Bardic Inspiration use. The gate re-reads the bucket
    // fresh at confirm (the picker dwell may have drained it — the
    // confirmVitalityOfTheTree re-gate precedent).
    if (finalTargets.length > 0) {
        const refusal = await mantleUsesGate(action, playerStats, campaignName, true);
        if (refusal) return refusal;
    }

    for (const targetName of finalTargets) {
        setTempHp(targetName, tempHp, campaignName);
        setRuntimeValue(targetName, 'inspiringMovementNoOA', true, campaignName);
        addExpiration({ attackerName: playerName, targetName, effects: [
            { type: 'inspiring_movement_no_oa' }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
    }

    const targetList = finalTargets.length > 0 ? finalTargets.join(', ') : 'no targets selected';
    const targetDetail = finalTargets.length > 0 ? ` Each target can use their Reaction to move up to their Speed without provoking Opportunity Attacks.` : '';
    const description = `${action.name}: Rolled ${dieRoll} (1d${bardicDieSize}), granting ${tempHp} temporary hit points to ${targetList}.${targetDetail}`;

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): PER-TARGET grant rows — the temp_hp class stamps ONE recipient per
    // row; the event's roll details ride each row's description. The popup
    // keeps the summary.
    for (const targetName of finalTargets) {
        await addEntry(campaignName, {
            type: 'temp_hp',
            targetName,
            amount: tempHp,
            sourceName: action.name,
            description: `${playerName} grants ${tempHp} temporary hit points to ${targetName} from ${action.name} (rolled ${dieRoll} on 1d${bardicDieSize}).`,
        }).catch((e) => { console.error("[tempHpBuffHandler:log-error]", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

export async function grantTempHpOnRage(action, playerStats, campaignName) {
    const auto = action.automation;
    if (!auto.triggerOnRage) return 0;

    const tempHpExpression = auto.tempHpExpression || '';
    if (!tempHpExpression) return 0;

    const amount = evaluateAutoExpression(tempHpExpression, playerStats);
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return 0;

    setTempHp(playerStats.name, amount, campaignName);

    return amount;
}

function rollDiceExpression(expr, playerStats) {
    if (!expr) return null;
    const resolved = evaluateAutoExpression(expr, playerStats);
    if (typeof resolved === 'number') return resolved;
    if (typeof resolved !== 'string') return null;
    const match = resolved.match(/^(\d+)d(\d+)$/);
    if (!match) return null;
    const [, count, sides] = match;
    let total = 0;
    for (let i = 0; i < parseInt(count, 10); i++) {
        total += rollDie(parseInt(sides, 10));
    }
    return total;
}

export async function handleVitalityOfTheTree(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // CLA-378: gate the offer on a live Rage buff + the turn-start availability flag.
    const activeBuffs = Array.isArray(getRuntimeValue(playerName, 'activeBuffs', campaignName))
        ? getRuntimeValue(playerName, 'activeBuffs', campaignName)
        : [];
    const rageActive = isRageActive(activeBuffs);
    const offerAvailable = !!getRuntimeValue(playerName, 'vitalityOfTheTreeAvailable', campaignName);
    if (!rageActive || !offerAvailable) {
        const reason = !rageActive
            ? 'requires Rage to be active.'
            : 'can only be used at the start of your turns while raging.';
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'vitality_of_the_tree_refused',
            characterName: playerName,
            name: action.name,
            description: `${action.name} refused — ${reason}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[vitalityOfTheTree] Error logging refusal:', e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: reason,
                automation: auto,
            },
        };
    }

    const currentRound = getCurrentCombatRound(campaignName);
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record.
    const rageActivationRound = getRuntimeValue(playerName, 'vitalityOfTheTreeRageRound');

    const roundsElapsed = currentRound - (rageActivationRound?.round ?? currentRound);
    // CLA-378: RAW is one creature per turn — clamp maxTargets to 1 code-side.
    const maxTargets = 1;

    const tempHpAmount = rollDiceExpression(auto.ongoingHealingExpression, playerStats);
    if (!Number.isFinite(tempHpAmount) || tempHpAmount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Could not calculate temp HP (${auto.ongoingHealingExpression}).`,
                automation: auto,
            },
        };
    }

    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = combatSummary?.creatures
        ? combatSummary.creatures.map(c => ({ name: c.name }))
        : [];

    if (roundsElapsed <= 0) {
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'vitality_of_the_tree_refused',
            characterName: playerName,
            name: action.name,
            description: `${action.name} refused — this is the same round your Rage activated.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[vitalityOfTheTree] Error logging refusal:', e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: No creatures can be selected yet — this is the same round your Rage activated.`,
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'vitalityOfTheTreeTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            tempHp: tempHpAmount,
            maxTargets,
        },
    };
}

export async function confirmVitalityOfTheTree({ action, playerStats, campaignName, selectedTargets, tempHp }) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // CLA-378: re-gate at confirm — Rage may have ended between opening the picker and confirming.
    const activeBuffs = Array.isArray(getRuntimeValue(playerName, 'activeBuffs', campaignName))
        ? getRuntimeValue(playerName, 'activeBuffs', campaignName)
        : [];
    const rageActive = isRageActive(activeBuffs);
    if (!rageActive) {
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'vitality_of_the_tree_refused',
            characterName: playerName,
            name: action.name,
            description: `${action.name} refused — requires Rage to be active.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[vitalityOfTheTree] Error logging refusal:', e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Requires Rage to be active. No temp HP granted.`,
                automation: auto,
            },
        };
    }

    // CLA-378: RAW — one creature per turn; clamp maxTargets to 1 code-side.
    const cap = 1;
    const rangeFt = rangeToFeet(auto.healingRange || '10 ft');

    const granted = [];
    for (const targetName of (selectedTargets || []).slice(0, cap)) {
        if (targetName === playerName) {
            await addEntry(campaignName, {
                type: 'automation',
                automationType: 'vitality_of_the_tree_refused',
                characterName: playerName,
                name: action.name,
                description: `${action.name} refused — you must choose another creature.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[vitalityOfTheTree] Error logging refusal:', e); });
            continue;
        }
        const inRange = await isWithinRange(playerName, targetName, rangeFt);
        if (!inRange) {
            await addEntry(campaignName, {
                type: 'automation',
                automationType: 'vitality_of_the_tree_refused',
                characterName: playerName,
                name: action.name,
                description: `${action.name} refused — ${targetName} is not within ${rangeFt} feet.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[vitalityOfTheTree] Error logging refusal:', e); });
            continue;
        }
        setTempHp(targetName, tempHp, campaignName);
        granted.push(targetName);
    }

    if (granted.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: No targets granted.`,
                automation: auto,
            },
        };
    }

    // CLA-378: record attribution on the rage anchor so the rage-end branch strips exactly
    // these allies' THP, and spend the once-per-turn availability (single merged write).
    const round = getCurrentCombatRound(campaignName);
    const existing = Array.isArray(getRuntimeValue(playerName, 'vitalityOfTheTreeGrantedTargets', campaignName))
        ? getRuntimeValue(playerName, 'vitalityOfTheTreeGrantedTargets', campaignName)
        : [];
    await setRuntimeObject(playerName, {
        vitalityOfTheTreeGrantedTargets: [...existing, ...granted.map(t => ({ target: t, amount: tempHp, round }))],
        vitalityOfTheTreeAvailable: false,
    }, campaignName);

    const targetList = granted.join(', ');
    const description = `${action.name}: Granted ${tempHp} temporary hit points to ${targetList}.`;

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): PER-TARGET grant rows over the granted targets — the temp_hp class
    // stamps ONE recipient per row (the summary-row shape can't carry the
    // family's stamps). The popup keeps the summary.
    for (const grantedName of granted) {
        await addEntry(campaignName, {
            type: 'temp_hp',
            targetName: grantedName,
            amount: tempHp,
            sourceName: action.name,
            description: `${playerName} grants ${tempHp} temporary hit points to ${grantedName}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[vitalityOfTheTree] Error logging to campaign log:', e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

async function handleBolsteringTreats(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const treatUsesKey = 'chefBolsteringTreats';
    const craftCount = auto.craftCount === 'proficiency_bonus'
        ? (playerStats.proficiency || 0)
        : evaluateAutoExpression(auto.craftCount, playerStats);

    const tempHpAmount = auto.tempHpExpression === 'proficiency_bonus'
        ? (playerStats.proficiency || 0)
        : evaluateAutoExpression(auto.tempHpExpression, playerStats);

    if (!Number.isFinite(tempHpAmount) || tempHpAmount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Could not calculate temp HP.`,
                automation: auto,
            },
        };
    }

    const currentTreats = Number(getRuntimeValue(playerName, treatUsesKey) ?? craftCount);
    if (currentTreats <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: No treats remaining. Craft more with 1 hour of work or after a Long Rest.`,
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, treatUsesKey, currentTreats - 1, campaignName);

    setTempHp(playerName, tempHpAmount, campaignName);

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
    // digest #7; ruling 4.5 conversion): temp HP is neither the heal hp_change
    // family nor a bare ability_use — the treat grant rides temp_hp with the
    // family's canonical stamps (the CharBonusActions UI door logs the same
    // shape for its lane; this is the automation-dispatch door's row).
    await addEntry(campaignName, {
        type: 'temp_hp',
        targetName: playerName,
        amount: tempHpAmount,
        sourceName: action.name,
        description: `${playerName} ate a bolstering treat, gaining ${tempHpAmount} temporary hit points.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[tempHpBuffHandler:log-error]', e); });

    const description = `${action.name}: Ate a bolstering treat, gaining ${tempHpAmount} temporary hit points. (${currentTreats - 1} treat${currentTreats - 1 !== 1 ? 's' : ''} remaining).`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

export function craftBolsteringTreats(playerStats, campaignName) {
    const treatUsesKey = 'chefBolsteringTreats';
    const craftCount = playerStats.proficiency || 0;
    setRuntimeValue(playerStats.name, treatUsesKey, craftCount, campaignName);
}
