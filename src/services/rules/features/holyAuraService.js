import { executeHandler } from '../../automation/index.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom): the validated
// duration face (null = corrupt/missing — the caller refuses loudly, never
// fabricates). The disk rows (BOTH rulesets) author duration ('Up to 1 minute'
// 5e / 'Concentration, up to 1 minute' 2024), so a row without one is corrupt:
// the retired `spell.duration || 'Concentration, up to 1 minute'` tail
// silently fabricated the duration onto the synthesized action envelope. The
// refusal mirrors this file's OWN sibling guard (the #1063 slot-level guard —
// loud console.error + throw, BEFORE any state write).
function resolveHolyAuraDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

export async function triggerHolyAura(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellSaveDc = playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + proficiency` rung FABRICATED a DC on a corrupt row (the builder
    // caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only; the rung also dropped the spellcasting-ability modifier and
    // fabricated NaN on a missing PB) — validate-first, loud refusal (the
    // slot-guard idiom below), never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[holyAuraService] triggerHolyAura: spell save DC is missing (spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for holy aura');
    }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[holyAuraService] triggerHolyAura: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for holy aura');
    }
    // Class A #1078: validate-first — the fabricated duration is never
    // synthesized onto the action envelope; refusal lands BEFORE the
    // holyAuraSaveDc write (zero state writes, the #1063 sibling shape).
    const duration = resolveHolyAuraDuration(spell);
    if (duration == null) {
        console.error('[holyAuraService] triggerHolyAura: spell row carries no duration — refusing (never fabricate):', spell);
        throw new Error('duration is required for holy aura');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;
    const action = {
        name: 'Holy Aura',
        automation: {
            type: 'holy_aura',
            duration,
            auraRange: 30,
            casting_time: spell.casting_time || '1 action',
        },
        spell,
        dc: spellSaveDc,
        spellSlotLevel: slotLevel,
    };

    setRuntimeValue(playerStats.name, 'holyAuraSaveDc', spellSaveDc, campaignName);

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[holyAura] Trigger failed:', e);
        return null;
    }
}
