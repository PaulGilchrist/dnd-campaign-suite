import { rollExpression, rollExpressionMaximized } from '../../dice/diceRoller.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getDistanceFeet, rangeToFeet } from '../combat/rangeValidation.js';
import { isDistanceInRange } from '../combat/rangeCheck.js';
import { resolveHealingBonusesWithDetails, hasHealingMaximization, hasHealingMaximizationForTarget } from '../../combat/automation/automationService.js';
import { isAffectedByPrayerOfHealing, refusePrayerOfHealingTarget, applyPrayerOfHealingShortRestBenefit, finalizePrayerPostCast } from '../../automation/handlers/healing/prayerOfHealingLatch.js';

const PRAYER_OF_HEALING_NAME = 'Prayer of Healing';

// fix#349 family (#1385, sibling: healingWordService): handlePrayerOfHealing
// in triggerSpells.js:449-455 admits ANY casing (spell.name.toLowerCase() ===
// 'prayer of healing') and forwards the RAW spell bytes, so a case-drifted
// cast PASSES the dispatcher and pays the slot; strict equality here then
// silently nulled the service while the dispatcher still reported
// { handled: true } and the heal was lost. Fold BOTH sides (fix#109
// dual-literal-case-fold precedent): the constant stays disk-canonical
// PascalCase, the comparison is case-insensitive.
function isPrayerOfHealing(spell) {
    return (spell.name || '').toLowerCase() === PRAYER_OF_HEALING_NAME.toLowerCase();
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

function resolveHealExpression(spell, slotLevel, spellCastingMod) {
    const healAtSlotLevel = spell.heal_at_slot_level;
    if (!healAtSlotLevel) return null;

    // Charter Class C (#1223/S199 — heal-ladder family completion phase 2;
    // S197/#1221 + S132/#1219 precedent, S28/falseLife #1088-S4 shape):
    // the retired highestBelow adjacent read (no rung for the cast slot →
    // the highest rung BELOW it answered as the slot's) laundered a value
    // the book does not grant for that slot. Book-verified census (served
    // spell — both editions author the COMPLETE ladder from level 2 through
    // 9): 5e Prayer of Healing [244] (higher_level "+1d8 … above 2nd" →
    // rungs 2-9), 2024 Prayer of Healing [273] (2-9) — and a spell is never
    // cast in a slot below its level (no slot above 9 exists), so a healthy
    // cast ALWAYS exact-hits; the adjacent read was corrupt-only. No rung
    // for the input → validate-first refusal (B5-13): this file's own landed
    // loudness placement (the MOD guard below) — loud console.error + null,
    // absorbed by the trigger's existing `if (!healExpression)` leg; zero
    // combat reads, zero writes, no log row.
    let expression = healAtSlotLevel[slotLevel];
    if (!expression) {
        console.error(`[prayerOfHealingService] Refusing ${spell?.name || 'Prayer of Healing'} heal — heal_at_slot_level[${slotLevel}] carries no usable rung (authored keys: ${Object.keys(healAtSlotLevel).join(', ')}); a fabricated adjacent rung is forbidden (developer/data issue — console-only per family law). No roll, no write, no log.`);
        return null;
    }

    // Validate-first guard (fixpass#394 PP159 data-shape-leak faces, NaN-GATE
    // family idiom — this file's own #1393 loud-skip arm / healingRoll.js:22
    // twin): a MOD-bearing expression with a non-finite spellCastingMod is a
    // corrupt-data defect — (1) a bonus-less ability row (RAW stored shape)
    // returns undefined and the retired `!== null && !== undefined` guard let
    // the literal '…+ MOD' survive to the parser → NULL, or (2) a corrupt
    // ability input yields a NaN bonus that `NaN < 0` lets past into
    // String(NaN) → '…+ NaN' → NULL. Both NULL the roll → the per-target
    // silent skip. LOUD refusal: console.error + return null (the trigger's
    // `if (!healExpression)` leg); no roll, no write, no log, no fabricated
    // default (console-only family law — no popup, no W13=A row). MOD-LESS
    // rows (the 2024 verbatim '2d8') never read the mod → unchanged; finite
    // mods (incl. the #393 fold) byte-identical.
    if (/\bMOD\b/.test(expression) && !Number.isFinite(spellCastingMod)) {
        console.error(`[prayerOfHealingService] Refusing ${spell?.name || 'Prayer of Healing'} heal — spellCastingMod is not a finite number (value=${String(spellCastingMod)}, type=${typeof spellCastingMod}); the 'MOD' token cannot be resolved. No roll, no write, no log.`);
        return null;
    }
    if (spellCastingMod !== null && spellCastingMod !== undefined) {
        // fixpass#393 sign-aware MOD fold AT THE SUBSTITUTION (PP158 census
        // face 1; the #388 landed idiom — the massHealUtils.js and
        // massHealSpellFactory.js sign-aware MOD-fold twins, de-lined to named
        // guards per #1223 comment honesty: line refs drift): a negative mod
        // (ability score ≤9 → −1, ordinary) built '2d8 + -3' verbatim, and
        // parseExpression strips ALL whitespace BEFORE its ([+-]\d+)+ tail match
        // (diceRoller.js:82-87) — '+-' can never match → rollExpression NULL →
        // the per-target heal silently vanishes (healPrayerTarget's
        // `if (!rollResult) return null` leg). The negative fold consumes the
        // authored '+' with its spacing and emits '2d8 - 3'; non-negative folds
        // stay byte-identical to the in-place String() substitution.
        if (spellCastingMod < 0) {
            expression = expression.replace(/\s*\+\s*MOD\b/g, () => ` - ${Math.abs(spellCastingMod)}`);
        }
        expression = expression.replace(/\bMOD\b/g, String(spellCastingMod));
    }
    return expression;
}

// SP-091: the once-per-LONG-Rest enforcement is 2024 canonical; the 5e twin has
// neither the latch nor the short-rest clause (six creatures, 2d8 + MOD).
function enforcementEnabled(playerStats) {
    return playerStats.rules === '2024';
}

function requireCreatures(combatSummary) {
    const x = combatSummary.creatures;
    if (x == null) {
        console.error('[prayerOfHealingService] Missing array:', x);
        throw new Error('Expected array, got ' + x);
    }
    return x;
}

function getCasterGridPos(combatSummary, casterName) {
    const casterPos = combatSummary.players?.find(p => p.name === casterName);
    return casterPos ? { gridX: casterPos.gridX, gridY: casterPos.gridY } : null;
}

function getCreatureGridPos(combatSummary, name) {
    const targetPlayer = combatSummary.players?.find(p => p.name === name);
    const targetNpc = combatSummary.placedItems?.find(i => i.name === name);
    return {
        gridX: targetPlayer?.gridX ?? targetNpc?.gridX,
        gridY: targetPlayer?.gridY ?? targetNpc?.gridY,
    };
}

// Nearest creatures within range (grid-aware), else the first N non-caster creatures.
function collectTargets(combatSummary, casterName, casterGridPos, rangeFt, maxTargets) {
    const others = requireCreatures(combatSummary).filter(c => c.name !== casterName);
    if (!casterGridPos) {
        return others.slice(0, maxTargets);
    }
    return others
        .map(c => {
            const { gridX, gridY } = getCreatureGridPos(combatSummary, c.name);
            const dist = (gridX != null && gridY != null)
                ? getDistanceFeet(casterGridPos, { gridX, gridY })
                : null;
            return { creature: c, dist };
        })
        .filter(item => isDistanceInRange(item.dist, rangeFt))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, maxTargets)
        .map(item => item.creature);
}

function buildHealFormula(healExpression, bonusDetails) {
    const formulaParts = [healExpression];
    if (bonusDetails.length > 0) {
        const bonusParts = bonusDetails.map(d => `${d.amount} ${d.name}`).join(' + ');
        formulaParts.push(`(${bonusParts})`);
    }
    return formulaParts.join(' + ');
}

// #1393: parse-or-null law (fix#5 HealingIllusionModal shape) — unset/blank/
// non-numeric NEVER coerces to a fabricated ceiling.
function parseMaxHp(value) {
    if (value == null || value === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}

// #1393: canonical PER-TARGET maxHp resolution — mirrors the write chokepoint
// this service delegates through (hpModifier.js:28-30 modifyHitPoints) and the
// heal-family loud-skip sibling (auraOfVitalityHandler.js:49-55): players resolve
// from their OWN runtime 'hitPoints' row (PlayerStats is the PC single source of
// truth — combatSummary player rows are placeholders, pitfall 37), creatures from
// their combatSummary row. The old ':121' tail `|| playerStats.hitPoints || 0`
// substituted the CASTER's current HP — a low-HP caster silently capped every
// party member's heal; DELETED. Unresolvable stays unresolvable (null) so the
// caller skips the target LOUDLY instead of healing against a borrowed ceiling.
function resolveTargetMaxHp(target, campaignName) {
    if (target.type === 'player') {
        return parseMaxHp(getRuntimeValue(target.name, 'hitPoints', campaignName) ?? target.maxHp);
    }
    return parseMaxHp(target.maxHp);
}

// Heals one target in the prayer: rolls (maximized per target/global flag), applies,
// logs, and stamps the once-per-Long-Rest affected latch (+ canonical short-rest
// benefit) via the shared prayerOfHealingLatch seam. Returns null when refused/skipped.
async function healPrayerTarget(target, ctx) {
    const { combatSummary, playerStats, healExpression, maximize, bonusHeal, bonusDetails, casterName, campaignName, enforce } = ctx;
    const targetName = target.name;

    if (enforce && isAffectedByPrayerOfHealing(targetName, campaignName)) {
        await refusePrayerOfHealingTarget(targetName, casterName, campaignName);
        return null;
    }

    const maxHp = resolveTargetMaxHp(target, campaignName);
    if (maxHp == null) {
        // Loud-skip arm (#1393): an unresolvable per-target ceiling skips THIS
        // target and the party loop continues — the spell must not die on one
        // bad row, and must not heal against a caster-derived fake. No roll,
        // no write, no log row, no latch: the skipped target stays eligible.
        console.error(`[prayerOfHealingService] Skipping ${targetName}: unresolved maxHp (target.maxHp=${JSON.stringify(target.maxHp)}, type=${JSON.stringify(target.type)}). No roll, no write, no latch.`);
        return null;
    }
    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    const currentHp = storedHp != null && storedHp !== '' ? Number(storedHp) : maxHp;
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom —
    // THIS FILE'S OWN #1393 loud-skip arm above, same bad-row law): a
    // non-numeric currentHitPoints bucket coerces to NaN through Number(),
    // and Math.max(0, Math.min(...)) RETURNS NaN — the hp_change row would
    // stamp delta/currentHp NaN prose, the returned healAmount would poison
    // totalHealed, and the enforce latch/benefit leg BELOW (which does NOT
    // fail closed) would still stamp. maxHp is provably finite here
    // (parseMaxHp + the null loud-skip above), so non-finite can ONLY be a
    // corrupt stored bucket. LOUD-SKIP this target exactly like the #1393
    // arm: console.error, return null — no roll, no write, no log row, no
    // latch: the skipped target stays eligible. Finiteness, not typeof.
    if (!Number.isFinite(currentHp)) {
        console.error(`[prayerOfHealingService] Skipping ${targetName}: corrupt currentHitPoints bucket (stored=${JSON.stringify(storedHp)}). No roll, no write, no log row, no latch: the skipped target stays eligible.`);
        return null;
    }
    const targetMaximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
    const rollResult = targetMaximize || maximize ? rollExpressionMaximized(healExpression) : rollExpression(healExpression);
    if (!rollResult) return null;

    const targetHealAmount = rollResult.total + bonusHeal;
    // #1393(b): non-negative actualHeal (canonical zero-clamp family,
    // auraOfVitalityHandler.js:130). An over-heal or an odd over-cap stored row
    // logs an honest 0 ('No HP Change' fourth-arm, fix#49 census) instead of a
    // negative delta polluting the log roll-up and totalHealed.
    const actualHeal = Math.max(0, Math.min(targetHealAmount, maxHp - currentHp));

    if (actualHeal > 0) {
        applyHealingToTarget(combatSummary, targetName, actualHeal, campaignName);
    }

    if (enforce) {
        await applyPrayerOfHealingShortRestBenefit(targetName, casterName, campaignName, ctx.latchStamp);
    }

    // Non-decreasing by construction (actualHeal >= 0): an over-cap stored row
    // is reported as-is, never silently downgraded in the log.
    const newHp = currentHp + actualHeal;

    addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: actualHeal,
        currentHp: newHp,
        maxHp,
        // Sign-stamp law (healingRoll.js:88, 2026-11-14 MM): the honest 0 stays
        // in the log ('No HP Change' fourth arm), but a delta that healed
        // nothing must never carry isHealing:true.
        isHealing: actualHeal > 0,
        sourceName: casterName,
        note: 'Prayer of Healing',
        formula: buildHealFormula(healExpression, bonusDetails),
        bonusDetails: bonusDetails && bonusDetails.length > 0 ? bonusDetails : undefined,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[prayerOfHealing] Error:", e); });

    return { targetName, healAmount: actualHeal, rolls: rollResult.rolls, rawTotal: rollResult.total + bonusHeal };
}

function resolvePrayerCastingContext(spell, metaCtx, playerStats) {
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[prayerOfHealingService] resolvePrayerCastingContext: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for prayer of healing');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;
    const spellCastingMod = getSpellCastingMod(playerStats, spell);
    const healExpression = resolveHealExpression(spell, slotLevel, spellCastingMod);
    return { slotLevel, healExpression };
}

export async function triggerPrayerOfHealing(spell, metaCtx, playerStats, campaignName, _mapName) {
    if (!isPrayerOfHealing(spell)) {
        return null;
    }

    const { slotLevel, healExpression } = resolvePrayerCastingContext(spell, metaCtx, playerStats);

    if (!healExpression) {
        return null;
    }

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return null;
    }

    const casterName = playerStats.name;
    const enforce = enforcementEnabled(playerStats);
    const rangeFt = rangeToFeet(spell.range || '30 feet');
    const maxTargets = enforce ? 5 : 6;
    const casterGridPos = getCasterGridPos(combatSummary, casterName);
    const targets = collectTargets(combatSummary, casterName, casterGridPos, rangeFt, maxTargets);

    if (targets.length === 0) {
        return { noTargets: true };
    }

    const maximize = hasHealingMaximization(playerStats);
    const { totalBonus: bonusHeal, details: bonusDetails } = resolveHealingBonusesWithDetails(playerStats, { prof: playerStats.proficiency || 0, level: playerStats.level || 1, slotLevel, campaignName });
    const ctx = { combatSummary, playerStats, healExpression, maximize, bonusHeal, bonusDetails, casterName, campaignName, enforce, latchStamp: combatSummary.round || 1 };

    const results = [];
    const allRolls = [];
    let totalHealed = 0;

    for (const target of targets) {
        const result = await healPrayerTarget(target, ctx);
        if (!result) continue;
        results.push(result);
        allRolls.push(...result.rolls);
        totalHealed += result.healAmount;
    }

    await finalizePrayerPostCast({ playerStats, results, bonusDetails, campaignName, enforcement: enforce });

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    return { targets: results, formula: healExpression, totalHealed, rolls: allRolls, rawTotal: results.reduce((sum, r) => sum + r.rawTotal, 0) };
}
