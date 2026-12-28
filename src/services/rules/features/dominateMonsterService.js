import { executeHandler } from '../../automation/index.js';
import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';

function dominateMonsterInfoPopup(description) {
    return { type: 'popup', payload: { type: 'automation_info', name: 'Dominate Monster', description } };
}

async function resolveDominateMonsterTarget(playerStats, campaignName) {
    const cs = await getCombatContext(campaignName);
    if (cs?.creatures && cs.creatures.length > 0) {
        const attackerTarget = getTargetFromAttacker(cs, playerStats.name);
        if (attackerTarget) return attackerTarget.name;
    }
    console.error(`[dominateMonsterService] No target selected for Dominate Monster by ${playerStats.name}. Caster has no target in initiative view.`);
    return null;
}

async function targetIsNotFullHealth(targetName, campaignName) {
    const cs = await getCombatContext(campaignName);
    const targetCreature = cs?.creatures?.find(c => c.name === targetName);
    return targetCreature && targetCreature.currentHp != null && targetCreature.maxHp != null && targetCreature.currentHp < targetCreature.maxHp;
}

// #1002: file-local roster read — the `?.` counts toward the complexity rule's
// per-function budget, and triggerDominateMonster sits AT the cap; a one-line
// reader keeps its complexity byte-identical to the pre-#1002 face while the
// 5th-arg transport (metaCtx?.characters → executeHandler) stays byte-honest.
function resolveRosterCharacters(metaCtx) {
    return metaCtx?.characters;
}

// Class A B5-13 slot guard (massSuggestionService console.error + throw idiom):
// both sources nullish is a corrupt face -> LOUD refusal, zero dispatch.
// Extracted out of the trigger for the same complexity-cap reason (#1002
// resolveRosterCharacters precedent above).
function resolveSlotLevelOrRefuse(metaCtx, spell) {
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[dominateMonsterService] triggerDominateMonster: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for dominate monster');
    }
    return metaCtx?.slotLevel || spell.level;
}

export async function triggerDominateMonster(spell, metaCtx, playerStats, campaignName, mapName) {
    if ((spell.name || '').toLowerCase() !== 'dominate monster') return null;

    const targetName = metaCtx?.targetName || await resolveDominateMonsterTarget(playerStats, campaignName);
    if (!targetName) {
        return dominateMonsterInfoPopup('No target selected for Dominate Monster.');
    }

    // Check if target is at full health to determine if target gets advantage on save
    const targetNotFullHealth = await targetIsNotFullHealth(targetName, campaignName);

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[dominateMonsterService] triggerDominateMonster: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for dominate monster');
    }
    const slotLevel = resolveSlotLevelOrRefuse(metaCtx, spell);

    const action = {
        name: 'Dominate Monster',
        automation: {
            type: 'dominate_monster',
            saveDc: spellSaveDc,
            targetName: targetName,
            advantage: targetNotFullHealth,
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        // #1002: metaCtx.characters — the caller's roster, transported like the
        // stinking-cloud/charm-person lane and forwarded as the handler's 5th arg —
        // the cast-time immunity gate (charmed consult). Undefined when the cast
        // flow supplies no roster; the oracle enforces the monster face only.
        return await executeHandler(action, playerStats, campaignName, mapName, resolveRosterCharacters(metaCtx));
    } catch (e) {
        console.error('[dominateMonsterService] Failed to execute Dominate Monster handler:', e);
        return dominateMonsterInfoPopup('Failed to execute Dominate Monster.');
    }
}
