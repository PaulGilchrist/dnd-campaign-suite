import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

/**
 * LANE GZ (GX4=C owner ruling 2026-11-30) — Faithful Hound engine lane.
 *
 * DISK AUTHORITY — the spell lives ONLY in 5e public/data/spells.json (grep
 * census 2026-11-30: no Faithful Hound row in 2024 spells.json; a 2024 caster
 * can never learn it). Row quote:
 *   "You conjure a phantom watchdog in an unoccupied space that you can see
 *    within range, where it remains for the duration, until you dismiss it as
 *    an action, or until you move more than 100 feet away from it. The hound
 *    is invisible to all creatures except you and can't be harmed. When a
 *    Small or larger creature comes within 30 feet of it without first
 *    speaking the password … the hound starts barking loudly. The hound sees
 *    invisible creatures and can see into the Ethereal Plane. It ignores
 *    illusions. At the start of each of your turns, the hound attempts to
 *    bite one creature within 5 feet of it that is hostile to you. The hound's
 *    attack bonus is equal to your spellcasting ability modifier + your
 *    proficiency bonus. On a hit, it deals 4d8 piercing damage."
 *   duration "8 hours", concentration false, level 4, conjuration,
 *   attack_type "melee", damage {Piercing, {'4':'4d8'}}.
 *
 * LANE SHAPE: spiritualWeaponService force-record precedent (SP-112) — the
 * hound is an activeBuff on the CASTER with its own marker name; token space
 * is not grid-modeled (pool-only precedent), the 5-ft gate rides
 * isWithinRange (gridless → lenient §7). DURATION LAW: authored '8 hours' ⇒
 * FINITE 4800 rounds + sweep class 'rest' (short/long rest sweeps it early;
 * an initiative roll never does).
 * BITE SEAM: "At the start of each of your turns" — the engine's verified
 * summon-attack seam is the player-pressed row lane (Spiritual Weapon's
 * "Move & Attack" row, CharBonusActions.jsx). The row fires the REAL attack
 * machinery (rollAttack with the hound's own spell-attack bonus), latches
 * once per round (the start-of-turn cadence's turn-seam proxy — no game
 * timers), and charges NO bonus action (the bite costs the player nothing;
 * the latch, not a slot, is the once-per-turn enforcement). The bark alarm,
 * password clause, and the hound's own senses (sees invisible/Ethereal,
 * ignores illusions) have no engine representation — carried as written
 * copy in the cast log, GM-adjudicated, same surface the See Invisibility
 * lane leaves to the table. "until you dismiss it as an action" = manual GM
 * buff removal; "move more than 100 feet away" is unmodelable pool-only.
 */

const HOUND_BUFF_NAME = 'Faithful Hound';
const HOUND_EFFECT = 'faithful_hound';
const HOUND_BITE_RANGE_FT = 5;
const HOUND_ALARM_RANGE_FT = 30;
// W11=A canonical duration token (badge formatter time-words); the disk prose
// '8 hours' keeps flowing verbatim into log copy.
const HOUND_DURATION_TOKEN = '8_hours';

function resolveHoundDamageFormula(spell) {
    const ladder = spell?.damage?.damage_at_slot_level;
    if (!ladder || typeof ladder !== 'object') return null;
    const slotLevel = spell.level || 4;
    const levels = Object.keys(ladder).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
    const expression = ladder[String(slotLevel)] ?? ladder[slotLevel]
        ?? (levels.filter(l => l <= slotLevel).length ? ladder[levels.filter(l => l <= slotLevel).pop()] : null);
    return expression != null ? String(expression) : null;
}

function dropQueuedHoundExpiry(casterName, campaignName) {
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(Array.isArray(e?.effects) && e.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === HOUND_BUFF_NAME)));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, KEY, kept, campaignName);
    }
}

export function getFaithfulHoundForce(playerStats, campaignName) {
    const stored = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    return buffs.find(b => b.name === HOUND_BUFF_NAME && b.effect === HOUND_EFFECT) || null;
}

function buildHoundBuffRow({ spell, playerStats, damageFormula, attackBonus, markerName, activatedRound }) {
    return {
        name: HOUND_BUFF_NAME,
        effect: HOUND_EFFECT,
        spell: HOUND_BUFF_NAME,
        duration: HOUND_DURATION_TOKEN,
        slotLevel: spell.level || 4,
        damageFormula,
        damageType: spell.damage?.damage_type || 'Piercing',
        attackBonus,
        biteRangeFt: HOUND_BITE_RANGE_FT,
        alarmRangeFt: HOUND_ALARM_RANGE_FT,
        markerName,
        activatedRound,
        biteRound: null,
        sourceCharacter: playerStats.name,
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};
    const damageFormula = resolveHoundDamageFormula(spell);

    if (!damageFormula) {
        // MA-1215 data hole — the row must author the 4d8 ladder.
        console.error(`[faithfulHoundHandler] Disk damage ladder unresolvable for slot level ${spell.level || 4} — no hound, no clock (never fabricate).`);
        // W13=A (owner ruling 2026-11-30) refusal row — the identical
        // unresolvable-ladder class as armorOfAgathysHandler MA-1215 (token +
        // why byte-exact); popup kept, zero state writes, row BEFORE the return.
        // (The bite-lane houndRefusal below is a DIFFERENT entry point — not
        // this cast-face row.)
        logFeatureRefusal(campaignName, {
            featureName: HOUND_BUFF_NAME,
            characterName: playerStats.name,
            reason: 'damage_ladder_unresolvable',
            why: 'the spell row\'s damage ladder could not be resolved for the cast slot level',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${HOUND_BUFF_NAME} refused: the spell row's damage ladder could not be resolved. Nothing spent.`,
            },
        };
    }

    const durationText = spell.duration || '8 hours';
    const clock = clauseDurationClock(durationText);
    if (!clock) {
        console.error(`[faithfulHoundHandler] Unparseable authored duration "${durationText}" — no ladder clock armed (rest sweeps/GM manual remain the enders; MA-1215: never fabricate).`);
    }

    // Written text: "attack bonus is equal to your spellcasting ability
    // modifier + your proficiency bonus" — the player's spell-attack identity.
    const attackBonus = (playerStats.spellAbilities?.modifier || 0) + (playerStats.proficiency || 0);
    const markerName = `${HOUND_BUFF_NAME} (${playerStats.name})`;

    const stored = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const buffRow = buildHoundBuffRow({
        spell,
        playerStats,
        damageFormula,
        attackBonus,
        markerName,
        activatedRound: getCurrentCombatRound(campaignName),
    });
    // Single standing hound per caster: a re-cast refreshes the record
    // (multiple simultaneous hounds unmodeled — SW force precedent).
    const refreshed = buffs.some(b => b.name === HOUND_BUFF_NAME)
        ? buffs.map(b => b.name === HOUND_BUFF_NAME ? { ...b, ...buffRow } : b)
        : [...buffs, buffRow];
    await setRuntimeValue(playerStats.name, 'activeBuffs', refreshed, campaignName);

    dropQueuedHoundExpiry(playerStats.name, campaignName);
    if (clock) {
        addExpiration({
            attackerName: playerStats.name,
            targetName: playerStats.name,
            effects: [{ type: 'remove_active_buff', buffName: HOUND_BUFF_NAME }],
            campaignName,
            rounds: clock.rounds,
            ...(clock.until ? { until: clock.until } : {}),
        });
    }

    addEntry(campaignName, {
        type: 'summons',
        characterName: playerStats.name,
        summonName: HOUND_BUFF_NAME,
        summonSource: 'spell',
        description: `${playerStats.name} casts ${HOUND_BUFF_NAME} (slot level ${buffRow.slotLevel}) — an invisible phantom watchdog settles within 30 feet (${markerName}). It barks at Small-or-larger creatures coming within ${HOUND_ALARM_RANGE_FT} feet without the password (GM-adjudicated); at the start of each of ${playerStats.name}'s turns it bites one hostile creature within ${HOUND_BITE_RANGE_FT} feet of it (+${attackBonus} to hit, ${damageFormula} piercing) via the Faithful Hound row; it lasts ${durationText} or until dismissed as an action${clock ? ` (round clock armed at 1 round = 6 seconds; a rest sweeps it early)` : ''}.`,
        summonedCreatures: [markerName],
        timestamp: Date.now(),
    }).catch((e) => { console.error('[faithfulHoundHandler:cast-log-error]', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${HOUND_BUFF_NAME} takes its post — bite +${attackBonus}, ${damageFormula} piercing, at the start of each of your turns (a creature within ${HOUND_BITE_RANGE_FT} feet of the hound).`,
        },
    };
}

async function houndRefusal(casterName, campaignName, message) {
    addEntry(campaignName, {
        type: 'automation',
        automationType: `${HOUND_EFFECT}_refused`,
        characterName: casterName,
        creatureName: casterName,
        abilityName: `${HOUND_BUFF_NAME}: Bite`,
        description: `faithful_hound_refused — ${message}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[faithfulHoundHandler:refusal-log-error]', e); });
    return { refused: true, message };
}

// Armed-target identity (SW resolveWeaponTarget twin): initiative-card slot
// first, campaign lastAttack target as the documented fallback.
function armedHoundTarget(cs, casterName, campaignName) {
    const casterCreature = (cs?.creatures || []).find(c => c.name === casterName);
    if (casterCreature?.targetName) return casterCreature.targetName;
    const lastAttack = getRuntimeValue('campaign', 'lastAttack', campaignName);
    return lastAttack?.targetName && lastAttack.targetName !== casterName ? lastAttack.targetName : null;
}

// Liveness + 5-ft-marker gates: returns {refusal} or {targetName}.
async function resolveHoundBiteTarget(cs, casterName, force, campaignName) {
    const rangeFt = force.biteRangeFt || HOUND_BITE_RANGE_FT;
    const targetName = armedHoundTarget(cs, casterName, campaignName);
    if (!targetName) {
        return { refusal: `${casterName} has no target armed for the hound's bite — arm a hostile creature on the initiative card first.` };
    }
    const targetCreature = (cs?.creatures || []).find(c => c.name === targetName);
    if (targetCreature && (targetCreature.currentHp ?? 1) <= 0) {
        return { refusal: `${targetName} is dead — choose a living creature within 5 feet of the hound.` };
    }
    if (!await isWithinRange(targetName, force.markerName || HOUND_BUFF_NAME, rangeFt)) {
        return { refusal: `${targetName} is not within ${rangeFt} feet of the Faithful Hound.` };
    }
    return { targetName };
}

function buildHoundAttack(force) {
    return {
        name: `${HOUND_BUFF_NAME}: Bite`,
        attackType: 'spell',
        school: 'Conjuration',
        isRanged: false,
        range: `${force.biteRangeFt || HOUND_BITE_RANGE_FT}_ft`,
        toHit: force.attackBonus || 0,
        hitBonus: force.attackBonus || 0,
        hitBonusFormula: `Hound attack bonus = spellcasting ability modifier + proficiency (${force.attackBonus || 0})`,
        damage: force.damageFormula || '4d8',
        damageType: force.damageType || 'Piercing',
        damageFormula: `Damage Formula = ${force.damageFormula || '4d8'} (${force.damageType || 'Piercing'})`,
        autoDamageFormula: force.damageFormula || '4d8',
        autoDamageName: HOUND_BUFF_NAME,
        actionType: 'Start of Turn',
    };
}

// Row resolver — Spiritual Weapon's resolveSpiritualWeaponMoveAndAttack twin
// (verified refusal family). The caller (CharBonusActions row) presses at the
// START of the caster's turn (written cadence); the round latch is the
// once-per-turn enforcement and spends nothing.
export async function resolveFaithfulHoundBite(playerStats, campaignName) {
    const casterName = playerStats.name;
    const storedForce = getFaithfulHoundForce(playerStats, campaignName);
    if (!storedForce) {
        return houndRefusal(casterName, campaignName, `${casterName} has no active Faithful Hound — cast Faithful Hound first.`);
    }
    // #1420 shared-reference law: clone before touching latch fields.
    const force = { ...storedForce };

    const currentRound = getCurrentCombatRound(campaignName);
    if (force.biteRound === currentRound) {
        return houndRefusal(casterName, campaignName, `The Faithful Hound has already bitten this round (${currentRound}) — it bites once at the start of each of your turns.`);
    }

    const cs = await getCombatContext(campaignName);
    const resolved = await resolveHoundBiteTarget(cs, casterName, force, campaignName);
    if (resolved.refusal) {
        return houndRefusal(casterName, campaignName, resolved.refusal);
    }
    const { targetName } = resolved;

    // Latch the CLONE only (#1420) — persistence goes through the cloned-map
    // write below.
    const stored = getRuntimeValue(casterName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    await setRuntimeValue(casterName, 'activeBuffs', buffs.map(b => b.name === HOUND_BUFF_NAME ? { ...b, biteRound: currentRound } : b), campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: `${HOUND_BUFF_NAME}: Bite`,
        description: `${casterName}'s Faithful Hound bites ${targetName} at the start of the turn (+${force.attackBonus || 0} to hit, ${force.damageFormula || '4d8'} piercing; within ${force.biteRangeFt || HOUND_BITE_RANGE_FT} ft of the hound).`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[faithfulHoundHandler:bite-log-error]', e); });

    return { attack: buildHoundAttack(force), targetName };
}

export { HOUND_BUFF_NAME, HOUND_EFFECT, HOUND_BITE_RANGE_FT, HOUND_ALARM_RANGE_FT };
