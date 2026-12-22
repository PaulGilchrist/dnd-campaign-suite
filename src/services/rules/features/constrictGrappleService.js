// MA-1842: Apep Constrict — ongoing start-of-turn grapple damage tick.
// The MA-0010 hit-clause producer (handlePlainDamage.applyGrappleOngoingDamageClause)
// arms the registered `constrict_grapple` te on a Grappled hit of a row that
// authors grapple_ongoing_damage:{dice,damage_type} ("takes 18 (4d8)
// Bludgeoning damage at the start of every turn until released", RAW Rise of
// the Runelords Apep). This consumer is the MA-0367 infernal-wound /
// MA-0610 whirlwind turn-start seam twin: te-keyed recurring HP loss at the
// ACTIVE creature's turn start, BEFORE the playerStats guard in
// turnStartEffects.js so PC AND monster victims tick alike. Release choke
// points (the RAW "until released"): the tick STOPS when the Grappled
// condition is cleared — escape-badge save vs the stamped escape_dc (MA-0010
// seam), a rest, or GM removal — and when the grappler is dead in
// combatSummary; either way the te is stripped with a release log so the
// marker never outlives the grapple. Untyped direct-HP shape
// (grapple_damage / infernalWoundService precedent —
// computeDamageAfterResistances throws on empty damageTypes); the damage-type
// label is honest copy in the roll/hp_change logs. A rounds:100 backstop
// clock (granted by the producer) prunes the marker if neither choke point
// is ever observed (§343 expiration clocks). Complexity cap split per §45.

import { cloneDeep } from 'lodash';
import { rollExpression } from '../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { loadCombatSummary, setCombatSummaryCache } from '../../encounters/combatData.js';
import storage from '../../ui/storage.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

export const CONSTRICT_GRAPPLE_TE = 'constrict_grapple';

function hasGrappled(targetName, campaignName) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    return Array.isArray(stored) && stored.some(c => String(c).toLowerCase() === 'grappled');
}

function resolveVictimMaxHp(csCreature, targetName, campaignName) {
    if (csCreature.type === 'player') return Number(getRuntimeValue(targetName, 'hitPoints', campaignName) ?? 0);
    return Number(csCreature.maxHp ?? 0);
}

function resolveVictimCurrentHp(csCreature, targetName, campaignName) {
    if (csCreature.type === 'player') return Number(getRuntimeValue(targetName, 'currentHitPoints', campaignName) ?? 0);
    return Number(csCreature.currentHp ?? csCreature.hit_points?.current ?? 0);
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

// Untyped HP loss (infernalWoundService / whirlwindService bleed-tick shape):
// PC → runtime currentHitPoints; monster → detached cs copy persisted through
// the serialized write queue (§2 HP truth).
async function applyUntypedConstrictHpLoss(cs, csCreature, activeName, newHp, campaignName) {
    if (csCreature.type === 'player') {
        await setRuntimeValue(activeName, 'currentHitPoints', newHp, campaignName);
        return;
    }
    const detached = cloneDeep(cs);
    const target = (detached.creatures || []).find(c => c.name === activeName);
    if (!target) return;
    target.currentHp = newHp;
    if (target.hit_points && typeof target.hit_points === 'object') {
        target.hit_points.current = newHp;
    }
    setCombatSummaryCache(detached, campaignName);
    storage.set('combatSummary', detached, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

// Release the constrict marker: strip the te (skipSync echo write, infernal
// stripWoundTe shape) and log why — the grapple ended, so the tick ends with
// it (RAW "until released").
async function releaseConstrictMarker(activeName, campaignName, reason, source) {
    const stored = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const filtered = stored.filter(te => !(te && te.effect === CONSTRICT_GRAPPLE_TE && te.target === activeName));
    if (filtered.length === stored.length) return;
    writeTargetEffectsBucket(filtered, campaignName, true);
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'constrict_grapple_released',
        characterName: activeName,
        sourceName: source || 'the grappler',
        abilityName: 'Constrict',
        description: `${activeName}'s constrict grapple ended — ${reason}. The recurring start-of-turn damage tick stops with the Grappled condition.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[constrictGrappleService:released]', e); });
}

// Release choke point (§45 hoist): grappler dead in combatSummary → te
// stripped with a release log, tick pays zero. Returns the te to tick when
// the grappler stands (or cannot be located — lenient, §42 phantom class);
// null when the grappler is provably dead (marker released) OR its HP face
// is unresolved (tick skipped, marker KEPT — a corrupt row is not a
// release, the payConstrictTick law below).
async function resolveGrapplerAliveGate(te, activeName, cs, campaignName) {
    const source = te.source || 'the grappler';
    const grappler = (cs.creatures || []).find(c => c.name === source);
    if (grappler) {
        // No-fallback law (charter Class C — fixpass#1081, the #1076 guardian
        // HP-gate family extension — the NaN-GATE W2(c) sibling, HP truth §2:
        // PC = runtime currentHitPoints, monster = combat-summary currentHp):
        // the retired `?? 1` tail fabricated an ALIVE verdict for an
        // unresolved grappler HP face — a missing/corrupt row launders
        // "1 HP" through the gate and the tick pays on the fabrication (roll
        // + HP loss + logs). Validate-first with the in-repo HP idiom
        // (CharActionModals parseHp / ShortRestModal isCorruptStoredHp —
        // finite faces, numeric strings included): unresolved ⇒ loud
        // console.error + SKIP the tick with ZERO writes — no release (a
        // corrupt row is not a release), no roll, no HP loss, no logs; the
        // marker survives for GM repair. An EXPLICIT 0 is honest — the
        // dead-grappler release below handles it (no fabrication involved).
        const rawHp = grappler.type === 'player'
            ? getRuntimeValue(source, 'currentHitPoints', campaignName)
            : grappler.currentHp ?? grappler.hit_points?.current;
        const grapplerHp = parseFiniteFace(rawHp);
        if (grapplerHp == null) {
            console.error('[constrictGrappleService] Skipping constrict tick — grappler HP face unresolved (HP truth §2: PC = runtime currentHitPoints, monster = combat-summary currentHp; never fabricate an alive verdict):', source, grappler);
            return null;
        }
        if (!(grapplerHp > 0)) {
            await releaseConstrictMarker(activeName, campaignName, `${source} has died`, source);
            return null;
        }
    }
    return te;
}

// fix#363 #1350 ORDER adjudication + Class A #1055 validate-first — the tick
// payment body, §45-hoisted out of applyConstrictGrappleTurnStart to keep both
// inside the eslint complexity budget (the resolveGrapplerAliveGate /
// logConstrictTick hoist precedent).
async function payConstrictTick(te, activeName, csCreature, cs, campaignName) {
    // No-fallback law (charter Class A — fixpass#1055, the #1052 follow-on #3
    // sibling face): the `te.damageType || 'Bludgeoning'` fabrication in
    // logConstrictTick is DELETED. The tick's HP loss is untyped, but the type
    // stamps every tick log (roll + hp_change damageBreakdown + automation) —
    // a fabricated 'Bludgeoning' would claim a resistance profile the producer
    // never stamped. The MA-0010 producer stamps damageType verbatim from the
    // disk clause (monsters.json Apep grapple_ongoing_damage
    // {dice:'4d8', damage_type:'Bludgeoning'}), so a te missing it is a corrupt
    // store row. Validate-first LOUD refusal BEFORE the roll (the fix#363
    // ordering law), ZERO writes — no roll, no HP loss, no logs; the marker
    // survives for GM removal (a corrupt row is not a release — stripping it
    // would falsely claim the grapple ended).
    const damageType = te.damageType;
    if (typeof damageType !== 'string' || damageType.trim() === '') {
        console.error('[constrictGrappleService] Refusing constrict tick — te row carries no damageType (a fabricated damage type is forbidden):', te);
        return;
    }

    // Class A #1057 — the dice sibling of the #1055 damageType guard above
    // (same family, same file): the MA-0010 producer stamps te.die verbatim
    // from the disk clause (parseGrappleOngoingDamage returns null for a row
    // without a non-empty dice, and applyGrappleOngoingDamageClause stamps
    // die: rider.dice), so a te missing it is a corrupt store row — the
    // retired `te.die || '4d8'` would have fabricated the tick's HP-loss die
    // for exactly those rows. Same validate-first LOUD refusal BEFORE the
    // roll, ZERO writes — the marker survives for GM removal (a corrupt row
    // is not a release).
    const die = te.die;
    if (typeof die !== 'string' || die.trim() === '') {
        console.error('[constrictGrappleService] Refusing constrict tick — te row carries no die (a fabricated damage die is forbidden):', te);
        return;
    }

    // fix#363 #1350 ORDER adjudication — guard BEFORE roll, pay-semantics unchanged:
    // disk law public/data/monsters.json Apep 'Constrict': "takes 18 (4d8) Bludgeoning
    // damage at the start of every turn until released" — the tick pays only while the
    // grapple stands; this lane's dead-victim gate (currentHp > 0, the pinned
    // 'dead victim pays nothing' law) is decided before the dice, so a roll that can
    // never pay no longer burns a draw. Verified: zero log/store/event bytes between
    // the old roll and this guard, so the reorder is zero-observable except die economy.
    const currentHp = resolveVictimCurrentHp(csCreature, activeName, campaignName);
    if (!(currentHp > 0)) return;

    const result = rollExpression(die.toLowerCase());
    const damage = result ? Number(result.total) : 0;
    if (!(damage > 0)) return;

    const newHp = Math.max(0, currentHp - damage);

    await applyUntypedConstrictHpLoss(cs, csCreature, activeName, newHp, campaignName);
    await logConstrictTick({ campaignName, te, activeName, source: te.source || 'the grappler', damage, rolls: result.rolls, newHp, maxHp: resolveVictimMaxHp(csCreature, activeName, campaignName), victimIsPlayer: csCreature.type === 'player' });
}

// Tick ledger (§45 hoist): transparent dice roll log + hp_change (delta ==
// rolled dice) + automation tick row, whirlwindService twin copy shape.
async function logConstrictTick({ campaignName, te, activeName, source, damage, rolls, newHp, maxHp, victimIsPlayer }) {
    // Class A #1057: bare read — the caller's validate-first guard proved
    // te.die a non-empty string before any write (the retired
    // `|| '4d8'` fabrication, the dice sibling of the #1055 damageType bare
    // read below).
    const die = te.die.toLowerCase();
    // Class A #1055: bare read — the caller's validate-first guard proved
    // te.damageType a non-empty string before any write (the retired
    // `|| 'Bludgeoning'` fabrication).
    const damageType = te.damageType;
    const actionName = te.actionName || 'Constrict';
    await addEntry(campaignName, {
        type: 'roll',
        rollType: 'damage',
        characterName: source,
        name: `${actionName} (ongoing grapple)`,
        formula: die,
        rolls: rolls || [damage],
        total: damage,
        targetName: activeName,
        damageType,
        description: `${actionName} ongoing grapple damage: ${damage} ${damageType.toLowerCase()} (${die}) to ${activeName}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[constrictGrappleService:tick-roll]', e); });
    await addEntry(campaignName, {
        type: 'hp_change',
        targetName: activeName,
        delta: -damage,
        currentHp: newHp,
        maxHp,
        isHealing: false,
        isUnconscious: newHp <= 0,
        damageBreakdown: [{ damageType, amount: damage, resisted: false }],
        note: `Constrict turn-start grapple damage ${damage} ${damageType.toLowerCase()} (${die}) from ${source} — repeats at the start of each of ${activeName}'s turns until released${te.escapeDc != null ? ` (escape DC ${te.escapeDc})` : ''}.`,
        timestamp: Date.now(),
        // Canonical player stamp (mirrors logDamageApplication) — see the
        // infernalWoundService bleed-tick twin for the downed-copy rationale.
        ...(victimIsPlayer ? { isPlayer: true } : {}),
    }).catch((e) => { console.error('[constrictGrappleService:tick-hp]', e); });
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'constrict_grapple_tick',
        characterName: activeName,
        sourceName: source,
        abilityName: actionName,
        description: `${activeName} is constricted by ${source} — takes ${damage} ${damageType.toLowerCase()} (${die}) at the start of its turn (tick consumer: constrict_grapple te; stops when the Grappled condition ends or the grappler dies).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[constrictGrappleService:tick-log]', e); });
}

// Turn-start tick (turnStartEffects pre-playerStats seam — PC AND monster
// victims). Gated on the constrict te AND the victim still being Grappled
// AND the grappler still alive in combatSummary; any choke point failing
// strips the marker with a release log and pays zero damage.
export async function applyConstrictGrappleTurnStart(activeName, campaignName) {
    if (!activeName) return;
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const tes = storedEffects.filter(te => te && te.effect === CONSTRICT_GRAPPLE_TE && te.target === activeName);
    if (tes.length === 0) return;

    // Release choke point 1 (RAW "until released"): Grappled cleared —
    // escape-badge save (MA-0010 seam), rest, or GM removal — stops the
    // tick and strips the marker before any dice touch.
    if (!hasGrappled(activeName, campaignName)) {
        await releaseConstrictMarker(activeName, campaignName, 'the Grappled condition is no longer standing (escaped, rested, or GM-removed)', tes[0].source || 'the grappler');
        return;
    }

    const cs = await loadCombatSummary(campaignName);
    if (!cs) return;
    const csCreature = (cs.creatures || []).find(c => c.name === activeName);
    if (!csCreature) return;

    const te = await resolveGrapplerAliveGate(tes[0], activeName, cs, campaignName);
    if (!te) return;

    await payConstrictTick(te, activeName, csCreature, cs, campaignName);
}
