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

function resolveMeleeWeapon(playerStats) {
    const attacks = playerStats.attacks || [];
    const weapon = attacks.find(a => (a.weaponType || a.attackType) === 'melee') || attacks[0];
    if (!weapon) {
        return { attackBonus: 0, damageFormula: '1d4+0', damageType: 'Bludgeoning', weaponName: 'weapon', weaponType: 'melee' };
    }
    return {
        attackBonus: weapon.hitBonus ?? 0,
        damageFormula: weapon.damage || '1d4+0',
        damageType: weapon.damageType || 'Bludgeoning',
        weaponName: weapon.name || 'weapon',
        weaponType: weapon.weaponType || weapon.attackType || 'melee',
    };
}

async function resolveConcentrationDamage({ cs, campaignName, playerName, targetName, damageFormula, damageType, isCrit, actionName }) {
    let finalDamage = 0;
    let damageRolls = [];
    const rollResult = (isCrit ? rollExpressionDoubled : rollExpression)(damageFormula);
    const rawDamage = rollResult?.total || 0;
    damageRolls = rollResult?.rolls || [];
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    // applyDamageToTarget writes lastAttack + logs hp_change canonically.
    const applyResult = await applyDamageToTarget(cs, targetName, rawDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
    finalDamage = applyResult?.finalDamage || 0;
    if (finalDamage > 0) endInvisibilityOnHostileAction(playerName, campaignName);

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'damage',
        name: actionName,
        formula: damageFormula,
        rolls: damageRolls,
        total: rawDamage,
        damageType,
        targetName,
        finalDamage,
        isCrit,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[concentrationBonusAttackHandler:log-error]", e); });

    return { finalDamage, rawDamage, damageRolls };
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
    const concentrationSpell = auto.concentrationSpell || 'Telekinesis';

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

    // Gate on LIVE concentration: concentration is established by casting the spell
    // (spellPreparationService), not by this row.
    if (!isConcentratingOn(cs, playerName, concentrationSpell)) {
        const reason = `You are not concentrating on ${concentrationSpell}. Cast ${concentrationSpell} first.`;
        await logRefusal(reason);
        return refusal(reason);
    }

    const round = cs.round ?? 1;
    const latch = getRuntimeValue(playerName, LATCH_KEY, campaignName);
    if (isLatchedThisTurn(latch, round)) {
        const reason = 'You have already made your bonus-action weapon attack this turn.';
        await logRefusal(reason);
        return refusal(reason);
    }

    const target = getTargetFromAttacker(cs, playerName);
    const targetName = target?.name || null;
    if (!targetName) {
        const reason = 'No target selected — no attack made.';
        await logRefusal(reason);
        return refusal(reason);
    }

    const { attackBonus, damageFormula, damageType, weaponName, weaponType } = resolveMeleeWeapon(playerStats);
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
    // fixpass#312 (PP39 tri-state): never `total >= ac` with a null ac — null
    // coerces to 0 and would hit everything. A natural 1 stays a definitive
    // MISS (rules auto-miss, AC-independent); the damage gate below is
    // null-exact (no damage rolls on an unconfirmed hit).
    const hit = isAutoMiss ? false : (ac != null ? total >= ac : null);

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

    let finalDamage = 0;
    if (hit) {
        const outcome = await resolveConcentrationDamage({ cs, campaignName, playerName, targetName, damageFormula, damageType, isCrit, actionName: action.name });
        finalDamage = outcome.finalDamage;
    }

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
