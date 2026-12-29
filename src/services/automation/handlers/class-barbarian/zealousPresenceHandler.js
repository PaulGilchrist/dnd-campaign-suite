import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { toggleBuff } from '../../common/buffToggle.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

const ZEALOUS_PRESENCE_KEY = 'zealousPresenceActive';

function infoPopup(action, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
            automation: auto,
        },
    };
}

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2,
// feature-automation shape): the validated range face (null = corrupt/missing
// — the caller refuses loudly, never fabricates). The 2024 Zealous Presence
// row authors range '60 ft', so a block without one is corrupt: the retired
// `auto.range || '60_ft'` tail silently fabricated the range onto the
// target-collection gate. The ROW is the sole author (#1092 S16 lineage — a
// book-true default is still a fabrication; the corrupt-only face refuses).
function resolveZealousPresenceRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + popup, ZERO writes) — the #1092 refuseMissingDeathWardRange
// twin. Returns the refusal popup for the caller. handle() gates ONLY (W10(a)
// zero-write picker-open leg), so the refusal costs nothing — the picker never
// opens and the confirm spend is never reached. Class C W13-A alignment (owner
// ruling 2026-12-29): a corrupt automation range is a developer data-hole —
// refusalLog law W13-A keeps developer-only data-hole guards console-only;
// the logFeatureRefusal row is retired with its 'range_missing' machine token
// (the rule-blocked faces — no_uses_remaining / no_uses_remaining_no_rage_points
// — keep their rows).
function refuseMissingZealousPresenceRange(action) {
    console.error('[zealousPresenceHandler] Automation block carries no range — refusing the chooser with zero writes (never fabricate):', action.automation);
    return infoPopup(action, action.automation, `${action.name} refused: the automation block's range could not be resolved. Nothing spent.`);
}

// Handle uses and rage expenditure (same pattern as saveAttackHandler.js).
// Returns an info-popup when exhausted, or null when a use was consumed.
// W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): the
// celestialRevelationGates idiom — handle() passes consumeUses=false (gate
// only; the picker-open leg is zero-write so a cancelled pick wastes
// nothing), confirmZealousPresence() passes consumeUses=true (gate + spend
// at confirm, the ONE spend leg for the whole press).
async function expendUseOrRage(action, auto, playerStats, campaignName, consumeUses) {
    const playerName = playerStats.name;
    const maxUses = auto.usesMax ?? auto.uses ?? 0;
    if (maxUses <= 0) return null;

    const usedUpPopup = infoPopup(action, auto, `${action.name} has been used and cannot be used again until a long rest.`);
    const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
    const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(storedUses ?? maxUses);
    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 (c) defense-in-depth —
    // census lane 1; mistyWandererHandler readFreeCastCount FENCE W shape): a
    // corrupt stored uses bucket coerces to NaN, `NaN > 0` is FALSE, and the
    // face falls THROUGH to the rage-payment leg — which is guarded only against
    // a corrupt ragePoints bucket, so a HEALTHY rage pool would MIS-CHARGE (the
    // bounded face: 1 rage point spent on a corrupt uses counter, then the
    // activation commits). The default leg is the data-authored maxUses (not
    // provably finite from this expression), so the TWO-operand presence form
    // applies: only a PRESENT non-finite stored bucket is refused. The guard
    // sits BEFORE the payment-leg fall-through, covering both call legs (the
    // handle() gate and the confirmZealousPresence spend): FAILS CLOSED with a
    // defect-naming popup, ZERO writes, no refusal-log row (a corrupt store is
    // NOT a uses-exhausted W13=A row). Finiteness, not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error(`[zealousPresence] Refusing uses gate — stored ${usesKey} is not a finite number:`, playerName, storedUses);
        return infoPopup(action, auto, `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`);
    }
    if (currentUses > 0) {
        if (consumeUses) {
            await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
        }
        return null;
    }

    return expendRageOrRefuse({ action, auto, playerStats, campaignName, usedUpPopup, consumeUses });
}

// The uses-exhausted leg: the plain refusal when the row carries no
// rage-payment recharge, else the rage-point payment (validate-first NaN
// guard, W13=A compound refusal row). EXTRACTED from expendUseOrRage to keep
// that function decision-neutral under the complexity ratchet (#295 law) —
// the W10(a) consumeUses parameter added the payment branch the ratchet-capped
// parent cannot carry inline. Behaviour-preserving: the spend and both refusal
// legs are verbatim from the inline form.
async function expendRageOrRefuse({ action, auto, playerStats, campaignName, usedUpPopup, consumeUses }) {
    if (auto.recharge !== 'long_rest_or_expend_rage') {
        // W13=A refusal row (popup kept): uses-exhausted leg. Before any
        // decrement/payment — "Nothing spent." stays honest on both legs.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
        return usedUpPopup;
    }

    const playerName = playerStats.name;
    const storedRage = getRuntimeValue(playerName, 'ragePoints', campaignName);
    const currentRage = storedRage != null ? Number(storedRage) : (playerStats._trackedResources?.ragePoints?.current ?? 0);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric ragePoints bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the spend
    // would write NaN into the runtime store. Refuse loudly naming the defect,
    // ZERO writes; never repair or silently coerce the corrupt bucket. A corrupt
    // store is NOT a uses-exhausted W13=A row, so no refusal-log row is added.
    // Finite faces (numeric strings included) are untouched — this checks
    // finiteness, not typeof.
    if (storedRage != null && !Number.isFinite(currentRage)) {
        console.error('[zealousPresence] Refusing rage-point spend — stored ragePoints is not a finite number:', playerName, storedRage);
        return usedUpPopup;
    }
    if (currentRage <= 0) {
        // W13=A refusal row (popup kept): uses exhausted AND the rage pool is
        // empty — compound token per the illusorySelfHandler
        // no_uses_remaining_no_slots precedent.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining_no_rage_points', why: 'no uses remaining and no Rage points available to expend instead (recharges on a Long Rest).' });
        return usedUpPopup;
    }

    if (consumeUses) {
        await setRuntimeValue(playerName, 'ragePoints', currentRage - 1, campaignName);
    }
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check if Zealous Presence is already active
    const isActive = getRuntimeValue(playerName, ZEALOUS_PRESENCE_KEY, campaignName);
    if (isActive) {
        return infoPopup(action, auto, `${action.name} is already active.`);
    }

    // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): the
    // picker-open leg GATES ONLY — zero writes. The decrement lives in
    // confirmZealousPresence (expendUseOrRage consumeUses=true), so a
    // cancelled pick (onSkip) wastes nothing.
    const exhausted = await expendUseOrRage(action, auto, playerStats, campaignName, false);
    if (exhausted) return exhausted;

    // CLA-394: Gather creature targets from combat context (exclude self),
    // range-gated to "within 60 feet" (CLA-378 recipe — gridless resolves
    // lenient, but the gate is consulted).
    // Class A #1115 (S43): validate-first — a corrupt/missing range refuses
    // here (loud + popup, zero writes), never laundered onto the
    // target-collection gate as a fabricated '60_ft'.
    const range = resolveZealousPresenceRange(auto);
    if (!range) return refuseMissingZealousPresenceRange(action);

    const combatSummary = await getCombatContext(campaignName);
    const rangeFt = rangeToFeet(range);
    const creatureTargets = [];
    if (combatSummary?.creatures) {
        for (const c of combatSummary.creatures) {
            if (c.name === playerName) continue;
            const inRange = await isWithinRange(playerName, c.name, rangeFt);
            if (inRange) {
                creatureTargets.push({ name: c.name });
            }
        }
    }

    return {
        type: 'modal',
        modalName: 'zealousPresenceTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            maxTargets: auto.targets || 10,
        },
    };
}

export async function confirmZealousPresence(action, playerStats, campaignName, targetNames) {
    const playerName = playerStats.name;
    const auto = action.automation;
    const finalTargets = (targetNames || []).slice(0, auto.targets || 10);

    // FT-046 slice-then-gate idiom (owner ruling 2026-12-17; siblings
    // confirmEncouragingSong / confirmPsychicWhispers): the ENTIRE mutation
    // commit gates on a NON-EMPTY target slice — the activation flag stamp AND
    // the per-target buff/expiration grants. A zero-target confirm stamps no
    // flag: pre-fix the flag latched with its clear-expiration trapped inside
    // the per-target loop, so an empty selection left zealousPresenceActive
    // STUCK TRUE forever and the handle() already-active gate blocked every
    // future use. Only the honest ability_use row + popup commit on empty.
    if (finalTargets.length > 0) {
        // W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit): this
        // is the ONE spend leg for the whole press — handle() gates only,
        // so a cancelled pick wastes nothing. FT-046 slice-then-gate (owner
        // ruling 2026-12-17; siblings confirmEncouragingSong /
        // confirmPsychicWhispers / activateNaturesSanctuary): the spend AND
        // the activation commit gate on a NON-EMPTY target slice. The gate
        // re-reads the bucket fresh at confirm (the picker dwell may have
        // drained it — the confirmVitalityOfTheTree re-gate precedent);
        // exhaustion refuses with the W13=A row and ZERO commit.
        const exhausted = await expendUseOrRage(action, auto, playerStats, campaignName, true);
        if (exhausted) return exhausted;

        // Activate the Zealous Presence marker
        await setRuntimeValue(playerName, ZEALOUS_PRESENCE_KEY, true, campaignName);

        // Apply buff to each selected creature. CLA-394: toggleBuff signature is
        // (source, name, auto, campaign, target) — pass the barbarian as source so
        // buff attribution reads sourceCharacter=DraconicDragon, not the target.
        for (const targetName of finalTargets) {
            toggleBuff(
                playerName,
                'Zealous Presence',
                {
                    effect: 'advantage_attacks_and_saves',
                    duration: auto.duration || 'until_start_of_next_turn',
                },
                campaignName,
                targetName
            );

            // Register expiration for start of barbarian's next turn
            addExpiration({ attackerName: playerName, targetName, effects: [
                { type: 'remove_active_buff', buffName: 'Zealous Presence' },
                { type: 'clear_runtime_value', creatureName: playerName, key: ZEALOUS_PRESENCE_KEY }
            ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
        }
    }

    // Log the ability use
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Zealous Presence, granting Advantage on attack rolls and saving throws to ${finalTargets.join(', ') || 'no one'} until the start of their next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[zealousPresence] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! Granting Advantage on attack rolls and saving throws to ${finalTargets.length} target(s) (${finalTargets.join(', ') || 'none'}).`,
            automation: auto,
        },
    };
}
