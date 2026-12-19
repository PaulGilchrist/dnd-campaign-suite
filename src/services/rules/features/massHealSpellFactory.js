// Shared trigger factory for the mass-heal spell-upcast family
// (#1384 Mass Cure Wounds / #1385 Mass Healing Word). Both services drive
// this module from thin config wrappers (massCureWoundsService.js,
// massHealingWordService.js) — behavior-neutral extraction of the twin
// logic; per-spell console/log prefixes and the CLA-038 post-cast self-heal
// leg are config, not forks. Mirrors the createMassHealHandler(config)
// idiom of automation/handlers/healing/massHealUtils.js, but stays in the
// spellCast-trigger lane: it must NOT import massHealUtils transitively,
// or the Mass Healing Word module graph would pull in postCastHealService
// (a boundary its strict-mock test suite deliberately keeps unimported).
import { rollExpression, rollExpressionMaximized } from '../../dice/diceRoller.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { isWithinRange } from '../combat/rangeCheck.js';
import { rangeToFeet } from '../combat/rangeValidation.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximization, hasHealingMaximizationForTarget, markFortifiedHealthUsed } from '../../combat/automation/automationService.js';

// Config shape:
//   spellName         — disk-canonical PascalCase name (name gate + log note)
//   defaultSlotLevel  — slot fallback when metaCtx/spell.level are falsy (5e disk level)
//   defaultMaxTargets — fallback for rows without automation.maxTargets; disk value wins
//   serviceTag        — '[…Service]' console prefix (requireCreatures, post-cast rider)
//   logTag            — '[…]' prefix for the floating addEntry rejection catch
//   postCastSelfHeal  — optional async ({ spell, results, casterName, playerStats,
//                       slotLevel, campaignName, mapName }) => void; CLA-038 rider.
//                       Omitted for lanes (Mass Healing Word) that must not own it.

// W15(a) ruling (test-maintain-gated.md SESSION 25 :179): the 5e disk text
// "This spell has no effect on undead or constructs" (public/data/spells.json
// Mass Cure Wounds / Mass Healing Word rows) is service-law for 5e-context
// casts sharing this factory — undead/constructs never enter the lawful pool.
// The type read mirrors the fleet exclusion idiom (spellGateHelpers.js:37-38
// isSpareTheDyingTarget — the same "no effect on undead or constructs" spell
// family): the combatSummary carrier row's monsterType, lowercased
// consumer-side (monsters.json ships both 'Undead'/'Construct' and
// 'undead'/'construct' faces; the resolver contract leaves case-folding to the
// consumer). Player rows carry no monsterType and never match.
function isUndeadOrConstruct(creature) {
    const monsterType = String(creature.monsterType || '').toLowerCase();
    return monsterType.includes('undead') || monsterType.includes('construct');
}

// Q13 item (4) ruling (owner, 2026-12-19): the W15(a) exclusion is 5e-context
// ONLY — the #745 follow-on finding. The 2024 PHB/SRD 5.2 REMOVED the "no
// effect on undead or constructs" clause from both rows this factory serves
// (verified: SRD 5.2.1 / PHB 2024 p.296 — the 2024 disk rows in
// public/data/2024/spells.json carry no clause; the 5e rows do), so an
// unconditional gate made 2024 casters STRICTER than 2024 RAW. Rules-field
// branch on the CASTER's `rules` — the sleepService is5eCharmContext #704
// precedent shape; the rulesFactory.js:27 `rules || '5e'` idiom honors an
// unset field as 5e (fleet twins: bladeWardHandler.js:55,
// avengingAngelHandler.js:59). Production couples caster-rules to the disk
// row (dataLoader getDataPath routes the spell JSON by playerStats.rules), so
// the branch key and the clause's source row always agree.
function is5eUndeadConstructContext(playerStats) {
    return (playerStats.rules || '5e') !== '2024';
}

export function createMassHealSpellTrigger(config) {
    const { spellName, defaultSlotLevel, defaultMaxTargets, serviceTag, logTag, postCastSelfHeal } = config;

    function isMassHealSpell(spell) {
        // fix#349 (#1384/#1385): the lowercase dispatch in triggerSpells.js
        // reaches this gate with any casing; strict equality silently nulled
        // case-drift casts. Fold BOTH sides (fix#109 precedent): the constant
        // stays disk-canonical PascalCase, the comparison is case-insensitive.
        return (spell.name || '').toLowerCase() === spellName.toLowerCase();
    }

    function getSpellCastingMod(playerStats, spell) {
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

    // fixpass#394 (PP159 face 1): the retired QUIRK — ability found but bonus
    // undefined → the literal '…+ MOD' surviving to the dice — is now a LOUD
    // refusal at the validate-first guard inside (no silent skip, no literal).
    function resolveHealExpression(spell, slotLevel, spellCastingMod) {
        const healAtSlotLevel = spell.heal_at_slot_level;
        if (!healAtSlotLevel) {
            return null;
        }

        let expression = healAtSlotLevel[slotLevel];
        if (!expression) {
            const levels = Object.keys(healAtSlotLevel).map(Number).sort((a, b) => a - b);
            const highestBelow = levels.filter(l => l <= slotLevel).pop();
            if (highestBelow) {
                expression = healAtSlotLevel[highestBelow];
            }
        }

        if (!expression) {
            return null;
        }

        // Validate-first guard (fixpass#394 PP159 data-shape-leak faces,
        // NaN-GATE family idiom — healingRoll.js:22 / applyDamage.js:1199
        // twins): the MOD substitution must never leak an unresolvable mod.
        // (1) UNRESOLVED-MOD: a bonus-less ability row (the RAW stored shape —
        // getAbilities computes `bonus`, the stored JSON does not carry it)
        // returns undefined; the retired `!== null && !== undefined` guard
        // skipped the substitution and the literal '…+ MOD' reached the parser
        // → NULL. (2) NaN-BONUS: a corrupt stored ability input coerces to a
        // NaN bonus; `NaN < 0` is FALSE and String(NaN) built '…+ NaN' → NULL.
        // Both NULL rollExpressions → the heal vanished with zero log (slot/
        // press consumed) — the whole-lane silent-skip class. A MOD-bearing
        // expression with a non-finite mod is a corrupt-data defect: LOUD
        // refusal — console.error naming defect + stored face, return null (the
        // trigger's `if (!healExpression)` leg); no roll, no write, no log row,
        // no fabricated default (console-only per the family law — no popup, no
        // W13=A row on corrupt faces). A MOD-LESS expression (the 2024 '2d8'
        // row) never reads the mod → returned unchanged, no false refusal.
        // Finite mods — including the #388 sign-aware negative fold below —
        // stay byte-identical.
        if (/\bMOD\b/.test(expression) && !Number.isFinite(spellCastingMod)) {
            console.error(`${serviceTag} Refusing ${spellName} heal — spellCastingMod is not a finite number (value=${String(spellCastingMod)}, type=${typeof spellCastingMod}); the 'MOD' token cannot be resolved. No roll, no write, no log.`);
            return null;
        }
        if (spellCastingMod !== null && spellCastingMod !== undefined) {
            // fixpass#388 sign-aware MOD fold AT THE SUBSTITUTION (#386
            // divineSparkHandler construction-site idiom / #383 bonusAttacks
            // sign-aware fold): a negative mod (ability score ≤9 → −1; both
            // disk rows carry spellCastingAbility null, so the live source is
            // the caster's declared ability) built '3d8 + -3' verbatim, and
            // parseExpression strips ALL whitespace BEFORE its ([+-]\d+)+
            // tail match (diceRoller.js:82-87) — '+-' can never match →
            // rollExpression AND rollExpressionMaximized NULL → the whole-lane
            // silent no-op (#387 probe-proven). The negative fold consumes the
            // authored '+' with its spacing and emits '3d8 - 3'; non-negative
            // folds stay byte-identical to the in-place String() substitution.
            if (spellCastingMod < 0) {
                expression = expression.replace(/\s*\+\s*MOD\b/g, () => ` - ${Math.abs(spellCastingMod)}`);
            }
            expression = expression.replace(/\bMOD\b/g, String(spellCastingMod));
        }

        return expression;
    }

    function requireCreatures(combatSummary) {
        const x = combatSummary.creatures;
        if (x == null) {
            console.error(`${serviceTag} Missing array:`, x);
            throw new Error('Expected array, got ' + x);
        }
        return x;
    }

    function buildHealFormula(healExpression, bonusDetails) {
        const formulaParts = [healExpression];
        if (bonusDetails.length > 0) {
            const bonusParts = bonusDetails.map(d => `${d.amount} ${d.name}`).join(' + ');
            formulaParts.push(`(${bonusParts})`);
        }
        return formulaParts.join(' + ');
    }

    // Max-HP resolution + validate-first guard — no-fallback law (fixpass#470,
    // ⚠ :398 — the FIFTH landing of the #378/#397 tail idiom): the retired
    // tail `|| playerStats.hitPoints || 0` fabricated the HEALER's frame as
    // the target's ceiling on a maxHp-less/corrupt row — FINITE, so the #361
    // currentHp guard in healMassTarget PASSED it (its '' / null arm resolves
    // to this value) → finite-but-wrong clamped writes + lying hp_change rows
    // stamped with the caster's HP. The tail is deleted; an unresolvable max
    // refuses loudly here (no roll, no write, no log row — the caller's loop
    // continues). The type split mirrors the landed resolver
    // (massHealHandler.js resolveTargetMaxHp / CLA-055 pin): PC combatSummary
    // rows are 1/1 placeholders (App.jsx campaign-select re-seed), so the
    // player max-HP truth is the runtime 'hitPoints' key — the same source the
    // write chokepoint (hpModifier.js:132-135) resolves — with the row max as
    // final fallback; monster rows keep the canonical row max (the
    // monsters.json bake). The guard demands a provably-finite ceiling BEFORE
    // any roll — undefined (no row max, no runtime bucket) and corrupt values
    // ('abc' survives `|| undefined`, the Number() kills it; 0 is not a
    // provable ceiling) all refuse; finiteness of the VALUE, not typeof —
    // numeric-string faces pass byte-identical. playerStats.hitPoints is no
    // longer read anywhere in this lane.
    function resolveValidatedMaxHp(target, campaignName) {
        const targetName = target.name;
        const isPlayerRow = target.type === 'player';
        const storedMax = isPlayerRow ? getRuntimeValue(targetName, 'hitPoints', campaignName) : undefined;
        const maxHp = isPlayerRow
            ? (storedMax != null && storedMax !== '' ? Number(storedMax) : (target.maxHp || undefined))
            : (target.maxHp || undefined);
        if (!Number.isFinite(Number(maxHp))) {
            console.error(`${serviceTag} Skipping ${targetName}: unresolvable target maxHp (${isPlayerRow ? `runtime 'hitPoints'=${JSON.stringify(storedMax)}, ` : ''}row maxHp=${JSON.stringify(target.maxHp)}). No roll, no write, no log row.`);
            return null;
        }
        return maxHp;
    }

    // Shared quirks pinned by both suites: stored-HP `!= null && !== ''` guard
    // ('' / null mean full HP, numeric strings coerce via Number), heal-apply
    // strictly before log, delta-0 over-log for full-HP creatures, and
    // negative actualHeal (storedHp > maxHp) reaching log + totals unclamped.
    function healMassTarget(combatSummary, target, ctx) {
        const { playerStats, campaignName, casterName, healExpression, bonusHeal, bonusDetails, maximize } = ctx;
        const targetName = target.name;
        // fixpass#470: the max face resolves + validates first; null = the loud
        // refusal already logged (zero writes, no reads past the max face).
        const maxHp = resolveValidatedMaxHp(target, campaignName);
        if (maxHp === null) return null;
        const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
        const currentHp = storedHp != null && storedHp !== '' ? Number(storedHp) : maxHp;
        // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
        // prayerOfHealingService #1393 loud-skip twin — same heal-family
        // bad-row law): a non-numeric currentHitPoints bucket coerces to NaN
        // through the Number() above, and every downstream leg would carry
        // NaN prose — Math.min's actualHeal, the hp_change delta/currentHp
        // stamp, the returned healAmount → totalHealed (the `actualHeal > 0`
        // HP write gate fail-closes; the LOG row does not). The '' / null arm
        // resolves to maxHp — fixpass#470 pre-validates that ceiling finite
        // above, so this guard's live face is the corrupt storedHp bucket
        // itself. A non-finite HP value can never be healed or honestly
        // stamped: LOUD-SKIP this target (console.error, return null — the
        // loop continues; no roll, no write, no log row, no result/
        // totalHealed contribution). Finiteness, not typeof.
        if (!Number.isFinite(currentHp)) {
            console.error(`${serviceTag} Skipping ${targetName}: corrupt currentHitPoints bucket (stored=${JSON.stringify(storedHp)}). No roll, no write, no log row.`);
            return null;
        }
        const targetMaximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
        const rollResult = targetMaximize || maximize ? rollExpressionMaximized(healExpression) : rollExpression(healExpression);
        if (!rollResult) return null;

        const targetHealAmount = rollResult.total + bonusHeal;
        const actualHeal = Math.min(targetHealAmount, maxHp - currentHp);

        if (actualHeal > 0) {
            applyHealingToTarget(combatSummary, targetName, actualHeal, campaignName);
        }

        const newHp = Math.min(maxHp, currentHp + actualHeal);

        addEntry(campaignName, {
            type: 'hp_change',
            targetName,
            delta: actualHeal,
            currentHp: newHp,
            maxHp,
            // Sign-stamp law (healingRoll.js:88, 2026-11-14 MM): the pinned
            // delta-0/negative over-log quirk keeps its bytes, but isHealing now
            // follows the delta sign — zero-or-worse never claims healing.
            isHealing: actualHeal > 0,
            sourceName: casterName,
            note: spellName,
            formula: buildHealFormula(healExpression, bonusDetails),
            bonusDetails: bonusDetails && bonusDetails.length > 0 ? bonusDetails : undefined,
            timestamp: Date.now(),
        }).catch((e) => { console.error(`${logTag} Error:`, e); });

        return { targetName, healAmount: actualHeal, rolls: rollResult.rolls, rawTotal: rollResult.total + bonusHeal };
    }

    // #1384/#1385 selection law: candidates pass canonical isWithinRange(caster,
    // name, rangeToFeet(spell.range)) — disk '60 feet' enforced, no hardcoded
    // feet. Per-spell choice-clause verdicts (spells.json disk citations in the
    // wrappers) keep hostile creatures in the AoE RAW-legal, so affiliation is
    // deliberately unfiltered here; each spell's point-of-origin/visibility
    // selection lives upstream. maxTargets reads automation.maxTargets else the
    // config default. Lawful pool keeps combatSummary array order.
    // W15(a) → Q13 item (4): the undead/construct type gate
    // (isUndeadOrConstruct, above) runs FIRST — an excluded creature is not a
    // candidate at all: never range-consulted, and no maxTargets slot consumed
    // before the cap slice. The gate is 5e-context ONLY (is5eUndeadConstruct-
    // Context above): a 2024 caster's undead/construct targets are RAW-legal
    // candidates — the 2024 rows carry no exclusion clause.
    async function selectLawfulTargets(spell, combatSummary, casterName, playerStats) {
        const maxTargets = spell.automation?.maxTargets || defaultMaxTargets;
        const rangeFt = rangeToFeet(spell.range);
        const exclusionApplies = is5eUndeadConstructContext(playerStats);
        const lawful = [];
        for (const creature of requireCreatures(combatSummary)) {
            if (exclusionApplies && isUndeadOrConstruct(creature)) continue;
            if (await isWithinRange(casterName, creature.name, rangeFt)) {
                lawful.push(creature);
            }
        }
        return lawful.slice(0, maxTargets);
    }

    // Optional CLA-038 rider: Mass Cure Wounds passes Blessed Healer; the Mass
    // Healing Word lane omits the config key, so this resolves to nothing.
    // Isolated in a helper to keep the trigger's complexity unchanged.
    async function runPostCastSelfHeal(args) {
        await postCastSelfHeal?.(args);
    }

    return async function trigger(spell, metaCtx, playerStats, campaignName, _mapName) {
        if (!isMassHealSpell(spell)) {
            return null;
        }

        const slotLevel = metaCtx?.slotLevel || spell.level || defaultSlotLevel;
        const spellCastingMod = getSpellCastingMod(playerStats, spell);
        const healExpression = resolveHealExpression(spell, slotLevel, spellCastingMod);

        if (!healExpression) {
            return null;
        }

        const maximize = hasHealingMaximization(playerStats);
        const { totalBonus: bonusHeal, details: bonusDetails } = resolveHealingBonusesWithDetails(playerStats, { prof: playerStats.proficiency || 0, level: playerStats.level || 1, slotLevel, campaignName });
        const combatSummary = await getCombatContext(campaignName);
        if (!combatSummary) {
            return null;
        }

        const casterName = playerStats.name;
        const targets = await selectLawfulTargets(spell, combatSummary, casterName, playerStats);

        if (targets.length === 0) {
            return { noTargets: true };
        }

        const results = [];
        const allRolls = [];
        let totalHealed = 0;
        const healCtx = { playerStats, campaignName, casterName, healExpression, bonusHeal, bonusDetails, maximize };

        for (const target of targets) {
            const result = healMassTarget(combatSummary, target, healCtx);
            if (!result) continue;
            results.push(result);
            allRolls.push(...result.rolls);
            totalHealed += result.healAmount;
        }

        if (results.some(r => r.healAmount > 0) && bonusDetails?.some(d => d.name === 'Fortified Health')) {
            await markFortifiedHealthUsed(playerStats, campaignName);
        }

        await runPostCastSelfHeal({ spell, results, casterName, playerStats, slotLevel, campaignName, mapName: _mapName });

        window.dispatchEvent(new CustomEvent('combat-summary-updated'));

        return { targets: results, formula: healExpression, totalHealed, rolls: allRolls, rawTotal: results.reduce((sum, r) => sum + r.rawTotal, 0) };
    };
}
