import { sendSavePrompt } from '../../services/combat/conditions/savePromptService.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { hasMinDamage } from '../../services/combat/automation/automationService.js';
import { loadMapData } from '../../services/maps/mapsService.js';

export function dispatchUnbreakableMajestySave(campaignName, defenderName, attackerName, saveDc, promptId) {
    sendSavePrompt(campaignName, {
        promptId,
        targetName: attackerName,
        saveType: 'CHA',
        saveDc,
        sourceName: defenderName,
    });
}

export async function readAoeContext(campaignName, overlayId) {
    if (!campaignName || !overlayId) return null;
    try {
        const overlayRes = await fetch(`/spell-overlay?campaign=${encodeURIComponent(campaignName)}`);
        if (!overlayRes.ok) return null;
        const { overlays } = await overlayRes.json();
        const overlay = overlays?.find(o => o.id === overlayId);
        if (!overlay) return null;

        const activeRes = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/active-map`);
        if (!activeRes.ok) return null;
        const { activeMapName } = await activeRes.json();
        if (!activeMapName) return null;

        const mapData = await loadMapData(campaignName, activeMapName);
        if (!mapData) return null;
        return {
            overlay,
            players: mapData.players || [],
            npcs: mapData.placedItems || [],
        };
    } catch (err) {
        console.error('[readAoeContext] Error:', err);
        return null;
    }
}

export function hasPotentCantrip(playerStats) {
    if (!playerStats) return false;
    const passives = playerStats?.automation?.passives || [];
    return passives.some(p => p.type === 'potent_cantrip');
}

export function getShieldAcBonus(characterName, campaignName) {
    const activeBuffs = getRuntimeValue(characterName, 'activeBuffs', campaignName) || [];
    const shieldActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.effect === 'shield');
    return shieldActive ? 5 : 0;
}

export function getShieldOfFaithAcBonus(characterName, campaignName) {
    const activeBuffs = getRuntimeValue(characterName, 'activeBuffs', campaignName) || [];
    const shieldOfFaithActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.effect === 'shield_of_faith');
    return shieldOfFaithActive ? 2 : 0;
}

// SP-125: Warding Bond grants the warded target +1 AC while the bond lasts.
// Owner ruling 2026-12-18 (gated addendum 11, verbatim): "They do not sum or
// take first. The highest AC is used from any single warding bond." Concurrent
// bonds do not stack — take the MAX single-bond acBonus (was: first via .find).
// Truthy gate + Number||0 coercion preserved (zero stays hidden; negatives fold).
export function getWardingBondAcBonus(characterName, campaignName) {
    if (!characterName) return 0;
    const activeBuffs = getRuntimeValue(characterName, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(activeBuffs)) return 0;
    let highest = null;
    for (const buff of activeBuffs) {
        if (buff.effect !== 'warding_bond' || !buff.acBonus) continue;
        const bonus = Number(buff.acBonus) || 0;
        if (highest === null || bonus > highest) highest = bonus;
    }
    return highest === null ? 0 : highest;
}

// MN-002: Bait and Switch grants the chosen creature +N AC until the start of
// the maneuvering fighter's next turn — the defender rides dedicated runtime
// keys (baitAndSwitchActive/Bonus), mirrored from the attacker-side
// computeDefensiveBonuses seam so ANY attacker's roll folds the buff (the
// contextBuilder-map cover fold never runs gridless).
export function getBaitAndSwitchAcBonus(characterName, campaignName) {
    if (!characterName) return 0;
    if (!getRuntimeValue(characterName, 'baitAndSwitchActive', campaignName)) return 0;
    return Number(getRuntimeValue(characterName, 'baitAndSwitchBonus', campaignName) || 0);
}

// MA-0341: Bandit Captain Parry grants +2 AC against the triggering attack —
// the stamp rides the defender's activeBuffs (same channel as shield /
// Shield of Faith / SP-125 warding_bond acBonus) and is consumed by the next
// resolved attack in attackPostProcessing.
export function getParryAcBonus(characterName, campaignName) {
    if (!characterName) return 0;
    const activeBuffs = getRuntimeValue(characterName, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(activeBuffs)) return 0;
    const parryBuff = activeBuffs.find(b => b && b.effect === 'parry');
    return parryBuff ? Number(parryBuff.acBonus) || 0 : 0;
}

// MA-1463: Shield Guardian Protection grants the amulet WEARER +5 AC vs the
// triggering attack — the ONE-SHOT stamp rides the wearer's activeBuffs
// (grantedBy the guardian, same channel as MA-1170 shield / MA-0341 parry /
// SP-125 warding_bond acBonus) and is consumed by the next resolved attack in
// attackPostProcessing, or expires on the guardian's next turn-start clock.
export function getGuardianProtectionAcBonus(characterName, campaignName) {
    if (!characterName) return 0;
    const activeBuffs = getRuntimeValue(characterName, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(activeBuffs)) return 0;
    const protectionBuff = activeBuffs.find(b => b && b.effect === 'guardian_protection');
    return protectionBuff ? Number(protectionBuff.acBonus) || 0 : 0;
}

// SP-109: Slow imposes a -2 AC penalty on the target until the spell ends.
export function getSlowAcPenalty(characterName, campaignName) {
    if (!characterName) return 0;
    const activeConditions = getRuntimeValue(characterName, 'activeConditions', campaignName) || [];
    return Array.isArray(activeConditions) && activeConditions.some(c => String(c).toLowerCase() === 'slow') ? 2 : 0;
}

export function isMagicMissileImmune(characterName, campaignName) {
    const activeBuffs = getRuntimeValue(characterName, 'activeBuffs', campaignName) || [];
    return Array.isArray(activeBuffs) && activeBuffs.some(b => b.effect === 'shield');
}

export function soulstitchStampKey(playerName) {
    return `_${playerName.replace(/\s+/g, '_')}_Soulstitch_Spells_active`;
}

export function getSoulstitchProtectedCreatures(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, soulstitchStampKey(playerName), campaignName);
    return Array.isArray(stored) ? stored : [];
}

export function hasSoulstitchProtection(targetName, playerName, campaignName) {
    const protectedList = getSoulstitchProtectedCreatures(playerName, campaignName);
    return protectedList.includes(targetName);
}

// CLA-321: Soulstitch protection is per-cast — consume (clear) the stamp once the
// cast that wrote it has resolved all its saves.
export function clearSoulstitchStamp(playerName, campaignName) {
    if (getSoulstitchProtectedCreatures(playerName, campaignName).length === 0) return;
    setRuntimeValue(playerName, soulstitchStampKey(playerName), [], campaignName);
}

export function applyMinDamageAdjustment(rawDamage, rolls, playerStats, damageType) {
    if (!playerStats || !damageType || !rolls || !Array.isArray(rolls) || rolls.length === 0) {
        return rawDamage;
    }
    const hasMin = hasMinDamage(playerStats, damageType);
    if (!hasMin) return rawDamage;
    const onesCount = rolls.filter(r => r === 1).length;
    if (onesCount === 0) return rawDamage;
    return rawDamage + onesCount;
}
