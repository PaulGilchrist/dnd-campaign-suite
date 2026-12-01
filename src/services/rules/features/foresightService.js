import { setRuntimeValue, getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../effects/expirationQueue.js';
import { sweepClassForRounds } from '../effects/durationLadder.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

export async function triggerForesight(spell, metaCtx, playerStats, campaignName, _mapName) {
    const isForesight = (spell.name || '').toLowerCase() === 'foresight';
    if (!isForesight) return null;

    const targetName = metaCtx?.targetName || playerStats.name;

    // Add activeBuffs entry on the target for UI display.
    // Also clear Foresight from any previous target (spell ends early if cast again).
    const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];

    // Clear Foresight buff from any character that had it from this caster
    // We store the caster name in the buff for cleanup; clearing all 'foresight' buffs
    // from every character would be destructive, so we only clear the target's own buff.
    const newBuffs = activeBuffs.filter(b => b.name !== 'Foresight');
    newBuffs.push({
        name: 'Foresight',
        effect: 'foresight',
        duration: '8 hours',
        source: playerStats.name,
    });
    setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);

    // Add targetEffect on the target so that:
    //   - the target has Advantage on D20 Tests (attacks, saves, ability checks)
    //   - other creatures have Disadvantage on attack rolls against the target
    //
    // The spell ends early if you cast it again, so remove any existing Foresight
    // from this caster before applying the new one.
    // SP-052: a cleared campaign store returns null for targetEffects (admin clear /
    // first cast of a session). Throwing here aborted the cast AFTER prepareSpellCast
    // had already consumed the lv9 slot (slot leak) and left zero te. Every te
    // consumer in the app treats null as empty (getRuntimeValue('campaign',
    // 'targetEffects') || []); match that convention.
    const rawEffects = getRuntimeValue('campaign', 'targetEffects');
    const effects = Array.isArray(rawEffects) ? rawEffects : [];
    const filtered = effects.filter(te => !(te.effect === 'foresight' && te.source === playerStats.name) && !(te.effect === 'advantage_attacks' && te.source === playerStats.name) && !(te.effect === 'advantage_saves' && te.source === playerStats.name) && !(te.effect === 'advantage_abilities' && te.source === playerStats.name));

    const foresightEffect = {
        target: targetName,
        source: playerStats.name,
        effect: 'foresight',
        duration: '8_hours',
    };
    const attackAdvEffect = {
        target: targetName,
        source: playerStats.name,
        effect: 'advantage_attacks',
        duration: '8_hours',
    };
    const saveAdvEffect = {
        target: targetName,
        source: playerStats.name,
        effect: 'advantage_saves',
        duration: '8_hours',
    };
    const checkAdvEffect = {
        target: targetName,
        source: playerStats.name,
        effect: 'advantage_abilities',
        duration: '8_hours',
    };
    filtered.push(foresightEffect, attackAdvEffect, saveAdvEffect, checkAdvEffect);
    writeTargetEffectsBucket(filtered, campaignName);

    // GX1=A (lane GY, owner ruling 2026-11-30) — the grant arms its clock.
    // Disk authors '8 hours' with concentration FALSE on BOTH rulesets
    // (public/data/spells.json + public/data/2024/spells.json) ⇒ hour-scale
    // elapsed-time ladder class (< 24 h): FINITE 4,800 rounds at 1 round = 6
    // seconds + the class DERIVED via sweepClassForRounds(4800) ⇒ 'rest' — a
    // SHORT or LONG rest sweeps the foresight set early (whichever rest hits
    // first), an initiative roll NEVER drains an hour-scale clock, and count
    // maturity at +4,800 is the whichever-first partner (AGENTS.md Duration
    // policy; the Aid lane aidHandler.js:104-106 is the sibling template,
    // '8 hours' literal 4800 + derived class). The drain effects are the
    // exact inverse of the stamps above: the target's 'Foresight' buff row by
    // name, and every te row keyed to THIS caster + target (other casters'
    // advantage_* rows are never collateral — handleRemoveTargetEffect
    // matches effectKey + source + target).
    //
    // Re-grant hygiene (SF3 revert-then-arm, starryFormHandler.js:58 shape):
    // a re-cast already replaces the caster's te rows and buff row above, so
    // a lingering OLD clock would early-sweep the FRESH grant at its older
    // seam — cancel this caster's own foresight clock entries BEFORE arming
    // the new one. The 'pendingExpirations' store byte rides the lane
    // literal (starryFormHandler.js:52-56 note: importing KEY from the
    // expirations barrel would pull the whole engine into this graph).
    const pending = getRuntimeValue(playerStats.name, 'pendingExpirations', campaignName);
    if (Array.isArray(pending)) {
        const kept = pending.filter(en => !(Array.isArray(en?.effects)
            && en.effects.some(ef => ef.type === 'remove_target_effect'
                && ef.effectKey === 'foresight' && ef.source === playerStats.name)));
        if (kept.length !== pending.length) {
            setRuntimeValue(playerStats.name, 'pendingExpirations', kept, campaignName);
        }
    }

    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_active_buff', buffName: 'Foresight' },
        { type: 'remove_target_effect', effectKey: 'foresight', target: targetName, source: playerStats.name },
        { type: 'remove_target_effect', effectKey: 'advantage_attacks', target: targetName, source: playerStats.name },
        { type: 'remove_target_effect', effectKey: 'advantage_saves', target: targetName, source: playerStats.name },
        { type: 'remove_target_effect', effectKey: 'advantage_abilities', target: targetName, source: playerStats.name },
    ], campaignName, rounds: 4800, until: sweepClassForRounds(4800) });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Foresight',
            automationType: 'foresight',
            description: `${targetName} has <b>Advantage on D20 Tests</b> (attacks, saves, ability checks), and other creatures have <b>Disadvantage on attack rolls</b> against them for 8 hours.`,
        },
    };
}
