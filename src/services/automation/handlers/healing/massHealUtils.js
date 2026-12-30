import { rollExpression, rollExpressionMaximized } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximization, hasHealingMaximizationForTarget } from '../../../combat/automation/automationService.js';
import { triggerPostCastSelfHeals } from '../../../rules/spells/postCastHealService.js';
import { isAffectedByPrayerOfHealing, refusePrayerOfHealingTarget, applyPrayerOfHealingShortRestBenefit, finalizePrayerPostCast } from './prayerOfHealingLatch.js';
// The ONE shared rules-aware undead/construct gate for the cure/heal family
// (full-RAW convergence, owner 2026-12-19 — #796 origin). This factory drives
// the automation lanes whose 5e disk rows carry the "no effect on undead or
// constructs" clause (Mass Healing Word, Prayer of Healing — both rulesets'
// rows route here; Mass Cure Wounds routes here on 2024, whose row carries NO
// clause — SRD 5.2.1 / PHB 2024 p.296). The rules-field branch keeps every
// served face RAW-correct. Ruling history and conventions live in that module.
import { is5eUndeadConstructContext, isUndeadOrConstruct } from '../../../rules/features/undeadConstructExclusion.js';
// Split-party presence gate (creaturePresence.js) — the SAME predicate the
// canonical collector getCsAndTargets folds ("Split-party law: away PCs hold no
// slot and are not valid targets") and every other target lane (TargetSelect,
// EffectAdder, AreaEffectTargetModalBase, metamagic) enforces. Its own module
// (not initiativeService) so this lane always gets the REAL predicate even where
// tests partial-mock initiativeService. bug-mass-heal-picker-includes-away-heroes.
import { isCreaturePresent } from '../../../combat/creaturePresence.js';

export function getSpellCastingMod(playerStats, spell) {
    const cantripSpellAbility = spell.spellCastingAbility || playerStats.spellAbilities?.spellCastingAbility;
    if (cantripSpellAbility && playerStats.abilities) {
        const ability = playerStats.abilities.find(a => a.name === cantripSpellAbility);
        if (ability) {
            return ability.bonus;
        }
    }
    if (playerStats.spellAbilities) {
        return playerStats.spellAbilities.modifier || 0;
    }
    return 0;
}

export function resolveHealExpression(spell, slotLevel, spellCastingMod) {
    const healAtSlotLevel = spell.heal_at_slot_level;
    if (!healAtSlotLevel) return null;

    // Charter Class C (#1221/S197 — heal-ladder sibling-face completion;
    // S132/#1219 + S28/falseLife #1088-S4 precedent): the ladder read is an
    // EXACT slot-level key lookup. The retired highestBelow adjacent read (no
    // rung for the cast slot → the highest rung BELOW it answered as the
    // slot's) laundered a value the book does not grant for that slot.
    // Book-verified census (per served spell — every served row authors the
    // COMPLETE ladder from the spell's level through 9): 5e Mass Healing Word
    // (higher_level "+1d4 for each slot level above 3rd" → rungs 3-9), 5e
    // Prayer of Healing ("+1d8 ... above 2nd" → 2-9), 2024 Mass Healing Word
    // (3-9), 2024 Prayer of Healing (2-9), 2024 Mass Cure Wounds (5-9) — and
    // a spell is never cast in a slot below its level (no slot above 9
    // exists), so a healthy cast ALWAYS exact-hits; the adjacent read was
    // corrupt-only. No rung for the input → validate-first refusal (null —
    // B5-13); handle()'s B3-1 guard refuses the cast loud, console-only,
    // zero writes. Shape-divergence note: the identical-instance face
    // (massHealHandler.js highest-key read) auto-dispatched under #1219;
    // this highestBelow variant was book-verified per face here.
    let expression = healAtSlotLevel[slotLevel];
    if (!expression) return null;

    // Validate-first guard (fixpass#394 PP159 data-shape-leak faces, NaN-GATE
    // family idiom — healingRoll.js:22 twin): a MOD-bearing expression with a
    // non-finite spellCastingMod is a corrupt-data defect — (1) a bonus-less
    // ability row (RAW stored shape) returns undefined and the retired
    // `!== null && !== undefined` guard let the literal '…+ MOD' survive to the
    // parser → NULL, or (2) a corrupt ability input yields a NaN bonus that
    // `NaN < 0` lets past into String(NaN) → '…+ NaN' → NULL. Both NULL the
    // roll → the whole-lane silent skip. LOUD refusal: console.error + return
    // null (handle()'s `if (!healExpression)` leg); no roll, no write, no log,
    // no fabricated default (console-only family law). MOD-LESS rows never read
    // the mod → unchanged; finite mods (incl. the #388 fold) byte-identical.
    if (/\bMOD\b/.test(expression) && !Number.isFinite(spellCastingMod)) {
        console.error(`[massHealUtils] Refusing ${spell?.name || 'mass heal'} heal — spellCastingMod is not a finite number (value=${String(spellCastingMod)}, type=${typeof spellCastingMod}); the 'MOD' token cannot be resolved. No roll, no write, no log.`);
        return null;
    }
    if (spellCastingMod !== null && spellCastingMod !== undefined) {
        // fixpass#388 sign-aware MOD fold AT THE SUBSTITUTION (twin of the
        // massHealSpellFactory.js fold — same idiom, this file's own
        // construction site driving massCureWoundsHandler/massHealingWord
        // Handler): a negative mod built '3d8 + -3' verbatim, and
        // parseExpression strips ALL whitespace BEFORE its ([+-]\d+)+ tail
        // match (diceRoller.js:82-87) — '+-' can never match → rollExpression
        // AND rollExpressionMaximized NULL → the whole-lane silent no-op
        // (#387 probe-proven). The negative fold consumes the authored '+'
        // with its spacing and emits '3d8 - 3'; non-negative folds stay
        // byte-identical to the in-place String() substitution.
        if (spellCastingMod < 0) {
            expression = expression.replace(/\s*\+\s*MOD\b/g, () => ` - ${Math.abs(spellCastingMod)}`);
        }
        expression = expression.replace(/\bMOD\b/g, String(spellCastingMod));
    }
    return expression;
}

export function createMassHealHandler(config) {
    const {
        spellName,
        defaultSlotLevel,
        defaultMaxTargets,
        modalName,
        logPrefix,
        emptyMessage = 'No allies within range.',
        oncePerLongRest = false,
        defaultMaxTargets5e = null,
    } = config;

    // SP-091: the once-per-Long-Rest latch + short-rest benefit clauses are
    // 2024 canonical ("gain the benefits of a Short Rest ... until that creature
    // finishes a Long Rest"). The 5e twin ("up to six creatures ... regain 2d8 +
    // MOD") has neither clause — latch/SR benefit stay byte-inert for 5e casts.
    function enforcementEnabled(playerStats) {
        return oncePerLongRest && playerStats.rules === '2024';
    }

    function resolveMaxTargets(auto, playerStats) {
        if (auto?.maxTargets) return auto.maxTargets;
        if (defaultMaxTargets5e != null && playerStats?.rules !== '2024') return defaultMaxTargets5e;
        return defaultMaxTargets;
    }

    function resolveSlotLevel(auto, action) {
        return auto?.slotLevel || action.spell?.level || defaultSlotLevel;
    }

    async function handle(action, playerStats, campaignName, _mapName) {
        const auto = action.automation;
        const slotLevel = resolveSlotLevel(auto, action);
        const maxTargets = resolveMaxTargets(auto, playerStats);

        const spellCastingMod = getSpellCastingMod(playerStats, action.spell);
        const healExpression = resolveHealExpression(action.spell, slotLevel, spellCastingMod);
        // B3-1 (owner ruling 2026-12-20, fixpass#394 follow-on 2): an
        // unresolvable heal expression is a CORRUPT-DATA face — a missing or
        // gap ladder, or the resolver's non-finite-MOD refusal above — a
        // developer/data issue, never a game refusal. Console-only per family
        // law (the #810/PP143 guard idiom): the loud console.error names the
        // defect and the cast is refused with null (no UI) — the retired
        // player-facing popup surfaced a data hole to the player as a cast
        // refusal. The cast never started (no spend, no roll, no row), so
        // console + silence is the honest face. This lane's genuine game
        // refusals (no eligible targets, prayer-of-healing once-per-Long-Rest)
        // keep their popup/log surfaces untouched.
        if (!healExpression) {
            console.error(`[massHealUtils] ${spellName}: refusing cast — no heal expression resolves at slot level ${slotLevel}; the heal data is corrupt/unresolvable (developer/data issue — console-only per family law). No popup, no log row, no roll, no write.`);
            return null;
        }

        const maximize = hasHealingMaximization(playerStats);
        const { totalBonus: bonusHeal, details: bonusDetails } = resolveHealingBonusesWithDetails(playerStats, { prof: playerStats.proficiency || 0, level: playerStats.level || 1, slotLevel, campaignName });

        const combatSummary = await getCombatContext(campaignName);
        if (!combatSummary) return null;

        const enforcement = enforcementEnabled(playerStats);
        const currentRound = enforcement ? (combatSummary?.round || 1) : undefined;

        // W15(a) → Q13 item (4) full-RAW convergence (owner, 2026-12-19): the
        // shared rules-aware gate (undeadConstructExclusion.js) filters the
        // eligible pool — for a 5e/unset caster the served rows' "no effect on
        // undead or constructs" clause keeps undead/constructs out ENTIRELY
        // (not candidates at all: no modal slot, no confirmFn leg); a 2024
        // caster's undead/construct targets are RAW-legal (the 2024 books
        // removed the clause — SRD 5.2.1 / PHB 2024 p.296). Player rows carry
        // no monsterType and never match.
        const allCreatures = combatSummary.creatures || [];
        const exclusionApplies = is5eUndeadConstructContext(playerStats);
        // Split-party law (getCsAndTargets / §236 / §598): an away PC holds no
        // slot and is NOT a valid target — the presence gate runs alongside the
        // undead/construct type gate so an away hero is never a candidate (no
        // picker slot, no confirmFn leg, no heal). bug-mass-heal-picker-
        // includes-away-heroes: the pre-fix filter checked name + type only, so
        // a hero who left the encounter stayed listed, selectable and healable.
        const eligible = allCreatures.filter(c => c.name && isCreaturePresent(c) && !(exclusionApplies && isUndeadOrConstruct(c)));

        if (eligible.length === 0) {
            return {
                type: 'popup',
                payload: { type: 'automation_info', name: spellName, description: `${spellName}: ${emptyMessage}` },
            };
        }

        if (eligible.length <= maxTargets) {
            return confirmFn({ action, playerStats, campaignName, selectedTargetNames: eligible.map(c => c.name), healExpression, maximize, bonusHeal, bonusDetails, slotLevel, currentRound });
        }

        const creatureTargets = eligible.map(c => c.name);

        return {
            type: 'modal',
            modalName,
            payload: {
                action,
                playerStats,
                campaignName,
                creatureTargets,
                maxTargets,
                healExpression,
                maximize,
                bonusHeal,
                bonusDetails,
                slotLevel,
                ...(enforcement && { currentRound }),
            },
        };
    }

    async function healMassTarget(targetName, ctx) {
        const { combatSummary, playerStats, healExpression, maximize, bonusHeal, bonusDetails, playerName, campaignName, enforcement, roundStamp } = ctx;
        const maxHp = resolveTargetMaxHp(combatSummary, targetName, campaignName);
        // No-fallback law (fixpass#378): an unresolvable target max REFUSES this
        // leg — loud console.error, ZERO writes (no clamp, no apply, no hp_change
        // row, no prayer latch); confirmFn's `if (!result) continue` skips it.
        // Number() coercion keeps numeric-string faces untouched (id: check
        // finiteness of the VALUE, not typeof).
        if (!Number.isFinite(Number(maxHp))) {
            console.error(`[massHealUtils] ${spellName}: refusing heal of ${targetName} — unresolvable target maxHp (runtime 'hitPoints'=${JSON.stringify(getRuntimeValue(targetName, 'hitPoints', campaignName))}, no combatSummary row max). No clamp, no write, no log, no latch.`);
            return null;
        }
        const currentHp = resolveStoredCurrentHp(targetName, campaignName, maxHp);
        const rollResult = rollMassHealDice(healExpression, maximize, playerStats, targetName, campaignName);
        if (!rollResult) return null;

        const targetHealAmount = rollResult.total + bonusHeal;
        const actualHeal = Math.min(targetHealAmount, maxHp - currentHp);

        if (actualHeal > 0) {
            applyHealingToTarget(combatSummary, targetName, actualHeal, campaignName);
        }

        // SP-091 short-rest benefit: an affected creature gains the benefit
        // even when the roll is clamped to zero at max HP — the spell still
        // affects it. Latch + short-rest re-arm keys land in ONE merged
        // write per target (§5 single-write rule).
        if (enforcement) {
            await applyPrayerOfHealingShortRestBenefit(targetName, playerName, campaignName, roundStamp);
        }

        const newHp = Math.min(maxHp, currentHp + actualHeal);

        await addEntry(campaignName, {
            type: 'hp_change',
            targetName,
            delta: actualHeal,
            currentHp: newHp,
            maxHp,
            // Audit hygiene (2026-11-14 MM follow-up to bug-hoh-negative-heal-
            // stale-snapshot-clamp): the sign of the written delta is the truth —
            // a full-HP target clamps actualHeal to 0 (and an over-cap stored
            // row can even go negative), and must never stamp isHealing:true.
            // The delta-0 over-log quirk itself stays (renderer 'No HP Change'
            // fourth arm); only the flag follows the sign. healingRoll.js:88 law.
            isHealing: actualHeal > 0,
            sourceName: playerName,
            note: spellName,
            formula: buildHealFormula(healExpression, bonusDetails),
            bonusDetails: bonusDetails && bonusDetails.length > 0 ? bonusDetails : undefined,
            timestamp: Date.now(),
        }).catch((e) => { console.error(`[${logPrefix}] Error:`, e); });

        return { targetName, healAmount: actualHeal, rolls: rollResult.rolls, rawTotal: targetHealAmount };
    }

    async function confirmFn({ action, playerStats, campaignName, selectedTargetNames, healExpression, maximize, bonusHeal, bonusDetails, slotLevel, currentRound }) {
        const playerName = playerStats.name;
        const maxTargets = resolveMaxTargets(action.automation, playerStats);
        const finalTargets = selectedTargetNames.slice(0, maxTargets);
        const enforcement = enforcementEnabled(playerStats);
        const roundStamp = enforcement ? (currentRound || (await getCombatContext(campaignName))?.round || 1) : undefined;
        const combatSummary = await getCombatContext(campaignName);
        const ctx = { combatSummary, playerStats, healExpression, maximize, bonusHeal, bonusDetails, playerName, campaignName, enforcement, roundStamp };
        const results = [];
        const refused = [];
        const allRolls = [];
        let totalHealed = 0;

        for (const targetName of finalTargets) {
            // SP-091 once-per-Long-Rest latch: already-affected 2024 targets are
            // refused with a visible popup + prayer_of_healing_refused log, zero
            // heal / zero short-rest benefit / zero latch mutation.
            if (enforcement && isAffectedByPrayerOfHealing(targetName, campaignName)) {
                refused.push(targetName);
                await refusePrayerOfHealingTarget(targetName, playerName, campaignName);
                continue;
            }

            const result = await healMassTarget(targetName, ctx);
            if (!result) continue;
            results.push(result);
            allRolls.push(...result.rolls);
            totalHealed += result.healAmount;
        }

        await finalizePrayerPostCast({ playerStats, results, bonusDetails, campaignName, enforcement });

        if (results.length === 0 && refused.length > 0) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: spellName,
                    description: `${spellName}: no effect — ${refused.join(', ')} ${refused.length === 1 ? 'is' : 'are'} already affected by ${spellName} and can't be affected again until ${refused.length === 1 ? 'they finish' : 'they all finish'} a Long Rest.`,
                },
            };
        }

        // CLA-038: mass heals restore HP to creatures other than the caster,
        // so post-cast self-heal passives (e.g. Blessed Healer) must fire here.
        if (results.some(r => r.healAmount > 0 && r.targetName !== playerName)) {
            const metaCtx = { slotLevel, targetNames: results.map(r => r.targetName) };
            await triggerPostCastSelfHeals(action.spell, metaCtx, playerStats, campaignName, undefined).catch(e => {
                console.error('[massHealUtils] Post-cast self-heal failed:', e);
            });
        }

        window.dispatchEvent(new CustomEvent('combat-summary-updated'));

        return {
            type: 'popup',
            payload: {
                type: 'heal_multi',
                name: spellName,
                formula: healExpression,
                rolls: allRolls,
                results: results.map(r => ({ targetName: r.targetName, healAmount: r.healAmount, rolls: r.rolls })),
                totalHealed: totalHealed,
                bonusHeal: bonusHeal || 0,
                bonusHealDetail: joinBonusDetails(bonusDetails, ', '),
            },
        };
    }

    return { handle, confirmFn };
}

// PC combatSummary entries are 1/1 placeholders (campaign-select re-seed); player max HP
// truth is the runtime 'hitPoints' key — mirror MassHealModal.jsx / hpModifier.js.
// No-fallback law (fixpass#378, fixpass#17 resolver idiom — healingHandler.js): when
// the target carries no max ANYWHERE (no row max, no runtime bucket) the resolver
// returns undefined and the heal leg refuses loudly. The old tail
// `|| playerStats.hitPoints || 0` fabricated the HEALER's frame as the target's
// ceiling (over/under-clamped writes + lying hp_change rows) — never fabricate.
// fixpass#397 (PP149 follow-on to #378): the MONSTER-row leg carried the same tail
// until now — a corrupt maxHp-less monster row resolved to the HEALER's frame, which
// is FINITE, so #378's guard passed it → finite-but-wrong clamped writes + lying
// hp_change rows (or the `|| 0` zero-ceiling delta-0 variant). The row leg
// (creature.maxHp — the canonical monsters.json bake, initiativeService
// applyNpcMonsterData) is the adjudicated-correct face and stays byte-identical;
// only the tail is deleted. playerStats is no longer read by this resolver at all
// (signature drops it — prayerOfHealingService #1393 precedent).
function resolveTargetMaxHp(combatSummary, targetName, campaignName) {
    const creature = combatSummary?.creatures?.find(c => c.name === targetName);
    if (creature && creature.type !== 'player') return creature.maxHp || undefined;
    const storedMax = getRuntimeValue(targetName, 'hitPoints', campaignName);
    if (storedMax != null && storedMax !== '') return Number(storedMax);
    return (creature && creature.maxHp) || undefined;
}

function resolveStoredCurrentHp(targetName, campaignName, fallbackMaxHp) {
    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    return storedHp != null && storedHp !== '' ? Number(storedHp) : fallbackMaxHp;
}

function rollMassHealDice(healExpression, maximize, playerStats, targetName, campaignName) {
    if (maximize || hasHealingMaximizationForTarget(playerStats, targetName, campaignName)) return rollExpressionMaximized(healExpression);
    return rollExpression(healExpression);
}

function joinBonusDetails(bonusDetails, separator) {
    return bonusDetails && bonusDetails.length > 0 ? bonusDetails.map(d => `${d.amount} ${d.name}`).join(separator) : '';
}

function buildHealFormula(healExpression, bonusDetails) {
    const joinedBonuses = joinBonusDetails(bonusDetails, ' + ');
    return joinedBonuses ? `${healExpression} + (${joinedBonuses})` : healExpression;
}
