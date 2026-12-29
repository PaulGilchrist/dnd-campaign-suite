import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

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

// Disk damage-ladder read with the house highest-below fallback
// (resolveGuardianDamage twin). Class A #1182 (the #1076-fu1 slot-level
// family — the identical twin guardianOfFaithHandler's retired face): the
// slot level is the caller's validate-first face (handle()'s
// parseFiniteFace(spell.level) guard) — the retired `spell.level || 4`
// tail never re-fabricates a level here.
function resolveHoundDamageFormula(spell, slotLevel) {
    const ladder = spell?.damage?.damage_at_slot_level;
    if (!ladder || typeof ladder !== 'object') return null;
    const levels = Object.keys(ladder).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
    const expression = ladder[String(slotLevel)] ?? ladder[slotLevel]
        ?? (levels.filter(l => l <= slotLevel).length ? ladder[levels.filter(l => l <= slotLevel).pop()] : null);
    return expression != null ? String(expression) : null;
}

// Class A #1055: the validated damage_type face (null = corrupt/missing —
// the caller refuses loudly, never fabricates). Out-of-line to keep handle()
// inside the eslint complexity budget (§45 hoist precedent).
function resolveHoundDamageType(spell) {
    const damageType = spell?.damage?.damage_type;
    return typeof damageType === 'string' && damageType.trim() !== '' ? damageType : null;
}

// Class A #1060 (the #1055 cast-face duration sibling): the validated
// duration face (null = corrupt/missing — the caller refuses loudly, never
// fabricates; the resolveHoundDamageType twin). The disk row authors
// '8 hours' (5e-only census in the header), so a row without one is corrupt.
function resolveHoundDurationText(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// Class A — no-fallback law (B5-13 / charter Class A — the PB-tail family,
// the #1055/#1057 cast-face siblings): the retired
// `spellAbilities?.modifier || 0` + `proficiency || 0` tails LAUNDERED a
// corrupt/missing sheet into a FABRICATED bite attack bonus stored in the
// force record — the bite lane's isValidHoundForce proves FINITENESS only,
// so a fabricated finite total (missing PB → modifier-only bonus) passes
// the stored-record gate and resolves through buildHoundAttack's
// toHit/hitBonus. PB derives from level (+2..+6 — never 0 or absent); the
// spellcasting modifier is FINITE (negative and 0 are LEGAL — do NOT require
// > 0). No rules-true fallback → FAIL CLOSED: loud console.error + null;
// the caller refuses (post-spend doctrine — NO spend claim, S98/#1169) with
// ZERO writes (no buff row, no clock, no summons log). Out-of-line for the
// eslint complexity budget (§45 hoist precedent — resolveHoundDurationText /
// isValidHoundForce siblings); attackRiderHandler resolveShieldBashSaveDc
// resolver-null shape.
function resolveHoundAttackBonus(playerStats) {
    const spellMod = playerStats.spellAbilities?.modifier;
    const prof = Number(playerStats.proficiency);
    if (!Number.isFinite(spellMod) || !(Number.isInteger(prof) && prof > 0)) return null;
    return spellMod + prof;
}

// Class A #1057 (the #1055 cast-face sibling — the BITE-lane read faces):
// the force-record validity gate, §45-hoisted to keep resolveFaithfulHoundBite
// inside the eslint complexity budget (the resolveHoundDamageType precedent).
// The cast lane always writes the four bite-critical fields validated
// (damageFormula ← resolveHoundDamageFormula, damageType ←
// resolveHoundDamageType, attackBonus computed, biteRangeFt the written
// constant), so a stored record missing any of them is a corrupt row — the
// retired `|| '4d8'` / `|| 'Piercing'` / `|| 0` / `|| HOUND_BITE_RANGE_FT`
// tails silently fabricated the written numbers for exactly those rows.
function isValidHoundForce(force) {
    return typeof force.damageFormula === 'string' && force.damageFormula.trim() !== ''
        && typeof force.damageType === 'string' && force.damageType.trim() !== ''
        && Number.isFinite(force.attackBonus)
        && Number.isFinite(force.biteRangeFt) && force.biteRangeFt > 0;
}

// Finite-number face read (fixpass#1081 — the #1076 parseFiniteFace twin):
// finite faces (numeric strings included) pass; null/''/non-numeric =
// UNRESOLVED → null. Callers refuse loudly on null, never fabricate (the
// #1074 validate-first family; CharActionModals parseHp / ShortRestModal
// isCorruptStoredHp idiom).
function parseFiniteFace(value) {
    if (value == null || value === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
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

function buildHoundBuffRow({ slotLevel, playerStats, damageFormula, damageType, attackBonus, markerName, activatedRound }) {
    return {
        name: HOUND_BUFF_NAME,
        effect: HOUND_EFFECT,
        spell: HOUND_BUFF_NAME,
        duration: HOUND_DURATION_TOKEN,
        // Class A #1182 (the #1076-fu1 slot-level family — the twin
        // buildGuardianBuffRow shape): bare pass-through of the caller's
        // validate-first-proven slotLevel (handle()'s guard) — the retired
        // `spell.level || 4` fabrication never reaches the stored row (the
        // summons log copy quotes it).
        slotLevel,
        damageFormula,
        // Class A #1055: bare pass-through of the caller's validate-first-
        // proven damage_type (the retired `|| 'Piercing'` fabrication).
        damageType,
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

    // No-fallback law (charter Class A — fixpass#1182, the #1076-fu1
    // slot-level family — the identical twin guardianOfFaithHandler's
    // retired face): the `spell.level || 4` tails (resolveHoundDamageFormula's
    // ladder-rung pick, buildHoundBuffRow's stored slotLevel the summons log
    // copy quotes, and the ladder refusal's console.error) laundered a
    // fabricated slot level 4 for a corrupt/missing-level spell row. The disk
    // row (5e spells.json 'Faithful Hound', census above) authors level 4, so
    // a row without a finite level is corrupt. S98/#1169 post-spend doctrine:
    // handle() runs AFTER the slot pay on every production route (the
    // executeSpellCast early chain — execution/index.js:1205 — is downstream
    // of gateMetamagic → prepareSpellCast → runCast charge:true,
    // useSpellCastExecutor.js:61-68), so the W13=A refusal row's "Nothing
    // spent." tail would be a FALSE claim here. Validate-first with the
    // identical twin shape (the #1076-fu1 parseFiniteFace idiom — finite
    // faces, numeric strings included): loud console.error + honest popup
    // carrying NO spend claim + ZERO state writes — no buff row, no clock, no
    // summons log.
    const slotLevel = parseFiniteFace(spell.level);
    if (slotLevel == null) {
        console.error('[faithfulHoundHandler] Spell row carries no finite level — no hound, no clock (never fabricate):', spell);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${HOUND_BUFF_NAME} refused: the spell row's level could not be resolved — zero writes.`,
            },
        };
    }

    const damageFormula = resolveHoundDamageFormula(spell, slotLevel);

    if (!damageFormula) {
        // MA-1215 data hole — the row must author the 4d8 ladder.
        console.error(`[faithfulHoundHandler] Disk damage ladder unresolvable for slot level ${slotLevel} — no hound, no clock (never fabricate).`);
        // S98/#1169 post-spend doctrine: handle() runs AFTER the slot pay on
        // every production route (the executeSpellCast early chain —
        // execution/index.js:1205 — is downstream of gateMetamagic →
        // prepareSpellCast → runCast charge:true,
        // useSpellCastExecutor.js:61-68), so the W13=A refusal row's
        // "Nothing spent." tail would be a FALSE claim here (the identical
        // unresolvable-ladder class as armorOfAgathysHandler MA-1215). Loud
        // console.error + honest popup carrying NO spend claim + ZERO state
        // writes. (The bite-lane houndRefusal below is a DIFFERENT entry
        // point — not this cast-face row.)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${HOUND_BUFF_NAME} refused: the spell row's damage ladder could not be resolved — zero writes.`,
            },
        };
    }

    // No-fallback law (charter Class A — fixpass#1055, the #1052 follow-on #3
    // sibling face): the `spell.damage?.damage_type || 'Piercing'` fabrication
    // in the buff row is DELETED. The disk row (5e spells.json 'Faithful
    // Hound') declares damage_type 'Piercing' (header census above), so the
    // face only ever fired on a corrupt/missing spell row — laundering a
    // fabricated type into the force-record the BITE lane later rolls through.
    // S98/#1169 post-spend doctrine (same cast lane, same spend proof as the
    // ladder guard above): the W13=A refusal row's "Nothing spent." tail would
    // be a FALSE claim here. Validate-first with the MA-1215 sibling shape
    // directly above: loud console.error + honest popup carrying NO spend claim
    // + ZERO state writes — no buff row, no clock, no summons log.
    const damageType = resolveHoundDamageType(spell);
    if (!damageType) {
        console.error('[faithfulHoundHandler] Spell row carries no damage_type — no hound, no buff row (never fabricate):', spell);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${HOUND_BUFF_NAME} refused: the spell row's damage type could not be resolved — zero writes.`,
            },
        };
    }

    // No-fallback law (charter Class A — fixpass#1060, the #1055 cast-face
    // duration sibling): the `spell.duration || '8 hours'` fabrication is
    // DELETED. The disk row (5e spells.json 'Faithful Hound', census above)
    // authors duration '8 hours', so the face only ever fired on a
    // corrupt/missing spell row — laundering a fabricated duration into the
    // {4800,'rest'} expiration clock and the summons log copy. S98/#1169
    // post-spend doctrine: this guard sits AFTER the slot pay (the ladder
    // guard's comment above — same cast lane, same spend proof), so the W13=A
    // refusal row's "Nothing spent." tail would be a FALSE claim here.
    // Validate-first with the identical sibling shape: loud console.error +
    // honest popup carrying NO spend claim + ZERO state writes — no buff row,
    // no clock, no summons log.
    const durationText = resolveHoundDurationText(spell);
    if (!durationText) {
        console.error('[faithfulHoundHandler] Spell row carries no duration — no hound, no clock (never fabricate):', spell);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${HOUND_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
            },
        };
    }
    const clock = clauseDurationClock(durationText);
    if (!clock) {
        console.error(`[faithfulHoundHandler] Unparseable authored duration "${durationText}" — no ladder clock armed (rest sweeps/GM manual remain the enders; MA-1215: never fabricate).`);
    }

    // Written text: "attack bonus is equal to your spellcasting ability
    // modifier + your proficiency bonus" — the player's spell-attack identity.
    // Class A PB-tail guard — see resolveHoundAttackBonus (census + refusal
    // shape at the helper). NO refusal-log row (W13-A/PP143: a corrupt
    // character row is NOT a feature-refusal row).
    const attackBonus = resolveHoundAttackBonus(playerStats);
    if (attackBonus === null) {
        console.error('[faithfulHoundHandler] Refusing cast — spellcasting ability modifier or proficiency bonus missing/corrupt (corrupt character row; never fabricate the bite attack bonus):', playerStats.name, { spellcastingModifier: playerStats.spellAbilities?.modifier, proficiency: playerStats.proficiency });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${HOUND_BUFF_NAME} refused: your spellcasting ability modifier or proficiency bonus is invalid — zero writes.`,
            },
        };
    }
    const markerName = `${HOUND_BUFF_NAME} (${playerStats.name})`;

    const stored = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const buffRow = buildHoundBuffRow({
        // Class A #1182: the validate-first face (handle()'s guard above) —
        // the retired `spell.level || 4` fabrication never reaches the stored
        // row (the #1076-fu1 buildGuardianBuffRow twin shape).
        slotLevel,
        playerStats,
        damageFormula,
        damageType,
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
    // Class A #1057: bare read — the caller's validate-first guard proved
    // force.biteRangeFt a positive finite number before any write (the
    // retired `|| HOUND_BITE_RANGE_FT` fabrication).
    const rangeFt = force.biteRangeFt;
    const targetName = armedHoundTarget(cs, casterName, campaignName);
    if (!targetName) {
        return { refusal: `${casterName} has no target armed for the hound's bite — arm a hostile creature on the initiative card first.` };
    }
    const targetCreature = (cs?.creatures || []).find(c => c.name === targetName);
    if (targetCreature) {
        // No-fallback law (charter Class C — fixpass#1081, the #1076 guardian
        // HP-gate family extension — the NaN-GATE W2(c) sibling, HP truth §2:
        // PC = runtime currentHitPoints, monster = combat-summary currentHp):
        // the retired `?? 1` tail fabricated an ALIVE verdict for an
        // unresolved HP face — a missing/corrupt target HP key launders
        // "1 HP" through the alive gate and the bite proceeds on the
        // fabrication (latch write + bite log + attack). Validate-first
        // with the in-repo HP idiom (CharActionModals parseHp /
        // ShortRestModal isCorruptStoredHp — finite faces, numeric strings
        // included): unresolved ⇒ loud console.error + the bite lane's
        // refusal channel (the caller's houndRefusal — #1057's pinned
        // bite-lane idiom), ZERO state writes — no latch, no bite log, no
        // attack. An EXPLICIT 0 is honest — the dead-target refusal below
        // handles it (no fabrication involved).
        const rawHp = targetCreature.type === 'player'
            ? getRuntimeValue(targetName, 'currentHitPoints', campaignName)
            : targetCreature.currentHp;
        const targetHp = parseFiniteFace(rawHp);
        if (targetHp == null) {
            console.error('[faithfulHoundHandler] Refusing bite — target HP face unresolved (HP truth §2: PC = runtime currentHitPoints, monster = combat-summary currentHp; never fabricate an alive verdict):', targetName, targetCreature);
            return { refusal: `${targetName}'s hit points could not be resolved — the bite is refused rather than fabricate whether the target lives (GM repair the target's HP, then press again).` };
        }
        if (!(targetHp > 0)) {
            return { refusal: `${targetName} is dead — choose a living creature within 5 feet of the hound.` };
        }
    }
    // No-fallback law (charter Class C — fixpass#1182, the #1076-fu1
    // guardian markerName family extension): the retired
    // `force.markerName || HOUND_BUFF_NAME` tail fabricated the range-gate
    // marker input for a corrupt stored record — isValidHoundForce proves the
    // bite fields but NOT markerName, and a fabricated markerName
    // misidentifies the target token in isWithinRange's comparison. The cast
    // lane always writes markerName, so a record missing it is corrupt:
    // refuse LOUDLY here, BEFORE the range read (zero writes — the bite
    // lane's pinned corrupt-record refusal idiom, the #1057 sibling shape:
    // console.error + this lane's refusal channel).
    if (typeof force.markerName !== 'string' || force.markerName.trim() === '') {
        console.error('[faithfulHoundHandler] Refusing bite — stored force record is corrupt (markerName missing/corrupt; the fabricated-default tail is retired):', force);
        return { refusal: `${casterName}'s Faithful Hound record is corrupt — re-cast Faithful Hound to rebuild it (the bite refuses rather than fabricate its marker).` };
    }
    if (!await isWithinRange(targetName, force.markerName, rangeFt)) {
        return { refusal: `${targetName} is not within ${rangeFt} feet of the Faithful Hound.` };
    }
    return { targetName };
}

function buildHoundAttack(force) {
    // Class A #1057: bare reads — the caller's validate-first guard proved
    // every bite-critical field before any write (the retired
    // `|| '4d8'` / `|| 'Piercing'` / `|| 0` / `|| HOUND_BITE_RANGE_FT`
    // fabrications, the bite-lane siblings of the #1055 cast-face guards).
    return {
        name: `${HOUND_BUFF_NAME}: Bite`,
        attackType: 'spell',
        school: 'Conjuration',
        isRanged: false,
        range: `${force.biteRangeFt}_ft`,
        toHit: force.attackBonus,
        hitBonus: force.attackBonus,
        hitBonusFormula: `Hound attack bonus = spellcasting ability modifier + proficiency (${force.attackBonus})`,
        damage: force.damageFormula,
        damageType: force.damageType,
        damageFormula: `Damage Formula = ${force.damageFormula} (${force.damageType})`,
        autoDamageFormula: force.damageFormula,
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

    // Class A #1057: validate-first on the stored record — the bite rolls
    // through these exact fields (buildHoundAttack → the row lane's
    // rollAttack autoDamageFormula/hitBonus), so a corrupt record refuses
    // LOUDLY here, BEFORE the latch write + bite log (zero writes;
    // houndRefusal is the bite lane's own pinned refusal idiom). Never
    // fabricate the written numbers.
    if (!isValidHoundForce(force)) {
        console.error('[faithfulHoundHandler] Refusing bite — stored force record is corrupt (bite fields missing/corrupt; the fabricated-default tails are retired):', storedForce);
        return houndRefusal(casterName, campaignName, `${casterName}'s Faithful Hound record is corrupt — re-cast Faithful Hound to rebuild it (the bite refuses rather than fabricate its written numbers).`);
    }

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
        // Class A #1057: bare reads — the validate-first guard above proved
        // every bite-critical field before this write (the retired
        // `|| 0` / `|| '4d8'` / `|| HOUND_BITE_RANGE_FT` fabrications).
        description: `${casterName}'s Faithful Hound bites ${targetName} at the start of the turn (+${force.attackBonus} to hit, ${force.damageFormula} piercing; within ${force.biteRangeFt} ft of the hound).`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[faithfulHoundHandler:bite-log-error]', e); });

    return { attack: buildHoundAttack(force), targetName };
}

export { HOUND_BUFF_NAME, HOUND_EFFECT, HOUND_BITE_RANGE_FT, HOUND_ALARM_RANGE_FT };
