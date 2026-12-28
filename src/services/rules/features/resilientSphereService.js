import { executeHandler } from '../../automation/index.js';

// Class A B5-13 slot guard (massSuggestionService console.error + throw idiom):
// both sources nullish is a corrupt face -> LOUD refusal, zero dispatch.
// Extracted out of the trigger — triggerResilientSphere sits AT the complexity
// cap (the #1002 resolveRosterCharacters extraction precedent) — keeping its
// complexity byte-identical while the guard stays loud.
function resolveSlotLevelOrRefuse(metaCtx, spell) {
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[resilientSphereService] triggerResilientSphere: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for resilient sphere');
    }
    return metaCtx?.slotLevel || spell.level;
}

export async function triggerResilientSphere(spell, metaCtx, playerStats, campaignName, mapName) {
    const name = (spell.name || '').toLowerCase();
    const isResilientSphere = name === "otiluke's resilient sphere" || name === 'resilient sphere';
    if (!isResilientSphere) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[resilientSphereService] triggerResilientSphere: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for resilient sphere');
    }
    const slotLevel = resolveSlotLevelOrRefuse(metaCtx, spell);

    // For 2024 rules, the target is pre-selected via SecondaryTargetModal
    const targetName = metaCtx?.resilientSphereTargetName;

    const action = {
        name: spell.name,
        automation: {
            type: 'resilient_sphere',
            saveDc: spellSaveDc,
            saveType: 'DEX',
            // Class A #1089: thread the disk row's authored automation duration
            // (5e 'Up to 1 minute' / 2024 "Otiluke's Resilient Sphere"
            // 'Concentration, up to 1 minute' — BOTH rows author it on the
            // resilient_sphere automation). This trigger lane is the ONLY
            // production dispatch ('resilient sphere' rides
            // SERVICE_HANDLED_SPELLS, so handleGenericAutomation declines);
            // the handler's validate-first guard refuses a row without one —
            // copying the byte keeps the envelope self-contained (never invent).
            duration: spell.automation?.duration,
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx: {
            ...metaCtx,
            // Pass targetName to handler for 2024 rules
            ...(targetName && { resilientSphereTargetName: targetName }),
        },
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[resilientSphereService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
