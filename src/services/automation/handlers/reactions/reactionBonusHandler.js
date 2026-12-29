import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { spendSorceryPoints, getCurrentSorceryPoints } from '../../../../hooks/combat/useMetamagic.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getClassFeatures } from '../../../../services/character/classFeatures.js';
import { executeHandler } from '../../index.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { toggleBuff, isBuffActive } from '../../common/buffToggle.js';
import { findAttackRollAgainstTarget } from '../../common/damageRollback.js';
import { parseMagicItemName } from '../../../rules/core/attackWeaponUtils.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    if (auto.effect === 'miss_on_failed_save') {
        return handleUnbreakableMajesty(action, playerStats, campaignName);
    }

    if (auto.effect === 'bonus_or_penalty_choice') {
        return handleBendFate(action, playerStats, campaignName, _mapName);
    }

    if (auto.effect === 'ac_bonus') {
        return handleAcBonus(action, playerStats, campaignName);
    }

    if (auto.effect === 'zero_on_success_half_on_fail_for_mount') {
        return handleLeapAside(action, playerStats, campaignName);
    }

    if (auto.effect === 'redirect_attack_to_self') {
        return handleVeer(action, playerStats, campaignName);
    }

    return handleInspiringMovement(action, playerStats, campaignName, _mapName);
}

function resolveMaxSorceryPoints(playerStats) {
    const featureMaxSP = playerStats.automation?.specialActions?.find(a => a.name === 'Sorcery Points')?.uses || 0;
    return featureMaxSP || (getClassFeatures(playerStats)?.maxSorceryPoints || 0);
}

async function handleBendFate(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Bend Luck';

    const maxSP = resolveMaxSorceryPoints(playerStats);
    const currentSP = getCurrentSorceryPoints(playerName, maxSP);

    if (currentSP < 1) {
        return infoPopup(featureName, `${featureName}: No Sorcery Points available. Requires 1 Sorcery Point.`, auto);
    }

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);


    if (!lastAttack) {
        return infoPopup(featureName, `${featureName}: No recent D20 test found. Bend Luck can only be used shortly after a creature rolls a d20.`, auto);
    }

    if (lastAttack.targetName === playerName) {
        return infoPopup(featureName, `${featureName} can only be used on another creature, not yourself.`, auto);
    }

    const d4Roll = rollExpression('1d4');
    if (!d4Roll) {
        return infoPopup(featureName, `${featureName}: Roll failed.`, auto);
    }

    const attackerName = lastAttack.attackerName;
    const rollType = lastAttack.rollType || 'attack';
    const isAttack = rollType === 'attack';
    const isSave = rollType === 'save' || (rollType === 'attack' && lastAttack.saveDc != null && lastAttack.saveResult != null);
    const isCheck = rollType === 'check' || rollType === 'skill';

    const { eventLabel, hitStatus, saveStatus } = describeBendFateEvent(lastAttack, attackerName, isAttack, isCheck, isSave);

    return {
        type: 'modal',
        modalName: 'bendFateChoice',
        payload: {
            action,
            playerStats,
            campaignName,
            d4Roll,
            lastAttack,
            attackerName,
            eventLabel,
            hitStatus,
            saveStatus,
            isAttack,
            isSave,
            isCheck,
        },
    };
}

function describeBendFateEvent(lastAttack, attackerName, isAttack, isCheck, isSave) {
    let eventLabel;
    if (isAttack) {
        eventLabel = `Attack by ${attackerName}`;
    } else if (isCheck) {
        eventLabel = `${lastAttack.checkName || 'Ability check'} by ${attackerName}`;
    } else {
        const saveLabel = lastAttack.saveType ? lastAttack.saveType.toUpperCase() : 'Save';
        eventLabel = `${saveLabel} by ${attackerName}`;
    }

    const originalTotal = (lastAttack.d20 || 0) + (lastAttack.bonus || 0);
    // effectiveAc-precedence (item #15): the modal's Hit/Miss face must judge the
    // SAME resolved AC the reversal adjudicates (shiftAttackOutcome) — effective
    // AC first (cover/slow/warding folded), targetAc as base fallback.
    const ac = lastAttack.effectiveAc ?? lastAttack.targetAc;
    const hitStatus = isAttack && ac != null
        ? (originalTotal >= ac ? 'Hit' : 'Miss')
        : null;
    const saveStatus = isSave && lastAttack.saveDc != null
        ? (originalTotal >= lastAttack.saveDc ? 'Success' : 'Failure')
        : null;

    return { eventLabel, hitStatus, saveStatus };
}

// Hit→Miss reversal: undo the original damage (if any) via healing.
async function undoHitDamage(cs, lastAttack, campaignName) {
    // fixpass#657 (the #628 family law + #637's precedent at
    // reactionDamageHandler:1054 + #655's FACE 1 portent twin): the undo
    // restores what the engine ACTUALLY APPLIED — the honest stamp every
    // damage-lane producer carries (storeDamageLastAttack's
    // `actualDamage: appliedDamage ?? 0`, handlePlainDamage.js:577-590;
    // applyDamage's recordActualDamageInLastAttack stamps the post-ward value
    // at :1332) and the undo module's own contract heals (damageRollback.js:314,
    // actualDamage-first). The old `primaryDamage || rawDamage || 0` read the
    // PRE-APPLICATION total: on a resisted hit it healed more than the target
    // lost, and on a refused/immune hit (raw > 0, applied 0) it fabricated a
    // heal out of damage that was never applied. Absent reads as honest 0 →
    // no undo (nothing was applied).
    const appliedDamage = lastAttack.actualDamage ?? 0;
    if (appliedDamage > 0) {
        const healResult = applyHealingToTarget(cs, lastAttack.targetName, appliedDamage, campaignName);
        if (healResult) {
            return ` → The attack now misses! Undid ${healResult.actualHeal} damage.`;
        }
    }
    return ' → The attack now misses!';
}

// Miss→Hit reversal: roll and apply the original damage formula.
// fixpass#1142 (S80 face [a]): the typeless-record stamp restoration is a
// file-local helper (the resolveBardicInspirationDie extraction idiom — stays
// under the eslint depth/complexity ratchet).
async function restoreTypelessReversalStamp(lastAttack, campaignName) {
    const record = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (record) {
        await setRuntimeValue('campaign', 'lastAttack', { ...record, damageTypes: [] }, campaignName);
    } else {
        console.error('[reactionBonusHandler] Typeless reversal record read-back missing — the lastAttack damageTypes stamp could not be restored to honest []:', lastAttack.targetName);
    }
}

async function applyNewHitDamage({ cs, action, lastAttack, playerName, attackerName, campaignName }) {
    let outcomeNote = ' → The attack now hits!';
    const damageFormula = lastAttack.damageFormula;
    if (damageFormula) {
        const dmgResult = rollExpression(damageFormula);
        if (dmgResult && dmgResult.total > 0) {
            const characters = [action._playerStats || { name: playerName }];
            // fixpass#630 (census :1163): ASYNC engine (applyDamage.js:1286) —
            // un-awaited, `appliedDmg.finalDamage` read a Promise, so the note
            // rendered "Rolled undefined damage." in production. Awaited, the
            // gate skips on refusal (null) and the note carries the real value.
            // fixpass#1142 (S80 face [a] — the #658/#661 honest-absence idiom):
            // the `[damageType || 'unknown']` fabrication is RETIRED. A real
            // type rides byte-identically; an ABSENT type (the typeless-record
            // family — monster save rows stamping damageType: null per the #658
            // canon) rides as the bare single-entry array, which the engine's
            // classifyDamageTypeDetails skips (applyDamage.js:66) — nothing
            // resists "nothing", mechanically identical to the old fabricated
            // 'unknown'. The filter(Boolean) empty-list form is NOT passable
            // through this seam: the engine THROWS on an empty damageTypes
            // (computeDamageAfterResistancesWithDetails, applyDamage.js:82), and
            // the record stamp (buildLastAttackUpdate :218) persists [null] — a
            // shape #658 forbids ("honest, never [null]") that the Thought
            // Shield reader crashes on (reactionDamageHandler.js:1309). So the
            // typeless face restores the honest [] record after the apply (the
            // #661 AOE-summary overwrite shape); typed faces get zero extra
            // calls — byte-identical.
            const appliedDmg = await applyDamageToTarget(cs, lastAttack.targetName, dmgResult.total, [lastAttack.damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: attackerName });
            if (appliedDmg) {
                if (!lastAttack.damageType) {
                    await restoreTypelessReversalStamp(lastAttack, campaignName);
                }
                outcomeNote += ` Rolled ${appliedDmg.finalDamage} damage.`;
            }
        }
    }
    return outcomeNote;
}

function attackOutcomeTail(oldHit, newHit) {
    // newHit===null means the target AC is unknown — the outcome could NOT be
    // recomputed, so no HIT/MISS face may be claimed (run2#1877).
    if (newHit === null) return ' → The attack outcome could not be recomputed (AC unknown).';
    if (oldHit && newHit) return ' → The attack still hits.';
    return ' → The attack still misses.';
}

async function shiftAttackOutcome({ action, cs, lastAttack, playerName, attackerName, shift, campaignName }) {
    const { originalTotal, newTotal, modifier, diceValue, mode } = shift;
    // effectiveAc-precedence (item #15 unification): the reversal re-adjudicates
    // the SAME effective AC the attack faced (cover/slow/warding folded in — the
    // resolver's adjudicated AC); targetAc is the base fallback when no effective
    // value is present. ?? not || — a legal 0 is a VALUE on either field and never
    // falls through on falsiness; the tri-state below then renders the honest
    // AC-unknown face when both are nullish.
    const ac = lastAttack.effectiveAc ?? lastAttack.targetAc;
    const oldHit = lastAttack.hit ?? (ac != null ? originalTotal >= ac : null);
    const newHit = ac != null ? newTotal >= ac : null;

    const updatedLastAttack = {
        ...lastAttack,
        total: newTotal,
        // null newHit = AC unknown → outcome not recomputed; the original hit
        // outcome is preserved, never downgraded to unknown.
        hit: newHit ?? lastAttack.hit,
        bendFateApplied: true,
        bendFateModifier: modifier,
        bendFateD4: diceValue,
        bendFateMode: mode,
        timestamp: Date.now(),
    };
    await setRuntimeValue('campaign', 'lastAttack', updatedLastAttack, campaignName);

    // Trist discipline (run2#1877): reversals fire ONLY on a DEFINITIVE flip —
    // newHit===null (AC unknown) is not a miss, so a bonus can never roll back a
    // hit or declare "The attack now misses!".
    if (oldHit && newHit === false) return await undoHitDamage(cs, lastAttack, campaignName);
    if (!oldHit && newHit) return await applyNewHitDamage({ cs, action, lastAttack, playerName, attackerName, campaignName });
    return attackOutcomeTail(oldHit, newHit);
}

async function shiftSaveOutcome(lastAttack, shift, campaignName) {
    const { originalTotal, newTotal, modifier, diceValue, mode } = shift;
    const saveDc = lastAttack.saveDc;
    const oldSuccess = (originalTotal >= saveDc);
    const newSuccess = (newTotal >= saveDc);

    const updatedLastAttack = {
        ...lastAttack,
        total: newTotal,
        saveResult: newSuccess ? 'success' : 'failure',
        bendFateApplied: true,
        bendFateModifier: modifier,
        bendFateD4: diceValue,
        bendFateMode: mode,
        timestamp: Date.now(),
    };
    await setRuntimeValue('campaign', 'lastAttack', updatedLastAttack, campaignName);

    const targetName = lastAttack.targetName;
    const saveConditions = lastAttack.saveConditions || [];
    let outcomeNote = '';
    const conditionsAdded = [];
    const conditionsRemoved = [];

    if (oldSuccess && !newSuccess) {
        outcomeNote = ' → The save now fails!';
        for (const condKey of saveConditions) {
            const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
            const filtered = conditions.filter(c => String(c).toLowerCase() !== String(condKey).toLowerCase());
            setRuntimeValue(targetName, 'activeConditions', [...filtered, condKey], campaignName);
            conditionsAdded.push(condKey);
        }
    } else if (!oldSuccess && newSuccess) {
        outcomeNote = ' → The save now succeeds!';
        for (const condKey of saveConditions) {
            const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
            const filtered = conditions.filter(c => String(c).toLowerCase() !== String(condKey).toLowerCase());
            setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
            conditionsRemoved.push(condKey);
        }
    } else if (oldSuccess && newSuccess) {
        outcomeNote = ' → The save still succeeds.';
    } else {
        outcomeNote = ' → The save still fails.';
    }

    return { outcomeNote, conditionsAdded, conditionsRemoved };
}

function describeAttackShift(lastAttack, rollInfo, outcomeNote) {
    const { newTotal, d20, bonus, modifierLabel } = rollInfo;
    // effectiveAc-precedence (item #15) — same resolved-AC discipline as
    // shiftAttackOutcome: the display must show the SAME AC the verdict
    // adjudicated. ?? not || — a legal 0 on either field displays as 0; the '—'
    // placeholder renders ONLY when both are genuinely absent (nullish).
    const acValue = lastAttack.effectiveAc ?? lastAttack.targetAc;
    const ac = acValue ?? '—';
    // AC unknown → no HIT/MISS verdict (newTotal >= undefined would falsely read
    // MISS); the outcomeNote carries the honest not-recomputed face instead.
    const hitStatus = acValue != null ? (newTotal >= acValue ? 'HIT' : 'MISS') : null;
    const verdict = hitStatus != null ? ` → ${hitStatus}` : '';
    let description = `Attack: d20(${d20}) + ${bonus}${modifierLabel} = <strong>${newTotal}</strong> vs AC ${ac}${verdict}${outcomeNote}`;
    if (lastAttack.targetAc == null && lastAttack.effectiveAc == null && lastAttack.hit) {
        description += ` (Original was a hit)`;
    }
    return description;
}

function describeSaveShift(lastAttack, rollInfo, outcomeNote, conditionsAdded, conditionsRemoved) {
    const { newTotal, d20, bonus, modifierLabel } = rollInfo;
    const saveLabel = lastAttack.saveType ? lastAttack.saveType.toUpperCase() : 'Save';
    const dc = lastAttack.saveDc || '—';
    const saveStatus = (newTotal >= (lastAttack.saveDc || 0)) ? 'Success' : 'Failure';
    let description = `${saveLabel}: d20(${d20}) + ${bonus}${modifierLabel} = <strong>${newTotal}</strong> vs DC ${dc} → ${saveStatus}${outcomeNote}`;
    if (conditionsAdded.length > 0) {
        description += `<br/><i>Conditions applied: ${conditionsAdded.join(', ')}</i>`;
    }
    if (conditionsRemoved.length > 0) {
        description += `<br/><i>Conditions removed: ${conditionsRemoved.join(', ')}</i>`;
    }
    return description;
}

function buildD20ModifierDescription({ lastAttack, rollInfo, outcomeNote, conditionsAdded, conditionsRemoved, isAttack, isSave }) {
    const { diceValue, mode, modifierLabel, newTotal, d20, bonus } = rollInfo;
    let description = `Target: ${lastAttack.attackerName}<br/>`;
    description += `Rolled <b>${diceValue}</b><br/>`;
    description += `Applied as <b>${mode}</b>: <b>${modifierLabel}</b><br/><br/>`;

    if (isAttack) {
        return description + describeAttackShift(lastAttack, rollInfo, outcomeNote);
    }
    if (isSave) {
        return description + describeSaveShift(lastAttack, rollInfo, outcomeNote, conditionsAdded, conditionsRemoved);
    }
    return description + `${lastAttack.checkName || 'Check'}: d20(${d20}) + ${bonus}${modifierLabel} = <strong>${newTotal}</strong>${outcomeNote}`;
}

function classifyD20RollType(lastAttack) {
    const rollType = lastAttack.rollType || 'attack';
    return {
        rollType,
        isAttack: rollType === 'attack',
        isSave: rollType === 'save' || (rollType === 'attack' && lastAttack.saveDc != null && lastAttack.saveResult != null),
        isCheck: rollType === 'check' || rollType === 'skill',
    };
}

export async function applyD20Modifier({ action, playerName, campaignName, diceValue, lastAttack, mode, options }) {
    const featureName = options.featureName || 'Modify D20';
    const auto = action.automation;

    const d20 = lastAttack.d20 || 0;
    const bonus = lastAttack.bonus || 0;
    const originalTotal = d20 + bonus;
    const modifier = mode === 'bonus' ? diceValue : -diceValue;
    const newTotal = originalTotal + modifier;

    const cs = await getCombatContext(campaignName);
    const attackerName = lastAttack.attackerName;
    const { isAttack, isSave, isCheck } = classifyD20RollType(lastAttack);

    const modifierLabel = modifier >= 0 ? `+${modifier}` : `${modifier}`;
    let outcomeNote = '';
    let conditionsAdded = [];
    let conditionsRemoved = [];

    const shift = { originalTotal, newTotal, modifier, diceValue, mode };
    let committed = false;

    if (isAttack && cs) {
        outcomeNote = await shiftAttackOutcome({ action, cs, lastAttack, playerName, attackerName, shift, campaignName });
        committed = true;
    } else if (isSave && cs) {
        const saveShift = await shiftSaveOutcome(lastAttack, shift, campaignName);
        outcomeNote = saveShift.outcomeNote;
        conditionsAdded = saveShift.conditionsAdded;
        conditionsRemoved = saveShift.conditionsRemoved;
        committed = true;
    } else if (isCheck) {
        const updatedLastAttack = {
            ...lastAttack,
            total: newTotal,
            bendFateApplied: true,
            bendFateModifier: modifier,
            bendFateD4: diceValue,
            bendFateMode: mode,
            timestamp: Date.now(),
        };
        await setRuntimeValue('campaign', 'lastAttack', updatedLastAttack, campaignName);
        outcomeNote = ` New total: ${newTotal}.`;
        committed = true;
    }

    // Spend is PAIRED with a commit: every caller's onSpent pays a resource
    // (Bend Luck: 1 Sorcery Point), so it fires ONLY when a branch above
    // committed. The uncommitted face — an attack/save roll with null combat
    // context, or a roll type matching no branch — commits nothing, so it
    // refuses with ZERO spend and ZERO writes. This lane's pre-commit refusal
    // idiom is popup-only (handleBendFate gates: no log row), so the 'used'
    // row below must not fire either — no commit, no 'used' row.
    if (!committed) {
        return infoPopup(featureName, `${featureName}: This roll can no longer be modified.`, auto);
    }

    if (options.onSpent) {
        options.onSpent();
    }

    const logConditions = (arr, verb) => {
        if (arr.length === 0) return '';
        return ` ${verb}: ${arr.join(', ')}.`;
    };

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} on ${attackerName}. Dice: ${diceValue}. Applied as ${mode}. ${attackerName}'s roll: d20(${d20}) + ${bonus} = ${originalTotal} → ${newTotal}. Outcome: ${outcomeNote.replace(' → ', '')}.${logConditions(conditionsAdded, 'Added')}${logConditions(conditionsRemoved, 'Removed')}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[${featureName}] Error:`, e); });

    const rollInfo = { diceValue, mode, modifierLabel, newTotal, d20, bonus };
    const description = buildD20ModifierDescription({ lastAttack, rollInfo, outcomeNote, conditionsAdded, conditionsRemoved, isAttack, isSave });

    return infoPopup(featureName, description, auto);
}

export async function applyBendFateChoice({ action, playerStats, campaignName, d4Roll, lastAttack, mode }) {
    const playerName = playerStats.name;
    const d4Value = typeof d4Roll === 'object' ? d4Roll.total : d4Roll;
    action._playerStats = playerStats;
    return applyD20Modifier({
        action, playerName, campaignName, diceValue: d4Value, lastAttack, mode,
        options: {
            featureName: action.name || 'Bend Luck',
            logDescription: `${playerName} used ${action.name || 'Bend Luck'}`,
            onSpent: () => spendSorceryPoints(playerName, 1, campaignName, getClassFeatures(playerStats)?.maxSorceryPoints || 0),
        },
    });
}

function hasEquippedFinesseWeapon(playerStats) {
    const equipped = playerStats.inventory?.equipped || [];
    for (const itemName of equipped) {
        if (!itemName || typeof itemName !== 'string') continue;
        const { baseName } = parseMagicItemName(itemName);
        const item = playerStats.equipment?.find(e => e.name === baseName);
        if (!item) continue;
        const properties = item.properties || [];
        if (properties.some(p => p.toLowerCase() === 'finesse')) return true;
    }
    return false;
}

async function resolveAcBonusMissDescription(buffName, attackResult, prof, campaignName, playerName) {
    const { d20, bonus, targetAc, effectiveAc, rawDamage, attackerName } = attackResult.attackEvent;
    const rollTotal = d20 + bonus;
    // effectiveAc-precedence (item #15, gloriousDefenseHandler sibling canon): the
    // buff stacks on the AC the attack actually faced — the EFFECTIVE AC (cover/
    // warding folded), targetAc as base fallback — never on the base AC alone,
    // which would judge the buffed AC lower than the book's.
    const ac = effectiveAc ?? targetAc;
    const newAc = ac != null ? ac + prof : null;
    const wouldMiss = ac != null && (rollTotal < newAc);

    let description = `${buffName} activated — +${prof} AC until start of your next turn.`;
    let healAmount = 0;

    if (wouldMiss && attackerName && rawDamage > 0) {
        const cs = await getCombatContext(campaignName);
        if (cs) {
            const healResult = applyHealingToTarget(cs, playerName, rawDamage, campaignName);
            if (healResult?.actualHeal != null) {
                healAmount = healResult.actualHeal;
            }
        }
        if (healAmount > 0) {
            description += ` The attack misses! (Roll ${rollTotal} < AC ${newAc}) — ${healAmount} HP healed.`;
        } else {
            description += ` The attack misses! (Roll ${rollTotal} < AC ${newAc})`;
        }
    } else if (wouldMiss) {
        description += ` The attack misses! (Roll ${rollTotal} < AC ${newAc})`;
    } else if (newAc != null) {
        description += ` The attack still hits. (Roll ${rollTotal} >= AC ${newAc})`;
    } else {
        // run2#1877 discipline (this file's own attackOutcomeTail law): a nullish
        // resolved AC (effectiveAc AND targetAc both absent) means the outcome
        // CANNOT be judged — "still hits" is reserved for a COMPUTED hit, never
        // an unknown AC (the reachable producer: save-lane
        // lastAttack records carry NO targetAc and findAttackRollAgainstTarget does
        // not filter rollType). Honest face per the fleet idiom — the '—' AC
        // placeholder (describeAttackShift; sibling gloriousDefenseHandler
        // buildOutcomeDescription renders the identical null-tristate shape) — with
        // no fabricated verdict claim.
        description += ` The attack outcome could not be determined (AC unknown). (Roll ${rollTotal} vs AC —)`;
    }

    return description;
}

async function handleAcBonus(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const buffName = action.name;
    // No-fallback law (B5-13 / charter Class A — the PB-tail family): the
    // retired `proficiency || 0` tail LAUNDERED a corrupt/missing PB into the
    // Defensive Duelist's two game-state-reaching faces: the acBonus stored on
    // the buff row (display-only consumers — the resolving AC lanes re-derive
    // from playerStats.proficiency), and — load-bearing — the miss verdict
    // (newAc = ac + prof → wouldMiss) that gates applyHealingToTarget's HP
    // write + the outcome log in resolveAcBonusMissDescription. PB derives
    // from level (+2..+6 — never 0 or absent), so a sheet missing it is
    // corrupt-only. No rules-true fallback → FAIL CLOSED: loud console.error +
    // defect-naming popup BEFORE any write (no toggleBuff, no expiration, no
    // heal, no log row). ZERO writes, NO refusal-log row (W13-A/PP143: a
    // corrupt character row is NOT a feature-refusal row). attackRiderHandler
    // resolveShieldBashSaveDc twin (Number-normalized positive-integer PB).
    const prof = Number(playerStats.proficiency);
    if (!Number.isInteger(prof) || prof <= 0) {
        console.error('[reactionBonusHandler] Refusing Defensive Duelist — proficiency bonus missing/corrupt (corrupt character row; never fabricate the AC bonus or the miss verdict):', playerName, playerStats.proficiency);
        return infoPopup(buffName, `${buffName} could not be used — your proficiency bonus is missing or invalid. Nothing was spent.`, auto);
    }

    // Check for Finesse weapon in equipped items
    if (!hasEquippedFinesseWeapon(playerStats)) {
        return infoPopup(buffName, `You must be wielding a Finesse weapon to use ${buffName}.`, auto);
    }

    // Check lastAttack — was the player the target?
    const attackResult = await findAttackRollAgainstTarget(playerName, campaignName);

    if (!attackResult.attackEvent) {
        return infoPopup(buffName, `No recent attack targeting ${playerName} to react to.`, auto);
    }

    // Pre-check BEFORE the toggle (buffHandler.js:243 isBuffActive idiom): the
    // "already active" face must return WITHOUT mutating state — the old
    // toggle-first order REMOVED the standing buff and then claimed it was
    // still active (copy said active while the state was off).
    if (isBuffActive(playerName, buffName, campaignName)) {
        return infoPopup(buffName, `${buffName} is already active.`, auto);
    }

    // Toggle buff ON (the pre-check guarantees it was not active)
    toggleBuff(playerName, buffName, { ...auto, effect: 'defensive_duelist', acBonus: prof }, campaignName);

    // Set expiration — auto-removes at start of next turn
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_active_buff', buffName }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

    // Check if hit would become miss
    const description = await resolveAcBonusMissDescription(buffName, attackResult, prof, campaignName, playerName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: buffName,
        description,
    }).catch((e) => { console.error(`[${buffName}] Error:`, e); });

    // ledger #21 Design I — the Defensive Duelist buff COMMITTED (toggled on +
    // expiration armed); the resolution marker charges the reaction. The finesse /
    // no-attack / already-active refusals above stay unmarked (no charge).
    return infoPopup(buffName, description, auto, { resolved: true });
}

// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — 1 round = 6 seconds):
// the live producer is the Unbreakable Majesty class row (2024 classes.json,
// Bard/College of Glamour): "duration": "1_minute" — ≥1 MINUTE ⇒ the canonical
// FINITE minutes×10 count (1×10 = 10 rounds) carrying the until:'combat' sweep
// marker (expirationQueue.js:7-22; clauseDurationClock,
// zoneDurationClock.js:75-80), so a new initiative roll, short rest, or long
// rest drains it even before the count matures. The CLA-033
// parseDurationRounds() || 10 recipe is GONE IN BOTH HALVES: the minute-token-0
// laundering AND the illegal `|| 10` fabrication (postCastRiderHandler.
// riderDurationToExpiry twin, fix#31) — the authored byte is always present on
// the disk row, so an unparseable/missing duration is a producer data hole:
// LOUD throw BEFORE any state write (saveProcessing:561-566 idiom). A pure
// sub-minute 'N_rounds' authored duration still arms a plain finite clock
// (passthrough leg).
function majestyDurationToExpiry(duration) {
    const lower = String(duration || '').toLowerCase().replace(/_/g, ' ');
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    console.error(`[unbreakableMajesty] Unparseable authored duration "${duration}" — refusing to arm a fabricated clock`);
    throw new Error(`reactionBonusHandler: unparseable duration "${duration}" — expected N_rounds (finite) or a ≥1-minute combat-scoped duration`);
}

async function handleUnbreakableMajesty(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const activeKey = 'unbreakableMajestyActive';
    const wasActive = getRuntimeValue(playerName, activeKey, campaignName) === true;

    if (wasActive) {
        setRuntimeValue(playerName, activeKey, null, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} ended ${action.name}.`,
        }).catch((e) => { console.error("[reactionBonusHandler:log-error]", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} ended.`,
                automation: auto,
            },
            resolved: true, // ledger #21 Design I — toggle COMMITTED (state cleared); charges the reaction
        };
    }

    // Clock verdict resolved UP FRONT — before the flag/DC writes below (the
    // no-fallbacks law: a data-hole duration can never half-activate).
    const expiry = majestyDurationToExpiry(auto.duration);

    const chaBonus = playerStats.abilities?.find(a => a.name === 'Charisma')?.bonus || 0;
    const prof = playerStats.proficiency || 0;
    const saveDc = 8 + chaBonus + prof;

    setRuntimeValue(playerName, activeKey, true, campaignName);
    setRuntimeValue(playerName, 'unbreakableMajestySaveDc', saveDc, campaignName);

    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'unbreakable_majesty' }
    ], campaignName, rounds: expiry.rounds, until: expiry.until });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated ${action.name}. Attacks against them may miss on a failed CHA save (DC ${saveDc}).`,
    }).catch((e) => { console.error("[reactionBonusHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} activated. For ${auto.duration || '1 minute'}, the first attack per turn that hits you forces the attacker to make a CHA save (DC ${saveDc}) or the attack misses. Ends if you are Incapacitated.`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — activation COMMITTED (flag + DC + expiration); charges the reaction
    };
}

async function handleLeapAside(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Leap Aside';

    const mountName = getRuntimeValue(playerName, 'mountName', campaignName);
    if (!mountName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} requires you to be mounted. No mount is currently active.`,
                automation: auto,
            },
        };
    }

    const isNotIncapacitated = !playerStats.conditions?.some(c => {
        const cStr = typeof c === 'object' ? String(c.key || '') : String(c);
        return ['incapacitated'].includes(cStr.toLowerCase());
    });
    if (!isNotIncapacitated) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} requires you to not be Incapacitated.`,
                automation: auto,
            },
        };
    }

    const mountIsIncapacitated = getRuntimeValue(mountName, 'conditions', campaignName);
    if (mountIsIncapacitated && mountIsIncapacitated.some(c => {
        const cStr = typeof c === 'object' ? String(c.key || '') : String(c);
        return ['incapacitated'].includes(cStr.toLowerCase());
    })) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} requires your mount to not be Incapacitated.`,
                automation: auto,
            },
        };
    }

    setRuntimeValue(playerName, 'leapAsideActive', true, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} activated Leap Aside for ${mountName}. Mount takes no damage on Dex save success, half on fail.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[reactionBonus] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName} activated for ${mountName}. The mount takes no damage on a successful Dexterity saving throw, and only half damage on a failed save.`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — activation COMMITTED (flag set); charges the reaction
    };
}

async function handleVeer(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Veer';

    const mountName = getRuntimeValue(playerName, 'mountName', campaignName);
    if (!mountName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} requires you to be mounted. No mount is currently active.`,
                automation: auto,
            },
        };
    }

    const isNotIncapacitated = !playerStats.conditions?.some(c => {
        const cStr = typeof c === 'object' ? String(c.key || '') : String(c);
        return ['incapacitated'].includes(cStr.toLowerCase());
    });
    if (!isNotIncapacitated) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} requires you to not be Incapacitated.`,
                automation: auto,
            },
        };
    }

    setRuntimeValue(playerName, 'veerActive', true, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} activated Veer for ${mountName}. Attacks hitting the mount can be redirected to you.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[reactionBonus] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName} activated for ${mountName}. When an attack hits your mount, you can use your Reaction to force the attack to hit you instead.`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — activation COMMITTED (flag set); charges the reaction
    };
}

// No-fallback law (B5-13 / charter Class A — the PB-tail family): a
// proficiency-dependent `uses_expression` evaluated against a corrupt/missing
// proficiency bonus LAUNDERS the hole into a fabricated uses count. evaluateUses
// substitutes `playerStats.proficiency || 0`, so a missing PB makes the max
// compute from 0 — and that fabricated 0 then (a) fails the `usesMax > 0` entry
// gate, dropping the lane into its UNLIMITED-uses mode (free movement — a
// fabricated advantage), or (b) `dataMax || bardicMax` misroutes it into the
// tracked Bardic-Inspiration bucket. PB derives from level (+2..+6 — never 0 or
// absent), so a proficiency-bearing expression against a sheet missing it is
// corrupt-only. True when a uses_expression references proficiency_bonus AND the
// sheet's PB is missing/corrupt (Number-normalized positive-integer check — the
// handleAcBonus Defensive-Duelist guard twin). File-local helper per the
// resolveBardicInspirationDie extraction idiom — stays under the eslint
// complexity ratchet.
function hasCorruptProficiencyUses(auto, playerStats) {
    if (!auto.uses_expression || !String(auto.uses_expression).includes('proficiency_bonus')) return false;
    const prof = Number(playerStats.proficiency);
    return !Number.isInteger(prof) || prof <= 0;
}

// 2024 College of Dance data carries `resourceCost:'bardic_inspiration'` with NO
// uses/usesMax/uses_expression metadata, so fall back to the tracked Bardic
// Inspiration pool (mirrors the verified reactionDebuffHandler pattern).
// Corrupt-PB uses_expression face: refuse LOUDLY (console.error + null) BEFORE
// any uses math — no fabricated usesMax, no unlimited-mode flip, no Bardic
// misroute; the callers surface the honest feature-unavailable popup. ZERO
// writes, NO refusal-log row (W13-A/PP143: a corrupt character row is NOT a
// feature-refusal row). The legit unlimited path (NO uses_expression authored —
// the disk Inspiring Movement row) is untouched: the guard sits inside the
// uses_expression branch only. Returns null on the corrupt face; the
// { usesMax, usesKey } otherwise.
function resolveInspiringMovementUses(auto, playerStats) {
    const usesKey = auto.resourceKey || 'bardicInspirationUses';
    if (hasCorruptProficiencyUses(auto, playerStats)) {
        console.error('[reactionBonusHandler] Refusing Inspiring Movement uses resolution — uses_expression depends on proficiency_bonus but the proficiency bonus is missing/corrupt (corrupt character row; never fabricate a uses count or fall through to unlimited/Bardic-fallback):', playerStats.name, auto.uses_expression, playerStats.proficiency);
        return null;
    }
    const dataMax = auto.uses_expression
        ? evaluateUses(auto.uses_expression, playerStats)
        : (auto.usesMax ?? auto.uses ?? 0);
    const bardicMax = (auto.resourceCost === 'bardic_inspiration' && !dataMax)
        ? (playerStats?._trackedResources?.bardicInspirationUses?.max ?? 0)
        : 0;
    return { usesMax: dataMax || bardicMax, usesKey };
}

// fixpass#842 NaN-GATE TIER-2 FENCE B (lanes 4-5, SAME key): both Inspiring
// Movement legs (handleInspiringMovement's entry gate + consumeInspiringMovementUse's
// commit-time spend) read the SAME tracked-uses bucket with the SAME `?? usesMax`
// default — ONE canonical guard shape per file, extracted here instead of
// duplicated. The default leg is the uses_expression evaluator / automation-data
// fallback chain (resolveInspiringMovementUses — NOT provably finite). The
// guard is the SINGLE-operand form per the SESSION 29 wave-77 absent-stored
// ruling (digest #25 residual): a corrupt stored bucket coerces to NaN, AND —
// the divergent face the TIER-2 two-operand presence form missed (stored absent
// → first operand FALSE) — an ABSENT stored bucket flows the corrupt usesMax
// leg into currentUses the same way ('abc' → NaN, `NaN <= 0` FALSE → the zero
// gate fails open and the spend would write NaN−1 = infinite uses). The guard
// validates the resolved counter's finitude REGARDLESS of stored presence (the
// healingHandler:626 / reactionDamageHandler:181 fail-closed idiom). Corrupt
// face: loud console.error naming the defect + ZERO writes + honest refusal
// (developer guard — a corrupt pool is NOT an exhaustion face, no refusal-log
// row). Finiteness, not typeof. Returns null on the corrupt face; the finite
// currentUses otherwise.
function readInspiringMovementUses(playerName, usesKey, usesMax, campaignName) {
    const stored = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(stored ?? usesMax);
    if (!Number.isFinite(currentUses)) {
        console.error(`[reactionBonusHandler] Refusing Inspiring Movement uses gate — ${usesKey} is not a finite number (corrupt stored bucket or corrupt uses max):`, playerName, { stored, usesMax });
        return null;
    }
    return currentUses;
}

async function handleInspiringMovement(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    // Validate-first guard — see resolveInspiringMovementUses (No-fallback law,
    // the PB-tail family). Corrupt-PB uses_expression face: defect-naming
    // popup, ZERO writes, no unlimited-mode flip, no Bardic misroute, no
    // refusal-log row (the loud console.error already fired inside the resolver).
    const resolvedUses = resolveInspiringMovementUses(auto, playerStats);
    if (resolvedUses === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — your proficiency bonus is missing or invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    const { usesMax, usesKey } = resolvedUses;

    if (usesMax > 0) {
        const currentUses = readInspiringMovementUses(playerStats.name, usesKey, usesMax, campaignName);
        // Validate-first guard — see readInspiringMovementUses (one canonical
        // shape per file). Corrupt face: defect-naming popup, ZERO writes, no
        // no_uses_remaining refusal row.
        if (currentUses === null) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                    automation: auto,
                },
            };
        }
        if (currentUses <= 0) {
            // W13=G12c promotion (G11-b list): press-path zero-uses refusal was
            // popup-only; log before the popup (nothing spent).
            logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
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
    }

    const selfSpeed = playerStats.speed || 30;
    const halfSpeed = Math.floor(selfSpeed / 2);

    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = combatSummary?.creatures
        ?.filter(c => c.name !== playerStats.name)
        .map(c => ({ name: c.name, currentHp: c.currentHp, maxHp: c.maxHp, size: c.size, type: c.type })) || [];

    if (creatureTargets.length === 0) {
        const noOAs = !!auto.noOAs;
        let description = `${action.name}: You may move up to ${halfSpeed} ft (half your Speed) as a Reaction.`;
        if (noOAs) {
            description += ` This movement does not provoke Opportunity Attacks.`;
        }
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description,
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'inspiringMovementAlly',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            halfSpeed,
            noOAs: !!auto.noOAs,
            allyRange: auto.allyRange || '30 ft',
            usesMax,
            usesKey,
        },
    };
}

// Expends one tracked Bardic Inspiration use when available. Returns the
// expenditure note, '' when no spend happened (unlimited / exhausted faces),
// or null on the CORRUPT face — the caller refuses the whole activation
// (fail-closed: the loud console.error already fired inside
// readInspiringMovementUses; a corrupt bucket must not grant the movement
// for free nor fabricate an "Expended … NaN remaining" note).
async function consumeInspiringMovementUse(usesMax, usesKey, playerStats, campaignName) {
    if (usesMax <= 0) return '';
    const currentUses = readInspiringMovementUses(playerStats.name, usesKey, usesMax, campaignName);
    if (currentUses === null) return null;
    if (currentUses <= 0) return '';
    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
    return ` Expended 1 Bardic Inspiration (${currentUses - 1} remaining).`;
}

function stampInspiringMovementAlly(allyName, noOAs, playerStats, campaignName) {
    if (!allyName) return;
    setRuntimeValue(allyName, 'inspiringMovementGranted', true, campaignName);
    if (noOAs) {
        setRuntimeValue(allyName, 'inspiringMovementNoOA', true, campaignName);
        addExpiration({ attackerName: playerStats.name, targetName: allyName, effects: [
            { type: 'inspiring_movement_no_oa' }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
    }
    addExpiration({ attackerName: playerStats.name, targetName: allyName, effects: [
        { type: 'inspiring_movement_granted' }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
}

// Agile Strikes is an enemy-hit-triggered unarmed strike — only chain it
// when the bard has a legitimately resolved enemy target. Its popup is
// appended so it can never shadow the Inspiring Movement result popup.
// Owner ruling 1.5 (2026-12-21, Theme-1 die family): the `|| 6` is DELETED.
// DUAL-KEY read per ruleset — 2024 authors `bardic_die` flat on every Bard
// row, 5e authors `class_specific.bardic_inspiration_die`; the disk holds the
// per-level ladder, so the code never duplicates it and never fabricates a
// flat d6. VALIDATE-FIRST (B5-13 / charter Class A, the #935 shape): the
// authored face (first key present — undefined means absent; an authored
// null/0 IS corrupt) is Number-normalized + finite-and-positive, else loud
// console.error + null. The host skips the Agile Strikes chain on null (the
// Inspiring Movement result itself stands — a missing/corrupt die dispatches
// NO strike: zero writes, no fabricated d6 attack). Finiteness, not typeof.
// File-local resolver per the fleet idiom; extracted to stay at the
// complexity ratchet.
function resolveBardicInspirationDie(classLevel, playerStats) {
    const rawFlat = classLevel?.bardic_die;
    const rawSpecific = classLevel?.class_specific?.bardic_inspiration_die;
    const rawDie = rawFlat !== undefined ? rawFlat : rawSpecific;
    const die = Number(rawDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) {
        console.error('[reactionBonusHandler] Refusing Agile Strikes chain — Bardic Inspiration die is missing or corrupt:', playerStats.name, rawDie);
        return null;
    }
    return die;
}

async function appendAgileStrikes(description, playerStats, campaignName) {
    const passives = playerStats.automation?.passives || [];
    if (!passives.some(p => p.type === 'passive_rule' && p.effect === 'agile_strike')) {
        return description;
    }
    const cs = await getCombatContext(campaignName);
    const strikeTarget = cs ? getTargetFromAttacker(cs, playerStats.name) : null;
    if (!strikeTarget || !strikeTarget.name) return description;

    const classLevels = (playerStats.class?.class_levels ?? []);
    const classLevel = classLevels.find(cl => cl.level === playerStats.level);
    const bardicDie = resolveBardicInspirationDie(classLevel, playerStats);
    if (bardicDie === null) {
        return description;
    }
    const agileStrikeAction = {
        name: 'Agile Strikes',
        automation: {
            type: 'agile_strike',
            bardicDie: bardicDie,
        },
    };
    const strikeResult = await executeHandler(agileStrikeAction, playerStats, campaignName, null);
    if (strikeResult && strikeResult.type === 'popup' && strikeResult.payload?.description) {
        description += `<br/><br/>Agile Strikes: ${strikeResult.payload.description}`;
    }
    return description;
}

export async function applyInspiringMovement({ action, playerStats, campaignName, allyName, halfSpeed, noOAs }) {
    const auto = action.automation;
    // Validate-first guard — see resolveInspiringMovementUses (No-fallback law,
    // the PB-tail family). Corrupt-PB uses_expression face refuses the WHOLE
    // commit (fail-closed): defect-naming popup, ZERO writes (no movement
    // stamps, no expirations, no spend, no log row — the loud console.error
    // already fired inside the resolver).
    const resolvedUses = resolveInspiringMovementUses(auto, playerStats);
    if (resolvedUses === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — your proficiency bonus is missing or invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    const { usesMax, usesKey } = resolvedUses;

    const expenditureNote = await consumeInspiringMovementUse(usesMax, usesKey, playerStats, campaignName);

    // Validate-first guard — see readInspiringMovementUses. The corrupt face
    // refuses the WHOLE commit (fail-closed): defect-naming popup, ZERO
    // writes (no movement stamps, no expirations, no spend, no log row — the
    // loud console.error already fired inside the helper).
    if (expenditureNote === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    // Self no-OA grant mirrors the ally gate (stampInspiringMovementAlly):
    // no stamp, no expiration when the feature carries noOAs: false.
    if (noOAs) {
        setRuntimeValue(playerStats.name, 'inspiringMovementNoOA', true, campaignName);
        addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
            { type: 'inspiring_movement_no_oa' }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
    }

    stampInspiringMovementAlly(allyName, noOAs, playerStats, campaignName);

    let description = `${playerStats.name} used ${action.name} (Dance). `;
    description += `You move up to ${halfSpeed} ft (half your Speed) as a Reaction. `;
    if (allyName) {
        description += `${allyName} can also move up to half their Speed using their Reaction. `;
    }
    if (noOAs) {
        description += `This movement does not provoke Opportunity Attacks.`;
    }
    if (expenditureNote) {
        description += expenditureNote;
    }

    // The no-provocation claim rides the noOAs branch only — with the stamped
    // gate above, a noOAs:false use grants no no-OA state for the log to claim.
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} used ${action.name}.` + (allyName ? ` Ally: ${allyName}.` : '') + (noOAs ? ' Movement does not provoke Opportunity Attacks.' : '') + expenditureNote,
    }).catch((e) => { console.error("[reactionBonusHandler:log-error]", e); });

    description = await appendAgileStrikes(description, playerStats, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
            automation: auto,
        },
    };
}

function evaluateUses(expression, playerStats) {
    if (!expression) return 0;
    const prof = playerStats.proficiency || 0;
    const level = playerStats.level || 1;
    let expr = expression
        .replace(/proficiency_bonus/g, prof)
        .replace(/level/gi, level);
    try {
        const result = new Function(`"use strict"; return (${expr})`)();
        if (typeof result === 'number' && !isNaN(result)) return result;
    } catch (_e) { console.warn('[reactionBonus] Not a simple expression:', _e); }
    return 0;
}


