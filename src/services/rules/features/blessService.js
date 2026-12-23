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

    // Class A #1156 (S90 — completes #1151[b]'s bless face): the retired
    // `|| '1 action'` tails are DELETED — this const feeds the cast row, and
    // the summary row now shares it (its inline twin is retired; dedup per the
    // code-simplicity law). The #1151 PENDING-FIX entanglement is RESOLVED:
    // the confirm-lane envelope now stamps the disk face (useSimpleSpell-
    // Handlers.js bless spec — `casting_time: p.castingTime`, the bane spec's
    // own shape), so a row WITHOUT casting_time is corrupt-only. Disk census:
    // BOTH rulesets author casting_time on the Bless row (5e '1 action' /
    // 2024 'Action') — the live 2024 false-claim is CLOSED: the rows pass the
    // disk value through verbatim. Validate-first: loud guard; the log rows
    // omit castingTime (honest absence — LogSpellEntry renders an empty slot);
    // the cast itself is unaffected (effects/saves proceed — the log field is
    // display-only, and refusing the whole cast over a log display field would
    // be disproportionate).
    const castingTime = spell.casting_time;
    if (!castingTime) {
        console.error('[blessService] applyBlessEffect: spell row carries no casting_time — cast + summary log rows omit castingTime (honest absence; no fabricated "1 action").');
    }
    addEntry(campaignName, {
        type: 'spell',
        characterName: casterName,
        targetName: targetNames[0],
        targets: targetNames,
        spellName: 'Bless',
        spellLevel: slotLevel,
        castingTime: castingTime,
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
        // Class A #1156 (S90): the summary row now shares the guarded const
        // (its inline `|| '1 action'` twin is retired) — honest absence on a
        // corrupt row, disk value verbatim on a healthy one.
        castingTime: castingTime,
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
