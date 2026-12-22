import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

// fixpass#1058 (ledger #26 — BOOK-TRUE completion): Elemental Attunement is a SELF-IMBUE
// (PHB 2024 pp. 106-107: "At the start of your turn, you can expend 1 Focus Point to
// imbue yourself with elemental energy") — the book-true modal spends 1 Focus Point and
// stamps the attunement state; it has NO targets, NO area, NO saves. The fabricated
// manifestation lane's overlay fetch (activeOverlay for the area enumeration) is therefore
// DEAD and removed — the payload carries exactly what the activation face consumes. The
// Focus Points read below is the OPEN-TIME gate only (refuse to open with an empty pool);
// the spend itself is the modal's commit-time write (validate-first at the write seam).
export async function handle(action, playerStats, campaignName, _mapName) {
    const elementalAttunementActive = getRuntimeValue(playerStats.name, 'elementalAttunementActive', campaignName);
    if (elementalAttunementActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Elemental Attunement is already active.',
                automation: action.automation,
            },
        };
    }

    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const maxFP = classLevel?.focus_points || 0;
    const storedFP = getRuntimeValue(playerStats.name, 'focusPoints', campaignName);
    const currentFP = storedFP != null ? Number(storedFP) : (playerStats._trackedResources?.focusPoints?.current ?? maxFP);

    if (currentFP <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Focus Points remaining.`,
                automation: action.automation,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'elementalAttunement',
        payload: {
            action,
            playerStats,
            campaignName,
        },
    };
}
