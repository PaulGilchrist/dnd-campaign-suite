import { getCombatSummary } from '../../../encounters/combatData.js';

const SIZE_ORDER = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];

/**
 * Canonical name list for the Cunning Strike rider family: the 5e twins and
 * the 2024 Devious Strikes umbrella. Single source of truth shared by the
 * once-per-turn latch-key choice (attackRiderHandler.oncePerTurnUsedKey),
 * the chooser-host close/resume gate (CharActionModals) and the post-apply
 * committed-cost copy in AttackRiderModal.
 */
export const CUNNING_STRIKE_FEATURE_NAMES = ['Cunning Strike', 'Improved Cunning Strike', 'Devious Strikes'];

export function isCunningStrikeFeatureName(name) {
    return CUNNING_STRIKE_FEATURE_NAMES.includes(name);
}

/**
 * Read the round out of a Cunning Strike skip/used stamp written by
 * setSkipFlag / markOncePerTurn ({ round, activeCreature }). Shared by the
 * rider-step offer gate (attackRollRiders.js) and the chooser-host close
 * latch (CharActionModals.jsx handleAttackRiderClose) so both read the same
 * round-stamp shape.
 *
 * Single-shape law (W11(a) numeric-latch convergence): the stamp is ALWAYS
 * the { round, activeCreature } record or absent — the legacy bare-number
 * face tolerance is gone (no dual readers). A non-record face resolves to
 * null (absent), never to a usable round.
 */
export function resolveRoundStamp(raw) {
    return raw?.round ?? null;
}

function hasRequiredToolOrItem(option, playerStats) {
    const toolProficiencies = playerStats?.toolProficiencies || [];
    const hasProficiency = toolProficiencies.some(p =>
        p.toLowerCase().includes(option.requires.toLowerCase())
    );
    const inventory = playerStats?.inventory || {};
    const allItems = [
        ...(inventory.equipped || []),
        ...(inventory.backpack || []),
    ];
    const hasItem = allItems.some(item => {
        const itemName = typeof item === 'string' ? item : item.name;
        return itemName && itemName.toLowerCase().includes(option.requires.toLowerCase());
    });
    return hasProficiency || hasItem;
}

function validateTripSizeLimit(option, targetName, getCombatContextSync) {
    if (option.sizeLimit !== 'large_or_smaller' || !targetName) return null;
    const combatContext = getCombatContextSync(targetName);
    if (!combatContext) return null;
    const targetSizeIndex = SIZE_ORDER.indexOf(combatContext.size);
    if (targetSizeIndex !== -1 && targetSizeIndex > SIZE_ORDER.indexOf('Large')) {
        return {
            valid: false,
            reason: `Target is ${combatContext.size} (too large for Trip — only Large or smaller affected).`,
        };
    }
    // If we can't determine size from combat context, allow it (default assumption: target is valid size)
    return null;
}

function validateChargerPushSizeLimit(option, targetName, playerStats, getCombatContextSync) {
    if (option.sizeLimit !== 'one_size_larger' || !targetName) return null;
    // No-fallback law (charter Class A/C — fixpass#1018): validate-first — a
    // missing player size abstains the gate LOUDLY here, never fabricating
    // 'Medium' (index 2) into the relative comparison. The old `|| 'Medium'`
    // tail let a corrupt sheet gate against a Large boundary it never earned,
    // and its refusal reason named a size the sheet never carried. Abstain
    // (null — no size violation determined) is this file's one honest "size
    // indeterminate" face, the same one an off-scale player size takes below;
    // every race row in both rulesets carries a size, so this is purely
    // corrupt-data defense. Valid sizes are byte-identical.
    if (!playerStats?.size) {
        console.error(`[cunningStrikeUtils] validateChargerPushSizeLimit: no player size for ${playerStats?.name} (playerStats.size missing) — refusing to fabricate 'Medium' into the Charger push size gate; the gate abstains and cannot determine a size violation.`);
        return null;
    }
    const playerSize = playerStats.size;
    const combatContext = getCombatContextSync(targetName);
    if (!combatContext) return null;
    const playerSizeIndex = SIZE_ORDER.indexOf(playerSize);
    const targetSizeIndex = SIZE_ORDER.indexOf(combatContext.size);
    if (playerSizeIndex === -1 || targetSizeIndex === -1) return null;
    const maxAllowedIndex = playerSizeIndex + 1;
    if (targetSizeIndex > maxAllowedIndex) {
        return {
            valid: false,
            reason: `Target is ${combatContext.size} (too large for Charger push — only up to ${SIZE_ORDER[maxAllowedIndex]} allowed when player is ${playerSize}).`,
        };
    }
    return null;
}

/**
 * Validate a Cunning Strike option before applying it.
 * Checks prerequisites (e.g., Poisoner's Kit) and size limits.
 */
export function validateCunningStrikeOption(option, targetName, playerStats, getCombatContextSync) {
    // Check tool/item requirements (e.g., Poisoner's Kit for Poison option)
    if (option.requires && !hasRequiredToolOrItem(option, playerStats)) {
        return {
            valid: false,
            reason: `Requires ${option.requires} which the character does not have.`,
        };
    }

    // Check size limit for Trip (Large or smaller)
    const tripInvalid = validateTripSizeLimit(option, targetName, getCombatContextSync);
    if (tripInvalid) return tripInvalid;

    // Check size limit for Charger push (one size larger than player)
    const chargerInvalid = validateChargerPushSizeLimit(option, targetName, playerStats, getCombatContextSync);
    if (chargerInvalid) return chargerInvalid;

    return { valid: true };
}

/**
 * Synchronous helper to get target info from the combatSummary cache
 * (src/services/encounters/combatData.js, kept fresh via SSE/initiative).
 * Returns `{ name, size }` for a cached combatant whose size is known,
 * or null when the size cannot be determined (lenient fallback: size
 * validations pass through for unknown-size targets).
 */
export function getCombatContextSync(targetName, campaignName) {
    if (!targetName) return null;
    const combatSummary = getCombatSummary(campaignName);
    const target = combatSummary?.creatures?.find(c => c.name === targetName);
    if (!target?.size) return null;
    return { name: targetName, size: target.size };
}

/**
 * Apply Cunning Strike cost by deducting Sneak Attack dice.
 * The cost is specified as "Nd6" meaning N d6 dice to forgo.
 * We track this in runtime state so the damage computation can account for it.
 */
export async function applyCunningStrikeCost({ playerStats, campaignName, costD6, getRuntimeValue, setRuntimeValue, addEntry }) {
    // Track the Cunning Strike cost for this turn
    const key = '_cunningStrikeCostUsed';
    const currentCost = Number(getRuntimeValue(playerStats.name, key, campaignName) ?? 0);
    await setRuntimeValue(playerStats.name, key, currentCost + costD6, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Cunning Strike',
        description: `Forgoing ${costD6}d6 Sneak Attack damage dice for Cunning Strike cost.`,
    }).catch((e) => { console.error("[cunningStrikeUtils:log-error]", e); });
}
