import { executeHandler, applyRemoveCurseEffect } from '../../automation/index.js';
import { logFeatureRefusal } from '../../automation/common/refusalLog.js';

// Class A #1110 (S35 — the #1092 range-guard fleet twin, service-synth shape):
// the validated range face (null = corrupt/missing — the service refuses loudly,
// never fabricates). The disk Remove Curse rows (BOTH rulesets) author range
// 'Touch' top-level, and the service's caller threads the sheet row (spell), so
// a row without one is corrupt: the retired `spell.range || 'Touch'` tail
// silently fabricated the range into the synthesized automation block the
// removeCurseHandler picker consumes. Owner adjudication lineage (#1092 S16,
// 2026-12-22): the row is the sole author — no lane may author ANY range (a
// book-true default is still a fabrication; the corrupt-only face refuses).
function resolveRemoveCurseRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

export async function triggerRemoveCurse(spell, metaCtx, playerStats, campaignName, mapName) {
    const isRemoveCurse = (spell.name || '').toLowerCase() === 'remove curse';
    if (!isRemoveCurse) return null;

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud console.error + logFeatureRefusal + refusal popup in the
    // handler's own envelope shape, ZERO writes), never laundered into the
    // synthesized automation block as a fabricated 'Touch'. The popup envelope
    // matches removeCurseHandler's return shape (the caller propagates it as
    // automationPopup verbatim — the triggerSpells fix#353 zero-swallow law).
    const range = resolveRemoveCurseRange(spell);
    if (!range) {
        console.error('[removeCurseService] Spell row carries no range — refusing the cast with zero writes (never fabricate):', spell);
        logFeatureRefusal(campaignName, {
            featureName: 'Remove Curse',
            characterName: playerStats.name,
            reason: 'range_missing',
            why: "the spell row's range could not be resolved",
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Remove Curse',
                description: 'Remove Curse refused: the spell row\'s range could not be resolved. Nothing spent.',
            },
        };
    }

    const action = {
        name: 'Remove Curse',
        automation: {
            type: 'remove_curse',
            range,
        },
        spell,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[removeCurse] Failed to execute Remove Curse handler:', e);
        return null;
    }
}

export async function confirmRemoveCurse(action, playerStats, campaignName, mapName, result) {
    try {
        const appliedResult = await applyRemoveCurseEffect(action, playerStats, campaignName, mapName, result);
        return appliedResult;
    } catch (e) {
        console.error('[removeCurse] Failed to apply Remove Curse effect:', e);
        return null;
    }
}
