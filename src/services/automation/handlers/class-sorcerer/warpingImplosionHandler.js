import { buildSaveDc } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import * as mapsService from '../../../maps/mapsService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { getCurrentSorceryPoints, spendSorceryPoints } from '../../../../hooks/combat/useMetamagic.js';
import { getClassFeatures } from '../../../../services/character/classFeatures.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';

const TELEPORT_RANGE_FEET = 120;

function isAreaShape(shape) {
    if (!shape) return false;
    const lower = shape.toLowerCase();
    return lower.split('_')[0] === 'emanation' || lower.split('_')[0] === 'sphere';
}

// Class A (B5-13 no-fallback; mirrors saveAttackHandler's getEmanationRange
// shape landed the same session): ONE resolution order — the row's AUTHORED
// range is the first authority (the pre-fix face read only the shape token and
// ignored this row's authored 30_ft), then the feet the shape token itself
// carries. The retired universal `emanation_30ft ? 30 : 10` tail FABRICATED a
// range the book never grants as a universal default (every book emanation
// range is per-feature authored). The third Aquatic-Affinity runtime-key
// authority was a LEAK (self-adjudicated #2): PHB 2024 scopes Aquatic
// Affinity to the Wrath-of-the-Sea Emanation ONLY, so the key CharSheet.jsx
// writes for that feature's own consumption lane must NEVER override Warping
// Implosion's range — the read is DELETED (the consumption-side wiring lives
// in wrathOfTheSeaHandler/CharSheet — other lanes, untouched here).
// Absent/corrupt is a corrupt row, not a default: loud console.error + null —
// the callers refuse honestly (zero writes), never a silent 30/10. The
// corrupt-row face carries NO refusal log row — this file's NaN-GATE idiom: a
// corrupt row is not an in-game exhaustion face.
function getEmanationRange(auto, playerStats, playerName) {
    if (auto.range) {
        const authored = rangeToFeet(auto.range);
        if (authored != null && Number.isFinite(authored) && authored > 0) return authored;
        console.error('[warpingImplosionHandler] Refusing emanation range — authored range is unparseable or non-positive (corrupt row, never fabricate, B5-13):', auto.range);
        return null;
    }
    const baseRange = rangeToFeet(auto.shape);
    if (baseRange && baseRange > 0) return baseRange;
    console.error('[warpingImplosionHandler] Refusing emanation range — automation block authors no usable range (no parseable feet on the shape; corrupt row, never fabricate, B5-13):', playerName, auto);
    return null;
}

function resolveUsesKey(auto, featureName) {
    return auto.resourceKey || getRuntimeUsesKey(featureName);
}

// fixpass#842 NaN-GATE TIER-2 FENCE S (lanes 8+9, SAME key): both Warping
// Implosion uses lanes read the SAME bucket with the SAME `auto.uses ?? 1`
// default — ONE canonical guard shape per file, extracted here instead of
// duplicated. The guard is the SINGLE-operand form per the SESSION 29
// wave-77 absent-stored ruling (digest #25 residual): a corrupt stored bucket
// coerces to NaN, AND — the divergent face the TIER-2 two-operand presence
// form missed (stored absent → first operand FALSE) — an ABSENT stored bucket
// flows the corrupt automation-data default leg into currentUses the same way
// ('abc' → NaN, `NaN <= 0` FALSE → the zero gate fails open and the spend
// writes NaN−1 = infinite uses). The guard validates the resolved counter's
// finitude REGARDLESS of stored presence (the healingHandler:626 /
// reactionDamageHandler:181 fail-closed idiom). Corrupt face: loud
// console.error naming the defect + ZERO writes + honest refusal popup WITHOUT
// the warping_implosion_refused log row (developer guard — a corrupt pool is
// NOT an exhaustion face). Finiteness, not typeof. Returns null on the corrupt
// face; the finite currentUses otherwise.
function readImplosionUses(playerName, usesKey, usesMax, campaignName) {
    const stored = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(stored ?? usesMax);
    if (!Number.isFinite(currentUses)) {
        console.error(`[warpingImplosionHandler] Refusing Warping Implosion uses gate — ${usesKey} is not a finite number (corrupt stored bucket or corrupt uses max):`, playerName, { stored, usesMax });
        return null;
    }
    return currentUses;
}

// The corrupt-counter refusal face (lanes 8+9): honest popup, NO logEntries
// row — see readImplosionUses.
function implosionCorruptRefusal(featureName, usesKey, auto) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
            automation: auto,
        },
    };
}

// The corrupt-row RANGE refusal face (Class A B5-13): honest popup, NO
// logEntries row — same NaN-GATE idiom as implosionCorruptRefusal (a corrupt
// automation row is NOT an in-game exhaustion face), mirroring
// saveAttackHandler's logless refusalPopup for its null-range picker legs.
function implosionRangeRefusal(featureName, auto) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName} refused: its automation block carries no usable range. Nothing spent.`,
            automation: auto,
        },
    };
}

function buildImplosionPayload({ action, playerStats, campaignName, mapData, attackerPos, saveDcValue, rangeFeet, canRestore, currentUses }) {
    const auto = action.automation;
    return {
        action,
        playerStats,
        campaignName,
        mapData,
        attackerPos,
        saveDc: saveDcValue,
        saveType: auto.saveType || 'STR',
        shape: auto.shape || 'emanation_30ft',
        rangeFeet,
        damageExpression: auto.damage || '',
        damageType: auto.damageType || '',
        teleportRange: TELEPORT_RANGE_FEET,
        canRestore,
        restoreCost: auto.restoreCost || 5,
        hasRemaining: currentUses > 0,
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Warping Implosion';

    // Check SP-based restore availability
    const maxSP = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
    const currentSP = getCurrentSorceryPoints(playerName, maxSP);
    const canRestore = currentSP >= (auto.restoreCost || 5);

    // Check if already used this long rest
    const usesKey = resolveUsesKey(auto, featureName);
    const usesMax = auto.uses ?? 1;
    const currentUses = readImplosionUses(playerName, usesKey, usesMax, campaignName);

    // Corrupt stored bucket (fixpass#842 FENCE S lane 8): honest refusal, zero
    // writes, no logEntries row — the chooser never opens on a corrupt counter.
    if (currentUses === null) {
        return implosionCorruptRefusal(featureName, usesKey, auto);
    }

    if (currentUses <= 0 && !canRestore) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No remaining uses and cannot restore with Sorcery Points. Finish a Long Rest to regain.`,
                automation: auto,
            },
            logEntries: [{
                type: 'automation',
                automationType: 'warping_implosion_refused',
                characterName: playerName,
                name: featureName,
                description: `${featureName} refused — no remaining uses and not enough Sorcery Points to restore. Nothing spent.`,
                timestamp: Date.now(),
            }],
        };
    }

    const cs = await getCombatContext(campaignName);
    const attackerPos = cs ? { gridX: 0, gridY: 0 } : null;
    let mapData = null;
    if (_mapName) {
        try {
            mapData = await mapsService.loadMapData(campaignName, _mapName);
        } catch (error) { console.warn('[warpingImplosion] Map data unavailable:', error); }
    }

    // The row's authored range is the first authority; getEmanationRange
    // loud-gates the corrupt/absent face (Class A B5-13 — null refuses here,
    // zero writes: the picker route has only GATEd at this point).
    const rangeFeet = getEmanationRange(auto, playerStats, playerName);
    if (rangeFeet == null) {
        return implosionRangeRefusal(featureName, auto);
    }
    const saveDcValue = buildSaveDc(auto, playerStats);

    return {
        type: 'modal',
        modalName: 'warpingImplosion',
        payload: buildImplosionPayload({ action, playerStats, campaignName, mapData, attackerPos, saveDcValue, rangeFeet, canRestore, currentUses }),
    };
}

function implosionRefusal(featureName, description, auto, logDescription, playerName) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
        },
        logEntries: [{
            type: 'automation',
            automationType: 'warping_implosion_refused',
            characterName: playerName,
            name: featureName,
            description: logDescription,
            timestamp: Date.now(),
        }],
    };
}

// Refusal legs spend nothing and log (CLA-359 refusal logging).
async function gateImplosionUse({ restoreWithSP, auto, featureName, playerName, campaignName, currentSP, restoreCost }) {
    if (restoreWithSP) {
        if (currentSP < restoreCost) {
            return implosionRefusal(featureName,
                `Not enough Sorcery Points to restore ${featureName}. Need ${restoreCost} SP, you have ${currentSP}. Nothing spent.`,
                auto,
                `${featureName} refused — ${currentSP} Sorcery Points is not enough to restore (needs ${restoreCost}). Nothing spent.`,
                playerName);
        }
        return null;
    }
    const usesKey = resolveUsesKey(auto, featureName);
    const usesMax = auto.uses ?? 1;
    const currentUses = readImplosionUses(playerName, usesKey, usesMax, campaignName);
    // Corrupt stored bucket (fixpass#842 FENCE S lane 9): honest refusal, zero
    // writes, no logEntries row — the spend below never runs on a corrupt counter.
    if (currentUses === null) {
        return implosionCorruptRefusal(featureName, usesKey, auto);
    }
    if (currentUses <= 0) {
        return implosionRefusal(featureName,
            `${featureName}: No remaining uses. Restore with ${restoreCost} Sorcery Points or finish a Long Rest. Nothing spent.`,
            auto,
            `${featureName} refused — no remaining uses. Nothing spent.`,
            playerName);
    }
    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
    return null;
}

function buildImplosionDescriptionParts({ playerName, featureName, auto, rangeFeet, saveDcValue, restoreWithSP, restoreCost }) {
    const descriptionParts = [
        `${playerName} used ${featureName}: teleported to an unoccupied space within ${TELEPORT_RANGE_FEET} feet.`,
        `Creatures within ${rangeFeet} feet of the space left make a ${auto.saveType || 'STR'} save (DC ${saveDcValue}) or take ${auto.damage || '3d10'} ${auto.damageType || 'Force'} damage, pulled toward that space.`,
    ];
    if (restoreWithSP) {
        descriptionParts.push(`Restored with ${restoreCost} Sorcery Points.`);
    }
    if (isAreaShape(auto.shape)) {
        descriptionParts.push('Magical Darkness in the area is dispelled.');
    }
    return descriptionParts;
}

export async function applyWarpingImplosion(action, playerStats, campaignName, restoreWithSP) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Warping Implosion';

    // Class A B5-13 (mirrors the saveAttackHandler legs): resolve the range
    // BEFORE any spend — the corrupt/absent face refuses with ZERO writes (no
    // uses decrement, no SP, no teleport marker), never a fabricated 30/10.
    const rangeFeet = getEmanationRange(auto, playerStats, playerName);
    if (rangeFeet == null) {
        return implosionRangeRefusal(featureName, auto);
    }

    const maxSP = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
    const currentSP = getCurrentSorceryPoints(playerName, maxSP);
    const restoreCost = auto.restoreCost || 5;

    // Refusal legs spend nothing and log (CLA-359 refusal logging).
    const refusal = await gateImplosionUse({ restoreWithSP, auto, featureName, playerName, campaignName, currentSP, restoreCost });
    if (refusal) return refusal;

    if (restoreWithSP) {
        spendSorceryPoints(playerName, restoreCost, campaignName, maxSP);
    }

    // Caster teleport marker — no grid-position consumer exists (CLA-320
    // psychic teleportation / CLA-366 transposition accepted marker model).
    registerTargetEffect(campaignName, playerName, 'warping_implosion_teleport', featureName, {
        duration: 'instant',
        value: TELEPORT_RANGE_FEET,
    });

    const saveDcValue = buildSaveDc(auto, playerStats);

    const descriptionParts = buildImplosionDescriptionParts({ playerName, featureName, auto, rangeFeet, saveDcValue, restoreWithSP, restoreCost });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: descriptionParts.join(' '),
        timestamp: Date.now(),
    }).catch((e) => { console.error("[warpingImplosion] Error logging ability use:", e); });

    return { type: 'confirmed', restored: !!restoreWithSP };
}
