import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const maxFP = classLevel?.focus_points || 0;
    const storedFP = getRuntimeValue(playerStats.name, 'focusPoints', campaignName);
    const currentFP = storedFP != null ? Number(storedFP) : (playerStats._trackedResources?.focusPoints?.current ?? maxFP);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric focusPoints bucket coerces to NaN
    // through Number(), and `NaN < 2` is FALSE — the gate below would PASS and
    // the spend would write NaN−2 into focusPoints. The default legs are
    // provably finite (focus_points || 0 / tracked ?? maxFP), so non-finite can
    // ONLY be a corrupt stored bucket. Refuse loudly naming the defect with the
    // leg's own popup, ZERO writes. Finiteness, not typeof.
    if (!Number.isFinite(currentFP)) {
        console.error('[elementalBurst] Refusing Focus Point spend — stored focusPoints is not a finite number:', playerStats.name)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Not enough Focus Points remaining. 2 required.`,
                automation: action.automation,
            },
        };
    }

    if (currentFP < 2) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Not enough Focus Points remaining. 2 required.`,
                automation: action.automation,
            },
        };
    }

    await setRuntimeValue(playerStats.name, 'focusPoints', currentFP - 2, campaignName);
    window.dispatchEvent(new CustomEvent('focus-points-updated'));

    return {
        type: 'modal',
        modalName: 'elementalBurst',
        payload: {
            action,
            playerStats,
            campaignName,
            mapName: _mapName,
        },
    };
}
