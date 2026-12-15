import { rollExpression, rollExpressionMaximized, applyHealingRerollOnes } from '../../dice/diceRoller.js';
import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximizationForTarget, hasRerollHealingOnes, markFortifiedHealthUsed } from '../../combat/automation/automationService.js';

const HEALING_WORD_NAME = 'Healing Word';

// fix#349 family (#1385, sibling: massHealingWordService): tryGateSpell in
// spellGates.js lowercases the spell name before the 'healing word' gate-map
// lookup, so a case-drifted cast PASSES the gate and pays the slot; strict
// equality here then silently nulled the service and the heal was lost.
// Fold BOTH sides (fix#109 dual-literal-case-fold precedent): the constant
// stays disk-canonical PascalCase, the comparison is case-insensitive.
function isHealingWord(spell) {
    return (spell.name || '').toLowerCase() === HEALING_WORD_NAME.toLowerCase();
}

// Caster's spellcasting modifier for the Healing Word expression: named
// ability from the spell/character, else the spellAbilities modifier.
function resolveSpellCastingMod(spell, playerStats) {
    const cantripSpellAbility = spell.spellCastingAbility || playerStats.spellAbilities?.spellCastingAbility;
    let spellCastingMod = 0;
    if (cantripSpellAbility && playerStats.abilities) {
        const ability = playerStats.abilities.find(a => a.name === cantripSpellAbility);
        if (ability) {
            spellCastingMod = ability.bonus;
        }
    } else if (playerStats.spellAbilities) {
        spellCastingMod = playerStats.spellAbilities.modifier || 0;
    }
    return spellCastingMod;
}

// Roll the healing expression (maximized when requested) and apply the
// reroll-healing-ones pass when it applies.
function rollHealingWordExpression(healExpression, maximize, rerollOnes) {
    const result = maximize ? rollExpressionMaximized(healExpression) : rollExpression(healExpression);
    let displayRolls = result?.rolls || null;
    let healingRerollOriginalRolls = null;
    if (result && rerollOnes && !maximize) {
        const { displayRolls: rerolled, originalRolls } = applyHealingRerollOnes(result.rolls, healExpression);
        displayRolls = rerolled;
        healingRerollOriginalRolls = originalRolls;
    }
    return { result, displayRolls, healingRerollOriginalRolls };
}

// fix#126 (#1484)-family parse-or-null mirror (execution/index.js:489): unset/
// blank/non-numeric NEVER coerces to a fabricated value.
// Internal-only: ZERO external importers — the same-named functions in
// hooks/combat/handlers/handlePlainDamage.js and automation
// healingHandler.js are private twins, not imports of this one.
function parseHp(value) {
    if (value == null || value === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}

// Target's current/max HP — mirrors the shipped tier law of the shared
// resolveTargetHpBounds (spellCastService/execution/index.js, fix 300e39c24)
// and its healService.js:76 sibling (bug-healing-word-fabricates-monster-full-
// hp-never-heals-board-monsters, 2026-12-04):
//   max: the target's OWN combatSummary row maxHp (fallback: the caster's hit
//        points, then 0);
//   current: the runtime 'currentHitPoints' bucket first; a NON-player board
//        row is then the law — monsters get NO runtime HP bucket from any
//        production lane, so the retired `?? maxHp`-only arm fabricated every
//        board monster at full HP and dead-cast the heal (CLA-303 monster law:
//        currentHp falls back to the row's currentHp BEFORE the maxHp full-HP
//        arm). Player rows keep the maxHp fallback — a select-baked skeleton
//        row's 1 HP is never adopted for a PC.
function resolveTargetHp(combatSummary, targetName, playerStats, campaignName) {
    const boardRow = combatSummary.creatures.find(c => c.name === targetName) || null;
    const maxHp = parseHp(boardRow?.maxHp) ?? parseHp(playerStats.hitPoints) ?? 0;
    const storedHp = parseHp(getRuntimeValue(targetName, 'currentHitPoints', campaignName));
    const boardCurrent = boardRow && boardRow.type !== 'player' ? parseHp(boardRow.currentHp) : null;
    return { maxHp, currentHp: storedHp ?? boardCurrent ?? maxHp };
}

function buildHealingWordFormula(healExpression, bonusDetails) {
    if (bonusDetails.length === 0) return healExpression;
    const bonusParts = bonusDetails.map(d => `${d.amount} ${d.name}`).join(' + ');
    return `${healExpression} + (${bonusParts})`;
}

// Mark Fortified Health used once healing actually landed via it.
// Internal-only (#1371 export-keyword-drop): ZERO external importers — the
// same-named function in automation healingHandler.js:170 is a private twin;
// this one is called only by triggerHealingWord below.
async function markFortifiedHealthIfApplied(playerStats, campaignName, anyHealed, bonusDetails) {
    if (anyHealed && bonusDetails?.some(d => d.name === 'Fortified Health')) {
        await markFortifiedHealthUsed(playerStats, campaignName);
    }
}

function logHealingWordEntry({ campaignName, targetName, actualHeal, newHp, maxHp, playerStats, formula, bonusDetails }) {
    addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: actualHeal,
        currentHp: newHp,
        maxHp,
        isHealing: true,
        sourceName: playerStats.name,
        note: 'Healing Word',
        formula,
        bonusDetails: bonusDetails && bonusDetails.length > 0 ? bonusDetails : undefined,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[healingWord] Error:", e); });
}

// Resolve slot level and heal expression (with MOD substituted). Null when the
// spell has no heal expression defined for the cast slot level.
function buildHealingWordExpression(spell, metaCtx, playerStats) {
    const slotLevel = metaCtx?.slotLevel || spell.level || 1;
    const healAtSlotLevel = spell.heal_at_slot_level;
    if (!healAtSlotLevel || !healAtSlotLevel[slotLevel]) return null;
    let healExpression = healAtSlotLevel[slotLevel];
    // resolveSpellCastingMod always returns a number (0 init; the ability arm reads
    // getAbilities' computed `bonus`; the spellAbilities arm ends in `|| 0`), so the
    // retired `!== undefined` guard was always true — deleted, not kept "just in case".
    const spellCastingMod = resolveSpellCastingMod(spell, playerStats);
    healExpression = healExpression.replace(/\bMOD\b/g, String(spellCastingMod));
    return { slotLevel, healExpression };
}

// Honesty belt (bug-heal-lanes-revive-dead-creatures): adopt the heal the
// seam ACTUALLY committed — a dead target is refused at the shared heal gate
// (one named healing_refused row) and the raw intent bytes would have logged
// a resurrecting delta over the zero write. Unresolved results (mocked/absent
// seams) keep the historical intent bytes; a non-positive intent skips the
// seam call, exactly as the retired inline guard did.
function commitHealingWordHeal({ combatSummary, targetName, clampedHeal, campaignName, maxHp, currentHp }) {
    const applied = clampedHeal > 0
        ? applyHealingToTarget(combatSummary, targetName, clampedHeal, campaignName)
        : null;
    const actualHeal = applied ? (applied.actualHeal ?? clampedHeal) : clampedHeal;
    const newHp = applied?.newHp ?? Math.min(maxHp, currentHp + actualHeal);
    return { actualHeal, newHp };
}

export async function triggerHealingWord(spell, metaCtx, playerStats, campaignName, _mapName) {
    if (!isHealingWord(spell)) {
        return null;
    }

    const expressionInfo = buildHealingWordExpression(spell, metaCtx, playerStats);
    if (!expressionInfo) return null;
    const { slotLevel, healExpression } = expressionInfo;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) return null;

    const targetName = metaCtx?.targetName || (getTargetFromAttacker(combatSummary, playerStats.name)?.name);
    if (!targetName) return null;

    const maximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
    const rerollOnes = hasRerollHealingOnes(playerStats);
    const { result, displayRolls, healingRerollOriginalRolls } = rollHealingWordExpression(healExpression, maximize, rerollOnes);
    if (!result) return null;

    const { totalBonus: bonusHeal, details: bonusDetails } = resolveHealingBonusesWithDetails(playerStats, { prof: playerStats.proficiency || 0, level: playerStats.level || 1, slotLevel, campaignName });
    const healAmount = result.total + bonusHeal;
    const { maxHp, currentHp } = resolveTargetHp(combatSummary, targetName, playerStats, campaignName);
    const clampedHeal = Math.min(healAmount, maxHp - currentHp);

    const { actualHeal, newHp } = commitHealingWordHeal({ combatSummary, targetName, clampedHeal, campaignName, maxHp, currentHp });

    await markFortifiedHealthIfApplied(playerStats, campaignName, actualHeal > 0, bonusDetails);

    logHealingWordEntry({ campaignName, targetName, actualHeal, newHp, maxHp, playerStats, formula: buildHealingWordFormula(healExpression, bonusDetails), bonusDetails });

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    return { targetName, healAmount: actualHeal, formula: healExpression, rolls: displayRolls || result.rolls, rawTotal: result.total + bonusHeal, healingRerollOriginalRolls, healingRerollDisplayRolls: displayRolls };
}
