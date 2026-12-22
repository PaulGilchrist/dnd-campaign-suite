import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { infoPopup } from '../../common/infoPopup.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const effectType = auto.effect || 'advantage';
    const effectLabel = effectType === 'advantage' ? 'Advantage' : 'Disadvantage';

    const maxLP = playerStats._trackedResources?.luckyPoints?.max || 0;
    const storedLP = getRuntimeValue(playerName, 'luckyPoints', campaignName);
    const currentLP = Number(storedLP ?? maxLP);

    // Validate-first guard (SESSION 29 wave-77 absent-stored ruling, digest
    // #25 residual): a corrupt _trackedResources max ('abc' survives the
    // `|| 0` leg — truthy) coerces to NaN through Number() when the stored
    // bucket is absent, `NaN <= 0` is FALSE, and the zero gate below would
    // PASS into the NaN−1 spend. SINGLE-operand finiteness check (the
    // healingHandler:626 / reactionDamageHandler:181 fail-closed idiom).
    // Refuse loudly naming the defect, ZERO writes. Finiteness, not typeof.
    if (!Number.isFinite(currentLP)) {
        console.error('[luckyPointHandler] Refusing Lucky Feat spend — luckyPoints is not a finite number (corrupt stored bucket or corrupt tracked max):', playerName, { storedLP, maxLP });
        return infoPopup('Lucky Feat', 'Lucky Feat could not be used — its Luck Points counter is invalid. Nothing was spent.', auto);
    }

    if (currentLP <= 0) {
        return infoPopup('Lucky Feat', `Requires at least 1 Luck Point. You have ${currentLP} remaining.`, auto);
    }

    await setRuntimeValue(playerName, 'luckyPoints', currentLP - 1, campaignName);

    if (effectType === 'advantage') {
        await setRuntimeValue(playerName, 'luckyAdvantageActive', true, campaignName);
    } else {
        await setRuntimeValue(playerName, 'luckyDisadvantageActive', true, campaignName);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Lucky Feat',
        description: `${playerName} used Lucky Feat — ${effectLabel} active on next d20 test (1 LP spent, ${currentLP - 1} LP remaining).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[luckyPoint] Error:", e); });

    const popupMessage = effectType === 'advantage'
        ? 'Advantage on next d20 test.'
        : 'Disadvantage on next d20 attack roll against you.';

    // ledger #21 Design I — Luck Point SPENT + the advantage/disadvantage flag
    // armed (committed use); the resolution marker charges the reaction. The
    // corrupt-counter / zero-LP refusals above stay unmarked (no charge).
    return infoPopup('Lucky Feat', popupMessage, auto, { resolved: true });
}
