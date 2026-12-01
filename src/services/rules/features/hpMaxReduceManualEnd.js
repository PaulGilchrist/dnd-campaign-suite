// W22=A (owner ruling 2026-11-30, AGENTS.md duration law class 5): the
// hp_max_reduce drain (MA-1489 Specter Life Drain + all hp-max riders) has
// NO authored end ⇒ indeterminate ⇒ no seam (initiative, short rest, long
// rest) may clear or restore it — the former long-rest lane in
// restRules-longRest.js is removed with this ruling. The refund math moved
// VERBATIM from that lane into THIS lane (a zero-damage-engine leaf:
// runtime store + combatData cache + storage only, so the badge component
// graph never pulls the automation registry) so the GM badge-✕ manual cure
// remains honest: a plain te-evict would strand the reduction (the drain is
// real cs/char state, not just a ledger). NPC/combatant victims: cs maxHp
// (every variant the entry carries, §296) back to baseMax, currentHp
// re-fits under it. PC victims: the exact hitPoints + hpMaxReduction pair
// greaterRestorationHandler consumes, byte-symmetric (hitPoints = baseMax,
// hpMaxReduction = 0). Writes are SYNCED (plain 4-arg + combatSummary
// persistence) so every seat sees the cure. Returns true when at least one
// ledger was refunded+evicted, false when nothing stood.
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js';
import { getCombatSummary, setCombatSummaryCache } from '../../encounters/combatData.js';
import storage from '../../ui/storage.js';

export function manualEndHpMaxReduce(campaignName, targetName) {
    const drains = (getRuntimeValue('campaign', 'targetEffects') || [])
        .filter(te => te.effect === 'hp_max_reduce' && te.target === targetName);
    if (drains.length === 0) return false;
    const cs = getCombatSummary(campaignName);
    let csChanged = false;
    for (const te of drains) {
        const baseMax = Number(te.baseMax);
        if (!Number.isInteger(baseMax) || baseMax <= 0) continue;
        const creature = cs?.creatures?.find(c => c.name === te.target);
        if (!creature) continue;
        creature.maxHp = baseMax;
        if ('maxHitPoints' in creature) creature.maxHitPoints = baseMax;
        if (Number(creature.currentHp) > baseMax) {
            creature.currentHp = baseMax;
            if ('currentHitPoints' in creature) creature.currentHitPoints = baseMax;
        }
        csChanged = true;
        if (creature.type === 'player') {
            setRuntimeValue(te.target, 'hitPoints', baseMax, campaignName);
            setRuntimeValue(te.target, 'hpMaxReduction', 0, campaignName);
        }
    }
    if (csChanged) {
        storage.set('combatSummary', cs, campaignName);
        setCombatSummaryCache(cs, campaignName);
    }
    const effects = getRuntimeValue('campaign', 'targetEffects') || [];
    writeTargetEffectsBucket(
        effects.filter(te => !(te.effect === 'hp_max_reduce' && te.target === targetName)),
        campaignName
    );
    return true;
}
