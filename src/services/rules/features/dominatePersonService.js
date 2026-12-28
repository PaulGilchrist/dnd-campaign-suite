import { executeHandler } from '../../automation/index.js';
import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';
import { addEntry } from '../../ui/logService.js';
import { setRuntimeValue, getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

/**
 * Check whether a creature (by name) is a Humanoid.
 * Players are always Humanoid. NPCs are checked against monster data.
 */
async function isTargetHumanoid(targetName, campaignName) {
    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures) return true;

    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature) return true;

    if (creature.type === 'player') return true;

    try {
        const monsterData = await getMonsterData(targetName, null);
        if (monsterData?.type) {
            return monsterData.type.toLowerCase() === 'humanoid';
        }
    } catch (error) {
        // If we can't load monster data, default to Humanoid
        console.warn('[dominatePersonService] Monster data unavailable, defaulting to Humanoid:', error);
    }

    return true;
}

function dominatePersonInfoPopup(description) {
    return { type: 'popup', payload: { type: 'automation_info', name: 'Dominate Person', description } };
}

async function resolveDominatePersonTarget(playerStats, campaignName) {
    const cs = await getCombatContext(campaignName);
    if (cs?.creatures && cs.creatures.length > 0) {
        const attackerTarget = getTargetFromAttacker(cs, playerStats.name);
        if (attackerTarget) return attackerTarget.name;
    }
    console.error(`[dominatePersonService] No target selected for Dominate Person by ${playerStats.name}. Caster has no target in initiative view.`);
    return null;
}

function refundDominatePersonSlot(playerStats, refundLevel, campaignName) {
    const slotKey = `spell_slots_level_${refundLevel}`;
    const currentSlots = getRuntimeValue(playerStats.name, slotKey);
    if (currentSlots != null && currentSlots >= 0) {
        setRuntimeValue(playerStats.name, slotKey, currentSlots + 1, campaignName);
    }
}

function logNonHumanoidRejection(targetName, playerStats, campaignName) {
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Dominate Person',
        description: `${playerStats.name} casts Dominate Person on ${targetName} but it has no effect — ${targetName} is not a Humanoid.`,
    }).catch((e) => { console.error("[dominatePersonService:log-error]", e); });
}

function resolveSlotLevel(metaCtx, spell) {
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[dominatePersonService] resolveSlotLevel: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for dominate person');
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
        console.error('[dominatePersonService] resolveSpellSaveDc: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for dominate person');
    }
    return spellSaveDc;
}

export async function triggerDominatePerson(spell, metaCtx, playerStats, campaignName, mapName) {
    if ((spell.name || '').toLowerCase() !== 'dominate person') return null;

    const targetName = metaCtx?.targetName || await resolveDominatePersonTarget(playerStats, campaignName);
    if (!targetName) {
        return dominatePersonInfoPopup('No target selected for Dominate Person.');
    }

    // Check: Target is not a Humanoid
    const isHumanoid = await isTargetHumanoid(targetName, campaignName);
    if (!isHumanoid) {
        logNonHumanoidRejection(targetName, playerStats, campaignName);
        refundDominatePersonSlot(playerStats, resolveSlotLevel(metaCtx, spell), campaignName);
        return dominatePersonInfoPopup(`No effect. ${targetName} is not a Humanoid. Spell slot refunded.`);
    }

    // RAW advantage is "if you or your allies are fighting it" — the gridless app
    // exposes no adjacency/hostility signal on combatSummary, so no advantage is
    // granted here (the former currentHp<maxHp proxy was not the RAW condition).

    const action = {
        name: 'Dominate Person',
        automation: {
            type: 'dominate_person',
            saveDc: resolveSpellSaveDc(metaCtx, playerStats),
            targetName: targetName,
            advantage: false,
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
        console.error('[dominatePersonService] Failed to execute Dominate Person handler:', e);
        return dominatePersonInfoPopup('Failed to execute Dominate Person.');
    }
}
