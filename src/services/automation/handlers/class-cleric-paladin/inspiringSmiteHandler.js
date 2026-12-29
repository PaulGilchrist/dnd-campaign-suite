import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { resolveDiceExpression } from '../../../combat/automation/automationService.js';
import { loadMapData } from '../../../maps/mapsService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { resolveChannelDivinityCharges } from '../healing/healingPoolHandler.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// No map: include all allies + self (assume in range)
function collectNoMapTargets(allyList, playerName, hasAllyList) {
    const creatureTargets = [];
    for (const allyName of allyList) {
        if (hasAllyList && allyName !== playerName) {
            creatureTargets.push({ name: allyName, type: 'player' });
        }
    }
    return creatureTargets;
}

async function collectAlliesInRange(allyList, playerName, rangeFt) {
    const creatureTargets = [];
    for (const allyName of allyList) {
        if (allyName === playerName) continue;
        if (await isWithinRange(playerName, allyName, rangeFt)) {
            creatureTargets.push({ name: allyName, type: 'player' });
        }
    }
    return creatureTargets;
}

async function collectMapPlayersInRange(mapPlayers, playerName, rangeFt) {
    const creatureTargets = [];
    for (const p of mapPlayers) {
        if (p.name === playerName) continue;
        if (creatureTargets.length >= 10) break;
        if (await isWithinRange(playerName, p.name, rangeFt)) {
            creatureTargets.push({ name: p.name, type: 'player' });
        }
    }
    return creatureTargets;
}

async function buildCreatureTargets(playerName, campaignName, mapName, rangeFt) {
    const allyList = getAllyList(playerName);
    const hasAllyList = allyList.length > 1;

    if (!mapName || rangeFt == null) {
        const creatureTargets = collectNoMapTargets(allyList, playerName, hasAllyList);
        creatureTargets.push({ name: playerName, type: 'player' });
        return creatureTargets;
    }

    const mapData = await loadMapData(campaignName, mapName);
    const mapPlayers = mapData?.players || [];
    const creatureTargets = hasAllyList
        ? await collectAlliesInRange(allyList, playerName, rangeFt)
        : await collectMapPlayersInRange(mapPlayers, playerName, rangeFt);

    // Include self
    creatureTargets.push({ name: playerName, type: 'player' });
    return creatureTargets;
}

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2,
// feature-automation shape): the validated range face (null = corrupt/missing
// — the caller refuses loudly, never fabricates). The 2024 Inspiring Smite
// row authors range '30 ft', so a block without one is corrupt: the retired
// `auto.range || '30 ft'` tail silently fabricated the range onto the
// ally-collection gate. The ROW is the sole author (#1092 S16 lineage — a
// book-true default is still a fabrication; the corrupt-only face refuses).
function resolveInspiringSmiteRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Class A #1115 (S43): validate-first at the top of the lane — before the
    // cast-token write, the 2d8 roll and the modal dispatch: loud
    // console.error + popup, ZERO writes. Class C W13-A alignment (owner
    // ruling 2026-12-29): a corrupt automation range is a developer data-hole
    // — refusalLog law W13-A keeps developer-only data-hole guards
    // console-only; the logFeatureRefusal row is retired with its
    // 'range_missing' machine token (the rule-blocked faces — e.g.
    // no_channel_divinity_charges — keep their rows).
    const range = resolveInspiringSmiteRange(auto);
    if (!range) {
        console.error('[inspiringSmiteHandler] Refusing ' + action.name + ' — automation block carries no range; corrupt row, zero writes (never fabricate):', auto);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: the automation block's range could not be resolved. Nothing spent.`,
                automation: auto,
            },
        };
    }

    // Check Channel Divinity charges
    const { currentCharges } = resolveChannelDivinityCharges(playerStats);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): the shared resolver coerces a non-numeric
    // channelDivinityCharges bucket to NaN through Number(), and `NaN <= 0` is
    // FALSE — the gate below would PASS and the modal event would carry NaN as
    // the charge count, which useCharActionsModalHandlers then spends (NaN−1)
    // into the store. The default leg is provably finite (authored charges,
    // guarded to 0 when absent — fixpass#1259), so non-finite can ONLY be a
    // corrupt stored bucket.
    // Refuse loudly naming the defect with the leg's own popup, ZERO writes, no
    // refusal-log row (a corrupt store is NOT a uses-exhausted row).
    // Finiteness, not typeof.
    if (!Number.isFinite(currentCharges)) {
        console.error('[inspiringSmiteHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Channel Divinity charges remaining.`,
                automation: auto,
            },
        };
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): inspiring_smite_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Channel Divinity charges remaining.`,
                automation: auto,
            },
        };
    }

    // Check lastAttack for Divine Smite
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const isDivineSmiteCast = lastAttack?.attackName?.toLowerCase() === 'divine smite';
    const isPlayerAttack = lastAttack?.attackerName === playerName;

    // CLA-200: once-per-cast latch. triggerInspiringSmite stamps a fresh
    // inspiringSmiteCastToken on every Divine Smite cast; the distributor
    // confirm stamps inspiringSmiteUsedToken = that token. While they match,
    // this cast has already been answered — refuse instead of rolling another
    // 2d8+level pool spendable for another Channel Divinity.
    let castToken = await getRuntimeValue(playerName, 'inspiringSmiteCastToken', campaignName);
    if (castToken == null) {
        castToken = Date.now();
        await setRuntimeValue(playerName, 'inspiringSmiteCastToken', castToken, campaignName);
    }
    const usedToken = await getRuntimeValue(playerName, 'inspiringSmiteUsedToken', campaignName);

    if (isDivineSmiteCast && isPlayerAttack && usedToken === castToken) {
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            description: `${action.name} refused (inspiring_smite_refused): already expended for this Divine Smite cast.`,
        }).catch((e) => { console.error("[inspiringSmiteHandler:log-error]", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has already been used for this Divine Smite. It re-arms when you cast Divine Smite again.`,
                automation: auto,
            },
        };
    }

    if (!isDivineSmiteCast || !isPlayerAttack) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} can only be used immediately after casting Divine Smite.`,
                automation: auto,
            },
        };
    }

    // Calculate temp HP: 2d8 + paladin level
    const expression = '2d8 + paladin level';
    const resolved = resolveDiceExpression(expression, playerStats);
    const result = rollExpression(resolved);
    const tempHpAmount = result ? result.total : 0;

    if (tempHpAmount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Could not calculate temp HP.`,
                automation: auto,
            },
        };
    }

    // Build target list using allies within range (Class A #1115: the range
    // was validate-firsted at the top of handle() — the read below only ever
    // sees the row's authored range).
    const rangeFt = rangeToFeet(range);
    const creatureTargets = await buildCreatureTargets(playerName, campaignName, _mapName, rangeFt);

    // Dispatch CustomEvent to show modal
    window.dispatchEvent(new CustomEvent('inspiring-smite-pending', {
        detail: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            tempHp: tempHpAmount,
            roll: `2d8 + ${playerStats.level}`,
            channelDivinityCharges: currentCharges,
            castToken,
        },
    }));

    return null;
}
