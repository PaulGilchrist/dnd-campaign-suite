import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const PEERLESS_ATHLETE_KEY = 'peerlessAthleteActive';

// B5-13 no-fallback resolver (fixpass#1259): the retired `?? 2` default
// FABRICATED 2 Channel Divinity uses on any row that authors none — levels the
// book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd) received
// a fake grant. Absent authorship is a corrupt row, not a grant: loud
// console.error + honest refusal (max 0 → the exhaustion gate refuses with
// no_channel_divinity_charges, zero writes). Never fabricate.
function resolveMaxChannelDivinityCharges(playerStats) {
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
    if (authoredCharges == null) {
        console.error('[peerlessAthleteHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
        return 0;
    }
    return authoredCharges;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check if already active
    const isActive = getRuntimeValue(playerName, PEERLESS_ATHLETE_KEY, campaignName);
    if (isActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} is already active.`,
                automation: auto,
            },
        };
    }

    // Check Channel Divinity charges
    const maxCharges = resolveMaxChannelDivinityCharges(playerStats);
    const storedCharges = getRuntimeValue(playerName, 'channelDivinityCharges', campaignName);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric channelDivinityCharges bucket coerces
    // to NaN through Number(), and `NaN <= 0` is FALSE — the gate below would
    // PASS and the spend would write NaN into the runtime store. Refuse loudly
    // naming the defect, ZERO writes, no refusal-log row (a corrupt store is NOT
    // a W13=A exhaustion row). Finite faces untouched — finiteness, not typeof.
    if (storedCharges != null && !Number.isFinite(currentCharges)) {
        console.error('[peerlessAthleteHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerName, storedCharges);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): peerless_athlete_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    // Spend a charge
    await setRuntimeValue(playerName, 'channelDivinityCharges', currentCharges - 1, campaignName);

    // Activate
    await setRuntimeValue(playerName, PEERLESS_ATHLETE_KEY, true, campaignName);

    // Add buff to activeBuffs
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const newBuffs = [...activeBuffs, { name: action.name, effect: 'peerless_athlete', duration: auto.duration || '1_hour' }];
    await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    // Owner duration law: 1 hour = 600 rounds (1 round = 6 s); the class is
    // DERIVED via sweepClassForRounds (600 ⇒ 'rest': a short or long rest
    // sweeps the buff early, an initiative roll never does; or count maturity,
    // whichever seam hits first).
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'peerless_athlete_end' }
    ], campaignName, rounds: 600, until: sweepClassForRounds(600) });

    // Log the ability use
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Peerless Athlete for 1 hour.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[peerlessAthlete] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! You have Advantage on Strength (Athletics) and Dexterity (Acrobatics) checks, and Long/High Jump distance +10 feet for 1 hour.`,
            automation: auto,
        },
    };
}
