import { checkOncePerTurn } from '../../common/oncePerTurn.js';

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const options = auto.options || [];

    if (options.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no options available.`,
                automation: auto,
            },
        };
    }

    // Check once-per-turn usage
    if (auto.oncePerTurn) {
        const skip = await checkOncePerTurn(action.name, '_FastHands_usedRound', playerStats.name, campaignName);
        if (skip) return skip;
    }

    return {
        type: 'modal',
        modalName: 'bonusActionChoice',
        payload: {
            action,
            options,
        },
    };
}

