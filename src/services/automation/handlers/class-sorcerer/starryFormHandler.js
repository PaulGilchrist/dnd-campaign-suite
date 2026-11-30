import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirationQueue.js';
import { clauseDurationRounds, clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';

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
// clauseCombatScopedDuration's canonical owner-law shape — FINITE minutes×10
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
    const combatScoped = clauseCombatScopedDuration(lower);
    if (combatScoped) return combatScoped;
    console.error(`[starryForm] Unparseable authored duration "${duration}" — refusing to arm a fabricated clock`);
    return null;
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const level = playerStats.level || 1;
    const isTwinkled = level >= 10;

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const hasStarryFormActive = activeBuffs.some(b => b.name === 'Starry Form' && b.constellation);

    if (!hasStarryFormActive || !isTwinkled) {
        const usesKey = 'wildShapeUses';
        const usesMax = auto.uses || 0;
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        const maxWildShapeUses = classLevel?.wild_shape || 0;

        if (usesMax > 0) {
            const currentUses = Number(getRuntimeValue(playerName, usesKey, campaignName) ?? usesMax);
            if (currentUses <= 0) {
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
            await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
        } else {
            const resourceKey = 'wildShapeUses';
            const storedResource = getRuntimeValue(playerName, resourceKey, campaignName);
            const currentResource = storedResource != null ? Number(storedResource) : maxWildShapeUses;
            if (currentResource <= 0) {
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
            await setRuntimeValue(playerName, resourceKey, currentResource - 1, campaignName);
        }
    }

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
    setRuntimeValue('campaign', 'targetEffects', newTargetEffects, campaignName, true);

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
