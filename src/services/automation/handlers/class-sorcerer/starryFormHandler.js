import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { addExpiration } from '../../../rules/effects/expirationQueue.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const CONSTELLATION_OPTIONS = ['Archer', 'Chalice', 'Dragon'];

const CONSTELLATION_OPTION_DESCRIPTIONS = {
    Archer: (isTwinkled) => [`Ranged Spell Attack: ${isTwinkled ? '2d8' : '1d8'} + Wisdom Modifier Radiant damage`],
    Chalice: (isTwinkled) => [`Healing Spell Ally Buff: ${isTwinkled ? '2d8' : '1d8'} + Wisdom Modifier HP to ally within 30 feet`],
    Dragon: (isTwinkled) => {
        const effects = ['Concentration Benefit: Treat d20 rolls of 9 or lower on Concentration checks/saves as 10'];
        if (isTwinkled) {
            effects.push('Fly Speed 20 feet (hover)');
        }
        return effects;
    },
};

// Duration → ceiling-clock verdict (barkskin/webArea twin of the sibling
// class-feature parsers naturesSanctuaryHandler.js:29-37 /
// beguilingTwistHandler.js:23-30 / dragonWingsHandler.js:42-50): pure
// sub-minute 'N_rounds' keeps a plain finite clock; ≥1-minute text rides
// clauseDurationClock's canonical owner-law shape — FINITE minutes×10
// count at 1 round = 6 seconds + the UNIVERSAL ELAPSED-TIME LADDER marker
// DERIVED via sweepClassForRounds ('10_minutes' on disk ⇒ {rounds:100,
// until:'combat'}; NEVER hardcode a marker for a derived count, AGENTS.md
// Duration policy). Unparseable/missing authored duration is a DATA DEFECT
// (no-fallbacks law): LOUD console.error, and — unlike the siblings' throw
// (their confirm emitters resolve the verdict before any modal exists) — this
// family's own refusal precedent applies: the invalid-constellation refusal
// popup with ZERO writes already owns this file (:84-95) and the Twinkling
// twin refuses the same way (twinklingConstellationHandler.js:30-39), so the
// handler returns null here and the caller refuses. No clock is ever
// fabricated (MA-1215).
function starryDurationToExpiry(duration) {
    const lower = String(duration || '').toLowerCase().replace(/_/g, ' ');
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    console.error(`[starryForm] Unparseable authored duration "${duration}" — refusing to arm a fabricated clock`);
    return null;
}

// SF3 (lane G10, owner ruling 2026-11-30): re-choose must REVERT-THEN-ARM.
// The applyConstellationOption lanes already replace buff + te in place
// (splice above + the source-keyed te filter), but the prior mode's ceiling
// clock entry LINGERS and strips the fresh form early at its older seam
// (fix#48 SF3). This cancels every pending starry_form revert entry (keyed
// off the files' own revert arm: remove_target_effect effectKey 'starry_form'
// source = caster) BEFORE the fresh addExpiration, leaving exactly ONE
// starry clock. The 'pendingExpirations' store byte rides the sibling revert
// lanes' literal (polymorphService.js:122 — importing KEY from the
// expirations barrel would pull the whole engine into this handler's graph).
// Awaited at both call sites so this write serializes BEFORE addExpiration's
// own store write (BA-001 same-route ordering).
export async function cancelStarryFormClock(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'pendingExpirations', campaignName);
    if (!Array.isArray(stored)) return;
    const kept = stored.filter(en => !(Array.isArray(en?.effects)
        && en.effects.some(ef => ef.type === 'remove_target_effect'
            && ef.effectKey === 'starry_form' && ef.source === playerName)));
    if (kept.length !== stored.length) {
        await setRuntimeValue(playerName, 'pendingExpirations', kept, campaignName);
    }
}

// Wild-shape-economy gate arm (W10(a) SPEND ON CONFIRM, artifact-678 rank 88
// fleet audit): the celestialRevelationGates idiom — handle() passes
// consumeUses=false (gate only; the picker-open leg is zero-write so a
// cancelled pick (onClose) wastes nothing), applyConstellationOption()
// passes consumeUses=true (gate + spend at confirm, the ONE spend leg for
// the whole press). The consumption-arm condition and BOTH default arms
// (auto.uses / class-data wild_shape) live HERE, re-derived from fresh
// store reads on every call: a twinkled re-choose (form already active at
// level 10+) spends nothing on either leg; first activation or below the
// Twinkling threshold spends one Wild Shape use.
//
// WITH the NaN-GATE validate-first guard (fixpass#18 idiom,
// healingPoolHandler run2#360 precedent): a non-numeric wildShapeUses
// bucket coerces to NaN through Number(), and `NaN <= 0` is FALSE — the
// gate would PASS and the spend would write NaN−1. Both default legs are
// provably finite (auto.uses || 0 / wild_shape || 0, coerced), so
// non-finite can ONLY be a corrupt stored bucket. CORRUPT: refuse loudly
// with the leg's own popup, ZERO writes, NO refusal-log row (a corrupt
// store is NOT a uses-exhausted row). EXHAUSTED: the W13=G12c refusal row
// + the same popup (bytes preserved from the two inline arms). Finiteness,
// not typeof. Returns the refusal popup, or undefined after the leg passes
// (spending exactly 1 when consumeUses).
// Pure spend-arm resolver: the auto.uses arm vs the class-data wild_shape
// default arm (the 2024 disk row carries NO `uses` byte — the canonical spend
// key is 'wildShapeUses' in both branches, textbook law "expend a use of your
// Wild Shape feature"). EXTRACTED from gateStarryFormUse to keep that function
// decision-neutral under the complexity ratchet (#295 law) — the W10(a)
// consumeUses parameter + the merged condition/arm block pushed the inline
// form over the ceiling. Behaviour-preserving: the two arms are verbatim from
// the former if/else pair (same key read in both).
function resolveStarryFormSpendArm(auto, playerStats) {
    const usesMax = auto.uses || 0;
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const maxWildShapeUses = classLevel?.wild_shape || 0;

    return usesMax > 0
        ? { defaultCharges: usesMax, refusalReason: 'no_uses_remaining', refusalWhy: 'no uses remaining.' }
        : { defaultCharges: maxWildShapeUses, refusalReason: 'no_wild_shape_uses', refusalWhy: 'no Wild Shape uses remaining.' };
}

async function gateStarryFormUse({ action, auto, playerStats, campaignName, consumeUses }) {
    const playerName = playerStats.name;

    const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(storedBuffs) ? storedBuffs : [];
    const hasStarryFormActive = activeBuffs.some(b => b.name === 'Starry Form' && b.constellation);
    const isTwinkled = (playerStats.level || 1) >= 10;

    // The spend arm: first activation or below the Twinkling threshold. A
    // twinkled re-choose (form already active) is free.
    if (hasStarryFormActive && isTwinkled) return undefined;

    const { defaultCharges, refusalReason, refusalWhy } = resolveStarryFormSpendArm(auto, playerStats);
    const stored = getRuntimeValue(playerName, 'wildShapeUses', campaignName);
    const current = stored != null ? Number(stored) : Number(defaultCharges);

    if (!Number.isFinite(current)) {
        console.error('[starryForm] Refusing use spend — stored wildShapeUses is not a finite number:', playerName)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} has no uses remaining.`,
                automation: auto,
            },
        };
    }
    if (current <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: refusalReason, why: refusalWhy });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} has no uses remaining.`,
                automation: auto,
            },
        };
    }
    if (consumeUses) {
        await setRuntimeValue(playerName, 'wildShapeUses', current - 1, campaignName);
    }
    return undefined;
}

export async function handle(action, playerStats, campaignName) {
    // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): the
    // picker-open leg GATES ONLY — zero writes. The decrement lives in
    // applyConstellationOption (gateStarryFormUse consumeUses=true), so a
    // cancelled pick wastes nothing.
    const refusal = await gateStarryFormUse({ action, auto: action.automation, playerStats, campaignName, consumeUses: false });
    if (refusal) return refusal;

    return {
        type: 'modal',
        modalName: 'starryFormConstellation',
        payload: { action, playerStats, campaignName },
    };
}

export async function applyConstellationOption(action, playerStats, campaignName, optionName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    if (!CONSTELLATION_OPTIONS.includes(optionName)) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `Invalid constellation: ${optionName}`,
                automation: auto,
            },
        };
    }

    const level = playerStats.level || 1;
    const isTwinkled = level >= 10;

    // Q8 (owner ruling 2026-11-29, "STARRY FORM = 10 MINUTES"): the clock is
    // derived off the disk row's duration byte (2024 classes.json Starry Form
    // automation.duration, migrated '1_minute' → '10_minutes' in this same
    // change to match the row's own prose "The form lasts for 10 minutes").
    // An unparseable/missing byte is a data defect: LOUD console.error (in
    // the parser) + this file's refusal-popup precedent, resolved BEFORE any
    // state write (no-fallbacks law).
    const clock = starryDurationToExpiry(auto.duration);
    if (!clock) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} has no parseable authored duration — the form was not assumed (data defect: check the 2024 classes.json Starry Form automation row).`,
                automation: auto,
            },
        };
    }

    // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): this is
    // the ONE Wild Shape decrement for the whole press — handle() gates
    // only, so a cancelled pick (onClose) wastes nothing. The arm condition
    // + gate are re-derived from fresh store reads at confirm (the picker
    // dwell may have changed the economy — the confirmVitalityOfTheTree
    // re-gate precedent); a refusal here leaves the form unassumed (no
    // spend, no buff, no clock, no log). A twinkled re-choose stays free.
    const useRefusal = await gateStarryFormUse({ action, auto, playerStats, campaignName, consumeUses: true });
    if (useRefusal) return useRefusal;

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const existingStarryFormIndex = activeBuffs.findIndex(b => b.name === 'Starry Form');
    if (existingStarryFormIndex !== -1) {
        activeBuffs.splice(existingStarryFormIndex, 1);
    }
    const buffEntry = {
        name: action.name,
        effect: 'starry_form',
        constellation: optionName,
        // Q8 (owner ruling 2026-11-29) + fix#32 "disk wins": display byte
        // rides the migrated disk row verbatim ('10_minutes'). The pre-Q8
        // C2 fallback era is CLOSED — the clock gate above proves the byte
        // is present and parseable, so `|| '10_minutes'` laundering is gone
        // (no-fallbacks law).
        duration: auto.duration,
        hasAutomation: true,
        resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
    };
    if (optionName === 'Dragon' && isTwinkled) {
        buffEntry.effect = 'fly_speed_20_hover';
        buffEntry.flySpeed = 20;
    }
    const newBuffs = [...activeBuffs, buffEntry];
    setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);
    const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const starryTargetEffect = {
        effect: 'starry_form',
        source: playerName,
        target: playerName,
        constellation: optionName,
        duration: auto.duration, // Q8: disk byte rides verbatim (see buffEntry above)
    };
    const newTargetEffects = [...allTargetEffects.filter(te => te.effect !== 'starry_form' || te.source !== playerName), starryTargetEffect];
    writeTargetEffectsBucket(newTargetEffects, campaignName, true);

    // Q8 + AGENTS.md Duration policy: arm the BASE-form ceiling clock — disk
    // '10_minutes' ⇒ FINITE 100 rounds (1 round = 6 seconds) + derived
    // until:'combat' sweep marker (drains at a new initiative roll, short
    // rest, OR long rest, or matures at +100 — whichever seam hits first).
    // The 2024 Starry Form row carries NO concentration ("It ends early if
    // you dismiss it (no action required), have the Incapacitated condition,
    // or use this feature again"), so this clock is the only automatic
    // ender; dismissal/Incapacitated early-ends stay GM-enforced (manual
    // removal clears buff + te + this clock's entry is idempotent). The
    // revert arm is REUSED verbatim from the Twinkling switch's expiry
    // (twinklingConstellationHandler.js:182-192, fix#41/#43): the shared
    // clearExpirationEffects dispatcher removes the buff AND the campaign
    // targetEffect — no duplicated revert logic. ONE merged addExpiration
    // (§38/BA-001).
    // SF3 (fix#48 NEW QUEUE, owner ruling 2026-11-30): revert-then-arm —
    // cancel any prior-mode starry clock before re-arming so a re-choose
    // leaves exactly ONE starry clock (see cancelStarryFormClock above).
    await cancelStarryFormClock(playerName, campaignName);
    addExpiration({
        attackerName: playerName,
        targetName: playerName,
        effects: [
            { type: 'remove_active_buff', buffName: 'Starry Form' },
            { type: 'remove_target_effect', effectKey: 'starry_form', source: playerName, target: playerName },
        ],
        campaignName,
        rounds: clock.rounds,
        until: clock.until,
    });

    const describeOption = CONSTELLATION_OPTION_DESCRIPTIONS[optionName];
    const optionEffects = describeOption ? describeOption(isTwinkled) : [];

    const description = `${optionName} constellation chosen. ${optionEffects.join('. ')}.`;

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} assumed Starry Form with the ${optionName} constellation. ${optionEffects.join('. ')}. Wild Shape use consumed.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[starryFormHandler:log-error]", e); });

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
