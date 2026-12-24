import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

// S314 — the Hide reveal marker's identity, re-stated on the GRANT side (the
// S311 precedent, invisibilityShared.js:18-19): the SAME name+effect pair
// hideCheckService.withHideStealthMarker stamps (hideCheckService.js:80-81,
// :93) and hiddenRevealService's leg-2 gate keys on (hiddenRevealService.js
// :32-33, :42, :66-79). Re-stated rather than imported because the marker's
// source-of-truth modules are hide-lane files outside this fix's fence (the
// S311 restatement idiom — each grant-lane module carries its own copy).
const HIDE_MARKER_NAME = 'Hide';
const HIDE_MARKER_EFFECT = 'advantage_on_stealth';

// S314 — the Hide reveal marker release, hoisted to hold handle() under the
// complexity cap (§45 idiom — the S311 resolveGrantBuffs hoist precedent,
// invisibilityShared.js:84-85). The marker-FIRST ownership transfer: while
// the marker ({name:'Hide', effect:'advantage_on_stealth'}) stands on the
// target, hiddenRevealService leg 2 (:66-79) removes the bare 'invisible'
// condition BY NAME on ANY Hide terminator — so a marker left under this
// grant lets an attack/cast/DAMAGE-taken terminator cut Nature's Veil's
// "until end of your next turn" short (the feature's own text carries NO
// such terminator — BOOK > DATA > CODE). The grant side releases the marker
// in ONE coherent read-modify-write the moment the invisibility lands: from
// here the feature's duration governs the condition. This lane stamps NO
// grant buff row of its own (the expiry strips the bare condition), so the
// release is the whole ownership transfer — S311's grant-buff stamp is a
// no-op mirror here, never fabricated. Returns true when the marker was
// actually released (the caller logs the honest row ONLY then).
async function releaseHideMarkerOnGrant(playerName, campaignName) {
    const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(storedBuffs) ? storedBuffs : [];
    const releasedHideMarker = activeBuffs.some(b => b && b.name === HIDE_MARKER_NAME && b.effect === HIDE_MARKER_EFFECT);
    if (releasedHideMarker) {
        await setRuntimeValue(playerName, 'activeBuffs',
            activeBuffs.filter(b => !(b && b.name === HIDE_MARKER_NAME && b.effect === HIDE_MARKER_EFFECT)),
            campaignName);
    }
    return releasedHideMarker;
}

// S314 — the marker release is its OWN honest row (a distinct state change:
// the Hide reveal marker left the target's buff list). Emitted ONLY when the
// marker was actually present and removed — an inert grant (no marker) never
// fabricates a row (the S311 idiom, invisibilityShared.js:162-169). Hoisted
// alongside the release so handle() stays under the complexity cap AND the
// row order matches the family (grant row first, release row second).
async function logHideMarkerRelease(releasedHideMarker, playerName, featureName, campaignName) {
    if (!releasedHideMarker) return;
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName}'s Hide reveal marker was released — ${featureName}'s invisibility now governs the Invisible condition, so Hide's auto-reveal terminators (attack / cast / damage taken) no longer cut its duration short; the feature's duration is the feature's.`,
    }).catch((e) => { console.error("[naturesVeilHandler:log-error]", e); });
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || "Nature's Veil";
    // #17 W-RESKEY (owner ruling 2026-12-20, sub-question (a)): the
    // `|| 'naturesVeilUses'` default is RETIRED — it mirrored the disk-declared
    // key exactly (2024/classes.json Ranger lv14 declares
    // resourceKey: "naturesVeilUses"), so it was a dead correct-key launder.
    // Validate-first LOUD refusal: console.error + honest popup, ZERO writes,
    // no refusal-log row (a data defect is NOT a W13 exhaustion row).
    const resourceKey = auto.resourceKey;
    if (!resourceKey) {
        console.error('[naturesVeilHandler] Refusing uses spend — automation declares no resourceKey:', playerName, featureName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its automation declares no resource key. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    const storedUses = getRuntimeValue(playerName, resourceKey, campaignName);
    const trackedMax = playerStats._trackedResources?.[resourceKey]?.current;
    const maxUses = trackedMax ?? (() => {
        const wis = playerStats.abilities?.find(a => a.name === 'Wisdom');
        return Math.max(wis?.bonus || 0, 1);
    })();
    const currentUses = storedUses != null ? Number(storedUses) : maxUses;
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric uses bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the
    // decrement would write NaN into the runtime store. Refuse loudly naming the
    // defect, ZERO writes, no refusal-log row (a corrupt store is NOT a W13=A
    // exhaustion row). No `storedUses != null` antecedent: the default leg
    // (trackedMax ?? WIS-based max) is provably finite, so non-finite can ONLY
    // be a corrupt stored bucket — and the single-operand test keeps this
    // ratchet-capped handle() decision-neutral (#295 law). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[naturesVeilHandler] Refusing uses spend — stored uses bucket is not a finite number:', playerName, resourceKey, storedUses);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} has been used and cannot be used again until a Long Rest.`,
                automation: auto,
            },
        };
    }
    if (currentUses <= 0) {
        // W13=A refusal row (popup kept): no_uses_remaining, why matching the
        // autoRerollHandler/tempHpBuffHandler Long Rest precedent. Before the
        // decrement below — "Nothing spent." stays honest.
        logFeatureRefusal(campaignName, {
            featureName,
            characterName: playerName,
            reason: 'no_uses_remaining',
            why: 'no uses remaining (recharges on a Long Rest).',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} has been used and cannot be used again until a Long Rest.`,
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, resourceKey, currentUses - 1, campaignName);

    // S314 — release the Hide reveal marker (if present) BEFORE the condition
    // stamps: the release helper owns the marker-FIRST ownership transfer (see
    // its header for the leg-2 hazard this closes).
    const releasedHideMarker = await releaseHideMarkerOnGrant(playerName, campaignName);

    // Apply Invisible condition
    const storedConditions = getRuntimeValue(playerName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    if (!conditions.some(c => String(c).toLowerCase() === 'invisible')) {
        await setRuntimeValue(playerName, 'activeConditions', [...conditions, 'invisible'], campaignName);
    }

    // Set _activeInvisibility_ key so endInvisibilityOnHostileAction works
    await setRuntimeValue('campaign', `_activeInvisibility_${playerName}`, playerStats.name, campaignName);

    // Set expiration: Invisible lasts until end of the player's next turn (creature after player in init order becomes active)
    const combatSummary = getCombatSummary(campaignName);
    let expireOnCreatureName = null;
    if (combatSummary?.creatures) {
        const currentIndex = combatSummary.creatures.findIndex(c => c.name === playerName);
        if (currentIndex >= 0) {
            const nextIndex = (currentIndex + 1) % combatSummary.creatures.length;
            expireOnCreatureName = combatSummary.creatures[nextIndex].name;
        }
    }
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'condition', condition: 'invisible' }
    ], campaignName, rounds: undefined, expireOnCreatureName });

    // Log the ability use
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} — Bonus Action, gained Invisible condition until end of next turn. Uses remaining: ${currentUses - 1}.`,
    }).catch((e) => { console.error("[naturesVeilHandler:log-error]", e); });

    // S314 — the release row follows the grant row (the family order); the
    // helper no-ops when the marker was NOT actually released.
    await logHideMarkerRelease(releasedHideMarker, playerName, featureName, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `<b>${featureName}</b><br/><br/>You invoke spirits of nature to magically hide yourself. You gain the <b>Invisible</b> condition until the end of your next turn.<br/><br/>Uses remaining: ${currentUses - 1}`,
            automation: auto,
        },
    };
}
