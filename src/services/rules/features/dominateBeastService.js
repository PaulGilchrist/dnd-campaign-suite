import { executeHandler } from '../../automation/index.js';
import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';
import { addEntry } from '../../ui/logService.js';
import { setRuntimeValue, getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

/**
 * Check whether a creature (by name) is a Beast.
 * NPCs are checked against monster data.
 */
async function isTargetBeast(targetName, campaignName) {
    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures) return true;

    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature) return true;

    if (creature.type === 'player') return false;

    try {
        const monsterData = await getMonsterData(targetName, null);
        if (monsterData?.type) {
            return monsterData.type.toLowerCase() === 'beast';
        }
    } catch (error) {
        // If we can't load monster data, default to Beast
        console.warn('[dominateBeastService] Monster data unavailable, defaulting to Beast:', error);
    }

    return true;
}

function dominateInfoPopup(description) {
    return { type: 'popup', payload: { type: 'automation_info', name: 'Dominate Beast', description } };
}

async function resolveDominateTarget(playerStats, campaignName) {
    const cs = await getCombatContext(campaignName);
    if (cs?.creatures && cs.creatures.length > 0) {
        const attackerTarget = getTargetFromAttacker(cs, playerStats.name);
        if (attackerTarget) return attackerTarget.name;
    }
    console.error(`[dominateBeastService] No target selected for Dominate Beast by ${playerStats.name}. Caster has no target in initiative view.`);
    return null;
}

function refundDominateBeastSlot(playerStats, refundLevel, campaignName) {
    const slotKey = `spell_slots_level_${refundLevel}`;
    const currentSlots = getRuntimeValue(playerStats.name, slotKey);
    if (currentSlots != null && currentSlots >= 0) {
        setRuntimeValue(playerStats.name, slotKey, currentSlots + 1, campaignName);
    }
}

async function targetIsNotFullHealth(targetName, campaignName) {
    const cs = await getCombatContext(campaignName);
    const targetCreature = cs?.creatures?.find(c => c.name === targetName);
    return targetCreature && targetCreature.currentHp != null && targetCreature.maxHp != null && targetCreature.currentHp < targetCreature.maxHp;
}

function resolveSlotLevel(metaCtx, spell) {
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[dominateBeastService] resolveSlotLevel: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for dominate beast');
    }
    return metaCtx?.slotLevel || spell.level;
}

function resolveSpellSaveDc(metaCtx, playerStats) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[dominateBeastService] resolveSpellSaveDc: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for dominate beast');
    }
    return spellSaveDc;
}

async function handleNonBeastTarget(playerStats, targetName, metaCtx, spell, campaignName) {
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Dominate Beast',
        description: `${playerStats.name} casts Dominate Beast on ${targetName} but it has no effect — ${targetName} is not a Beast.`,
    }).catch((e) => { console.error("[dominateBeastService:log-error]", e); });
    refundDominateBeastSlot(playerStats, resolveSlotLevel(metaCtx, spell), campaignName);
    return dominateInfoPopup(`No effect. ${targetName} is not a Beast. Spell slot refunded.`);
}

export async function triggerDominateBeast(spell, metaCtx, playerStats, campaignName, mapName) {
    if ((spell.name || '').toLowerCase() !== 'dominate beast') return null;

    const targetName = metaCtx?.targetName || await resolveDominateTarget(playerStats, campaignName);
    if (!targetName) {
        return dominateInfoPopup('No target selected for Dominate Beast.');
    }

    // Check: Target is not a Beast
    const isBeast = await isTargetBeast(targetName, campaignName);
    if (!isBeast) {
        return handleNonBeastTarget(playerStats, targetName, metaCtx, spell, campaignName);
    }

    // Check if target is at full health to determine if target gets advantage on save
    const targetNotFullHealth = await targetIsNotFullHealth(targetName, campaignName);

    const action = {
        name: 'Dominate Beast',
        automation: {
            type: 'dominate_beast',
            saveDc: resolveSpellSaveDc(metaCtx, playerStats),
            targetName: targetName,
            advantage: targetNotFullHealth,
        },
        spell,
        spellSlotLevel: resolveSlotLevel(metaCtx, spell),
    };

    try {
        // #1002: metaCtx.characters — the caller's roster, transported like the
        // stinking-cloud/charm-person lane and forwarded as the handler's 5th arg —
        // the cast-time immunity gate (charmed consult). Undefined when the cast
        // flow supplies no roster; the oracle enforces the monster face only.
        return await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
    } catch (e) {
        console.error('[dominateBeastService] Failed to execute Dominate Beast handler:', e);
        return dominateInfoPopup('Failed to execute Dominate Beast.');
    }
}
