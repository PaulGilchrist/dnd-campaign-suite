
import React from 'react'
import { getRuntimeValue, setRuntimeBatch, setRuntimeValue, useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js'
import { rollDice } from '../../services/dice/diceRoller.js'
import { getHitDieSize, computeHitDieRecovery, getShortRestResourceLabels, applyShortRest } from '../../services/rules/effects/restRules.js'
import { computeDurableHitDieFloor } from '../../services/rules/effects/restRules-constants.js'
import { getClassFeatures } from '../../services/character/classFeatures.js'
import { evaluateAutoExpression } from '../../services/combat/automation/automationService.js'
import { addEntry } from '../../services/ui/logService.js'
import { getCombatContext } from '../../services/rules/combat/damageUtils.js'
import { applyHealingToTarget } from '../../services/rules/combat/applyHealing.js'
import { loadSpellData } from '../../services/ui/dataLoader.js'
import { computeSecondWindMax } from '../../services/rules/trackedResources.js'
import CreatureSelectionModal from './modals/shared/CreatureSelectionModal.jsx'

// CLA-011: single merged batch write (slots + consumption) and once-per-long-rest
// consumption: arcaneRecoveryLevels 0 = spent (LONG_REST_RESOURCES null = re-armed).
// Returns { slotsRecovered, detail } for the short-rest log.
function recoverArcaneSlots(playerStats, campaignName) {
    const maxSlotsToRecover = Math.ceil(playerStats.level / 2);
    let slotsRecovered = 0;
    const updates = {};
    const detail = [];
    for (const level of [1, 2, 3, 4, 5]) {
        if (slotsRecovered >= maxSlotsToRecover) break;
        const slotKey = `spell_slots_level_${level}`;
        const max = playerStats.spellAbilities?.[slotKey] || 0;
        const current = Number(getRuntimeValue(playerStats.name, slotKey) ?? max);
        const available = max - current;
        if (available > 0) {
            const remaining = maxSlotsToRecover - slotsRecovered;
            const toRecover = Math.min(available, Math.floor(remaining / level));
            if (toRecover > 0) {
                updates[slotKey] = current + toRecover;
                detail.push(`${toRecover}x level ${level}`);
                slotsRecovered += level * toRecover;
            }
        }
    }
    if (slotsRecovered === 0) return { slotsRecovered, detail };
    updates.arcaneRecoveryLevels = 0;
    setRuntimeBatch(playerStats.name, updates, campaignName);
    return { slotsRecovered, detail };
}

// CLA-232: recovery + once-per-rest consumption ride ONE merged batch write (§39) —
// the per-level setRuntimeValue loop POSTed full-store snapshots per key and the
// lv2+ write was dropped by the same-tick overwrite. 0 = spent (computeDruidRestFlags
// gate reads naturalRecoveryCur !== 0); LONG_REST_RESOURCES null re-arms it
// (restRules-constants.js:181, restRules-longRest.js:446). Mirrors CLA-011 arcane.
function applyNaturalRecoverySelections(playerStats, campaignName, naturalRecoverySelections) {
    const updates = {};
    for (const [levelStr, count] of Object.entries(naturalRecoverySelections)) {
        if (count > 0) {
            const slotKey = `spell_slots_level_${levelStr}`;
            const max = playerStats.spellAbilities?.[slotKey] || 0;
            const stored = getRuntimeValue(playerStats.name, slotKey);
            const current = Number(stored ?? max);
            // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
            // corrupt slot bucket coerces to NaN through the ?? selector (which only
            // catches null/undefined — the class-data `max` default leg is finite), and
            // Math.min(max, NaN + count) RETURNS NaN → the merged batch below writes NaN
            // into the slot bucket (this leg has NO `available > 0` gate — unlike
            // recoverArcaneSlots, which fails closed). Single-operand: the default leg
            // is provably finite, so non-finite can ONLY be a corrupt stored bucket.
            // Refuse loudly naming the defect and skip the ENTIRE merged batch (zero
            // writes — the naturalRecoverySlots reset rides the same batch, so the
            // feature stays armed for a re-rest after the GM repairs the bucket), no
            // W13=A refusal row. Finite faces (numeric strings included) untouched.
            if (!Number.isFinite(current)) {
                console.error('[ShortRestModal] Refusing Natural Recovery — stored slot bucket is not a finite number:', playerStats.name, slotKey, stored);
                return;
            }
            updates[slotKey] = Math.min(max, current + count);
        }
    }
    updates.naturalRecoverySlots = 0;
    setRuntimeBatch(playerStats.name, updates, campaignName);
}

function applySorcerousRestorationState(playerStats, campaignName, restoreAmount) {
    const curSorcery = getRuntimeValue(playerStats.name, 'sorceryPoints');
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a corrupt
    // sorceryPoints bucket coerces to NaN through the `!= null` selector in the write
    // below (it only catches null/undefined), Math.min(maxSp, NaN + restoreAmount)
    // RETURNS NaN → NaN written to the bucket. Two-operand: the absent face grants
    // from the maxSp fallback (the book-granted pool — an unseeded FULL sorcerer
    // stays full, S279 census SP-fleet canon), so only a PRESENT non-finite bucket
    // refuses. Refuse loudly naming the defect and skip the WHOLE leg (both writes —
    // the SP grant and the uses reset — refuse together so the feature stays armed
    // for a re-rest after the GM repairs the bucket), zero writes, no W13=A refusal
    // row. Finite faces (numeric strings included) are untouched — this checks
    // finiteness, not typeof.
    if (curSorcery != null && !Number.isFinite(Number(curSorcery))) {
        console.error('[ShortRestModal] Refusing Sorcerous Restoration — stored sorceryPoints bucket is not a finite number:', playerStats.name, curSorcery);
        return;
    }
    const maxSp = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
    // Absorbing read (S279 census — the SP fleet canon `stored ?? max`): the
    // absent face (mid-session add, #1317) falls back to the book-granted
    // pool — min(maxSp, maxSp + restore) = maxSp, the honest no-op at full —
    // never the 0 floor that wrote a full sorcerer DOWN to restoreAmount.
    setRuntimeValue(playerStats.name, 'sorceryPoints', Math.min(maxSp, (curSorcery != null ? Number(curSorcery) : maxSp) + restoreAmount), campaignName);
    setRuntimeValue(playerStats.name, 'sorcerousRestorationUses', 0, campaignName);
}

// NaN-GATE family predicate (#361 idiom, behavior-preserving extraction from
// handleComplete — the family complexity ratchet, #360/#361 precedent; the
// per-directory baseline is NEVER raised): a PRESENT stored bucket that is not a
// finite number is corrupt — the ?? / != null selectors only catch null/undefined,
// so 'abc'/{} /NaN/Infinity sail past them into the arithmetic. Finiteness, not
// typeof: numeric-string faces coerce finite and stay admitted.
function isCorruptStoredHp(storedHp) {
    return storedHp != null && !Number.isFinite(Number(storedHp));
}

// Behavior-preserving extraction of handleComplete's Replenishing Meal spend leg
// (the NaN-GATE family complexity ratchet): the fresh read, the validate-first
// guard, and the spend write moved verbatim; the mealConsumed gate stays at the
// call site.
function applyReplenishingMealSpend(playerStats, campaignName) {
    const storedMeals = getRuntimeValue(playerStats.name, 'replenishingMeals', campaignName);
    const mealsNow = Number(storedMeals ?? 0);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern):
    // a corrupt replenishingMeals bucket coerces to NaN through the ?? 0
    // selector (which only catches null/undefined); Math.max(0, NaN − 1)
    // RETURNS NaN → NaN written to the bucket. Single-operand: the ?? 0
    // default leg is provably finite, so non-finite can ONLY be a corrupt
    // stored bucket. Refuse loudly naming the defect, skip the meal spend
    // (zero writes — the rest completes), no W13=A refusal row. Finite faces
    // (numeric strings included) untouched.
    if (!Number.isFinite(mealsNow)) {
        console.error('[ShortRestModal] Refusing Replenishing Meal spend — stored replenishingMeals bucket is not a finite number:', playerStats.name, storedMeals);
        return;
    }
    setRuntimeValue(playerStats.name, 'replenishingMeals', Math.max(0, mealsNow - 1), campaignName);
}

function applyRequestedRestorations(ctx) {
    const { playerStats, campaignName, restoreAmount } = ctx;
    // UI-driven: Sorcerous Restoration
    if (ctx.sorcRestoration && ctx.restorationAvailable && ctx.restorationRequested) {
        applySorcerousRestorationState(playerStats, campaignName, restoreAmount);
    }
    // UI-driven: Arcane Recovery
    let arcaneRecoveryResult = null;
    if (ctx.arcaneRecovery && ctx.arcaneRecoveryAvailable && ctx.arcaneRecoveryRequested) {
        arcaneRecoveryResult = recoverArcaneSlots(playerStats, campaignName);
    }
    // UI-driven: Natural Recovery. CLA-232: gate on the FRESH runtime flag at
    // completion time (a stale render-time available flag must not slip a spent
    // feature past the gate) — 0 = spent, null/>0 = available.
    const selections = ctx.naturalRecoverySelections;
    const hasNaturalRecoverySelections = Object.keys(selections).some(k => selections[k] > 0);
    let naturalRecoveryApplied = false;
    if (ctx.naturalRecovery && hasNaturalRecoverySelections) {
        if (getRuntimeValue(playerStats.name, 'naturalRecoverySlots') !== 0) {
            applyNaturalRecoverySelections(playerStats, campaignName, selections);
            naturalRecoveryApplied = true;
        } else {
            // CLA-232: refusal must be visible — slot recovery is single-use
            // (automation uses_max:1, resourceKey naturalRecoverySlots; data:
            // public/data/2024/classes.json Circle of the Land lv6) until the
            // long rest re-arms it. Zero runtime change.
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'natural_recovery_refused',
                characterName: playerStats.name,
                description: `${playerStats.name} cannot recover spell slots via Natural Recovery — already used since the last long rest.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[ShortRestModal] Error logging Natural Recovery refusal:', e); });
        }
    }
    return { arcaneRecoveryResult, naturalRecoveryApplied };
}

function findClassLevel(playerStats) {
    return (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
}

function collectFighterResourceLabel(playerStats, campaignName, restoredResources) {
    // The shared resolver owns both ruleset shapes (5e rows carry no
    // top-level second_wind — fix bug-5e-fighter-extra-attacks-second-wind-zeroed).
    const maxSW = computeSecondWindMax(playerStats);
    const currentSW = Number(getRuntimeValue(playerStats.name, 'secondWindUses', campaignName) ?? 0);
    if (currentSW < maxSW) restoredResources.push('Second Wind');
}

function collectBarbarianRageLabel(playerStats, campaignName, restoredResources) {
    const maxRage = findClassLevel(playerStats)?.rages || 0;
    const storedRage = getRuntimeValue(playerStats.name, 'ragePoints', campaignName);
    const trackedRage = playerStats._trackedResources?.ragePoints;
    const currentRage = storedRage != null ? Number(storedRage) : (trackedRage?.current ?? maxRage);
    if (currentRage < maxRage) restoredResources.push('Rage (2024)');
}

function collectClassResourceLabels(playerStats, campaignName, restoredResources) {
    if (playerStats.class?.name === 'Fighter') collectFighterResourceLabel(playerStats, campaignName, restoredResources);
    if (playerStats.class?.name === 'Barbarian' && playerStats.rules === '2024') collectBarbarianRageLabel(playerStats, campaignName, restoredResources);
}

function isCelestialPatron(playerStats) {
    return playerStats.class?.major?.name === 'Celestial Patron' || playerStats.class?.subclass?.name === 'Celestial Patron';
}

function pushTirelessLabel(playerStats, campaignName, restoredResources) {
    if (playerStats.class?.name !== 'Ranger' || playerStats.level < 10) return;
    const currentExhaustion = getRuntimeValue(playerStats.name, 'exhaustionLevel', campaignName);
    if (typeof currentExhaustion === 'number' && currentExhaustion > 0) restoredResources.push('Tireless (exhaustion reduced)');
}

function pushRequestedRestorationLabel({ ctx, passives, restoredResources, flag, resourceKey, label }) {
    if (ctx[flag] && passives.some(p => p.type === 'resource_restoration' && p.resourceKey === resourceKey)) restoredResources.push(label);
}

function collectFeatureRestorationLabels(playerStats, campaignName, ctx, restoredResources) {
    const { fontOfInspirationRestored } = ctx;
    const passives = playerStats.automation?.passives ?? [];
    if (playerStats.specialActions?.some(f => f.name === 'Improved Warding Flare')) restoredResources.push('Warding Flare');
    // CLA-145: label only when applyShortRest actually restored a below-max pool.
    if (fontOfInspirationRestored) restoredResources.push('Bardic Inspiration (Font of Inspiration)');
    pushRequestedRestorationLabel({ ctx, passives, restoredResources, flag: 'arcaneRecoveryRequested', resourceKey: 'arcaneRecoveryLevels', label: 'Arcane Recovery' });
    if (passives.some(p => p.type === 'temp_hp_buff' && p.name === 'Bolstering Treats')) restoredResources.push('Bolstering Treats');
    if (playerStats.class?.name === 'Warlock') restoredResources.push('Pact Magic (Warlock spell slots)');
    if (isCelestialPatron(playerStats) && playerStats.specialActions?.some(f => f.name === 'Celestial Resilience')) restoredResources.push('Celestial Resilience (temp HP)');
    pushTirelessLabel(playerStats, campaignName, restoredResources);
    pushRequestedRestorationLabel({ ctx, passives, restoredResources, flag: 'restorationRequested', resourceKey: 'sorcerousRestorationUses', label: 'Sorcery Points (Sorcerous Restoration)' });
}

function buildNaturalRecoveryDetail(playerStats, naturalRecoveryApplied, naturalRecoverySelections) {
    const hasNaturalRecovery = (playerStats.automation?.passives ?? []).some(p => p.type === 'natural_recovery');
    // CLA-232: log the detail only when the recovery was actually written —
    // a refused stale apply must not claim slots it never recovered.
    if (hasNaturalRecovery && naturalRecoveryApplied && Object.keys(naturalRecoverySelections).some(k => naturalRecoverySelections[k] > 0)) {
        return Object.entries(naturalRecoverySelections)
            .filter(([_, count]) => count > 0)
            .map(([lvl, count]) => `${count}x level ${lvl}`)
            .join(', ');
    }
    return null;
}

// Labels in restRules-constants SHORT_REST_RESOURCE_LABELS whose keys are NOT in
// SHORT_REST_RESOURCES — applyShortRest's getShortRestResources null loop
// (restRules-shortRest.js) does not re-arm them unconditionally; their recovery is
// conditional there and their labels ride the dedicated honest collectors below
// (secondWindUses → collectFighterResourceLabel, naturalRecoverySlots →
// buildNaturalRecoveryDetail, arcaneRecoveryLevels → pushRequestedRestorationLabel).
// Strings byte-verified against restRules-constants.js:17,24,25. New SHORT_REST_
// RESOURCE_LABELS entries keyed OUTSIDE SHORT_REST_RESOURCES must be added here.
const CONDITIONALLY_RESTORED_LABELS = ['Second Wind', 'Natural Recovery (Spell Slots)', 'Arcane Recovery (Spell Slots)'];

function collectRestoredResources(playerStats, campaignName, ctx) {
    const restoredResources = [];
    // getShortRestResourceLabels returns STRINGS (restRules-constants.js:41) already
    // filtered to this character's classes — consume them directly. The former keyed
    // `.find(r => r.key === key)` over a SHORT_REST_RESOURCES loop could never match,
    // silently dropping every base-class restored-resource label from the log.
    getShortRestResourceLabels(playerStats).forEach(label => {
        if (!CONDITIONALLY_RESTORED_LABELS.includes(label)) restoredResources.push(label);
    });
    collectClassResourceLabels(playerStats, campaignName, restoredResources);
    collectFeatureRestorationLabels(playerStats, campaignName, ctx, restoredResources);
    const naturalRecoveryDetail = buildNaturalRecoveryDetail(playerStats, ctx.naturalRecoveryApplied, ctx.naturalRecoverySelections);
    if (naturalRecoveryDetail) restoredResources.push(`Natural Recovery (${naturalRecoveryDetail})`);
    return { restoredResources, naturalRecoveryDetail };
}

function buildShortRestLogEntries({ playerStats, hitDie, rollLog, hpBeforeRest, displayHp, naturalRecoveryDetail, arcaneRecoveryDetail, mealConsumed, restoredResources }) {
    const logEntries = [];
    logEntries.push(`${playerStats.name} takes a short rest.`);
    if (rollLog.length > 0) {
        const totalDiceHeal = rollLog.filter(r => !r.isSongOfRest).reduce((sum, r) => sum + r.hp, 0);
        const totalSongHeal = rollLog.filter(r => r.isSongOfRest).reduce((sum, r) => sum + r.hp, 0);
        const diceDetail = rollLog.filter(r => !r.isSongOfRest).map(r => `${r.roll}→${r.hp}`).join(', ');
        logEntries.push(`Hit Dice: ${rollLog.filter(r => !r.isSongOfRest).length}d${hitDie} (${diceDetail}) = ${totalDiceHeal} HP recovered`);
        if (totalSongHeal > 0) {
            logEntries.push(`Song of Rest: ${totalSongHeal} HP recovered`);
        }
        logEntries.push(`Current HP: ${hpBeforeRest} → ${displayHp}`);
    } else {
        logEntries.push(`Hit Dice: 0 used`);
    }
    if (naturalRecoveryDetail) {
        logEntries.push(`Natural Recovery: ${naturalRecoveryDetail}`);
    }
    if (arcaneRecoveryDetail) {
        logEntries.push(`Arcane Recovery: ${arcaneRecoveryDetail}`);
    }
    if (mealConsumed) {
        logEntries.push('Replenishing Meal consumed: +1d8 HP');
    }
    if (restoredResources.length > 0) {
        logEntries.push(`Resources restored: ${restoredResources.join(', ')}`);
    }
    return logEntries;
}

// Pure: resolve Sorcerous Restoration flags the modal gates on.
function computeSorcererRestFlags(playerStats) {
    const isSorcerer = playerStats?.class?.name === 'Sorcerer';
    const sorcRestoration = isSorcerer && (playerStats.automation?.passives ?? []).find(a => a.type === 'resource_restoration');
    const restorationCur = getRuntimeValue(playerStats.name, 'sorcerousRestorationUses');
    const restorationAvailable = !!sorcRestoration && restorationCur !== 0;
    const restoreAmount = isSorcerer ? evaluateAutoExpression(sorcRestoration?.restore_expression ?? '', playerStats, playerStats.proficiency, playerStats.level) : 0;
    return { isSorcerer, sorcRestoration, restorationAvailable, restoreAmount };
}

// Pure: resolve Wizard Arcane Recovery / memorize_spell flags the modal gates on.
function computeWizardRestFlags(playerStats) {
    const isWizard = playerStats?.class?.name === 'Wizard';
    const arcaneRecovery = isWizard && (playerStats.automation?.passives ?? []).find(a => a.type === 'resource_restoration' && a.resourceKey === 'arcaneRecoveryLevels');
    // CLA-011: null/undefined = re-armed full budget (LONG_REST_RESOURCES null reset);
    // 0 = spent since last long rest. Data: uses_max:1, recharge:'long_rest'.
    const arcaneRecoveryCur = getRuntimeValue(playerStats.name, 'arcaneRecoveryLevels');
    const arcaneRecoveryAvailable = !!arcaneRecovery && (arcaneRecoveryCur == null || Number(arcaneRecoveryCur) > 0);
    const arcaneRecoveryMaxSlots = isWizard ? Math.ceil(playerStats.level / 2) : 0;
    // CLA-226: automationRouter routes memorize_spell into specialActions (automationRouter.js:589),
    // matching the signature_spells gate pattern in restRules-shortRest.js — gate must read that bucket.
    const hasMemorizeSpell = isWizard && (playerStats.automation?.specialActions ?? []).find(a => a.type === 'memorize_spell');
    return { arcaneRecovery, arcaneRecoveryAvailable, arcaneRecoveryMaxSlots, hasMemorizeSpell };
}

// Pure: resolve Druid Natural Recovery flags the modal gates on.
function computeDruidRestFlags(playerStats) {
    const isDruid = playerStats?.class?.name === 'Druid';
    const naturalRecovery = isDruid && (playerStats.automation?.passives ?? []).find(a => a.type === 'natural_recovery');
    const naturalRecoveryCur = getRuntimeValue(playerStats.name, 'naturalRecoverySlots');
    const naturalRecoveryAvailable = !!naturalRecovery && naturalRecoveryCur !== 0;
    const naturalRecoveryMaxLevels = isDruid ? Math.floor(playerStats.level / 2) : 0;
    return { naturalRecovery, naturalRecoveryAvailable, naturalRecoveryMaxLevels };
}

// Pure: resolve Bard Font of Inspiration flags the modal gates on.
function computeBardRestFlags(playerStats) {
    const hasFontOfInspiration = (playerStats.automation?.passives ?? []).some(p => p.type === 'font_of_inspiration');
    const bardicInspirationMax = playerStats.abilities?.find(a => a.name === 'Charisma')?.bonus || 0;
    const bardicInspirationCur = getRuntimeValue(playerStats.name, 'bardicInspirationUses');
    const fontOfInspirationAvailable = hasFontOfInspiration && (bardicInspirationCur == null || Number(bardicInspirationCur) < bardicInspirationMax);
    return { hasFontOfInspiration, bardicInspirationMax, fontOfInspirationAvailable };
}

// Pure: resolve the class/feature recovery flags the modal gates on.
function computeRestFlags(playerStats) {
    const sorcerer = computeSorcererRestFlags(playerStats);
    const wizard = computeWizardRestFlags(playerStats);
    const druid = computeDruidRestFlags(playerStats);
    const bard = computeBardRestFlags(playerStats);
    return {
        isSorcerer: sorcerer.isSorcerer,
        sorcRestoration: sorcerer.sorcRestoration,
        restorationAvailable: sorcerer.restorationAvailable,
        arcaneRecovery: wizard.arcaneRecovery,
        arcaneRecoveryAvailable: wizard.arcaneRecoveryAvailable,
        arcaneRecoveryMaxSlots: wizard.arcaneRecoveryMaxSlots,
        naturalRecovery: druid.naturalRecovery,
        naturalRecoveryAvailable: druid.naturalRecoveryAvailable,
        naturalRecoveryMaxLevels: druid.naturalRecoveryMaxLevels,
        hasMemorizeSpell: wizard.hasMemorizeSpell,
        hasFontOfInspiration: bard.hasFontOfInspiration,
        bardicInspirationMax: bard.bardicInspirationMax,
        fontOfInspirationAvailable: bard.fontOfInspirationAvailable,
        hasBolsteringTreats: (playerStats.automation?.passives ?? []).some(p => p.type === 'temp_hp_buff' && p.name === 'Bolstering Treats'),
        maxHitDice: playerStats.level,
        hitDie: getHitDieSize(playerStats),
        conBonus: playerStats.abilities?.find(a => a.name === 'Constitution')?.bonus || 0,
        durableHitDieFloor: computeDurableHitDieFloor(playerStats),
        songOfRestDie: getClassFeatures(playerStats)?.songOfRestDie || null,
        restoreAmount: sorcerer.restoreAmount,
    };
}

function ShortRestRollLog({ rollLog, recoveredHp }) {
    if (rollLog.length === 0) return null;
    return (
        <div className="short-rest-roll-log">
            <table>
                <thead>
                    <tr><th>Roll</th><th>HP Recovered</th></tr>
                </thead>
                <tbody>
                    {rollLog.map((entry, i) => (
                        <tr key={i} className={entry.isSongOfRest ? 'short-rest-song-row' : ''}>
                            <td>{entry.roll}{entry.isSongOfRest ? ' (Song of Rest)' : ''}</td>
                            <td>{entry.hp}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="short-rest-total"><b>Total HP Recovered:</b> {recoveredHp}</p>
        </div>
    );
}

function SongOfRestSection({ songOfRestDie, applied, onApply }) {
    if (!songOfRestDie || applied) return null;
    return (
        <div className="short-rest-section">
            <h4>Song of Rest</h4>
            <p>Roll d{songOfRestDie} + CON bonus and add to recovered HP.</p>
            <div className="short-rest-dice-row">
                <button className="char-btn ct-btn ct-btn-primary" onClick={onApply}>
                    <i className="fa-solid fa-music"></i> Apply Song of Rest (d{songOfRestDie})
                </button>
            </div>
        </div>
    );
}

function SorcerousRestorationSection({ restoration, available, requested, restoreAmount, onRequest }) {
    if (!restoration || (!available && !requested)) return null;
    return (
        <div className="short-rest-section">
            <h4>Sorcerous Restoration</h4>
            <p>Regain {restoreAmount} expended sorcery points.</p>
            <div className="short-rest-dice-row">
                {requested ? (
                    <span className="short-rest-applied"><i className="fa-solid fa-check"></i> Restoration requested</span>
                  ) : (
                    <button className="char-btn ct-btn ct-btn-primary" onClick={onRequest} disabled={!available}>
                        <i className="fas fa-wand-magic-sparkles"></i> Regain {restoreAmount} Sorcery Points
                    </button>
                  )}
            </div>
        </div>
    );
}

function FontOfInspirationSection({ visible, bardicInspirationMax }) {
    if (!visible) return null;
    return (
        <div className="short-rest-section">
            <h4>Font of Inspiration</h4>
            <p>Regain {bardicInspirationMax} expended Bardic Inspiration uses.</p>
            <div className="short-rest-dice-row">
                <span className="short-rest-applied"><i className="fa-solid fa-check"></i> Font of Inspiration applied on short rest</span>
            </div>
        </div>
    );
}

function BolsteringTreatsSection({ visible, crafted, proficiency, onCraft }) {
    if (!visible) return null;
    return (
        <div className="short-rest-section">
            <h4>Bolstering Treats</h4>
            <p>Craft {proficiency || 0} bolstering treats (last 8 hours).</p>
            <div className="short-rest-dice-row">
                {crafted ? (
                    <span className="short-rest-applied"><i className="fa-solid fa-check"></i> Treats crafted</span>
                  ) : (
                    <button className="char-btn ct-btn ct-btn-primary" onClick={onCraft}>
                        <i className="fas fa-cookie-bite"></i> Craft Bolstering Treats
                    </button>
                  )}
            </div>
        </div>
    );
}

function MealSections({ hasMeal, mealConsumed }) {
    return (
        <>
            {hasMeal && !mealConsumed && (
                <div className="short-rest-section">
                    <h4>Replenishing Meal</h4>
                    <p>Your next Hit Die roll gains +1d8 HP. The meal will be consumed.</p>
                </div>
            )}
            {mealConsumed && (
                <div className="short-rest-section">
                    <span className="short-rest-applied"><i className="fa-solid fa-check"></i> Replenishing Meal consumed (+1d8 HP)</span>
                </div>
            )}
        </>
    );
}

function NaturalRecoverySection({ naturalRecovery, available, maxLevels, budgetRemaining, slotLevels, selections, onChange }) {
    if (!naturalRecovery) return null;
    if (!available) {
        // CLA-232: consumed state — no live recovery controls until the long rest re-arms.
        return (
            <div className="short-rest-section">
                <h4>Natural Recovery</h4>
                <p>Recover expended spell slots with combined level up to {maxLevels}.</p>
                <div className="short-rest-dice-row">
                    <span className="short-rest-applied"><i className="fas fa-leaf"></i> Already used since the last long rest</span>
                </div>
            </div>
        );
    }
    return (
        <div className="short-rest-section">
            <h4>Natural Recovery</h4>
            <p>Recover expended spell slots with combined level up to {maxLevels}.</p>
            <>
                <div className="short-rest-nr-budget">
                        Budget: {budgetRemaining} of {maxLevels} levels remaining
                    </div>
                    <table className="short-rest-nr-table">
                        <thead>
                            <tr>
                                <th>Level</th>
                                <th>Current</th>
                                <th>Available</th>
                                <th>Recover</th>
                            </tr>
                        </thead>
                        <tbody>
                            {slotLevels.map(({ level, max, current, available }) => {
                                const selected = selections[level] || 0;
                                const canAdd = selected < available && budgetRemaining >= level;
                                const canRemove = selected > 0;
                                return (
                                    <tr key={level}>
                                        <td>{level}</td>
                                        <td>{current} / {max}</td>
                                        <td>{available}</td>
                                        <td className="short-rest-nr-controls">
                                            <button
                                                className="char-btn ct-btn ct-btn-sm"
                                                onClick={() => onChange(level, -1)}
                                                disabled={!canRemove}
                                            >-</button>
                                            <span className="short-rest-nr-count">{selected}</span>
                                            <button
                                                className="char-btn ct-btn ct-btn-sm"
                                                onClick={() => onChange(level, 1)}
                                                disabled={!canAdd}
                                            >+</button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </>
        </div>
    );
}

function ArcaneRecoverySection({ arcaneRecovery, available, requested, maxSlots, onRequest }) {
    if (!arcaneRecovery || (!available && !requested)) return null;
    return (
        <div className="short-rest-section">
            <h4>Arcane Recovery</h4>
            <p>Regain expended Wizard spell slots up to level {maxSlots}. No slots level 6+.</p>
            <div className="short-rest-dice-row">
                {requested ? (
                    <span className="short-rest-applied"><i className="fa-solid fa-check"></i> Arcane Recovery applied</span>
                  ) : (
                    <button className="char-btn ct-btn ct-btn-primary" onClick={onRequest} disabled={!available}>
                        <i className="fas fa-book-open"></i> Recover Spell Slots
                    </button>
                  )}
            </div>
        </div>
    );
}

function MemorizeSpellSection({ hasMemorizeSpell, available, usedSinceRest, mode, from, to, fromOptions, toOptions, onEnterMode, onChangeFrom, onChangeTo, onSwap, onCancel }) {
    if (!hasMemorizeSpell || (!available && !mode && !usedSinceRest)) return null;
    return (
        <div className="short-rest-section">
            <h4>Memorize Spell</h4>
            <p>Replace one prepared level 1+ spell with another from your spellbook.</p>
            <div className="short-rest-dice-row">
                {!mode ? (
                    usedSinceRest ? (
                        <span className="short-rest-applied"><i className="fas fa-book"></i> Already used this rest</span>
                      ) : (
                        <button className="char-btn ct-btn" onClick={onEnterMode}>
                            <i className="fas fa-book-journal-whills"></i> Swap Prepared Spell
                        </button>
                      )
                  ) : (
                     <div>
                         <div className="short-rest-memorize-field">
                             <label>Remove prepared spell: </label>
                             <select className="char-btn ct-btn" value={from || ''} onChange={e => onChangeFrom(e.target.value)}>
                                 <option value="">-- Select spell to remove --</option>
                                 {fromOptions.map(s => (
                                     <option key={s.name} value={s.name}>{s.name} (level {s.level})</option>
                                 ))}
                             </select>
                         </div>
                         <div className="short-rest-memorize-field">
                             <label>Add from spellbook: </label>
                            <select className="char-btn ct-btn" value={to || ''} onChange={e => onChangeTo(e.target.value)}>
                                <option value="">-- Select spell to add --</option>
                                {toOptions.map(s => (
                                    <option key={s.name} value={s.name}>{s.name} (level {s.level})</option>
                                ))}
                            </select>
                        </div>
                        <div className="short-rest-dice-row">
                            <button className="char-btn ct-btn ct-btn-primary" onClick={onSwap} disabled={!from || !to}>
                                <i className="fas fa-check"></i> Swap Spell
                            </button>
                            <button className="char-btn ct-btn" onClick={onCancel}>
                                Cancel
                            </button>
                        </div>
                    </div>
                  )}
            </div>
        </div>
    );
}

function ResourceLabelsSection({ labels }) {
    if (labels.length === 0) return null;
    return (
        <div className="short-rest-section">
            <h4>Resources Restored</h4>
            <ul>
                {labels.map(label => (
                    <li key={label}>{label}</li>
                  ))}
            </ul>
        </div>
    );
}

function ShortRestModal({ playerStats, campaignName, onClose, onComplete }) {
    const [remainingHitDice, setRemainingHitDice] = React.useState(() => {
        const stored = getRuntimeValue(playerStats.name, 'shortRestHitDice');
        return stored != null ? stored : playerStats.level;
       });
    const [recoveredHp, setRecoveredHp] = React.useState(0);
    const [rollLog, setRollLog] = React.useState([]);
    const [songOfRestApplied, setSongOfRestApplied] = React.useState(false);
    // Press-time latch for handleApplySongOfRest (fixpass#561 — confirmStartedRef
    // idiom, templates HypnoticPatternShakeModal/SleepShakeModal): one opened
    // modal = at most one Song of Rest. Claimed SYNCHRONOUSLY before the first
    // await (the getCombatContext fetch), so a same-tick raw double-dispatch or
    // a re-press inside the fetch window stands down; the songOfRestApplied
    // state flag alone is set AFTER the await and is re-entered by the second
    // press (stale closure) — two dice rolled, applyHealingToTarget twice,
    // recoveredHp double-accumulated, two roll-log rows. HELD, never released:
    // the lenient getCombatContext cannot reject (damageUtils.js catch → null),
    // and the applied flag unmounts the section on settle. The state flag
    // remains the RENDER gate (SongOfRestSection `applied`).
    const songOfRestAppliedRef = React.useRef(false);
    const [restorationRequested, setRestorationRequested] = React.useState(false);
    const [celestialResilienceModal, setCelestialResilienceModal] = React.useState(null);
    // In-flight double-click latch (fixpass#33 LongRestButton restInFlightRef idiom,
    // family of run2#1976 long-rest double-refund): one click = at most one short
    // rest. Held from the Complete click until the flow SETTLES — the non-celestial
    // path's tail, or the Celestial Resilience picker's confirm/skip when the grant
    // defers the completion. The settle itself releases the latch (never a timer),
    // so both a settled rest and a rejected rest re-arm the flow. Stranding census:
    // the picker's only mounted-close paths are confirm and skip (its window-lane
    // Escape stands down behind this modal's document-lane preventDefault;
    // Escape/Cancel close the whole modal and the parent unmounts it), so the two
    // settle handlers plus the async tails cover every close.
    const restInFlightRef = React.useRef(false);

    const replenishingMeals = useRuntimeValue(playerStats.name, 'replenishingMeals', campaignName);
    const hasMeal = Number(replenishingMeals ?? 0) > 0;
    const [mealConsumed, setMealConsumed] = React.useState(false);

    // CLA-226: once-per-rest latch — stamped on swap, nulled by the SHORT_REST/
    // LONG_REST reset lists (restRules-shortRest.js / restRules-constants.js) so
    // the feature re-arms when the rest actually finishes.
    const memorizeSpellUsedSinceRest = useRuntimeValue(playerStats.name, 'memorizeSpellUsedSinceRest', campaignName);


    const { sorcRestoration, restorationAvailable, arcaneRecovery, arcaneRecoveryAvailable, arcaneRecoveryMaxSlots, naturalRecovery, naturalRecoveryAvailable, naturalRecoveryMaxLevels, hasMemorizeSpell, hasFontOfInspiration, bardicInspirationMax, fontOfInspirationAvailable, hasBolsteringTreats, maxHitDice, hitDie, conBonus, durableHitDieFloor, songOfRestDie, restoreAmount } = computeRestFlags(playerStats);

    const [arcaneRecoveryRequested, setArcaneRecoveryRequested] = React.useState(false);

    const [naturalRecoverySelections, setNaturalRecoverySelections] = React.useState({});

    const naturalRecoverySlotLevels = React.useMemo(() => {
        if (!naturalRecovery) return [];
        const levels = [];
        for (let lvl = 1; lvl <= 9; lvl++) {
            const slotKey = `spell_slots_level_${lvl}`;
            const max = playerStats.spellAbilities?.[slotKey] || 0;
            if (max > 0) {
                const current = Number(getRuntimeValue(playerStats.name, slotKey) ?? max);
                levels.push({ level: lvl, max, current, available: max - current });
            }
        }
        return levels;
    }, [naturalRecovery, playerStats.spellAbilities, playerStats.name]);

    const naturalRecoveryBudgetUsed = Object.entries(naturalRecoverySelections).reduce(
        (sum, [lvl, count]) => sum + (Number(lvl) * count), 0
    );
    const naturalRecoveryBudgetRemaining = naturalRecoveryMaxLevels - naturalRecoveryBudgetUsed;

    const handleNaturalRecoveryChange = (level, delta) => {
        setNaturalRecoverySelections(prev => {
            const current = prev[level] || 0;
            const newVal = Math.max(0, current + delta);
            const newSelections = newVal === 0
                ? Object.fromEntries(Object.entries(prev).filter(([k]) => k !== String(level)))
                : { ...prev, [level]: newVal };
            return newSelections;
        });
    };

    // CLA-226: automationRouter routes memorize_spell into specialActions (automationRouter.js:589),
    // matching the signature_spells gate pattern in restRules-shortRest.js — gate must read that bucket.
    const [memorizeSpellMode, setMemorizeSpellMode] = React.useState(false);
    const [memorizeSpellFrom, setMemorizeSpellFrom] = React.useState(null);
    const [memorizeSpellTo, setMemorizeSpellTo] = React.useState(null);
    const [allSpellbookSpells, setAllSpellbookSpells] = React.useState([]);

    React.useEffect(() => {
        if (hasMemorizeSpell) {
            loadSpellData(playerStats).then(spells => {
                // Spellbook offers Wizard-list spells only (mirrors spellValidation.js class filter).
                setAllSpellbookSpells((spells || []).filter(s => (s.classes || []).includes('Wizard')));
            }).catch(() => setAllSpellbookSpells([]));
        }
    }, [hasMemorizeSpell, playerStats]);

    const preparedSpells = React.useMemo(() => {
        const stored = getRuntimeValue(playerStats.name, 'preparedSpells', campaignName);
        if (Array.isArray(stored)) {
            return stored;
        }
        const spells = playerStats.spellAbilities?.spells || [];
        return spells.filter(s => s.prepared === 'Prepared').map(s => s.name);
    }, [playerStats.spellAbilities?.spells, playerStats.name, campaignName]);

    const memorizeSpellAvailable = hasMemorizeSpell && !memorizeSpellMode && !memorizeSpellUsedSinceRest && preparedSpells.length > 0;

    const memorizeSpellFromOptions = React.useMemo(() => {
        return allSpellbookSpells.filter(s => preparedSpells.includes(s.name) && s.level >= 1);
    }, [allSpellbookSpells, preparedSpells]);

    const memorizeSpellToOptions = React.useMemo(() => {
        // CLA-226: "from the book" = spells this Wizard KNOWS — the canonical
        // known list is PlayerStats.spellAbilities.spells (built from the disk
        // character spells[]) — not the entire Wizard class list. Cantrips stay
        // excluded (level >= 1); already-prepared spells cannot be re-added.
        const preparedSet = new Set(preparedSpells);
        const knownSet = new Set((playerStats.spellAbilities?.spells ?? []).map(s => s.name));
        return allSpellbookSpells.filter(s => s.level >= 1 && !preparedSet.has(s.name) && knownSet.has(s.name));
    }, [allSpellbookSpells, preparedSpells, playerStats.spellAbilities]);

    const handleMemorizeSwap = () => {
        if (!memorizeSpellFrom || !memorizeSpellTo) return;
        // CLA-226: once per short rest — second attempt in the same rest refuses
        // with zero runtime change (latch nulled by the rest reset lists to re-arm).
        if (getRuntimeValue(playerStats.name, 'memorizeSpellUsedSinceRest')) {
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'memorize_spell_refused',
                characterName: playerStats.name,
                description: `${playerStats.name} cannot swap another prepared spell — Memorize Spell has already been used since the last rest.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[ShortRestModal] Error logging Memorize Spell refusal:', e); });
            setMemorizeSpellMode(false);
            setMemorizeSpellFrom(null);
            setMemorizeSpellTo(null);
            return;
        }
        const newPrepared = preparedSpells.filter(n => n !== memorizeSpellFrom);
        newPrepared.push(memorizeSpellTo);
        // CLA-226: prepared list + latch ride ONE merged batch write (§39).
        setRuntimeBatch(playerStats.name, { preparedSpells: newPrepared, memorizeSpellUsedSinceRest: true }, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Memorize Spell',
            description: `${playerStats.name} swapped prepared spell ${memorizeSpellFrom} for ${memorizeSpellTo} (short rest).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[ShortRestModal] Error logging Memorize Spell swap:', e); });
        setMemorizeSpellMode(false);
        setMemorizeSpellFrom(null);
        setMemorizeSpellTo(null);
    };

    const [bolsteringTreatsCrafted, setBolsteringTreatsCrafted] = React.useState(false);
    const resourceLabels = React.useMemo(() => getShortRestResourceLabels(playerStats), [playerStats]);

    const handleRollOne = () => {
        if (remainingHitDice <= 0) return;
        const { total, rolls } = rollDice(1, hitDie);
        let hp = computeHitDieRecovery(total, conBonus);
        if (durableHitDieFloor != null) hp = Math.max(hp, durableHitDieFloor);
        if (hasMeal && !mealConsumed) {
            const { total: mealTotal } = rollDice(1, 8);
            const mealBonus = Math.max(1, mealTotal);
            hp += mealBonus;
            // run2#297: rolls stage locally (recoveredHp is committed only by
            // handleComplete); the meal spend rides the same chokepoint. The old
            // decrement here double-spent the pool when handleComplete re-read
            // and subtracted again, and was clobbered anyway by applyShortRest's
            // Chef refill (restRules-shortRest.js resetReplenishingMeals).
            setMealConsumed(true);
        }
        setRemainingHitDice(prev => prev - 1);
        setRecoveredHp(prev => prev + hp);
        setRollLog(prev => [...prev, { roll: rolls[0], hp }]);
     };

    const handleRollAll = () => {
        if (remainingHitDice <= 0) return;
        let totalHp = 0;
        let newRolls = [];
        let mealApplied = false;
        for (let i = 0; i < remainingHitDice; i++) {
            const { total, rolls } = rollDice(1, hitDie);
            let hp = computeHitDieRecovery(total, conBonus);
            if (durableHitDieFloor != null) hp = Math.max(hp, durableHitDieFloor);
            if (hasMeal && !mealConsumed && !mealApplied) {
                const { total: mealTotal } = rollDice(1, 8);
                const mealBonus = Math.max(1, mealTotal);
                hp += mealBonus;
                mealApplied = true;
                setMealConsumed(true);
            }
            totalHp += hp;
            newRolls.push({ roll: rolls[0], hp });
         }
        setRemainingHitDice(0);
        setRecoveredHp(prev => prev + totalHp);
        setRollLog(prev => [...prev, ...newRolls]);
     };

    const handleApplySongOfRest = async () => {
        if (!songOfRestDie || songOfRestAppliedRef.current) return;
        songOfRestAppliedRef.current = true;
        const { total } = rollDice(1, songOfRestDie);
        const bonus = Math.max(1, total + conBonus);
        const combatSummary = await getCombatContext(campaignName);
        if (combatSummary) {
            const result = applyHealingToTarget(combatSummary, playerStats.name, bonus, campaignName);
            if (result) {
                setRecoveredHp(prev => prev + result.actualHeal);
                setRollLog(prev => [...prev, { roll: total, hp: result.actualHeal, isSongOfRest: true }]);
            }
        } else {
            setRecoveredHp(prev => prev + bonus);
            setRollLog(prev => [...prev, { roll: total, hp: bonus, isSongOfRest: true }]);
        }
        setSongOfRestApplied(true);
       };

    const handleApplySorcerousRestoration = () => {
        if (!sorcRestoration || !restorationAvailable || restorationRequested) return;
        setRestorationRequested(true);
       };

    const handleCraftBolsteringTreats = () => {
        if (!hasBolsteringTreats || bolsteringTreatsCrafted) return;
        const treatCount = playerStats.proficiency || 0;
        setRuntimeValue(playerStats.name, 'chefBolsteringTreats', treatCount, campaignName);
        setBolsteringTreatsCrafted(true);
       };

    const handleCelestialResilienceConfirm = async (selectedAllies) => {
        if (!celestialResilienceModal) return;
        // Real re-entry guard (fixpass#520 M4 — the partial latch made whole):
        // this confirm IS the picker settle that releases the rest latch, so a
        // same-tick re-entry (sync-shaped lane: the second call runs before
        // React flushes the picker unmount — a raw double-dispatch, the #511
        // mutant shape) arrives AFTER the first call released the latch. The
        // released latch is the stale-entry signal: stand down. A legitimate
        // first confirm always runs while the rest is in flight — handleComplete
        // arms the latch before the picker opens and holds it across the dwell
        // ("the picker owns the settle", the stranding census at :634).
        if (!restInFlightRef.current) return;
        const { allyTempHp, creatureTargets } = celestialResilienceModal;
        for (const allyName of selectedAllies) {
            const ally = creatureTargets.find(a => a.name === allyName);
            if (!ally) continue;
            setTempHp(ally.name, allyTempHp, campaignName);
            // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
            // digest #7): PER-TARGET grant rows — the temp_hp class stamps ONE
            // recipient per row (the summary-row shape can't carry the family's
            // stamps).
            addEntry(campaignName, {
                type: 'temp_hp',
                targetName: ally.name,
                amount: allyTempHp,
                sourceName: 'Celestial Resilience',
                description: `${playerStats.name} grants ${allyTempHp} temporary hit points to ${ally.name}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[celestialResilience] Error logging:', e); });
        }
        setCelestialResilienceModal(null);
        onComplete && onComplete();
        restInFlightRef.current = false; // the modal settle releases the latch
    };

    const handleCelestialResilienceSkip = () => {
        // Skip-lane re-entry guard (fixpass#526 — the skip twin of the #520
        // M4(b) guard on the confirm handler above): this skip IS the picker
        // settle that releases the rest latch, so a same-tick stale re-entry
        // (raw double-dispatch, the #511 mutant shape) arrives AFTER the first
        // call released the latch. The released latch is the stale-entry
        // signal: stand down (the double-skip mutant duplicated this
        // "skipped" audit row). A legitimate first skip always runs while the
        // rest is in flight — handleComplete arms the latch before the picker
        // opens and holds it across the dwell ("the picker owns the settle").
        if (!restInFlightRef.current) return;
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Celestial Resilience',
            description: `${playerStats.name} skipped ally selection for Celestial Resilience (short rest).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[celestialResilience] Error logging:', e); });
        setCelestialResilienceModal(null);
        onComplete && onComplete();
        restInFlightRef.current = false; // the modal settle releases the latch
    };

    const handleComplete = async () => {
        if (restInFlightRef.current) return; // in-flight double-click guard
        restInFlightRef.current = true;
        try {
            const storedHp = getRuntimeValue(playerStats.name, 'currentHitPoints');
            // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
            // corrupt currentHitPoints bucket coerces to NaN through the ?? selector
            // below (which only catches null/undefined — the playerStats.hitPoints
            // default leg is character data, finite); the post-rest commit computes
            // Math.min(max, NaN + recoveredHp), which RETURNS NaN and writes it back to
            // the bucket. The predicate's two-operand shape keeps the absent face on the
            // legitimate class-data fallback. Refuse loudly naming the defect; the HP
            // commit is SKIPPED (zero writes) while the rest of the short rest (resources,
            // hit dice, recoveries, rest log) completes — the corrupt bucket is GM
            // territory (no silent repair). No W13=A refusal row. Finite faces (numeric
            // strings included) are untouched — this checks finiteness, not typeof.
            const hpBucketCorrupt = isCorruptStoredHp(storedHp);
            if (hpBucketCorrupt) {
                console.error('[ShortRestModal] Refusing short-rest HP commit — stored currentHitPoints bucket is not a finite number:', playerStats.name, storedHp);
            }
            const hpBeforeRest = Number(storedHp ?? playerStats.hitPoints);

            // Apply base short rest logic (resource clearing, feature clearing, expiration)
            const restResult = await applyShortRest(playerStats, campaignName, { skipAutoRecovery: true });

            // run2#297 SINGLE owner of the Replenishing Meal spend. Disk law (feats.json Chef
            // > Replenishing Meal): consumed "At the end of the Short Rest ... spends one or
            // more Hit Dice" — end-of-rest is the commit point, where HP and hit dice land
            // below. Rolls no longer decrement (they stage locally and Cancel discards them).
            // Fresh-read AFTER applyShortRest (a Chef's pool refills to 4+prof inside it) and
            // subtract exactly 1, floored at 0 (mirrors CharSpecialActions' distribute clamp —
            // a distributed-meal recipient with no refill must not go negative).
            if (mealConsumed) {
                applyReplenishingMealSpend(playerStats, campaignName);
            }

            // Layer on UI-driven updates: hit dice healing
            let currentHp = hpBeforeRest + recoveredHp;
            if (!hpBucketCorrupt) {
                setRuntimeValue(playerStats.name, 'currentHitPoints', Math.min(playerStats.hitPoints, currentHp), campaignName);
            }
            setRuntimeValue(playerStats.name, 'shortRestHitDice', remainingHitDice, campaignName);

            const { arcaneRecoveryResult, naturalRecoveryApplied } = applyRequestedRestorations({
                playerStats, campaignName, restoreAmount,
                sorcRestoration, restorationAvailable, restorationRequested,
                arcaneRecovery, arcaneRecoveryAvailable, arcaneRecoveryRequested,
                naturalRecovery, naturalRecoveryAvailable, naturalRecoverySelections,
            });

            // CLA-011: refusal must be visible — feature is once per long rest (uses_max:1).
            if (arcaneRecovery && !arcaneRecoveryAvailable) {
                addEntry(campaignName, {
                    type: 'automation',
                    automationType: 'arcane_recovery_refused',
                    characterName: playerStats.name,
                    description: `${playerStats.name} cannot use Arcane Recovery — already used since the last long rest.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error('[ShortRestModal] Error logging Arcane Recovery refusal:', e); });
            }

            const arcaneRecoveryDetail = arcaneRecoveryResult && arcaneRecoveryResult.slotsRecovered > 0
                ? `recovered ${arcaneRecoveryResult.detail.join(', ')} (${arcaneRecoveryResult.slotsRecovered}/${arcaneRecoveryMaxSlots} levels)`
                : null;

            const { restoredResources, naturalRecoveryDetail } = collectRestoredResources(playerStats, campaignName, {
                arcaneRecoveryRequested, restorationRequested, naturalRecovery, naturalRecoveryAvailable, naturalRecoverySelections,
                naturalRecoveryApplied,
                fontOfInspirationRestored: !!restResult?.fontOfInspirationRestored,
            });
            const logEntries = buildShortRestLogEntries({
                playerStats, hitDie, rollLog, hpBeforeRest,
                displayHp: Math.min(playerStats.hitPoints, currentHp),
                naturalRecoveryDetail, arcaneRecoveryDetail, mealConsumed, restoredResources,
            });
            addEntry(campaignName, { type: 'short_rest', message: logEntries.join(' | ') }).catch(err => {
                console.error('[ShortRestModal] Failed to log short rest:', err);
            });

            // Check if Celestial Resilience needs ally selection. The commit above MUST
            // land first (celestial commit-drop fix): applyShortRest has already run and
            // every value it consumed (hpBeforeRest, staged rolls, restoration flags) is
            // pre-branch state, so committing before opening the picker keeps a Celestial
            // Patron's staged recovery from being silently dropped. Only onComplete is
            // deferred — the picker's confirm/skip handlers grant the ally temp HP and
            // fire onComplete themselves, so completion stays gated on the picker outcome
            // with byte-identical settle behavior.
            if (restResult?.celestialResilienceAllies) {
                setCelestialResilienceModal({
                    ...restResult.celestialResilienceAllies,
                    playerStats,
                    campaignName
                });
                return; // the picker owns the settle now: confirm/skip releases the latch
            }

            onComplete && onComplete();
            restInFlightRef.current = false;
        } catch (e) {
            // A rejected rest releases the latch (a failure never bricks the flow)
            // and propagates exactly as the pre-latch handler did.
            restInFlightRef.current = false;
            throw e;
        }
    };

    React.useEffect(() => {
        const handleKey = (e) => {
            if (e.key === 'Escape') {
                // preventDefault marks this Escape handled so a stacked
                // CreatureSelectionModal (Celestial Resilience chooser) WINDOW
                // lane stands down: Escape closes the whole rest modal.
                e.preventDefault();
                onClose();
            }
        };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onClose]);

    return (
        <div className="short-rest-overlay no-print">
            {/* Dialog semantics per the shared DeleteConfirmModal-class tier
                (backlog 2026-11-10 HD): role="dialog" + aria-modal + heading-
                labelled-by on the EXISTING shell — the minimal-change path, no
                chrome migration. Escape-to-close already rides the effect above. */}
            <div
                className="short-rest-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="short-rest-modal-title"
            >
                <h3 id="short-rest-modal-title"><i className="fa-solid fa-bed"></i> Short Rest</h3>

                <div className="short-rest-section">
                    <h4>Hit Dice</h4>
                    <p>d{hitDie} &mdash; {remainingHitDice} of {maxHitDice} remaining</p>
                    <div className="short-rest-dice-row">
                        <button className="char-btn ct-btn" onClick={handleRollOne} disabled={remainingHitDice <= 0}>
                            <i className="fa-solid fa-dice"></i> Roll One
                        </button>
                        <button className="char-btn ct-btn" onClick={handleRollAll} disabled={remainingHitDice <= 0}>
                            <i className="fa-solid fa-dice-d6"></i> Roll All ({remainingHitDice})
                        </button>
                    </div>
                     <ShortRestRollLog rollLog={rollLog} recoveredHp={recoveredHp} />
                 </div>

                 <SongOfRestSection songOfRestDie={songOfRestDie} applied={songOfRestApplied} onApply={handleApplySongOfRest} />

                   <SorcerousRestorationSection restoration={sorcRestoration} available={restorationAvailable} requested={restorationRequested} restoreAmount={restoreAmount} onRequest={handleApplySorcerousRestoration} />

                     <FontOfInspirationSection visible={hasFontOfInspiration && fontOfInspirationAvailable} bardicInspirationMax={bardicInspirationMax} />

                     <BolsteringTreatsSection visible={hasBolsteringTreats} crafted={bolsteringTreatsCrafted} proficiency={playerStats.proficiency} onCraft={handleCraftBolsteringTreats} />

                     <MealSections hasMeal={hasMeal} mealConsumed={mealConsumed} />

                     <ResourceLabelsSection labels={resourceLabels} />

                     <NaturalRecoverySection naturalRecovery={naturalRecovery} available={naturalRecoveryAvailable} maxLevels={naturalRecoveryMaxLevels} budgetRemaining={naturalRecoveryBudgetRemaining} slotLevels={naturalRecoverySlotLevels} selections={naturalRecoverySelections} onChange={handleNaturalRecoveryChange} />

                     <ArcaneRecoverySection arcaneRecovery={arcaneRecovery} available={arcaneRecoveryAvailable} requested={arcaneRecoveryRequested} maxSlots={arcaneRecoveryMaxSlots} onRequest={() => setArcaneRecoveryRequested(true)} />

                     <MemorizeSpellSection hasMemorizeSpell={hasMemorizeSpell} available={memorizeSpellAvailable} usedSinceRest={!!memorizeSpellUsedSinceRest} mode={memorizeSpellMode} from={memorizeSpellFrom} to={memorizeSpellTo} fromOptions={memorizeSpellFromOptions} toOptions={memorizeSpellToOptions} onEnterMode={() => setMemorizeSpellMode(true)} onChangeFrom={setMemorizeSpellFrom} onChangeTo={setMemorizeSpellTo} onSwap={handleMemorizeSwap} onCancel={() => {
                         setMemorizeSpellMode(false);
                         setMemorizeSpellFrom(null);
                         setMemorizeSpellTo(null);
                     }} />

                     {celestialResilienceModal && (
                        <CreatureSelectionModal
                            title="Celestial Resilience"
                            icon="fa-shield-heart"
                            targets={celestialResilienceModal.creatureTargets}
                            maxTargets={celestialResilienceModal.maxTargets}
                            description={`Choose up to ${celestialResilienceModal.maxTargets} allies to gain temporary hit points from your Celestial Resilience.`}
                            note={`You gain ${celestialResilienceModal.selfTempHp} temporary hit points. Each selected ally gains ${celestialResilienceModal.allyTempHp} temporary hit points.`}
                            confirmLabel="Grant Resilience"
                            confirmIcon="fa-shield-heart"
                            onConfirm={handleCelestialResilienceConfirm}
                            onSkip={handleCelestialResilienceSkip}
                        />
                    )}

                <div className="short-rest-actions">
                    <button className="char-btn ct-btn ct-btn-primary" onClick={handleComplete}>
                        <i className="fa-solid fa-check"></i> Complete Short Rest
                    </button>
                    <button className="char-btn ct-btn" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default ShortRestModal
