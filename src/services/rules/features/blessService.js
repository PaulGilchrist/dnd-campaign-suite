import { executeHandler } from '../../automation/index.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

export async function triggerBlessSpell(spell, metaCtx, playerStats, campaignName, mapName) {
    const isBless = (spell.name || '').toLowerCase() === 'bless';
    if (!isBless) return null;

    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[blessService] triggerBlessSpell: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for bless');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    // Class A #1125 (S53 — the #1111 upstream-masker twin): the retired
    // `spell.range || '30 feet'` tail is DELETED — it laundered a fabricated
    // range onto the automation leg BEFORE blessHandler's #1115 chain guard
    // (resolveBlessRange: automation.range → spell.range, validate-first) could
    // see a corrupt row. The service forwards the disk row's face honestly; a
    // row without a top-level range dispatches with automation.range ABSENT and
    // the handler chain refuses loudly (zero writes). Disk census (2026-12-22):
    // BOTH rulesets author top-level range '30 feet' on the Bless row (no
    // automation block), so the healthy lane is byte-identical.
    //
    // Class A #1131 (S46 — the #1125 §5.7-adjacent maxTargets tail): the
    // retired `auto.maxTargets || 3` tail is DELETED together with its whole
    // synthesized field — census: ZERO consumers. blessHandler computes its
    // OWN RAW upcast ladder (Math.max(3, 3 + (slotLevel - 1))) from the
    // guarded slot level and never reads automation.maxTargets; the handler's
    // bless_target_selection popup is VESTIGIAL (zero renderer consumers —
    // blessHandler.test.js pin) and triggerSpells.js DISCARDS the service
    // return; the disk rows author NO automation block (both rulesets), so the
    // tail fired on EVERY cast, fabricating a 3 onto a dead field. The picker
    // cap lives in the GATE lane (spellGates gateBless/gateBane) — never here.
    const action = {
        name: 'Bless',
        automation: {
            type: 'bless',
            range: spell.range,
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[blessSpell] Failed to execute Bless handler:', e);
        return null;
    }
}

export async function applyBlessEffect(spell, playerStats, campaignName, mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    if (spell.level == null) {
        console.error('[blessService] applyBlessEffect: spell level is missing');
        throw new Error('spell level is required for bless');
    }
    const slotLevel = spell.level;
    const casterName = playerStats.name;

    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? [...storedEffects] : [];

    for (const targetName of targetNames) {
        const blessEffect = {
            target: targetName,
            effect: 'bless_bonus',
            source: casterName,
            slotLevel,
            duration: 'concentration',
        };
        const existingIndex = effects.findIndex(
            te => te.target === targetName && te.effect === 'bless_bonus' && te.source === casterName
        );
        if (existingIndex >= 0) {
            effects[existingIndex] = blessEffect;
        } else {
            effects.push(blessEffect);
        }
    }

    writeTargetEffectsBucket(effects, campaignName, true);

    addEntry(campaignName, {
        type: 'spell',
        characterName: casterName,
        targetName: targetNames[0],
        targets: targetNames,
        spellName: 'Bless',
        spellLevel: slotLevel,
        castingTime: spell.casting_time || '1 action',
        description: `${casterName} casts Bless on ${targetNames.join(', ')}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[blessSpell] Error logging cast:', e); });

    addEntry(campaignName, {
        type: 'spell',
        characterName: casterName,
        targetName: targetNames[0],
        targets: targetNames,
        spellName: 'Bless',
        spellLevel: slotLevel,
        castingTime: spell.casting_time || '1 action',
        description: `Bless cast: ${targetNames.length} creature(s) blessed.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[blessSpell] Error logging summary:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Bless',
            description: `${targetNames.length} of ${targetNames.length} target(s) blessed by Bless.`,
        },
    };
}
