import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

const SANCTUARY_KEY = 'naturesSanctuaryActive';
const SANCTUARY_RANGE_KEY = 'naturesSanctuaryRange';
const SANCTUARY_RESISTANCE_KEY = 'naturesSanctuaryResistance';
const SANCTUARY_CREATURES_KEY = 'naturesSanctuaryCreatures';
const SANCTUARY_MOVES_KEY = 'naturesSanctuaryMoves';

// Duration → expiry-clock verdict (owner duration law, AGENTS.md restated
// 2026-11-29 — supersedes policy T3; dragonWingsHandler.wingsDurationToExpiry
// twin, fix#24): the canonical parsers in zoneDurationClock.js run on
// underscore-normalized text — the disk duration (2024 classes.json, Circle
// of the Land 14: "Lasts 1 minute", automation.duration '1_minute') is ≥1
// MINUTE ⇒ the canonical FINITE count at 1 round = 6 seconds: 1×10 = 10
// rounds carrying the until:'combat' sweep marker (expirationQueue.js:9-26;
// a new initiative roll, short rest, or long rest drains it even before the
// count matures). The 2026-10 rounds: Infinity sentinel is RETIRED — never
// emitted or shadowed here. Pure sub-minute 'N_rounds' keeps arming a finite
// clock (CLA-235: a finite duration MUST carry rounds, a bare no-rounds entry
// is designed-immortal and never swept). The retired DEFAULT_DURATION_ROUNDS
// = 10 (1-minute laundering) and the lenient parseDurationRounds() || DEFAULT
// fallback are GONE — an unparseable or missing authored duration is a DATA
// DEFECT: console.error + throw, resolved BEFORE any state write
// (no-fallbacks law).
function sanctuaryDurationToExpiry(duration) {
    const lower = String(duration || '').toLowerCase().replace(/_/g, ' ');
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    console.error(`[naturesSanctuary] Unparseable authored duration "${duration}" — refusing to arm a fabricated clock`);
    throw new Error(`naturesSanctuaryHandler: unparseable duration "${duration}" — expected N_rounds (finite) or a ≥1-minute combat-scoped duration`);
}

function getMovesUsed(playerName, campaignName) {
    return Number(getRuntimeValue(playerName, SANCTUARY_MOVES_KEY, campaignName) ?? 0);
}

function resolveWildShapeMax(playerStats) {
    return playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.wild_shape || 0;
}

function buildCreatureTargets(combatSummary) {
    return combatSummary?.creatures
        ? combatSummary.creatures
            .map(c => ({ name: c.name, type: c.type, currentHp: c.currentHp, maxHp: c.maxHp, size: c.size }))
        : [];
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check Wild Shape uses remain
    const maxWS = resolveWildShapeMax(playerStats);
    const currentWS = Number(getRuntimeValue(playerName, 'wildShapeUses', campaignName) ?? maxWS);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // starryFormHandler #360 precedent — same wildShapeUses shape): a
    // non-numeric wildShapeUses bucket coerces to NaN through Number(), and
    // `NaN <= 0` is FALSE — the gate below would PASS, arming the resistance
    // write + expiration clock and opening the modal on a corrupt bucket. The
    // default leg is provably finite (wild_shape || 0, coerced), so non-finite
    // can ONLY be a corrupt stored bucket. Refuse loudly with the gate's own
    // popup, ZERO writes, NO refusal-log row (a corrupt store is NOT a
    // uses-exhausted row). Finiteness, not typeof.
    if (!Number.isFinite(currentWS)) {
        console.error('[naturesSanctuaryHandler] Refusing activation — stored wildShapeUses is not a finite number:', playerName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Wild Shape uses remaining.`,
                automation: auto,
            },
        };
    }
    if (currentWS <= 0) {
        // W13=A refusal row (popup kept): natures_sanctuary_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_wild_shape_uses', why: 'no Wild Shape uses remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Wild Shape uses remaining.`,
                automation: auto,
            },
        };
    }

    // Check if sanctuary is already active
    const isActive = getRuntimeValue(playerName, SANCTUARY_KEY, campaignName);
    if (isActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} is already active. Use the Bonus Action version to move the cube.`,
                automation: auto,
            },
        };
    }

    // Clock verdict resolved BEFORE any state write (no-fallbacks law): an
    // unparseable authored duration throws here and can never leave a
    // half-activated sanctuary (resistance key written, no clock).
    const expiry = sanctuaryDurationToExpiry(auto.duration);

    // Resolve the druid's land-based resistance for sanctuary
    const classData = playerStats.class || {};
    const landType = (classData.major?.type || classData.subclass?.type || '').toLowerCase().trim();
    const landMappings = { arid: 'Fire', polar: 'Cold', temperate: 'Lightning', tropical: 'Poison' };
    const resistanceType = landMappings[landType] || null;
    if (resistanceType) {
        await setRuntimeValue(playerName, SANCTUARY_RESISTANCE_KEY, resistanceType, campaignName);
    }

    // Get all creatures from combat context
    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = buildCreatureTargets(combatSummary);

    // Set up expiration (CLA-235 converted 2026-11-29): the disk '1_minute'
    // is ≥1 minute ⇒ canonical finite 10 rounds + until:'combat' sweep marker
    // — rounds MUST carry the verdict (a bare no-rounds entry without
    // until:'combat' is designed-immortal and never
    // swept, which is exactly the CLA-235 never-expires bug).
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_natures_sanctuary' }
    ], campaignName, rounds: expiry.rounds, until: expiry.until });

    return {
        type: 'modal',
        modalName: 'naturesSanctuaryCreatures',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            isMove: false,
        },
    };
}

export async function handleMove(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check sanctuary is active
    const isActive = getRuntimeValue(playerName, SANCTUARY_KEY, campaignName);
    if (!isActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} is not currently active.`,
                automation: auto,
            },
        };
    }

    // Gate moves per duration (default 1 per sanctuary duration)
    const maxMoves = auto.movesPerDuration ?? 1;
    const movesUsed = getMovesUsed(playerName, campaignName);
    if (movesUsed >= maxMoves) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No sanctuary moves remaining (${movesUsed}/${maxMoves} used this duration).`,
                automation: auto,
            },
        };
    }

    // Get existing creature list
    const existingCreatures = getRuntimeValue(playerName, SANCTUARY_CREATURES_KEY, campaignName) || [];

    // Get all creatures from combat context
    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = buildCreatureTargets(combatSummary);

    return {
        type: 'modal',
        modalName: 'naturesSanctuaryCreatures',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            defaultSelected: existingCreatures,
            isMove: true,
        },
    };
}

export async function activateNaturesSanctuary(action, playerStats, campaignName, mapName, targetNames) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // FT-046 slice-then-gate idiom (owner ruling 2026-12-17; siblings
    // confirmEncouragingSong / confirmPsychicWhispers): the spend AND the
    // activation commit gate on a NON-EMPTY target slice — a zero-target
    // confirm spends no Wild Shape use and activates no empty sanctuary
    // (pre-fix the spend ran BEFORE the target list was read, so an empty
    // selection burned the use and the log printed "covering 0 creature(s):
    // none"). The ability_use row + popup stay unconditional (#466
    // honest-event-record).
    const finalTargets = targetNames || [];

    if (finalTargets.length > 0) {
        // Expend 1 Wild Shape use
        const maxWS = resolveWildShapeMax(playerStats);
        const currentWS = Number(getRuntimeValue(playerName, 'wildShapeUses', campaignName) ?? maxWS);
        // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom): this
        // is the modal-confirm WRITE-LANE choke point — every activation confirm
        // routes through here and re-reads the store fresh. A non-numeric
        // wildShapeUses bucket coerces to NaN through Number(), and there is NO gate
        // on this write, so NaN−1 would land in the store. The default leg is
        // provably finite (wild_shape || 0, coerced), so non-finite can ONLY be a
        // corrupt stored bucket. Refuse loudly, ZERO writes, NO refusal-log row (a
        // corrupt store is NOT a uses-exhausted row). Finiteness, not typeof.
        if (!Number.isFinite(currentWS)) {
            console.error('[naturesSanctuaryHandler] Refusing activation spend — stored wildShapeUses is not a finite number:', playerName);
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name}: No Wild Shape uses remaining.`,
                    automation: auto,
                },
            };
        }
        await setRuntimeValue(playerName, 'wildShapeUses', currentWS - 1, campaignName);

        // Activate the sanctuary and store creature list
        await setRuntimeValue(playerName, SANCTUARY_KEY, true, campaignName);
        await setRuntimeValue(playerName, SANCTUARY_CREATURES_KEY, finalTargets, campaignName);

        // Initialize cube position to player's current map position if on a map
        const rangeFt = rangeToFeet(auto.range || '120_ft') || 120;
        await setRuntimeValue(playerName, SANCTUARY_RANGE_KEY, rangeFt, campaignName);

        // Reset the move counter for this duration (cleared on expiry via remove_natures_sanctuary)
        await setRuntimeValue(playerName, SANCTUARY_MOVES_KEY, 0, campaignName);
    }

    // Log the ability use
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Nature's Sanctuary, covering ${finalTargets.length} creature(s): ${finalTargets.join(', ') || 'none'}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[naturesSanctuary] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! Spectral trees and vines appear in a 15-foot cube within 120 feet. ${finalTargets.length} creature(s) have Half Cover and resistance to ${getRuntimeValue(playerName, SANCTUARY_RESISTANCE_KEY, campaignName) || 'your land choice'}. Lasts 1 minute. As a Bonus Action, you can move the cube up to 60 feet.`,
            automation: auto,
        },
    };
}

export async function moveNaturesSanctuary(action, playerStats, campaignName, targetNames) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Gate moves per duration (default 1 per sanctuary duration)
    const maxMoves = auto.movesPerDuration ?? 1;
    const movesUsed = getMovesUsed(playerName, campaignName);
    if (movesUsed >= maxMoves) {
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} tried to move Nature's Sanctuary but has no moves remaining (${movesUsed}/${maxMoves} used this duration).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[naturesSanctuaryMove] Error:", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No sanctuary moves remaining (${movesUsed}/${maxMoves} used this duration). The cube cannot be moved again until the sanctuary is re-cast.`,
                automation: auto,
            },
        };
    }

    const finalTargets = targetNames || [];

    // FT-046 slice-then-gate idiom (owner ruling 2026-12-17; siblings
    // confirmEncouragingSong / confirmPsychicWhispers): the creature-list write
    // AND the move-counter spend gate on a NON-EMPTY target slice — a
    // zero-target confirm consumes no move and leaves the covered list
    // untouched. The ability_use row + popup stay unconditional (#466
    // honest-event-record); the zero face gets its own honest copy — the delta
    // copy would claim removals that never happened.
    if (finalTargets.length > 0) {
        const existingCreatures = getRuntimeValue(playerName, SANCTUARY_CREATURES_KEY, campaignName) || [];

        // Compute delta
        const added = finalTargets.filter(name => !existingCreatures.includes(name));
        const removed = existingCreatures.filter(name => !finalTargets.includes(name));

        // Update creature list and consume one move
        await setRuntimeValue(playerName, SANCTUARY_CREATURES_KEY, finalTargets, campaignName);
        await setRuntimeValue(playerName, SANCTUARY_MOVES_KEY, movesUsed + 1, campaignName);

        // Log the move with delta detail
        const moveRange = auto.moveRange || 60;

        let logDescription = `${playerName} moved Nature's Sanctuary up to ${moveRange} feet.`;
        if (added.length > 0) logDescription += ` Added: ${added.join(', ')}.`;
        if (removed.length > 0) logDescription += ` Removed: ${removed.join(', ')}.`;
        if (added.length === 0 && removed.length === 0) logDescription += ' No creatures added or removed.';

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: logDescription,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[naturesSanctuaryMove] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} moved the sanctuary up to ${moveRange} feet. ${finalTargets.length} creature(s) covered.`,
                automation: auto,
            },
        };
    }

    // Zero-target face: the honest event record — the confirm is logged and
    // answered, but nothing moved and no move was consumed.
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} tried to move Nature's Sanctuary with no targets selected — nothing moved and no move was consumed.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[naturesSanctuaryMove] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: 'No targets selected — the sanctuary did not move and no move was consumed.',
            automation: auto,
        },
    };
}
