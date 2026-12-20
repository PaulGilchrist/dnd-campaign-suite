import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { infoPopup } from '../../common/infoPopup.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { findPactSlotLevel, hasPactSlotAvailable } from './pactMagicUtils.js';

// Build save DC — CLA-053: the data authors saveDc:'ability' + saveAbility:'CHA';
// the old `auto.saveDc || …` shortcut returned the STRING 'ability' (always-fail
// compares), and the fallback read auto.saveType (WIS) instead of saveAbility (CHA).
// buildSaveDc is the verified seam (savePrompt.js:12 handles 'ability').
function resolveClairvoyantSaveDc(auto, playerStats) {
    return buildSaveDc(auto, playerStats);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Clairvoyant Combatant';

    // Check uses remaining
    const storedUses = getRuntimeValue(playerName, 'clairvoyantCombatantUses', campaignName);
    const currentUses = Number(storedUses ?? 0);
    const maxUses = auto.uses || 1;

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 (c) defense-in-depth —
    // census lane 3, the exact mirror of the hurlThroughHellHandler lane 2;
    // fence-B reactionSaveHealHandler bare-before-use shape): a corrupt stored
    // bucket coerces to NaN; `NaN < maxUses` is FALSE and the pact arm is FALSE
    // too (hasPactSlotAvailable requires currentUses >= maxUses — NaN fails
    // it), so canUse refused with a FABRICATED "No uses remaining" popup over a
    // corrupt counter and the corruption persisted unrepaired (the bounded
    // face: a fabricated exhaustion claim, never a NaN write — the modal's
    // hasUse arm and the pact arm both fail closed on NaN). The default leg is
    // the literal 0 — provably finite — so non-finite can ONLY be a corrupt
    // stored bucket: the BARE single-operand form applies. FAILS CLOSED: loud
    // console.error + defect-naming popup, ZERO writes, no refusal-log row (a
    // corrupt store is NOT an exhaustion face). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[clairvoyantCombatant] Refusing uses gate — stored clairvoyantCombatantUses bucket is not a finite number:', playerName, storedUses);
        return infoPopup(featureName, `${featureName} could not be used — its stored clairvoyantCombatantUses counter is invalid. Nothing was spent.`, auto);
    }

    // Find Pact Magic slot level (highest spell slot level the warlock has)
    const pactSlotLevel = findPactSlotLevel(playerStats);

    // Check Pact Magic slot availability if needed
    const pactSlotsAvailable = hasPactSlotAvailable({ playerStats, playerName, campaignName, auto, currentUses, maxUses, pactSlotLevel });

    // Check if we can use at all
    const canUse = currentUses < maxUses || (auto.pactMagicRecharge && pactSlotsAvailable);

    if (!canUse) {
        let reason = `${featureName}: No uses remaining. Recharges on a Short or Long Rest.`;
        if (auto.pactMagicRecharge) {
            reason = `${featureName}: No uses remaining. Recharges on a Short or Long Rest, or expend a Pact Magic spell slot to use ${featureName}. No Pact Magic slots available.`;
        }
        return infoPopup(featureName, reason, auto);
    }

    // Get the target from Awakened Mind bond
    const awakenedMindTarget = getRuntimeValue(playerName, 'awakenedMindTarget', campaignName);

    if (!awakenedMindTarget) {
        return infoPopup(featureName, `${featureName} requires an active Awakened Mind bond. Activate Awakened Mind first to form a telepathic bond with a creature.`, auto);
    }

    const saveDc = resolveClairvoyantSaveDc(auto, playerStats);
    const saveType = auto.saveType || 'WIS';

    // Return modal for confirmation
    return {
        type: 'modal',
        modalName: 'clairvoyantCombatant',
        payload: {
            action,
            playerStats,
            campaignName,
            targetName: awakenedMindTarget,
            saveType,
            saveDc,
            currentUses,
            maxUses,
            pactSlotLevel,
            pactSlotsAvailable,
            pactMagicRecharge: !!auto.pactMagicRecharge,
        },
    };
}
