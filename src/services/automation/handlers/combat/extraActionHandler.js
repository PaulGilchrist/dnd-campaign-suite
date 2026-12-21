import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { automationInfoPopup } from '../../../shared/popupResponse.js';
import { loadCombatSummary } from '../../../../services/encounters/combatData.js';

// CLA-004: every round read MUST thread campaignName and come from a FRESH
// combat context — getCurrentCombatRound() without campaignName reads the
// campaign-keyed cache as undefined -> null and pins the round to 1, which
// latched once-per-turn refusals forever after the first use.
async function freshRound(campaignName) {
    const cs = await loadCombatSummary(campaignName);
    return cs?.round ?? 1;
}

// fixpass#961 (hygiene batch 6): the extra_action disk rows author snake_case
// recharge tokens (classes.json, both rulesets: Action Surge 'short_rest' ×2
// + Thief's Reflexes 'long_rest') — the refusal popup and the spend log used
// to interpolate the RAW token ("Recharges on a long_rest."). Humanize it:
// same shape as the sibling bonusActionAttackHandler.js rechargeLabel, with
// this lane's own missing-recharge default ('Short Rest' — pinned; every disk
// row declares one, so the default is the corrupt/fixture face only).
function rechargeLabel(recharge) {
    return String(recharge || 'Short Rest').split(/[_\s]+/).filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || 'Short Rest';
}

function extraActionPopup(action, auto, description) {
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

function refusal(action, playerName, campaignName, reason) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'action_surge_refused',
        name: action.name,
        description: `${action.name}: ${reason}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[extraActionHandler:refusal-log-error]', e); });

    return extraActionPopup(action, action.automation, `${action.name} ${reason}`);
}

async function gateOncePerCombat(action, auto, playerName, campaignName) {
    if (!auto.oncePerCombat) return null;
    const combatSummary = await loadCombatSummary(campaignName);
    if (combatSummary && combatSummary.round > 1) {
        return refusal(action, playerName, campaignName, 'can only be used once per combat.');
    }
    return null;
}

async function gateFirstRoundOnly(action, auto, playerName, campaignName) {
    if (!auto.firstRoundOnly) return null;
    const currentRound = await freshRound(campaignName);
    if (currentRound > 1) {
        return refusal(action, playerName, campaignName, 'can only be used in the first round of combat.');
    }
    return null;
}

function gateUsesRemaining({ action, auto, playerStats, campaignName, usesMax, resourceKey }) {
    if (usesMax <= 0) return null;
    const usesUsed = Number(getRuntimeValue(playerStats.name, resourceKey, campaignName) ?? usesMax);
    if (usesUsed > 0) return null;
    return refusal(action, playerStats.name, campaignName, `has no uses remaining. Recharges on a ${rechargeLabel(auto.recharge)}.`);
}

// CLA-004: stamp/compare the FRESH round (campaignName threaded). The latch
// re-arms at the round wrap (PLAYER_ROUND_LATCH_KEYS in navigationHandlers.js
// + Initiative.jsx clearPlayerRoundFlags), mirroring the verified
// _War_Magic_usedRound (CLA-381) / _Wrath_of_the_Sea_usedRound (CLA-393)
// once-per-turn latches.
async function gateOncePerTurn(action, auto, playerStats, campaignName) {
    if (!auto.oncePerTurn) return null;
    // W11(a) single-shape read/write: the canonical { round, activeCreature } record.
    const usedThisRound = getRuntimeValue(playerStats.name, 'actionSurgeUsedThisRound', campaignName);
    const currentRound = await freshRound(campaignName);
    const latchRound = Number(usedThisRound == null ? 0 : usedThisRound.round);
    // Validate-first guard (fixpass#849 census F2 — ROUND-LATCH FAMILY FIX WAVE
    // BATCH B, the damageReductionHandler:165-182 #361 fail-open LATCH mirror):
    // the former gate `usedThisRound != null && usedThisRound?.round ===
    // currentRound` was a PARTIAL guard — a corrupt RECORD face (its .round
    // non-finite but the !=null leg holding) PASSED and Action Surge re-fired
    // in the same round, with the write-through below silently repairing the
    // corrupt face AFTER the leak press (a DECISION leak, not a NaN write —
    // the stamp side writes a finite round). The null-leg 0 default is
    // provably finite and freshRound never returns 0, so the unset baseline
    // stays byte-identical. FAIL CLOSED: loud console.error + this lane's
    // popup face with defect-naming copy, ZERO writes (no uses spend, no
    // latch stamp), NO action_surge_refused row (developer guard — a corrupt
    // store is NOT an already-used row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[extraActionHandler] Refusing ' + action.name + ' — stored round latch is not a finite number:', playerStats.name, 'actionSurgeUsedThisRound');
        return extraActionPopup(action, auto, `${action.name} could not be used — its stored round latch is invalid. Nothing was spent.`);
    }
    if (latchRound === currentRound) {
        return refusal(action, playerStats.name, campaignName, 'can only be used once per turn.');
    }
    await setRuntimeValue(playerStats.name, 'actionSurgeUsedThisRound', { round: currentRound, activeCreature: playerStats.name }, campaignName);
    return null;
}

async function consumeExtraActionUses(auto, playerStats, campaignName, usesMax, resourceKey) {
    let usesLeft = null;
    if (usesMax > 0) {
        const usesUsed = Number(getRuntimeValue(playerStats.name, resourceKey, campaignName) ?? usesMax);
        if (usesUsed > 0) {
            usesLeft = usesUsed - 1;
            await setRuntimeValue(playerStats.name, resourceKey, usesLeft, campaignName, true);
        }
    }

    if (auto.oncePerCombat) {
        usesLeft = 0;
        await setRuntimeValue(playerStats.name, resourceKey, 0, campaignName, true);
    }
    return usesLeft;
}

function logSurgeSpend(action, playerStats, campaignName, usesLeft) {
    const recharge = rechargeLabel(action.automation.recharge);
    const remaining = usesLeft === null ? '' : ` ${usesLeft} use(s) remain until your next ${recharge}.`;
    return addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} uses ${action.name} to take one additional action this turn.${remaining}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[extraActionHandler:spend-log-error]', e); });
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const usesMax = auto.uses || 1;
    // #17 W-RESKEY (owner ruling 2026-12-20): the `|| 'actionSurgeUses'`
    // fallback is RETIRED (no-fallback law) — every extra_action disk row now
    // DECLARES its resourceKey (classes.json Action Surge ×2 + Thief's
    // Reflexes; 2024/classes.json same). A row that declares none is a data
    // defect: validate-first LOUD refusal BEFORE every gate (the turn gate
    // stamps a latch — zero writes on the defect face), no
    // action_surge_refused row (a developer guard is NOT an already-used
    // row), never a fabricated key.
    const resourceKey = auto.resourceKey;
    if (!resourceKey) {
        console.error('[extraActionHandler] Refusing ' + action.name + ' — its automation declares no resourceKey:', playerStats.name);
        return extraActionPopup(action, auto, `${action.name} could not be used — its automation declares no resource key. Nothing was spent.`);
    }

    const combatRefusal = await gateOncePerCombat(action, auto, playerStats.name, campaignName);
    if (combatRefusal) return combatRefusal;

    const roundRefusal = await gateFirstRoundOnly(action, auto, playerStats.name, campaignName);
    if (roundRefusal) return roundRefusal;

    const usesRefusal = gateUsesRemaining({ action, auto, playerStats, campaignName, usesMax, resourceKey });
    if (usesRefusal) return usesRefusal;

    const turnRefusal = await gateOncePerTurn(action, auto, playerStats, campaignName);
    if (turnRefusal) return turnRefusal;

    const usesLeft = await consumeExtraActionUses(auto, playerStats, campaignName, usesMax, resourceKey);

    await logSurgeSpend(action, playerStats, campaignName, usesLeft);

    return automationInfoPopup(action);
}
