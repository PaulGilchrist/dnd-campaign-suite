import { setTempHp } from '../buffs/tempHpService.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { addEntry } from '../../../ui/logService.js';
import { loadMapData } from '../../../maps/mapsService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

const ALLY_GRANT_SOURCES = new Set(['magical_cunning', 'short_rest', 'long_rest']);

function isCelestialPatron(playerStats) {
    const majorName = ((playerStats.class || {}).major || {}).name;
    const subclassName = ((playerStats.class || {}).subclass || {}).name;
    return majorName === 'Celestial Patron' || subclassName === 'Celestial Patron';
}

export async function grantCelestialResilience(playerStats, campaignName, source, _mapName) {
    if (!isCelestialPatron(playerStats)) return null;

    const features = playerStats.specialActions || [];
    const feature = features.find(f => f.name === 'Celestial Resilience');
    if (!feature) return null;

    const auto = feature.automation;
    if (!auto) return null;

    // Class A #1125 (S53 — the #1115 range-guard twin on the expression faces):
    // validate-first. The sole disk producer (2024/classes.json Celestial
    // Patron — Celestial Resilience; the 5e Warlock subclasses are
    // Fiend/Archfey/Great Old One, so 2024 is the ONLY ruleset that authors this
    // feature) authors tempHpExpression 'warlock level + CHA modifier', so a
    // missing/blank face is corrupt-only: the retired
    // `|| 'warlock level + CHA modifier'` tail fabricated the self-grant amount
    // (a book-true literal is STILL a fabrication — the Death Ward lesson).
    // Refuse the grant LOUDLY, zero writes (setTempHp never runs).
    // Developer-guard canon: console-only, no logFeatureRefusal row (the #1115
    // landed shape in this file).
    const selfExpr = auto.tempHpExpression;
    if (typeof selfExpr !== 'string' || selfExpr.trim() === '') {
        console.error('[celestialResilienceHandler] Refusing the grant — automation block carries no tempHpExpression; corrupt row, zero writes (never fabricate):', auto);
        return null;
    }

    const selfTempHp = evaluateAutoExpression(selfExpr, playerStats);
    // !Number.isFinite subsumes the former typeof arm — refuses NaN AND Infinity
    // (the evaluator's 1/0 face; automationExpressions.js:280 gates NaN but passes
    // ±Infinity) at the same decision count (fixpass#295 / 🔴 PP63 idiom).
    if (!Number.isFinite(selfTempHp) || selfTempHp <= 0) return null;

    await setTempHp(playerStats.name, selfTempHp, campaignName);

    const result = {
        selfTempHp,
        message: `${playerStats.name} gains ${selfTempHp} temporary hit points from Celestial Resilience.`,
    };

    if (ALLY_GRANT_SOURCES.has(source)) {
        await attachAllyGrant(result, playerStats, campaignName, auto, _mapName);
    }

    return result;
}

async function collectRangeCandidates(mapName, campaignName, playerStats) {
    const mapPlayers = mapName ? (await loadMapData(campaignName, mapName))?.players || [] : [];
    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];
    return mapPlayers.length > 0
        ? mapPlayers.filter(p => p.name !== playerStats.name)
        : allCreatures.filter(c => c.name !== playerStats.name);
}

async function attachAllyGrant(result, playerStats, campaignName, auto, mapName) {
    // Class A #1125 (S53 — the expression-face twin of the range guard below):
    // validate-first. The disk row authors allyTempHpExpression
    // 'floor(warlock level / 2) + CHA modifier' (census above), so a
    // missing/blank face is corrupt-only: the retired
    // `|| 'floor(warlock level / 2) + CHA modifier'` tail fabricated the
    // ally-grant amount. Corrupt face degrades the ALLY leg PER LEG: loud
    // console.error + NO ally writes (the #1115 range-leg canon — the self
    // grant stands, so a "Nothing spent." row would be false; developer-guard
    // console-only).
    const allyExpr = auto.allyTempHpExpression;
    if (typeof allyExpr !== 'string' || allyExpr.trim() === '') {
        console.error('[celestialResilienceHandler] Refusing the ALLY grant leg — automation block carries no allyTempHpExpression; corrupt row, zero ally writes (never fabricate):', auto);
        return;
    }

    const allyTempHp = evaluateAutoExpression(allyExpr, playerStats);
    // Same !Number.isFinite arm-substitution as the self leg above (fixpass#295 idiom).
    if (!Number.isFinite(allyTempHp) || allyTempHp <= 0) return;

    // Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2,
    // feature-automation shape): the 2024 Celestial Resilience row authors
    // range '60_ft', so a block without one is corrupt: the retired
    // `auto.range || '60_ft'` tail fabricated the range onto the ally-range
    // gate (granting temp HP to allies the row never scoped). The ROW is the
    // sole author (#1092 S16 lineage — a book-true default is still a
    // fabrication). The range scopes ONLY the ally leg (the self grant above
    // is range-independent), so the corrupt face degrades PER LEG: loud
    // console.error + NO ally writes (result.allyTempHp/maxAllies/allies stay
    // unset — handle() then renders the self-only popup, never the ally
    // modal). No logFeatureRefusal row: the feature did NOT refuse (the self
    // temp HP was granted — a "Nothing spent." row would be false); this is
    // the file's developer-guard canon (console-only, zero fabricated writes).
    const range = auto.range;
    if (typeof range !== 'string' || range.trim() === '') {
        console.error('[celestialResilienceHandler] Refusing the ALLY grant leg — automation block carries no range; corrupt row, zero ally writes (never fabricate):', auto);
        return;
    }

    // Class A #1125 (S53 — the maxAllies face): validate-first. The disk row
    // authors maxAllies 5 (census above), so a missing/non-positive-integer
    // face is corrupt-only: the retired `|| 5` tail fabricated the ally-modal
    // CHOOSER CAP (the modal's maxTargets). Same per-leg degradation as the two
    // guards above, placed BEFORE the range collection so the corrupt face has
    // zero side effects (the #1115 no-side-effect discipline). The #1116
    // ROW-face discipline: strict integer + positive, no pinned coercion face.
    const maxAllies = auto.maxAllies;
    if (!Number.isInteger(maxAllies) || maxAllies <= 0) {
        console.error('[celestialResilienceHandler] Refusing the ALLY grant leg — automation block carries no usable maxAllies; corrupt row, zero ally writes (never fabricate):', auto);
        return;
    }

    const rangeFt = rangeToFeet(range);
    const allies = [];

    if (rangeFt != null) {
        const candidates = await collectRangeCandidates(mapName, campaignName, playerStats);
        for (const creature of candidates) {
            if (await isWithinRange(playerStats.name, creature.name, rangeFt)) {
                allies.push({ name: creature.name, type: creature.type || 'player', currentHp: creature.currentHp || 0, maxHp: creature.maxHp || 0 });
            }
        }
    }

    result.allyTempHp = allyTempHp;
    result.maxAllies = maxAllies;
    result.allies = allies;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    if (!_mapName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${playerStats.name} gains temporary hit points from Celestial Resilience when using Magical Cunning or finishing a Short or Long Rest.`,
                automation: action.automation,
            },
        };
    }

    const result = await grantCelestialResilience(playerStats, campaignName, 'magical_cunning', _mapName);
    if (!result) return null;

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): the self-grant rides temp_hp with the family's canonical stamps
    // (temp HP is neither the heal hp_change family nor a bare ability_use).
    await addEntry(campaignName, {
        type: 'temp_hp',
        targetName: playerStats.name,
        amount: result.selfTempHp,
        sourceName: action.name,
        description: result.message,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[celestialResilience] Error:", e); });

    if (result.allyTempHp && result.maxAllies && result.allies && result.allies.length > 0) {
        return {
            type: 'modal',
            modalName: 'celestialResilienceModal',
            payload: {
                creatureTargets: result.allies,
                allyTempHp: result.allyTempHp,
                selfTempHp: result.selfTempHp,
                maxTargets: result.maxAllies,
                action: action,
            },
        };
    }

    let popupMessage = result.message;
    if (result.allies && result.allies.length === 0 && result.allyTempHp) {
        popupMessage += ` No allies in range to gain ${result.allyTempHp} temporary hit points.`;
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: popupMessage,
            automation: action.automation,
        },
    };
}

export async function confirmCelestialResilience(action, playerStats, campaignName, selectedTargets) {
    if (!selectedTargets || selectedTargets.length === 0) {
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} selected no allies for Celestial Resilience.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[celestialResilience] Error:", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${playerStats.name} selected no allies.`,
                automation: action.automation,
            },
        };
    }

    const features = playerStats.specialActions || [];
    const feature = features.find(f => f.name === 'Celestial Resilience');
    const auto = feature?.automation;
    // Class A #1125 (S53 — the confirm-leg twin of the grant-side ally guard):
    // validate-first. The retired `|| 'floor(warlock level / 2) + CHA modifier'`
    // tail fabricated the grant amount for a missing feature row / missing
    // expression (the feature-not-found face leaves `auto` undefined — reachable
    // when the row changed between modal-open and confirm). Refuse the confirm
    // LOUDLY with zero setTempHp writes; the target selection stands declined
    // (the explicit "selected no allies" face above owns the empty-selection
    // lane). Developer-guard canon: console-only, no refusal row.
    const allyExpr = auto?.allyTempHpExpression;
    if (typeof allyExpr !== 'string' || allyExpr.trim() === '') {
        console.error('[celestialResilienceHandler] Refusing the ally grant confirmation — automation block carries no allyTempHpExpression; corrupt row, zero writes (never fabricate):', auto);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not grant temporary hit points — its automation block carries no ally temp HP expression. Nothing was granted.`,
                automation: auto,
            },
        };
    }
    const allyTempHp = evaluateAutoExpression(allyExpr, playerStats);

    for (const targetName of selectedTargets) {
        await setTempHp(targetName, allyTempHp, campaignName);
        // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
        // digest #7): PER-TARGET grant rows — the temp_hp class stamps ONE
        // recipient per row (the summary-row shape can't carry the family's
        // stamps); the popup still carries the summary prose.
        await addEntry(campaignName, {
            type: 'temp_hp',
            targetName,
            amount: allyTempHp,
            sourceName: action.name,
            description: `${playerStats.name} grants ${allyTempHp} temporary hit points to ${targetName}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[celestialResilience] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${playerStats.name} grants ${allyTempHp} temporary hit points to ${selectedTargets.join(', ')}.`,
            automation: action.automation,
        },
    };
}

export async function skipCelestialResilience(action, playerStats, campaignName) {
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} skipped granting temporary hit points to allies via Celestial Resilience.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[celestialResilience] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${playerStats.name} skipped granting temporary hit points to allies.`,
            automation: action.automation,
        },
    };
}
