import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { rollD20, rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { DEBUG_FORCE_CRIT } from '../../../ui/utils.js';

const LATCH_KEY = '_Telekinetic_Master_attack_usedRound';

// CLA-356: Telekinetic Master (Psi Warrior lv18) — "On each turn while maintaining
// Concentration, make one weapon attack as a Bonus Action." The Bonus Actions row was
// popup-only (no attack resolved). This now gates on LIVE combat concentration, refuses
// (spending nothing) when not concentrating, latches once per turn, and routes a real
// weapon attack through the damage pipeline (roll → damage → applyDamage → logs),
// mirroring bonusAttacksHandler's single-strike model.
// fixpass#312 (PP39 + PP75): a null verdict (target AC unknown — player rows on
// the combat summary carry no ac) renders the repo's null face 'N/A' (the
// shadowyDodgeHandler/warMagicSpellHandler idiom), never a MISS claim against a
// fabricated AC. damageClause needs no guard: a null hit applies no damage, so
// its falsy branch already renders the honest empty clause.
function hitLabel(isCrit, hit) {
    if (hit == null) return 'N/A';
    return isCrit ? 'CRIT' : hit ? 'HIT' : 'MISS';
}

function hitText(isCrit, hit) {
    if (hit == null) return 'N/A';
    return isCrit ? 'CRITICAL HIT' : hit ? 'HIT' : 'MISS';
}

function damageClause(hit, finalDamage, damageType) {
    return hit ? `, ${finalDamage} ${damageType} damage` : '';
}

function acLabel(ac) {
    return ac != null ? ac : '—';
}

function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim() !== '';
}

// No-fallback law (B5-13 family / charter Class A — fixpass#1027, ledger #14b):
// the `!weapon` fabrication return (attackBonus 0 / '1d4+0' / 'Bludgeoning' /
// 'weapon' / 'melee') AND the per-field `||`/`??` faces are DELETED. A
// missing/corrupt weapon row is NOT a feature row (the #935/#1006
// agileStrikeHandler resolveAgileStrikeDie + knowEnemyHandler A14 shape):
// validate-first — every field the attack rides on must be present on the row
// (the canonical buildWeaponAttack shape authors all five), else loud
// console.error + null and the host refuses honestly with ZERO state writes.
// Finiteness, not typeof, for the numeric face — a legal 0/negative hitBonus
// rides through untouched (PP48 legal-0).
function resolveMeleeWeapon(playerStats) {
    const attacks = Array.isArray(playerStats.attacks) ? playerStats.attacks : [];
    const weapon = attacks.find(a => (a.weaponType || a.attackType) === 'melee') || attacks[0];
    if (!weapon) {
        console.error('[concentrationBonusAttackHandler] Refusing — playerStats.attacks carries no weapon row:', playerStats.name, playerStats.attacks);
        return null;
    }
    const weaponType = isNonEmptyString(weapon.weaponType) ? weapon.weaponType
        : (isNonEmptyString(weapon.attackType) ? weapon.attackType : null);
    const corrupt = !Number.isFinite(weapon.hitBonus)
        || !isNonEmptyString(weapon.damage)
        || !isNonEmptyString(weapon.damageType)
        || !isNonEmptyString(weapon.name)
        || weaponType === null;
    if (corrupt) {
        console.error('[concentrationBonusAttackHandler] Refusing — weapon row carries corrupt fields (needs finite hitBonus + non-empty damage/damageType/name/weaponType):', playerStats.name, weapon);
        return null;
    }
    return {
        attackBonus: weapon.hitBonus,
        damageFormula: weapon.damage,
        damageType: weapon.damageType,
        weaponName: weapon.name,
        weaponType,
    };
}

// No-fallback law (B5-13 family / charter Class A — fixpass#1047, the A13/A14
// roll-tail family: the A13 combatSuperiorityUtils rollManeuverDie + A14
// knowEnemyHandler templates): the `rollResult?.total || 0` tail FABRICATED a
// 0-damage roll — the dice-roller contract returns NULL for an unparseable
// formula ("junk fails honestly to null" #945 — "must never fabricate a
// {total: 0} roll"), and #1027's resolveMeleeWeapon validates the damage string
// as non-EMPTY but not parseable, so a corrupt formula reaches the roller. The
// old tail then fabricated "rolled 0" into the apply call, the damage log row
// (a roll that never happened) and the popup's damage clause. Validate-first on
// the roll RESULT (A13 shape): finiteness, not truthiness — a legal total: 0
// rides through untouched. The roll runs BEFORE any state write (A13's
// roll-before-spend invariant) so a corrupt formula refuses with zero writes.
function rollConcentrationDamage({ damageFormula, isCrit }) {
    const rollResult = (isCrit ? rollExpressionDoubled : rollExpression)(damageFormula);
    const rawDamage = rollResult?.total;
    if (!Number.isFinite(rawDamage)) {
        console.error('[concentrationBonusAttackHandler] Refusing — damage roll returned no valid result (unparseable damage formula):', damageFormula, rollResult);
        return null;
    }
    // A validated roll always carries its rolls array (diceRoller's non-null
    // exits) — no `|| []` fallback face.
    return { rawDamage, rolls: rollResult.rolls };
}

// No-fallback law (B5-13 family / charter Class A — fixpass#1047, the A14
// apply-tail residual): the `applyResult?.finalDamage || 0` tail FABRICATED a
// 0-damage outcome — applyDamageToTarget's null is its documented REFUSAL
// contract (entry refusals + the fixpass#395 HP-leg stop: "the lane stops here
// — the damage is never applied"), reachable here from a negative roll total
// (isUsableRawDamage refuses negatives) or a corrupt HP face. The old tail
// laundered every refusal into "0 damage" and the lane continued (damage row,
// ability_use, latch) against the stop contract. Validate-first (A14 shape):
// null OR non-finite finalDamage refuses loudly, before the damage log row and
// every downstream write. A legal finalDamage: 0 (immunity/absorb) rides through.
async function applyConcentrationDamage({ cs, campaignName, playerName, targetName, damageFormula, damageType, damageRoll, isCrit, actionName }) {
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    // applyDamageToTarget writes lastAttack + logs hp_change canonically.
    const applyResult = await applyDamageToTarget(cs, targetName, damageRoll.rawDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
    if (applyResult == null || !Number.isFinite(applyResult.finalDamage)) {
        console.error('[concentrationBonusAttackHandler] Refusing — applyDamageToTarget returned no damage result (its null is the documented refusal contract — no HP write, no hp_change):', targetName, damageRoll.rawDamage, applyResult);
        return null;
    }
    const finalDamage = applyResult.finalDamage;
    if (finalDamage > 0) endInvisibilityOnHostileAction(playerName, campaignName);

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'damage',
        name: actionName,
        formula: damageFormula,
        rolls: damageRoll.rolls,
        total: damageRoll.rawDamage,
        damageType,
        targetName,
        finalDamage,
        isCrit,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[concentrationBonusAttackHandler:log-error]", e); });

    return { finalDamage };
}

// fixpass#312 (PP39 tri-state + PP48 legal-0): never `total >= ac` with a null ac —
// null coerces to 0 and would hit everything. A natural 1 stays a definitive
// MISS (rules auto-miss, AC-independent); the damage gate is null-exact (no
// damage rolls on an unconfirmed hit). `??`-free on purpose: a legal ac: 0
// rides through. Moved whole (comment included) so handle stays inside the
// repo's complexity budget after the #1047 damage-phase guards landed.
function resolveHitVerdict({ isAutoMiss, total, ac }) {
    if (isAutoMiss) return false;
    return ac != null ? total >= ac : null;
}

// No-fallback law (B5-13 family / charter Class A — fixpass#1047, the A13/A14
// roll-tail family): the ROLL phase runs BEFORE the lastAttack stamp (A13's
// roll-before-spend invariant — a stamped lastAttack carrying the corrupt
// damageFormula would propagate the corrupt face to every downstream
// rider/re-verify). { rejection } is the refuse-reason for the caller's
// refusal leg; { damageRoll } is the validated roll the apply phase consumes.
// The phase owns the hit/null branches so handle stays in budget.
function rollDamagePhase({ hit, damageFormula, isCrit }) {
    if (!hit) return { damageRoll: null };
    const damageRoll = rollConcentrationDamage({ damageFormula, isCrit });
    if (damageRoll == null) {
        return { rejection: 'the weapon damage roll could not be resolved — no attack was made.' };
    }
    return { damageRoll };
}

// No-fallback law (B5-13 family / charter Class A — fixpass#1047, the A14
// apply-tail residual): null is applyConcentrationDamage's refusal (it logged
// the defect loudly) — the phase hands the caller the refuse-reason BEFORE the
// attack/ability_use log rows and the latch (the bonus action is not spent).
async function applyDamagePhase({ hit, cs, campaignName, playerName, targetName, damageFormula, damageType, damageRoll, isCrit, actionName }) {
    if (!hit) return { finalDamage: 0 };
    const outcome = await applyConcentrationDamage({ cs, campaignName, playerName, targetName, damageFormula, damageType, damageRoll, isCrit, actionName });
    if (outcome == null) {
        return { rejection: 'the damage could not be applied — no attack was completed.' };
    }
    return { finalDamage: outcome.finalDamage };
}

function isConcentratingOn(cs, playerName, concentrationSpell) {
    const creature = cs.creatures?.find(c => c.name === playerName);
    return !!(creature?.concentration && creature.concentration.spell === concentrationSpell);
}

function isLatchedThisTurn(latch, round) {
    return !!latch && (latch.round ?? 0) >= round;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const concentrationSpell = auto.concentrationSpell;

    const cs = await getCombatContext(campaignName);
    if (!cs) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `No combat context found. Cannot use ${action.name}.`,
                automation: auto,
            },
        };
    }

    const refusal = (reason) => ({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name}: ${reason}`,
            automation: auto,
        },
    });

    const logRefusal = async (reason) => {
        await addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'concentration_bonus_attack_refused',
            name: action.name,
            description: `${action.name} refused — ${reason}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[concentrationBonusAttackHandler:log-error]", e); });
    };

    // The refusal idiom, single-shape (no duplication): log the refusal row +
    // return the popup. Every refusal leg in this handler rides it.
    const refuse = async (reason) => {
        await logRefusal(reason);
        return refusal(reason);
    };

    // No-fallback law (B5-13 family / charter Class A — fixpass#1027, ledger #14b):
    // the `|| 'Telekinesis'` tail FABRICATED a spell name the row never authored.
    // Both shipped rows (2024 classes.json — Psi Warrior lv18 Telekinetic Master;
    // 2024 spells.json — Swift Quiver) author concentrationSpell, so absence is a
    // corrupt-row defect, never a book-legal absence. Validate-first (#935 shape):
    // loud console.error + honest refusal, ZERO state writes — the gate below must
    // never check concentration against a fabricated spell name.
    if (!isNonEmptyString(concentrationSpell)) {
        console.error('[concentrationBonusAttackHandler] Refusing — automation row carries no concentrationSpell:', action.name, auto);
        return refuse('the automation row carries no concentration spell — the attack could not be made.');
    }

    // Gate on LIVE concentration: concentration is established by casting the spell
    // (spellPreparationService), not by this row.
    if (!isConcentratingOn(cs, playerName, concentrationSpell)) {
        return refuse(`You are not concentrating on ${concentrationSpell}. Cast ${concentrationSpell} first.`);
    }

    const round = cs.round ?? 1;
    const latch = getRuntimeValue(playerName, LATCH_KEY, campaignName);
    if (isLatchedThisTurn(latch, round)) {
        return refuse('You have already made your bonus-action weapon attack this turn.');
    }

    const target = getTargetFromAttacker(cs, playerName);
    const targetName = target?.name || null;
    if (!targetName) {
        return refuse('No target selected — no attack made.');
    }

    const weapon = resolveMeleeWeapon(playerStats);
    if (!weapon) {
        return refuse('no usable weapon attack on the character sheet — the attack could not be made.');
    }
    const { attackBonus, damageFormula, damageType, weaponName, weaponType } = weapon;
    // fixpass#312 (PP39 tri-state + PP48 legal-0): the `?? 10` FABRICATED an AC
    // of 10 — not a rules default for any creature. Player rows carry no ac on
    // the combat summary (setupCreatures stamps none; the character record is
    // the player-AC source) and this lane has no character-record fallback, so
    // the armed target row's nullish ac is legitimately reachable. `??` already
    // preserves a legal ac: 0 — the defect was purely the fabrication.
    const ac = target.ac ?? null;

    const d20Roll = rollD20();
    const total = d20Roll + attackBonus;
    const isCrit = DEBUG_FORCE_CRIT || d20Roll === 20;
    const isAutoMiss = d20Roll === 1;
    const hit = resolveHitVerdict({ isAutoMiss, total, ac });

    // No-fallback law (B5-13 family / charter Class A — fixpass#1047, the A13/A14
    // roll-tail family): the damage roll runs BEFORE the lastAttack stamp so a
    // corrupt formula refuses with ZERO writes (A13's roll-before-spend
    // invariant — a stamped lastAttack carrying the corrupt damageFormula would
    // propagate the corrupt face to every downstream rider/re-verify).
    const rollPhase = rollDamagePhase({ hit, damageFormula, isCrit });
    if (rollPhase.rejection) return refuse(rollPhase.rejection);

    // Write the attack roll into lastAttack BEFORE applyDamageToTarget so its
    // merge preserves attacker/target/hit for downstream riders + re-verify.
    await setRuntimeValue('campaign', 'lastAttack', {
        attackerName: playerName,
        targetName,
        d20: d20Roll,
        d20Rolls: [d20Roll],
        bonus: attackBonus,
        total,
        rollType: 'attack',
        hit,
        isCrit,
        isAutoMiss,
        attackName: `${action.name} (${weaponName})`,
        weaponName,
        weaponType,
        targetAc: ac,
        damageFormula,
        damageType,
        primaryDamageType: damageType,
        source: action.name,
        timestamp: Date.now(),
    }, campaignName);

    // No-fallback law (B5-13 family / charter Class A — fixpass#1047, the A14
    // apply-tail): null is the phase's refusal (applyConcentrationDamage logged
    // the defect loudly) — refuse with the popup idiom before the attack/
    // ability_use log rows and the latch; the bonus action is not spent. (The
    // lastAttack seam was stamped BEFORE the apply by the documented merge
    // ordering — the refusal stops every downstream write and log claim.)
    const applyPhase = await applyDamagePhase({ hit, cs, campaignName, playerName, targetName, damageFormula, damageType, damageRoll: rollPhase.damageRoll, isCrit, actionName: action.name });
    if (applyPhase.rejection) return refuse(applyPhase.rejection);
    const finalDamage = applyPhase.finalDamage;

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'attack',
        name: action.name,
        rolls: [d20Roll],
        total: d20Roll,
        bonus: attackBonus,
        isNatural20: d20Roll === 20,
        isNatural1: d20Roll === 1,
        targetName,
        targetAc: ac,
        damageType,
        hit,
        isCrit,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[concentrationBonusAttackHandler:log-error]", e); });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name} — bonus-action ${weaponName} attack on ${targetName}: ${hitLabel(isCrit, hit)} (${d20Roll}+${attackBonus}=${total} vs AC ${acLabel(ac)})${damageClause(hit, finalDamage, damageType)}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[concentrationBonusAttackHandler:log-error]", e); });

    await setRuntimeValue(playerName, LATCH_KEY, { round, activeCreature: playerName }, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name}: bonus-action ${weaponName} attack on ${targetName} — <b>${hitText(isCrit, hit)}</b> (${d20Roll}+${attackBonus}=${total} vs AC ${acLabel(ac)})${damageClause(hit, finalDamage, damageType)}.`,
            automation: auto,
        },
    };
}
