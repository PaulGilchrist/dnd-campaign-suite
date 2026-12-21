import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveDiceExpression } from '../../../combat/automation/automationExpressions.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// Resolves Tireless's max uses: the runtime-tracked mirror when present, else
// the WIS-based cap (min 1). EXTRACTED from handle() to keep it decision-neutral
// under the complexity ratchet (#295 law) — the NaN-GATE validate-first guard
// adds a refusal path the ratchet-capped handle() cannot carry inline.
// Behaviour-preserving: the ??-chain is verbatim.
function resolveTirelessMaxUses(playerStats, resourceKey) {
    const trackedMax = playerStats._trackedResources?.[resourceKey]?.current;
    const wis = playerStats.abilities?.find(a => a.name === 'Wisdom');
    return trackedMax ?? Math.max(wis?.bonus || 0, 1);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Tireless';
    // #17 W-RESKEY (owner ruling 2026-12-20, sub-question (a)): the
    // `|| 'tirelessUses'` default is RETIRED — it mirrored the disk-declared
    // key exactly (2024/classes.json Ranger lv10 declares
    // resourceKey: "tirelessUses"), so it was a dead correct-key launder.
    // Validate-first LOUD refusal: console.error + honest popup, ZERO writes,
    // no refusal-log row (a data defect is NOT a W13 exhaustion row).
    const resourceKey = auto.resourceKey;
    if (!resourceKey) {
        console.error('[tirelessHandler] Refusing uses spend — automation declares no resourceKey:', playerName, featureName);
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
    const maxUses = resolveTirelessMaxUses(playerStats, resourceKey);
    const currentUses = storedUses != null ? Number(storedUses) : maxUses;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric uses bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the
    // decrement would write NaN into the runtime store. Refuse loudly naming the
    // defect, ZERO writes. Finite faces (numeric strings included) are untouched
    // — this checks finiteness, not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error('[tirelessHandler] Refusing uses spend — stored uses bucket is not a finite number:', playerName, resourceKey, storedUses);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} has no uses remaining. Regains all on a Long Rest.`,
                automation: auto,
            },
        };
    }

    if (currentUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (regains all on a Long Rest).' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} has no uses remaining. Regains all on a Long Rest.`,
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, resourceKey, currentUses - 1, campaignName);

    const tempHpExpression = auto.tempHpExpression || '1d8 + WIS modifier';
    const processedExpression = resolveDiceExpression(tempHpExpression, playerStats);
    const rollResult = rollExpression(processedExpression);

    if (!rollResult || typeof rollResult.total !== 'number' || rollResult.total <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: Could not calculate temp HP (${tempHpExpression}).`,
                automation: auto,
            },
        };
    }

    const amount = rollResult.total;
    setRuntimeValue(playerName, 'tempHp', amount, campaignName);

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): temp HP is neither the heal hp_change family nor a bare ability_use —
    // the grant rides temp_hp with the family's canonical stamps; the
    // uses-remaining detail rides the description.
    await addEntry(campaignName, {
        type: 'temp_hp',
        targetName: playerName,
        amount,
        sourceName: featureName,
        description: `${playerName} used ${featureName} — gained ${amount} temporary hit points. Uses remaining: ${currentUses - 1}.`,
    }).catch((e) => { console.error("[tirelessHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `<b>${featureName}</b><br/><br/>You push beyond your limits, gaining ${amount} temporary hit points.<br/><br/>Uses remaining: ${currentUses - 1}`,
            automation: auto,
        },
    };
}
