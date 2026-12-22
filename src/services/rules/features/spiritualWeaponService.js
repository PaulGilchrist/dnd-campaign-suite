import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../effects/expirations.js';
import { clauseDurationClock } from '../effects/zoneDurationClock.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { isWithinRange } from '../combat/rangeCheck.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';

// SP-112: Spiritual Weapon force record.
// The "floating, spectral force" is persisted as an activeBuff on the caster
// (sacredWeaponHandler precedent: buff + addExpiration 'remove_active_buff'),
// keyed by the spell name so existing consumers clean it up automatically:
//   - concentration loss → concentrationService.cleanupBuffsByName('Spiritual Weapon')
//   - combat-scoped    → finite round count + until: 'combat' swept at a new
//                        initiative roll, short rest, or long rest (owner
//                        duration law: authored ≥1 minute stores FINITE at
//                        1 round = 6 seconds — #1420)
// Token position is not grid-modeled (psychic teleportation pool-only precedent);
// the 5-ft-from-force gate goes through isWithinRange (gridless → lenient §7).

const FORCE_BUFF_NAME = 'Spiritual Weapon';
const FORCE_EFFECT = 'spiritual_weapon_force';
const FORCE_MARKER_NAME = 'Spiritual Weapon';
const MOVE_RANGE_FT = 20;
const ATTACK_RANGE_FT = 5;
const APPEARS_RANGE_FT = 60;

export function getSpiritualWeaponForce(playerStats, campaignName) {
    const stored = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    return buffs.find(b => b.name === FORCE_BUFF_NAME && b.effect === FORCE_EFFECT) || null;
}

// Drop any queued expiry from a previous force so it cannot kill this one
// (sacredWeaponHandler drop-the-queued-expiry pattern).
function dropQueuedForceExpiry(casterName, campaignName) {
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(e.effects || []).some(ef => ef.type === 'remove_active_buff' && ef.buffName === FORCE_BUFF_NAME));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, KEY, kept, campaignName);
    }
}

// No-fallback law (B5-13 / charter Class A — fixpass#1085, owner shape ruling
// 2026-12-22): the retired `slotLevel || spell.level || 2` tail FABRICATED a
// literal slot level 2 (the spell's book level) whenever a corrupt caller/row
// presented no slot face — the same fabricated-byte class as the retired
// '1d8 + 3' formula default (ledger #7 below). Validate-first in the file's
// OWN #1063 idiom (resolveSpiritualWeaponDamageFormula /
// resolveSpiritualWeaponDuration): an unresolved slot face ⇒ LOUD
// console.error + honest null — the force buff lands with NO slot-level
// claim, never a fabricated one (the caller lane noSavePath.js:144 (#1080)
// refuses the both-missing cast upstream; this is the service-level twin for
// direct callers). The falsy-0 coercion to spell.level is the PINNED family
// contract (the sleetStorm/holyAura/prayerOfHealing pins) and stays — only
// the literal `|| 2` fabrication is gone.
function resolveSpiritualWeaponSlotLevel(spell, slotLevel) {
    const resolved = slotLevel || spell.level;
    if (resolved == null) {
        console.error(`[spiritualWeaponService] activateSpiritualWeaponForce received no slot level (caller slotLevel = ${JSON.stringify(slotLevel)}, spell.level = ${JSON.stringify(spell.level)}) — the force carries NO slot level (no fabricated '2' fallback; investigate the spell row and the caller's slot resolution).`);
        return null;
    }
    return resolved;
}

// Ledger #7 (SESSION 34, Shape A): the force's damage formula is the CALLER's
// resolved byte (noSavePath finalFormula — the '+ MOD' token folded at the
// roll/bake lane). The retired `formula || '1d8 + 3'` default FABRICATED a
// caster-modifier addend no disk row authors (the 2024 row's own '+ 3' was the
// live fabricated addend this dispatch deletes) — no-fallback law (B5-13 /
// charter Class A): a missing/empty formula is a corrupt face → LOUD console.error
// + honest null (the buff lands with NO damage formula, never a fabricated one;
// the A12 missing-duration honest-absence twin in this file).
function resolveSpiritualWeaponDamageFormula(formula) {
    if (!formula) {
        console.error(`[spiritualWeaponService] activateSpiritualWeaponForce received no damage formula — the force carries NO damage formula (no fabricated '1d8 + 3' fallback; the caller must pass the resolved formula).`);
        return null;
    }
    return formula;
}

// No-fallback law (B5-13, charter Class A): never fabricate a duration. The
// Spiritual Weapon rows are EDITION-DIVERGENT (A12 edition-lens sweep
// 2026-12-20 — the getForcecageDuration precedent, A9-w2): 5e
// public/data/spells.json authors '1 minute' / concentration FALSE; the 2024
// row authors 'Concentration, up to 1 minute' / concentration TRUE (PHB 2024
// p.319 made the spell concentration — book-verified). The former
// `spell.duration || 'Concentration, up to 1 minute'` fallback laundered the
// 2024 claim text onto ANY corrupt row — edition-wrong for a 5e-shaped row
// (5e Spiritual Weapon is NOT concentration). LOUD + honest null (the
// getBarkskinDuration/getForcecageDuration template, A7 2026-12-20): the
// force buff still lands with NO duration claim and NO clock — the
// concentration flag rides its OWN byte (never laundered either way) and
// initiative/rest cleanup still drops the buff.
function resolveSpiritualWeaponDuration(spell) {
    if (typeof spell.duration !== 'string' || spell.duration.trim() === '') {
        console.error(`[spiritualWeaponService] Missing/invalid spell.duration (spell.duration = ${JSON.stringify(spell.duration)}) — NO duration claim stamped and NO clock armed (B5-13: never fabricate 'Concentration, up to 1 minute'; the 5e row authors '1 minute'/non-concentration and the 2024 row authors 'Concentration, up to 1 minute' — a fabricated label launders the 2024 claim onto a 5e-shaped row; investigate the disk row)`);
        return null;
    }
    return spell.duration;
}

function buildSpiritualWeaponForceBuff({ spell, durationLabel, forceMarkerName, appearsInRange, slotLevel, damageFormula, campaignName }) {
    return {
        name: FORCE_BUFF_NAME,
        effect: FORCE_EFFECT,
        spell: FORCE_BUFF_NAME,
        duration: durationLabel,
        concentration: !!spell.concentration,
        slotLevel,
        damageFormula,
        damageType: spell.damage?.damage_type || 'Force',
        forceMarkerName,
        moveRangeFt: MOVE_RANGE_FT,
        attackRangeFt: ATTACK_RANGE_FT,
        appearsRangeFt: APPEARS_RANGE_FT,
        appearsInRange,
        activatedRound: getCurrentCombatRound(campaignName),
    };
}

// #1420 falsy-zero law (fix#5/fix#58 family) + LANE G4 retirement (owner
// ruling D6=A, 2026-11-29): the retired parseDurationRounds DOCUMENTED 0 as
// the encounter-scoped marker and both disk rows hit it ('1 minute' 5e
// spells.json:9331, 'Concentration, up to 1 minute' 2024 spells.json:12294) —
// that 0-sentinel is GONE; the CANONICAL ladder parser clauseDurationClock
// (zoneDurationClock.js:84-90) is the ONLY duration route. 2026-11-29 OWNER-LAW
// reversion (fix#20-era Infinity sentinel RETIRED): authored ≥1-minute
// durations convert to a FINITE count at 1 round = 6 seconds — 1 minute ⇒
// rounds: 10 — carrying the until:'combat' sweep marker (a new initiative
// roll, short rest, or long rest drains it even before the count matures;
// AGENTS.md Duration policy). CONCENTRATION stays concentration: this clock
// is only the auto-success backstop, the break machinery lives in
// concentrationService unchanged. Unparseable/absent duration is LOUD
// (no-fallbacks, MA-1215 never-fabricate) with no expiry armed — initiative/
// rest cleanup still drops the buff. Returns { clock, lastsNote }.
// The lane's designed honest-absence duration note (NO clock armed): the
// enders that remain are concentration cleanup + initiative/rest sweeps.
// Single source shared by resolveForceDurationClock's unparseable face and
// the A12 missing-duration gate (both faces arm the same shape).
const FORCE_NO_CLOCK_LASTS_NOTE = 'Force lasts until concentration breaks or the next initiative roll.';

function resolveForceDurationClock(duration) {
    const noClock = { clock: null, lastsNote: FORCE_NO_CLOCK_LASTS_NOTE };
    const combatScoped = clauseDurationClock(duration);
    if (!combatScoped) {
        console.error(`[spiritualWeaponService:duration-unparseable] "${duration}" — no minute/hour clause for the canonical ladder parser; no expiration armed (force drops at initiative/rest cleanup).`);
        return noClock;
    }
    return {
        clock: combatScoped,
        lastsNote: `Force lasts ${combatScoped.rounds} rounds (authored 1 minute at 1 round = 6 seconds; a new combat or a rest ends it earlier) or until concentration breaks.`,
    };
}

export async function activateSpiritualWeaponForce(spell, playerStats, campaignName, { slotLevel, formula } = {}) {
    const casterName = playerStats.name;
    const forceMarkerName = `${FORCE_MARKER_NAME} (${casterName})`;

    dropQueuedForceExpiry(casterName, campaignName);

    // 60-ft appear gate: the force space itself has no token picker (grid picker
    // is unmodeled infrastructure); isWithinRange is consulted so the gate is
    // real against the armed target and lenient when gridless (§7).
    const cs = await getCombatContext(campaignName);
    const casterCreature = cs?.creatures?.find(c => c.name === casterName);
    const targetName = casterCreature?.targetName || null;
    const appearsInRange = targetName ? await isWithinRange(casterName, targetName, APPEARS_RANGE_FT) : true;

    // A12 edition-lens (B5-13): the duration byte is VALIDATED once up front —
    // the buff claim and the clock derivation both ride the same validated
    // label (the forcecage A9-w2 shape). A missing/corrupt byte stamps NO
    // claim, arms NO clock, and the clock leg is gated so the missing face
    // does not double-log under "Unparseable".
    const durationLabel = resolveSpiritualWeaponDuration(spell);

    const buff = buildSpiritualWeaponForceBuff({ spell, durationLabel, casterName, forceMarkerName, appearsInRange, slotLevel: resolveSpiritualWeaponSlotLevel(spell, slotLevel), damageFormula: resolveSpiritualWeaponDamageFormula(formula), campaignName });

    const stored = getRuntimeValue(casterName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    await setRuntimeValue(casterName, 'activeBuffs', [...buffs.filter(b => b.name !== FORCE_BUFF_NAME), buff], campaignName);

    // Duration→clock resolution lives in resolveForceDurationClock (owner
    // duration law + #1420 falsy-zero law, documented there). The validated
    // label feeds it — a null (missing) label skips the parse entirely (the
    // validate-first guard already logged; MA-1215 never-fabricate-a-clock).
    const expiryEffects = [{ type: 'remove_active_buff', buffName: FORCE_BUFF_NAME }];
    const { clock, lastsNote } = durationLabel !== null
        ? resolveForceDurationClock(durationLabel)
        : { clock: null, lastsNote: FORCE_NO_CLOCK_LASTS_NOTE };
    if (clock) {
        addExpiration({ attackerName: casterName, targetName: casterName, effects: expiryEffects, campaignName, rounds: clock.rounds, ...(clock.until ? { until: clock.until } : {}) });
    }

    // The slot-level claim rides the RESOLVED byte (the validate-first guard
    // above): honest absence when the guard returned null — never a bare
    // "slot level null" in the log, never the fabricated "(slot level 2)"
    // (the A12 missing-duration honest-absence twin).
    const slotLevelClaim = buff.slotLevel != null
        ? `(slot level ${buff.slotLevel})`
        : '(slot level unresolved — investigate the spell row)';

    addEntry(campaignName, {
        type: 'summons',
        characterName: casterName,
        summonName: FORCE_BUFF_NAME,
        summonSource: 'spell',
        description: `${casterName} casts ${FORCE_BUFF_NAME} ${slotLevelClaim} — a floating spectral force appears within ${APPEARS_RANGE_FT} feet (${forceMarkerName}). ${lastsNote} ${targetName ? `Target within 5 ft of the force gate: ${appearsInRange ? 'checked' : 'out of range'}.` : 'No target armed — immediate melee spell attack skipped until a target is armed.'}`,
        summonedCreatures: [forceMarkerName],
        timestamp: Date.now(),
    }).catch((e) => { console.error('[spiritualWeaponService:cast-log-error]', e); });

    return buff;
}

export function buildSpiritualWeaponForceAttack(playerStats, force) {
    // Ledger #7 (SESSION 34): the retired `force.damageFormula || '1d8 + 3'`
    // default fabricated the same caster-modifier addend no disk row authors —
    // no-fallback law (B5-13 / charter Class A): a force with no damage formula
    // is a corrupt face → LOUD console.error + honest null (the caller refuses
    // the repeat attack; never a fabricated attack).
    if (!force.damageFormula) {
        console.error(`[spiritualWeaponService] buildSpiritualWeaponForceAttack: the force carries no damageFormula — refusing to fabricate an attack (no '1d8 + 3' fallback; investigate the force record).`);
        return null;
    }
    const damageFormula = force.damageFormula;
    const spellAttackMod = playerStats.spellAbilities?.toHit || 0;
    const wisMod = playerStats.spellAbilities?.modifier || 0;
    return {
        name: `${FORCE_BUFF_NAME}: Move & Attack`,
        attackType: 'spell',
        school: 'Evocation',
        isRanged: false,
        range: `${ATTACK_RANGE_FT}_ft`,
        toHit: spellAttackMod,
        hitBonus: spellAttackMod,
        hitBonusFormula: `To Hit Bonus = Wisdom Modifier (${wisMod}) + Proficiency (${playerStats.proficiency || 0})`,
        damage: damageFormula,
        damageType: 'Force',
        damageFormula: `Damage Formula = ${damageFormula} (Force)`,
        autoDamageFormula: damageFormula,
        autoDamageName: FORCE_BUFF_NAME,
        abilityName: 'Wisdom',
        actionType: 'Bonus Action',
        isSpiritualWeapon: true,
    };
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

// The target's HP face per HP truth §2 (PC = runtime currentHitPoints,
// monster = combat-summary currentHp), validated (fixpass#1081 — the #1076
// guardian HP-gate family extension). null = UNRESOLVED (corrupt/missing
// face — the caller refuses LOUDLY, never fabricates an alive verdict);
// an EXPLICIT 0 is honest (the caller's dead-target refusal handles it).
// §45-hoisted out of resolveSpiritualWeaponMoveAndAttack to keep it inside
// the eslint complexity budget (the resolveSpiritualWeaponDuration precedent).
function resolveTargetHpFace(targetCreature, targetName, campaignName) {
    const rawHp = targetCreature.type === 'player'
        ? getRuntimeValue(targetName, 'currentHitPoints', campaignName)
        : targetCreature.currentHp;
    return parseFiniteFace(rawHp);
}

async function resolveWeaponTarget(cs, casterName, campaignName) {
    const casterCreature = cs?.creatures?.find(c => c.name === casterName);
    if (casterCreature?.targetName) return casterCreature.targetName;
    const lastAttack = getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (lastAttack?.targetName && lastAttack.targetName !== casterName) {
        return lastAttack.targetName;
    }
    return null;
}

// 5-ft-from-force gate via isWithinRange (§7: gridless resolves lenient —
// the gate is consulted; once a token named like the force marker exists on
// the active map it becomes enforceable).
async function checkNearForce(targetName, force) {
    return isWithinRange(targetName, force.forceMarkerName || FORCE_MARKER_NAME, force.attackRangeFt || ATTACK_RANGE_FT);
}

export async function resolveSpiritualWeaponMoveAndAttack(playerStats, campaignName) {
    const casterName = playerStats.name;
    const storedForce = getSpiritualWeaponForce(playerStats, campaignName);
    if (!storedForce) {
        return refusal(casterName, campaignName, `${casterName} has no active Spiritual Weapon force — cast Spiritual Weapon first.`);
    }
    // #1420 shared-reference law (fix#1536 family): a runtime-store read may hand
    // back the LIVE store object (fix#27 census: read-your-write keeps in-memory
    // identity), so `force.lastMoveRound = currentRound` mutated the STORE's buff
    // in place pre-clone — silent reference leak with no broadcast. CLONE FIRST
    // (house spread idiom, cf. the cloned-map write below), then mutate the clone.
    const force = { ...storedForce };

    const currentRound = getCurrentCombatRound(campaignName);
    if (force.lastMoveRound === currentRound) {
        return refusal(casterName, campaignName, `The Spiritual Weapon force has already moved and attacked this turn (${currentRound}).`);
    }

    const cs = await getCombatContext(campaignName);
    const targetName = await resolveWeaponTarget(cs, casterName, campaignName);
    if (!targetName) {
        return refusal(casterName, campaignName, `${casterName} has no target armed for the Spiritual Weapon attack — arm a target on the initiative card first.`);
    }

    const targetCreature = cs?.creatures?.find(c => c.name === targetName);
    if (targetCreature) {
        // No-fallback law (charter Class C — fixpass#1081, the #1076 guardian
        // HP-gate family extension — the NaN-GATE W2(c) sibling, HP truth §2:
        // PC = runtime currentHitPoints, monster = combat-summary currentHp):
        // the retired `?? 1` tail fabricated an ALIVE verdict for an
        // unresolved HP face — a missing/corrupt target HP key launders
        // "1 HP" through the alive gate and the repeat attack proceeds on
        // the fabrication (latch write + move log + attack). Validate-first
        // with the in-repo HP idiom (CharActionModals parseHp /
        // ShortRestModal isCorruptStoredHp — finite faces, numeric strings
        // included): unresolved ⇒ loud console.error + the lane's pinned
        // refusal channel, ZERO state writes — no latch, no move log, no
        // attack. An EXPLICIT 0 is honest — the dead-target refusal below
        // handles it (no fabrication involved).
        const targetHp = resolveTargetHpFace(targetCreature, targetName, campaignName);
        if (targetHp == null) {
            console.error('[spiritualWeaponService] Refusing Move & Attack — target HP face unresolved (HP truth §2: PC = runtime currentHitPoints, monster = combat-summary currentHp; never fabricate an alive verdict):', targetName, targetCreature);
            return refusal(casterName, campaignName, `${targetName}'s hit points could not be resolved — the repeat attack is refused rather than fabricate whether the target lives (GM repair the target's HP, then press again).`);
        }
        if (!(targetHp > 0)) {
            return refusal(casterName, campaignName, `${targetName} is dead — choose a living target within 5 feet of the force.`);
        }
    }

    const nearForce = await checkNearForce(targetName, force);
    if (!nearForce) {
        return refusal(casterName, campaignName, `${targetName} is not within ${force.attackRangeFt || ATTACK_RANGE_FT} feet of the Spiritual Weapon force.`);
    }

    // Ledger #7 (SESSION 34): build the attack descriptor BEFORE the move latch —
    // a force with no damage formula (corrupt record) refuses cleanly here,
    // never latching a phantom move or logging an attack it cannot make
    // (buildSpiritualWeaponForceAttack refuses loudly; no '1d8 + 3' fabrication).
    const attack = buildSpiritualWeaponForceAttack(playerStats, force);
    if (!attack) {
        return refusal(casterName, campaignName, `${casterName}'s Spiritual Weapon force carries no damage formula — the repeat attack is refused (investigate the force record).`);
    }

    // Move up to 20 ft — pool-only model (no grid token consumer, psychic
    // teleportation precedent), logged as the force's movement. Latches the
    // CLONE only (#1420) — the store ref is never touched; persistence goes
    // through the cloned-map write below.
    force.lastMoveRound = currentRound;
    const stored = getRuntimeValue(casterName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    await setRuntimeValue(casterName, 'activeBuffs', buffs.map(b => b.name === FORCE_BUFF_NAME ? { ...b, lastMoveRound: currentRound } : b), campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: `${FORCE_BUFF_NAME}: Move & Attack`,
        description: `${casterName} moved the Spiritual Weapon force up to ${force.moveRangeFt || MOVE_RANGE_FT} feet and repeated the melee spell attack against ${targetName} (within ${force.attackRangeFt || ATTACK_RANGE_FT} ft of the force; range gate pass).`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[spiritualWeaponService:move-log-error]', e); });

    return { attack, targetName };
}

async function refusal(casterName, campaignName, message) {
    addEntry(campaignName, {
        type: 'automation',
        creatureName: casterName,
        name: `${FORCE_BUFF_NAME}: Move & Attack`,
        description: `spiritual_weapon_refused — ${message}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[spiritualWeaponService:refusal-log-error]', e); });
    return { refused: true, message };
}
