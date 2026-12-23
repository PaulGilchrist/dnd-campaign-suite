import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { KEY } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';

// Class A #1082 (the #1078 duration sibling — shieldOfFaithHandler
// resolveShieldOfFaithDuration / refuseMissingShieldOfFaithDuration idiom,
// VERBATIM shape): the validated duration face (null = corrupt/missing — the
// caller refuses loudly, never fabricates). The disk Warding Bond rows (BOTH
// rulesets) author "1 hour" on the warding_bond automation, and the confirm
// lane (useCustomHandlers handleWardingBondConfirm) threads it through, so a
// row without one is corrupt: the retired `auto.duration || '1 hour'` tails
// silently fabricated the duration onto BOTH buff rows.
function resolveWardingBondDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// handle() IS the applier here (single call site — no separate apply leg, no
// picker popup), and the live dispatch is the pay-at-confirm chooser lane
// (useCustomHandlers handleWardingBondConfirm: consumeWardingBondSlot —
// prepareSpellCast — PRECEDES the executeHandler dispatch that reaches this
// guard; the ungated registry fallthrough route pays at the metamagic
// confirm/skip before executeSpellCast). The W13=A refusal row
// (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is TRUE
// only BEFORE a spend) would be a FALSE claim here. Loud console.error + honest
// popup carrying NO spend claim + ZERO writes (no target/caster buff rows, no
// ward clocks, no log) — the #1153 post-spend reference shape (one row class →
// one shape). (The lane's no-target refusal — handleWardingBondConfirm's
// pre-spend guard — is a DIFFERENT row class, true pre-spend, untouched.)
function refuseMissingWardingBondDuration(action) {
    console.error('[wardingBondHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// OWNER DURATION LAW (2026-11-29, AGENTS.md Duration policy + expirationQueue.js
// :7-22 — supersedes the 2026-10/16 SP-125/T3 "≥1 minute ⇒ combat-scoped
// Infinity sentinel" program; lane D 2026-11-29 ladder flip): the disk authors
// a real duration — 5e AND 2024 spells.json Warding Bond "1 hour"
// (concentration: false) — so the backstop clock is FINITE at 1 round = 6
// seconds: 1 hour → 600 rounds, and it ALSO carries the sweep marker DERIVED
// off the same count via the canonical sweepClassForRounds: 600 rounds = 1
// hour ⇒ 'rest' (a short rest or long rest drains it earlier — a new
// initiative roll NEVER does; AGENTS.md Duration policy: an hour-scale clock
// is class 'rest', whichever seam hits first wins). The clock
// is only the authored backstop: the RAW enders from the disk prose — "ends
// if you drop to 0 hit points or if you and the target become separated by
// more than 60 feet", plus cast-again-on-either and the dismiss action — live
// in the wardingBondService lanes and are untouched. No expireOnCreatureName
// anchor (CLA-345 anchor-first-turn drain warning): an anchor drains the
// bond at the anchor's NEXT turn-start (round+1).

// Disk law (both rulesets): the ward grants "resistance to ALL damage" — the
// full canonical 13-type set (damageUtils.js DAMAGE_TYPES). 'force' was missing
// here, so Force damage (e.g. Magic Missile) sailed through the ward unresisted.
const ALL_DAMAGES = [
    'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
    'piercing', 'poison', 'slashing', 'thunder',
    'necrotic', 'psychic', 'radiant'
];

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const casterName = playerStats.name;

    // Class A #1082: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), so the fabricated '1 hour'
    // never launders onto the target/caster buff rows (the #1078 idiom).
    const duration = resolveWardingBondDuration(auto);
    if (!duration) return refuseMissingWardingBondDuration(action);

    // 2024 rules: target selected via SecondaryTargetModal (passed through metaCtx)
    let targetName = action.metaCtx?.wardingBondTargetName;

    // Fallback: use combat context target (for non-2024 or legacy flow)
    if (!targetName) {
        const combatSummary = getCombatSummary(campaignName);
        if (combatSummary) {
            const target = getTargetFromAttacker(combatSummary, casterName);
            if (target) {
                targetName = target.name;
            }
        }
    }

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No target selected. Choose a willing creature within range.`,
                automation: auto,
            },
        };
    }

    // RAW: casting again on EITHER connected creature ends the previous bond
    // (SP-125: scan the caster store too — if the target's buff expired early,
    // a stale caster-side bond must not stack into duplicates).
    const rawTargetBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const targetActiveBuffs = Array.isArray(rawTargetBuffs) ? rawTargetBuffs : [];
    const rawCasterBuffs = getRuntimeValue(casterName, 'activeBuffs', campaignName);
    const casterActiveBuffs = Array.isArray(rawCasterBuffs) ? rawCasterBuffs : [];
    const existingBond = targetActiveBuffs.find(b => b.effect === 'warding_bond')
        || casterActiveBuffs.find(b => b.effect === 'warding_bond');

    if (existingBond) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `Casting ${action.name} again ends the previous Warding Bond.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[wardingBond] Recast-break log error:', e); });
    }

    // Apply warding bond buff to target: AC +1, save +1, resistance to all damage
    const targetBuff = {
        name: action.name,
        effect: 'warding_bond',
        // Class A #1082: bare pass-through of the caller's validate-first-
        // proven duration (the retired `|| '1 hour'` fabrication; the #1074
        // faces idiom).
        duration,
        resistanceTypes: [...ALL_DAMAGES],
        acBonus: 1,
        saveBonus: 1,
        sourceCharacter: casterName,
    };

    const finalTargetBuffs = [...targetActiveBuffs.filter(b => b.effect !== 'warding_bond'), targetBuff];

    // Store bond relationship on caster
    const finalCasterBuffs = [...casterActiveBuffs.filter(b => b.effect !== 'warding_bond'), {
        name: action.name,
        effect: 'warding_bond',
        // Class A #1082: bare pass-through of the validated duration (the
        // retired `|| '1 hour'` fabrication; the #1074 faces idiom).
        duration,
        sourceCharacter: casterName,
        bondTarget: targetName,
    }];

    await setRuntimeValue(targetName, 'activeBuffs', finalTargetBuffs, campaignName);
    await setRuntimeValue(casterName, 'activeBuffs', finalCasterBuffs, campaignName);

    // Owner duration law (2026-11-29; lane D ladder flip): FINITE 600-round
    // authored backstop (1 hour at 1 round = 6 seconds) + the sweep marker
    // DERIVED via sweepClassForRounds (600 ⇒ 'rest': a short OR long rest
    // drains it earlier, an initiative roll never does) for BOTH
    // bonded buffs, with NO expireOnCreatureName anchor (CLA-345 anchor-
    // first-turn drain: an anchor strips the ward at the caster's NEXT
    // turn-start, round+1). Matures at round seams OR drains earlier at the
    // rest sweeps — whichever hits first wins.
    // Registered in ONE merged write (§6-#18: sequential addExpiration calls race —
    // each POST wholesale-replaces the char store, so only one clock survived live).
    // Keeps any non-warding-bond expirations so stale ward clocks cannot strip
    // the new bond after recast.
    const rawExpirations = getRuntimeValue(casterName, KEY, campaignName);
    const keptExpirations = (Array.isArray(rawExpirations) ? rawExpirations : [])
        .filter(e => !(e.effects || []).some(ef => ef.type === 'remove_active_buff' && ef.buffName === action.name));
    const appliedRound = getCurrentCombatRound(campaignName);
    const wardClock = (target) => ({
        target,
        effects: [{ type: 'remove_active_buff', buffName: action.name }],
        appliedRound,
        expiryRounds: 600,
        expireOnCreatureName: null,
        until: sweepClassForRounds(600),
    });
    await setRuntimeValue(casterName, KEY, [...keptExpirations, wardClock(targetName), wardClock(casterName)], campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} cast ${action.name} on ${targetName}.`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[wardingBond] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated on ${targetName}. While within 60 feet, they gain +1 AC, +1 to saving throws, and resistance to all damage. You take the same damage they take.`,
            automation: auto,
        },
    };
}
