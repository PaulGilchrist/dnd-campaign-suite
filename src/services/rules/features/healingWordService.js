import { rollExpression, rollExpressionMaximized, applyHealingRerollOnes } from '../../dice/diceRoller.js';
import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximizationForTarget, hasRerollHealingOnes, markFortifiedHealthUsed } from '../../combat/automation/automationService.js';
// The ONE shared rules-aware undead/construct gate for the cure/heal family
// (full-RAW convergence, owner 2026-12-19 — #796 origin): the 5e 'Healing
// Word' disk row carries "This spell has no effect on undead or constructs";
// the 2024 row carries no clause (SRD 5.2.1 / PHB 2024 p.296). Ruling history
// and conventions live in that module.
import { is5eUndeadConstructContext, isUndeadOrConstruct } from './undeadConstructExclusion.js';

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

// Target's current/max HP. The max leg is the target's OWN combatSummary row
// maxHp ONLY — NEVER-FABRICATE law (owner ruling SESSION 25 wave 2,
// 2026-12-18: the #378/#397 never-fabricate program GOVERNS the healer-frame
// tail; the old "shipped tier law" mirror claim (fix 300e39c24) predates the
// program and does not govern). The retired tail `?? parseHp(playerStats.hitPoints)
// ?? 0` sized the target's heal from the CASTER's frame — the healer-frame
// class the family deleted in prayerOfHealing (#1393) and massHealSpellFactory
// (fixpass#470). Unresolvable stays unresolvable (null): the resolver logs the
// loud refusal (console-only family law — the caster's hitPoints is no longer
// read anywhere in this lane) and the caller returns null: no roll, no write,
// no log, no fabricated ceiling. The current leg is UNCHANGED (CLA-303
// board-row law, bug-healing-word-fabricates-monster-full-hp): the runtime
// 'currentHitPoints' bucket first; a NON-player board row is then the law —
// monsters get NO runtime HP bucket from any production lane, so the retired
// `?? maxHp`-only arm fabricated every board monster at full HP and dead-cast
// the heal (currentHp falls back to the row's currentHp BEFORE the maxHp
// full-HP arm). Player rows keep the maxHp fallback — a select-baked skeleton
// row's 1 HP is never adopted for a PC.
function resolveTargetHp(combatSummary, targetName, campaignName) {
    const boardRow = combatSummary.creatures.find(c => c.name === targetName) || null;
    const maxHp = parseHp(boardRow?.maxHp);
    if (maxHp == null) {
        // Loud refusal (massHealSpellFactory resolveValidatedMaxHp idiom):
        // name the target + the stored face; the caster's frame never stands in.
        console.error(`[healingWord] Skipping ${targetName}: unresolvable target maxHp (${boardRow ? `row maxHp=${JSON.stringify(boardRow.maxHp)}` : 'no combatSummary row'}). No roll, no write, no log — the caster's frame never stands in.`);
        return { maxHp: null, currentHp: null };
    }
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
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[healingWordService] buildHealingWordExpression: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for healing word');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;
    const healAtSlotLevel = spell.heal_at_slot_level;
    if (!healAtSlotLevel || !healAtSlotLevel[slotLevel]) return null;
    let healExpression = healAtSlotLevel[slotLevel];
    // fixpass#394 (PP159 face 2): the retired claim that resolveSpellCastingMod
    // "always returns a number" held only for the COMPUTED shape — the RAW
    // stored ability row (no `bonus`; getAbilities computes it) returns
    // undefined, and a corrupt ability input returns NaN. The validate-first
    // guard below refuses both on a MOD-bearing expression instead of
    // String()-ing them into '…+ undefined' / '…+ NaN' (both parse NULL → the
    // :173 silent skip).
    const spellCastingMod = resolveSpellCastingMod(spell, playerStats);
    // Validate-first guard (fixpass#394 PP159 data-shape-leak faces, NaN-GATE
    // family idiom — healingRoll.js:22 twin): a MOD-bearing expression with a
    // non-finite spellCastingMod is a corrupt-data defect — a bonus-less ability
    // row (RAW stored shape) returns undefined, or a corrupt ability input
    // returns NaN; the unconditional substitution below String()s both into
    // '…+ undefined' / '…+ NaN' → parseExpression NULL → the :173 silent skip.
    // LOUD refusal: console.error naming defect + holder + stored face, return
    // null (the trigger's `if (!expressionInfo)` leg); no roll, no write, no
    // log, no fabricated default (console-only family law — no popup, no W13=A
    // row). MOD-LESS rows never read the mod → unchanged; finite mods (incl.
    // the #393 fold) byte-identical.
    if (/\bMOD\b/.test(healExpression) && !Number.isFinite(spellCastingMod)) {
        console.error(`[healingWord] Refusing ${spell?.name || 'Healing Word'} heal for ${playerStats?.name || 'caster'} — spellCastingMod is not a finite number (value=${String(spellCastingMod)}, type=${typeof spellCastingMod}); the 'MOD' token cannot be resolved. No roll, no write, no log.`);
        return null;
    }
    // fixpass#393 sign-aware MOD fold AT THE SUBSTITUTION (PP158 census face
    // 2; the #388 landed idiom — massHealUtils.js:49-52 twin): a negative mod
    // (ability score ≤9 → −1) built '1d4 + -3' verbatim, and parseExpression
    // strips ALL whitespace BEFORE its ([+-]\d+)+ tail match
    // (diceRoller.js:82-87) — '+-' can never match → rollExpression NULL →
    // :162 `if (!result) return null` — the heal silently vanishes. The
    // negative fold consumes the authored '+' with its spacing and emits
    // '1d4 - 3'; non-negative folds stay byte-identical.
    if (spellCastingMod < 0) {
        healExpression = healExpression.replace(/\s*\+\s*MOD\b/g, () => ` - ${Math.abs(spellCastingMod)}`);
    }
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

// W15(a) → Q13 item (4) full-RAW convergence (owner, 2026-12-19): the 5e
// "no effect on undead or constructs" clause is service-law for 5e-context
// casters ONLY — the shared rules-aware gate (undeadConstructExclusion.js)
// branches on the caster's rules field (5e/unset blocks; 2024 allows — the
// 2024 books removed the clause, SRD 5.2.1 / PHB 2024 p.296). The gate reads
// the carrier row ALREADY in hand (zero extra reads) and precedes every
// ceiling resolution / store read / dice / write leg: the refusal is the
// lane's established silent-null shape (cf. the null-leg returns in the
// trigger). Player rows carry no monsterType and never match. Helper-
// hoisted to hold triggerHealingWord's complexity ceiling.
function isExcludedUndeadConstructTarget(combatSummary, targetName, playerStats) {
    if (!is5eUndeadConstructContext(playerStats)) return false;
    const creature = combatSummary.creatures.find(c => c.name === targetName);
    return Boolean(creature) && isUndeadOrConstruct(creature);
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

    // The undead/construct exclusion gate (isExcludedUndeadConstructTarget
    // above) — precedes every downstream leg; the refusal is this lane's
    // established silent-null shape.
    if (isExcludedUndeadConstructTarget(combatSummary, targetName, playerStats)) return null;

    // The ceiling resolves + validates BEFORE any roll (massHealSpellFactory
    // healMassTarget idiom — zero reads past the max face); null = the loud
    // refusal already logged (NEVER-FABRICATE ruling, SESSION 25 wave 2).
    const { maxHp, currentHp } = resolveTargetHp(combatSummary, targetName, campaignName);
    if (maxHp == null) return null;

    const maximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
    const rerollOnes = hasRerollHealingOnes(playerStats);
    const { result, displayRolls, healingRerollOriginalRolls } = rollHealingWordExpression(healExpression, maximize, rerollOnes);
    if (!result) return null;

    const { totalBonus: bonusHeal, details: bonusDetails } = resolveHealingBonusesWithDetails(playerStats, { prof: playerStats.proficiency || 0, level: playerStats.level || 1, slotLevel, campaignName });
    const healAmount = result.total + bonusHeal;
    const clampedHeal = Math.min(healAmount, maxHp - currentHp);

    const { actualHeal, newHp } = commitHealingWordHeal({ combatSummary, targetName, clampedHeal, campaignName, maxHp, currentHp });

    await markFortifiedHealthIfApplied(playerStats, campaignName, actualHeal > 0, bonusDetails);

    logHealingWordEntry({ campaignName, targetName, actualHeal, newHp, maxHp, playerStats, formula: buildHealingWordFormula(healExpression, bonusDetails), bonusDetails });

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    return { targetName, healAmount: actualHeal, formula: healExpression, rolls: displayRolls || result.rolls, rawTotal: result.total + bonusHeal, healingRerollOriginalRolls, healingRerollDisplayRolls: displayRolls };
}
