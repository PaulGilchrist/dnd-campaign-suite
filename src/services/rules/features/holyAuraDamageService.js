import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { rollD20 } from '../../dice/diceRoller.js';
import { addEntry } from '../../ui/logService.js';
import { getHolyAuraTargets, armHolyAuraBlindedClock } from '../../automation/handlers/buffs/holyAuraHandler.js';
import { addCondition } from '../../combat/conditions/conditionSaveService.js';
import { loadCombatSummary } from '../../encounters/combatData.js';

function resolveAttackerFiendOrUndead(combatSummary, attackerName) {
    const attackerCreature = combatSummary.creatures.find(c => c.name === attackerName);
    if (!attackerCreature) return null;
    const attackerType = (attackerCreature.monsterType || '').toLowerCase();
    const attackerTemplate = (attackerCreature.template || []).map(t => t.toLowerCase());
    const isFiendOrUndead = attackerType === 'fiend' || attackerType === 'undead' ||
        attackerTemplate.includes('fiend') || attackerTemplate.includes('undead');
    return isFiendOrUndead ? attackerCreature : null;
}

export async function checkHolyAuraDamage(creature, attackerName, combatSummary, campaignName, wardDamage) {
    if (attackerName && attackerName !== creature.name && wardDamage > 0) {
        const targetEffects = (getRuntimeValue('campaign', 'targetEffects') || []).filter(
            te => te.effect === 'holy_aura' && te.target === creature.name
        );
        if (targetEffects.length === 0) return null;
        const casterName = targetEffects[0].source;
        const holyAuraTargets = getHolyAuraTargets(casterName, campaignName);
        const isTargetProtected = holyAuraTargets.includes(creature.name);
        if (!isTargetProtected) return null;
        const attackerCreature = resolveAttackerFiendOrUndead(combatSummary, attackerName);
        if (!attackerCreature) return null;
        const conSaveDc = getRuntimeValue(casterName, 'holyAuraSaveDc', campaignName);
        if (!conSaveDc) return null;
        const saveRoll = rollD20();
        // Disk-canonical read (#1376): every ability_score_modifiers producer
        // ships lowercase 3-letter keys (monsters.json 636/636 rows,
        // npcStatBlockUtils ABILITY_KEYS, npcClickFormHandlers ABILITY_ABBRS);
        // zero producers write uppercase 'CON' or long-form 'constitution', so
        // no fallback arms — reading those silently faked every fiend/undead
        // save at +0 (negatives included). Mirror of the saveBonuses lowercase
        // contract in rollSaveForCreature (combat/applyDamage.js:135-136).
        const conBonus = attackerCreature.ability_score_modifiers?.con ?? 0;
        const saveTotal = saveRoll + conBonus;
        addEntry(campaignName, {
            type: 'save_result',
            characterName: attackerName,
            roll: saveRoll,
            modifier: conBonus,
            total: saveTotal,
            success: saveTotal >= conSaveDc,
            description: `Holy Aura CON save vs DC ${conSaveDc}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[holyAura] Error logging save:", e); });
        const saveResult = { roll: saveRoll, modifier: conBonus, total: saveTotal, success: saveTotal >= conSaveDc, dc: conSaveDc };
        if (saveTotal < conSaveDc) {
            const cs = await loadCombatSummary(campaignName);
            const conditionDef = { key: 'blinded', label: 'Blinded' };
            const conditionResult = addCondition({ combatSummary: cs, creatureName: attackerName, conditionDef, dc: conSaveDc, ability: 'CON', getRuntimeValue, setRuntimeValue, campaignName, playerStats: attackerCreature });
            // S249 F1 (owner ruling 2026-12-23 — "all book written rules to be
            // honestly implemented"): the book-tied blinded clock — the retired
            // "No-clock policy" premise (#1273 F1: addCondition arms NO clock;
            // the duration lives HERE). 2014: "blinded until the spell ends" →
            // the duration-linked clock anchored to the spell's own clock
            // entry; 2024: "until the end of its next turn" → the rounds:2
            // MA-0073 idiom. The mechanism lives in
            // holyAuraHandler.armHolyAuraBlindedClock (the spell-lane machinery
            // home); the ruleset rides the holy_aura te row (stamped at cast).
            // A SUPPRESSED grant (aura / condition immunity) arms NO clock and
            // logs NO application — the condition never landed (addCondition's
            // suppressed channel; Class D row honesty: the row must not claim
            // what did not happen).
            if (!conditionResult?.suppressed) {
                armHolyAuraBlindedClock({
                    casterName,
                    blindedName: attackerName,
                    rules: targetEffects[0].rules,
                    campaignName,
                });
                addEntry(campaignName, {
                    type: 'condition',
                    action: 'added',
                    characterName: attackerName,
                    condition: 'Blinded',
                    reason: 'Holy Aura (Fiend/Undead melee hit)',
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[holyAura] Error:", e); });
            }
        }
        return saveResult;
    }
    return null;
}
