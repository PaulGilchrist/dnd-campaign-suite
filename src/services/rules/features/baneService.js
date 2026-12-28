import { executeHandler } from '../../automation/index.js';
import { createSaveListener, buildSaveDc } from '../../automation/common/savePrompt.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

export async function triggerBaneSpell(spell, metaCtx, playerStats, campaignName, mapName) {
    const isBane = (spell.name || '').toLowerCase() === 'bane';
    if (!isBane) return null;

    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[baneService] triggerBaneSpell: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for bane');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    // Class A #1125 (S53 — the #1111 upstream-masker twin): the retired
    // `spell.range || '30 feet'` tail is DELETED — it laundered a fabricated
    // range onto the automation leg BEFORE baneHandler's #1115 chain guard
    // (resolveBaneRange: automation.range → spell.range, validate-first) could
    // see a corrupt row. The service forwards the disk row's face honestly; a
    // row without a top-level range dispatches with automation.range ABSENT and
    // the handler chain refuses loudly (zero writes). Disk census (2026-12-22):
    // BOTH rulesets author top-level range '30 feet' on the Bane row (no
    // automation block), so the healthy lane is byte-identical.
    //
    // Class A #1131 (S46 — the #1125 §5.7-adjacent maxTargets tail): the
    // retired `auto.maxTargets || 3` tail is DELETED together with its whole
    // synthesized field — census: ZERO consumers. baneHandler computes its
    // OWN RAW upcast ladder (Math.max(3, 3 + (slotLevel - 1))) from the
    // guarded slot level and never reads automation.maxTargets; the handler's
    // bane_target_selection popup is VESTIGIAL (zero renderer consumers —
    // baneHandler.test.js pin) and triggerSpells.js DISCARDS the service
    // return; the disk rows author NO automation block (both rulesets), so the
    // tail fired on EVERY cast, fabricating a 3 onto a dead field. The picker
    // cap lives in the GATE lane (spellGates gateBless/gateBane) — never here.
    const action = {
        name: 'Bane',
        automation: {
            type: 'bane',
            range: spell.range,
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[baneSpell] Failed to execute Bane handler:', e);
        return null;
    }
}

async function applyBanePenaltyEffect(campaignName, targetName, casterName, slotLevel) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? [...storedEffects] : [];
    const baneEffect = {
        target: targetName,
        effect: 'bane_penalty',
        source: casterName,
        slotLevel,
        duration: 'concentration',
    };
    const existingIndex = effects.findIndex(
        te => te.target === targetName && te.effect === 'bane_penalty' && te.source === casterName
    );
    if (existingIndex >= 0) {
        effects[existingIndex] = baneEffect;
    } else {
        effects.push(baneEffect);
    }
    writeTargetEffectsBucket(effects, campaignName, true);

    addEntry(campaignName, {
        type: 'automation',
        characterName: casterName,
        abilityName: 'Bane',
        description: `${targetName} fails CHA save against Bane. Attack rolls and saving throws suffer -1d4 penalty.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[baneSpell] Error logging effect:', e); });
}
export async function applyBaneEffect(spell, playerStats, campaignName, mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    if (spell.level == null) {
        console.error('[baneService] applyBaneEffect: spell level is missing');
        throw new Error('spell level is required for bane');
    }
    const slotLevel = spell.level;
    // Class A #1151 (S67): the retired `|| '1 action'` tails are DELETED — this
    // const fed the per-target cast row, and the summary row carried its own
    // inline copy of the same fabrication. Disk census: BOTH rulesets author
    // casting_time on the Bane row (5e '1 action' / 2024 'Action'), and the
    // confirm-lane envelope forwards the disk face bare (useSimpleSpell-
    // Handlers.js:403 `casting_time: p.castingTime`) → a row WITHOUT
    // casting_time is corrupt-only. Validate-first: loud guard; the log rows
    // omit castingTime (honest absence — LogSpellEntry renders an empty slot);
    // no fabricated '1 action' claim. The cast itself is unaffected.
    const castingTime = spell.casting_time;
    if (!castingTime) {
        console.error('[baneService] applyBaneEffect: spell row carries no casting_time — cast + summary log rows omit castingTime (honest absence; no fabricated "1 action").');
    }
    // SP-011: buildSaveDc's missing-saveDc default (10) is truthy, so the old
    // `|| computedStats` fallback was dead and prompts baked DC 10. Stamp the
    // canonical caster spell-save-DC token (Hold Person / Banishment lane shape)
    // when the automation carries no explicit numeric saveDc.
    const auto = { saveDc: 'spell_save_dc', ...(spell.automation || {}) };
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal before any save-listener
    // write, never a fabricated DC.
    const saveDc = buildSaveDc(auto, playerStats) || playerStats.spellAbilities?.saveDc;
    if (!saveDc) {
        console.error('[baneService] applyBaneEffect: spell save DC is missing (buildSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for bane');
    }
    const casterName = playerStats.name;

    const logTargets = [];

    for (const targetName of targetNames) {
        const { promise, promptId } = createSaveListener(campaignName, {
            targetName,
            saveType: 'CHA',
            saveDc,
            dcSuccess: 'none',
            advantage: false,
            disadvantage: false,
        });

        addEntry(campaignName, {
            type: 'spell',
            characterName: casterName,
            targetName,
            spellName: 'Bane',
            spellLevel: slotLevel,
            castingTime: castingTime,
            description: `${casterName} casts Bane on ${targetName} (DC ${saveDc} CHA save).`,
            promptId,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[baneSpell] Error logging cast:', e); });

        const saveResult = await promise;

        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-bane',
            targetName,
            saveDc,
            saveType: 'CHA',
            success: saveResult.success,
            roll: saveResult.roll,
            total: saveResult.total,
            description: `${targetName} ${saveResult.success ? 'succeeded' : 'failed'} on CHA save against Bane (DC ${saveDc}).`,
        }).catch((e) => { console.error('[baneSpell] Error logging save:', e); });

        if (!saveResult.success) {
            await applyBanePenaltyEffect(campaignName, targetName, casterName, slotLevel);
            logTargets.push({ name: targetName, saved: false });
        } else {
            logTargets.push({ name: targetName, saved: true });
        }
    }

    const failedTargets = logTargets.filter(t => !t.saved).map(t => t.name);
    const succeededTargets = logTargets.filter(t => t.saved).map(t => t.name);

    addEntry(campaignName, {
        type: 'spell',
        characterName: casterName,
        targetName: targetNames[0],
        targets: targetNames,
        spellName: 'Bane',
        spellLevel: slotLevel,
        // Class A #1151 (S67): the summary row now shares the guarded const
        // (its inline `|| '1 action'` twin is retired) — honest absence on a
        // corrupt row, disk value verbatim on a healthy one.
        castingTime: castingTime,
        description: `Bane cast: ${failedTargets.length} target(s) affected, ${succeededTargets.length} succeeded. Targets: ${targetNames.join(', ')}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[baneSpell] Error logging summary:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Bane',
            description: `${failedTargets.length} of ${targetNames.length} target(s) affected by Bane.`,
        },
    };
}
