import { getCombatSummary } from '../../../encounters/combatData.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { canUseMartialArts } from '../../../rules/core/attackWeaponUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { rollD20, rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { DEBUG_FORCE_CRIT } from '../../../ui/utils.js';
import { applyHealingDirectly } from '../../common/healingRoll.js';
import { createSaveListener, buildSaveDc } from '../../common/savePrompt.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { getEffectDefinition } from '../../../combat/conditions/targetEffectDefinitions.js';

// CLA-144: resolve EVERY token in the heal formula to a number before
// rollExpression — the unresolved literal 'WIS modifier' made parseExpression
// fail (null) so every Hand of Healing flurry strike healed 0. Mirrors the
// verified token lane (rules/effects/turnStartEffects.js WIS modifier
// substitution, summonSpiritHandler.js). The formula itself already carries
// the WIS term, so nothing is appended a second time.
function resolveHealingStrikeFormula(handOfHealingAuto, playerStats) {
    const healFormula = handOfHealingAuto?.healExpression || 'martial_arts_die + WIS modifier';
    // No-fallback law (B5-13 / charter Class A — the automationExpressions
    // resolveMartialArtsDie template): the martial-arts-die fold is
    // VALIDATE-FIRST — the fabricated `|| 4` default silently rolled 1d4 for a
    // monk entry that lost its die (data defect — the 2024 disk ladder authors
    // the die on every monk level). The die only matters when the formula folds
    // the token; an authored-corrupt or absent die REFUSES the heal leg
    // (resolved: null + dieRefusal) — the caller's Q13-shape refusal fires
    // (loud console.error, zero writes, unconsumed use), never a fabricated
    // roll. Finiteness, not typeof.
    let martialArtsDie = null;
    if (/martial_arts_die/i.test(healFormula)) {
        const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
        const rawDie = classLevel?.martial_arts_die;
        const die = Number(rawDie);
        // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
        // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
        if (rawDie === undefined || !Number.isInteger(die) || die <= 0) {
            return { resolved: null, wisBonus: 0, dieRefusal: true, rawDie };
        }
        martialArtsDie = die;
    }
    const wisBonus = playerStats.abilities?.find(a => a.name === 'Wisdom')?.bonus || 0;
    let resolved = healFormula.replace(/martial_arts_die/gi, `1d${martialArtsDie}`);
    // fixpass#383 sign-aware WIS fold (parity with summonSpiritHandler.js:91's
    // '+?token' consumption; the twin normalizeSigns at :60-68 is the sibling
    // idiom but collapses only ADJACENT '+-' runs — parseExpression strips
    // whitespace BEFORE its ([+-]\d+)+ tail match (diceRoller.js:82-87), so
    // the SPACED default 'martial_arts_die + WIS modifier' folds to
    // '1d4 + -1' and STILL hits the "+-" collision: a negative-WIS monk's
    // Hand of Healing rolled null → heal 0. The negative fold consumes the
    // authored '+' with its spacing ('1d4 + -1' / '1d4+-1' → '1d4-1');
    // non-negative folds stay byte-identical to the in-place String()
    // substitution (the spaced-default untouched-face pin).
    if (wisBonus < 0) {
        resolved = resolved.replace(/\s*\+\s*WIS modifier/gi, () => `-${Math.abs(wisBonus)}`);
    }
    resolved = resolved.replace(/WIS modifier/gi, String(wisBonus));
    return { resolved, wisBonus };
}

// Owner Q13 (2026-12-19) healer-frame fix — canonical target-max resolution
// (bug-heal-ally-lane-healer-frame-clamp class; mirrors healingHandler.js
// resolveTargetMaxHp + massHealHandler.js resolveTargetMaxHp — same HP-truth
// order): a MONSTER's max rides the combatSummary row; a PC's max is the
// runtime 'hitPoints' bucket (a PC's cs row is a 1/1 placeholder —
// campaign-select re-seed), with the row's maxHp as fallback. Unresolvable
// returns undefined — the no-fabrication tail (massHealHandler fixpass#397):
// never the HEALER's frame.
function resolveHealTargetMaxHp(healingTarget, campaignName) {
    const row = getCombatSummary(campaignName)?.creatures?.find(c => c.name === healingTarget);
    const rowMax = row?.maxHp != null ? Number(row.maxHp) : NaN;
    if (row && row.type !== 'player' && Number.isFinite(rowMax)) return rowMax;
    const storedMax = getRuntimeValue(healingTarget, 'hitPoints', campaignName);
    if (storedMax != null && storedMax !== '' && Number.isFinite(Number(storedMax))) return Number(storedMax);
    if (Number.isFinite(rowMax)) return rowMax;
    return undefined;
}

async function applyHealingStrike({ featureName, playerName, playerStats, campaignName, healingTarget, handOfHealingAuto, flurryHealingHarmUses }) {
    // Owner Q13 (2026-12-19): the old `characters`-bucket lookup with a
    // `|| playerStats` tail fabricated the HEALER's frame as the heal ceiling
    // — a monster (or any off-bucket) target clamped against the monk's max
    // (over/under-clamped writes + lying hp_change rows). RAW (2024 PHB
    // p.104, Warrior of Mercy — Hand of Healing): "touch a creature and
    // restore a number of Hit Points" — the ceiling is the touched creature's
    // OWN maximum, never the healer's. Unresolvable target max REFUSES the
    // heal leg loudly BEFORE any roll — zero writes, unconsumed use
    // (massHeal fixpass#397 no-fabrication law; constitution no-fallback rule).
    const healTargetMax = resolveHealTargetMaxHp(healingTarget, campaignName);
    if (healTargetMax == null) {
        console.error(`[bonusAttacksHandler:heal] refusing Hand of Healing strike on ${healingTarget} — unresolvable target maxHp (no combatSummary row max, no runtime 'hitPoints' bucket). No heal, no writes, flurryHealingHarmUses not consumed.`);
        return { flurryHealingHarmUses, damageResult: null };
    }

    const { resolved: resolvedHealFormula, wisBonus, dieRefusal, rawDie } = resolveHealingStrikeFormula(handOfHealingAuto, playerStats);
    // No-fallback law (B5-13 / charter Class A): a missing/corrupt martial-arts
    // die REFUSES the heal leg here — the Q13-shape refusal above (loud
    // console.error, zero writes, flurryHealingHarmUses not consumed), never a
    // fabricated 1d4 roll laundered through `healResult?.total || 0`.
    if (dieRefusal) {
        console.error(`[bonusAttacksHandler:heal] refusing Hand of Healing strike on ${healingTarget} — martial arts die is missing or corrupt (raw: ${rawDie}). No heal, no writes, flurryHealingHarmUses not consumed.`);
        return { flurryHealingHarmUses, damageResult: null };
    }
    const healResult = rollExpression(resolvedHealFormula);
    const healAmount = healResult?.total || 0;
    if (!healResult) {
        console.error('[bonusAttacksHandler:heal] rollExpression returned null for fully numeric formula — no heal applied:', { resolvedHealFormula, playerName, healingTarget });
    }

    const { newHp, actualHeal } = applyHealingDirectly(playerStats, healingTarget, healAmount, campaignName, healTargetMax);

    addEntry(campaignName, {
        type: 'hp_change',
        targetName: healingTarget,
        delta: actualHeal,
        currentHp: newHp,
        // The target's OWN ceiling — the resolved max just applied, never the
        // healer's frame (Owner Q13).
        maxHp: healTargetMax,
        // Sign-stamp law (healingRoll.js:88, 2026-11-14 MM): a HoH rider whose
        // heal clamps to 0 at the target's cap must not stamp isHealing:true.
        isHealing: actualHeal > 0,
        isUnconscious: false,
        sourceName: playerName,
        note: `${featureName} — Hand of Healing`,
    }).catch((e) => { console.error("[bonusAttacksHandler:heal-error]", e); });

    addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'damage',
        name: 'Hand of Healing',
        formula: resolvedHealFormula,
        rolls: healResult?.rolls || [],
        total: healAmount,
        modifier: wisBonus,
        targetName: healingTarget,
        finalDamage: -actualHeal,
        isCrit: false,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[bonusAttacksHandler:heal-log-error]", e); });

    const updatedUses = Math.max(0, flurryHealingHarmUses - 1);
    await setRuntimeValue(playerStats.name, 'flurryHealingHarmUses', updatedUses, campaignName);

    return {
        flurryHealingHarmUses: updatedUses,
        damageResult: {
            rollResult: healResult,
            rawDamage: healAmount,
            finalDamage: 0,
            isCrit: false,
            isHealing: true,
        },
    };
}

// fixpass⚠#310 (PP75): the null-face derivations live outside
// buildAttackResultLines (complexity budget) — a null verdict (AC unknown)
// renders the repo's null faces ('N/A' + '—'), never a MISS claim against a
// fabricated AC. hitStyle keeps its existing ternary (color is cosmetic).
function flurryHitText(r) {
    if (r.isCrit) return 'CRIT!';
    if (r.hit == null) return 'N/A';
    return r.hit ? 'Hit' : 'Miss';
}

function acLabel(ac) {
    return ac != null ? ac : '—';
}

function buildAttackResultLines(attackResults) {
    let description = '';
    for (const r of attackResults) {
        const hitText = flurryHitText(r);
        const hitStyle = r.isCrit ? ' style="color: var(--color-crit, #ff4444)"' : r.hit ? ' style="color: var(--color-hit, #44bb44)"' : ' style="color: var(--color-miss, #bb4444)"';
        description += `<div class="attack-result-line"><span${hitStyle}><b>${hitText}</b></span> — ${r.targetName} (AC ${acLabel(r.ac)})<br/>`;
        description += `d20: ${r.d20Roll} + ${r.totalAttack - r.d20Roll} = ${r.totalAttack} | `;
        if (r.hit && r.damageResult) {
            const dr = r.damageResult;
            const diceStr = dr.rollResult?.rolls?.join(' + ') || '0';
            const mod = dr.rollResult?.modifier || 0;
            const part = mod !== 0 ? ` [${diceStr} + ${mod} = ${dr.rawDamage}]` : ` [${diceStr} = ${dr.rawDamage}]`;
            description += `Damage: ${part}${dr.isCrit ? ' (doubled dice)' : ''} → ${dr.finalDamage} ${r._damageType} damage`;
        } else {
            description += 'No damage';
        }
        description += `</div>`;
    }
    return description;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    // F29 (fixpass#973 — charter Class A): the `|| 3` tail FABRICATED three
    // strikes — the 2024 lv10 Heightened Flurry count — for any row omitting
    // attacks, misreporting the 2-attack rows. Producer census (public/data/**,
    // both rulesets): every bonus_attacks row authors a positive integer
    // (2024 Flurry of Blows: 2; 2024 Heightened Flurry: 3; 2014 Flurry of
    // Blows: 2; 2014 Patient Defense row: 2), so absence is reachable only by
    // a defect row. Unlike #972's builder envelope (`?? null` — ZERO consumers
    // of that field), this count is CONSUMED at runtime: the modal payload
    // feeds FlurryOfBlowsTargetPopup's attack budget, and applyFlurryOfBlows
    // interpolates it into the ability_use log + popup hit totals —
    // null/undefined would degrade every downstream face. The honest shape is
    // therefore the validate-first guard below: loud console.error + refusal
    // popup (this file's handle() refusal idiom), ZERO writes, never fired on
    // valid data.
    const numAttacks = auto.attacks;
    if (!Number.isInteger(numAttacks) || numAttacks <= 0) {
        console.error(`[bonusAttacksHandler] refusing ${action.name} — the automation authors no valid attack count (raw: ${JSON.stringify(auto.attacks ?? null)}). Every book producer authors a positive integer (Flurry of Blows: 2; Heightened Flurry lv10: 3). No modal, no strikes, no writes.`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No attack count found. Cannot use ${action.name}.`,
                automation: auto,
            },
        };
    }

    const cs = getCombatSummary(campaignName);
    if (!cs) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot use ${action.name}.`,
                automation: auto,
            },
        };
    }

    const creatureTargets = cs.creatures
        .filter(c => c.name !== playerName)
        .map(c => c.name);

    if (creatureTargets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No valid targets found. Cannot use ${action.name}.`,
                automation: auto,
            },
        };
    }

    const currentTarget = getTargetFromAttacker(cs, playerName);
    const currentTargetName = currentTarget?.name || null;

    const { attackBonus, damageFormula, damageType } = resolveFlurryWeaponStats(playerStats, auto);

    return {
        type: 'modal',
        modalName: 'flurryOfBlows',
        payload: {
            action,
            playerStats,
            campaignName,
            mapName: _mapName,
            attackBonus,
            damageFormula,
            damageType,
            creatureTargets,
            numAttacks,
            currentTargetName,
        },
    };
}

function buildFlurryTargetSnapshots(cs, playerName) {
    const targetSnapshots = {};
    for (const creature of cs.creatures) {
        if (creature.name !== playerName) {
            targetSnapshots[creature.name] = {
                // fixpass⚠#310 (PP39/PP48): a missing ac stays null — never a
                // fabricated 10 (player rows carry no ac on the combat summary;
                // the character record is the player-AC source) — and a legal
                // ac: 0 stays 0. rollFlurryAttackRoll's verdict tri-states on it.
                ac: creature.ac ?? null,
                currentHp: creature.currentHp,
                maxHp: creature.maxHp,
            };
        }
    }
    return targetSnapshots;
}

async function applyFlurryAttackDamage({ cs, targetName, damageFormula, damageType, isCrit, campaignName, playerName }) {
    const rollFn = isCrit ? rollExpressionDoubled : rollExpression;
    const rollResult = rollFn(damageFormula);
    const rawDamage = rollResult?.total || 0;

    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    // CLA-144: applyDamageToTarget is ASYNC — calling it un-awaited made
    // applyResult a Promise, so finalDamage read 0 on every flurry strike and
    // silently gated every finalDamage>0 consumer (Hand of Harm saves never armed).
    const applyResult = await applyDamageToTarget(cs, targetName, rawDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });

    if (!applyResult) {
        console.error('[bonusAttacksHandler] applyFlurryAttackDamage: applyDamageToTarget returned null — damage not applied:', { targetName, rawDamage, playerName });
    }

    const finalDamage = applyResult?.finalDamage || 0;
    const damageResult = {
        rollResult,
        rawDamage,
        finalDamage,
        isCrit,
    };

    if (finalDamage > 0) {
        endInvisibilityOnHostileAction(playerName, campaignName);
    }

    return { damageResult, finalDamage };
}

function resolveHandOfHarmExpression(handOfHarmAuto, playerStats) {
    const scaling = handOfHarmAuto.scaling || {};
    const levels = Object.keys(scaling).map(Number).sort((a, b) => a - b);
    let damageExpression = handOfHarmAuto.damageExpression || '1d6';
    for (const level of levels) {
        if (playerStats.level >= level) {
            damageExpression = scaling[level];
        }
    }
    return damageExpression;
}

function logHandOfHarmRefusal(campaignName, playerName, description) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'hand_of_harm_refused',
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[bonusAttacksHandler:harm-refused]', e); });
}

function registerHandOfHarmSave({ isHandOfHarmStrike, handOfHarmAuto, finalDamage, rawDamage, cs, targetName, playerName, playerStats, featureName, campaignName, targetSnapshots, handOfHarmSavePromises, totalDamageRef }) {
    if (!isHandOfHarmStrike) return;

    if (!handOfHarmAuto) {
        logHandOfHarmRefusal(campaignName, playerName, `${playerName}'s Flurry strike hit ${targetName} but Hand of Harm automation could not be resolved — no CON save prompted.`);
        return;
    }

    // RAW: Hand of Harm triggers when the strike "deals damage" — a strike
    // zeroed by immunity/death-clamp legitimately prompts no save. Zero-silent:
    // refusals log (CLA-107 no-fallback rule).
    if (finalDamage <= 0) {
        logHandOfHarmRefusal(campaignName, playerName, `Hand of Harm not triggered — the strike on ${targetName} dealt 0 damage (rolled ${rawDamage}, immunity or death-clamp), so no Constitution save is prompted.`);
        return;
    }

    const saveDc = buildSaveDc(handOfHarmAuto, playerStats);
    const damageExpression = resolveHandOfHarmExpression(handOfHarmAuto, playerStats);
    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerName,
        saveType: handOfHarmAuto.saveType || 'CON',
        saveDc,
        sourceName: featureName,
        damageFormula: damageExpression,
        damageType: handOfHarmAuto.damageType || 'Necrotic',
    });

    const handleSaveResult = async (saveEvent) => {
        const saveDetail = saveEvent?.detail || {};
        if (saveDetail.promptId !== promptId) return;

        if (!saveDetail.success) {
            await applyHandOfHarmDamage({ cs, targetName, damageExpression, handOfHarmAuto, playerName, campaignName, featureName, totalDamageRef, targetSnapshots });
        }

        window.removeEventListener('save-result', handleSaveResult);
    };

    window.addEventListener('save-result', handleSaveResult);
    handOfHarmSavePromises.push(promise);
}

async function applyHandOfHarmDamage({ cs, targetName, damageExpression, handOfHarmAuto, playerName, campaignName, featureName, totalDamageRef, targetSnapshots }) {
    const damageResult2 = rollExpression(damageExpression);
    const necroticDamage = damageResult2?.total || 0;

    if (necroticDamage <= 0) return;

    const harmDamageType = handOfHarmAuto.damageType || 'Necrotic';
    const harmCharacters = getRuntimeValue('characters', 'characters', campaignName) || [];
    const harmApplyResult = await applyDamageToTarget(cs, targetName, necroticDamage, [harmDamageType], { campaignName, characters: harmCharacters, ignoreResistance: false, attackerName: playerName });

    if (!harmApplyResult) {
        console.error('[bonusAttacksHandler:harm] applyDamageToTarget returned null — Hand of Harm necrotic damage not applied:', { targetName, necroticDamage, playerName });
        return;
    }

    const finalHarmDamage = harmApplyResult.finalDamage || 0;
    totalDamageRef.value += finalHarmDamage;

    const snapshot = targetSnapshots[targetName] || {};

    addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'damage',
        name: 'Hand of Harm',
        formula: damageExpression,
        rolls: damageResult2.rolls || [],
        total: necroticDamage,
        damageType: harmDamageType,
        targetName,
        finalDamage: finalHarmDamage,
        isCrit: false,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[bonusAttacksHandler:harm-error]", e); });

    addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: -finalHarmDamage,
        currentHp: (snapshot.currentHp || 0) - finalHarmDamage,
        maxHp: snapshot.maxHp || 0,
        isHealing: false,
        sourceName: playerName,
        note: `${featureName} — Hand of Harm`,
    }).catch((e) => { console.error("[bonusAttacksHandler:harm-log-error]", e); });

    if (handOfHarmAuto.alsoInflicts) {
        const inflicted = handOfHarmAuto.alsoInflicts;
        const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        const newEffects = [...storedEffects, {
            target: targetName,
            source: featureName,
            option: inflicted,
            effect: inflicted,
            duration: 'until_used',
        }];
        await writeTargetEffectsBucket(newEffects, campaignName);

        // fixpass#417: log truth — the condition row DERIVES from the same token
        // the te row commits (the old hardcoded 'Disadvantage on next attack roll'
        // prose lied for every other token): the registry label is the single
        // source of truth for a registered token; for an unregistered token the
        // raw value IS the data truth (getEffectDefinition returns undefined for
        // unknown keys). The #416 reactionDamageHandler.applyFailInfliction
        // template — one `inflicted` const feeding BOTH the te commit and the
        // log row.
        const definition = getEffectDefinition(inflicted);
        addEntry(campaignName, {
            type: 'condition',
            characterName: targetName,
            action: 'applied',
            condition: definition ? definition.label : inflicted,
            reason: `${playerName}'s Hand of Harm (${featureName}, failed Constitution save)`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[bonusAttacksHandler:harm-condition]', e); });
    }
}

async function resolveFlurryHitStrike(ctx) {
    const {
        cs, targetName, damageFormula, damageType, isCrit, campaignName, playerName,
        hasFlurryHealingHarm, healingTarget, handOfHarmAuto, handOfHealingAuto, openHandFeature,
        pendingOpenHandTargets, playerStats, featureName,
    } = ctx;

    let damageResult = null;
    let finalDamage = 0;

    const isHealingStrike = hasFlurryHealingHarm && ctx.flurryHealingHarmUses > 0 && healingTarget;
    const isHandOfHarmStrike = hasFlurryHealingHarm && !isHealingStrike && handOfHarmAuto;

    let flurryHealingHarmUses = ctx.flurryHealingHarmUses;
    if (isHealingStrike) {
        const outcome = await applyHealingStrike({
            featureName, playerName, playerStats, campaignName,
            healingTarget, handOfHealingAuto, flurryHealingHarmUses,
        });
        flurryHealingHarmUses = outcome.flurryHealingHarmUses;
        damageResult = outcome.damageResult;
    } else {
        const outcome = await applyFlurryAttackDamage({ cs, targetName, damageFormula, damageType, isCrit, campaignName, playerName });
        damageResult = outcome.damageResult;
        finalDamage = outcome.finalDamage;
        ctx.totalDamageRef.value += finalDamage;
        // CLA-143: track rolled totals too — finalDamage death-clamps to 0 on
        // corpses, so "Total damage dealt: 0" alone was dishonest in the ledger.
        ctx.totalRolledRef.value += damageResult.rawDamage;

        registerHandOfHarmSave({
            isHandOfHarmStrike, handOfHarmAuto, finalDamage, rawDamage: damageResult.rawDamage, cs, targetName,
            playerName, playerStats, featureName, campaignName, targetSnapshots: ctx.targetSnapshots,
            handOfHarmSavePromises: ctx.handOfHarmSavePromises, totalDamageRef: ctx.totalDamageRef,
        });

        if (openHandFeature && !pendingOpenHandTargets.has(targetName)) {
            pendingOpenHandTargets.set(targetName, {
                targetName,
                action: openHandFeature,
                playerStats,
                campaignName,
                mapName: ctx._mapName,
            });
        }
    }

    return { damageResult, finalDamage, flurryHealingHarmUses };
}

function logFlurryStrikeRolls(attackResult, ctx) {
    const { playerName, featureName, attackBonus, damageFormula, damageType, campaignName, snapshot } = ctx;
    const { targetName, d20Roll, ac, hit, isCrit, damageResult } = attackResult;

    addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'attack',
        name: featureName,
        rolls: [d20Roll],
        total: d20Roll,
        bonus: attackBonus,
        isNatural20: d20Roll === 20,
        isNatural1: d20Roll === 1,
        targetName,
        targetAc: ac,
        damageType,
        hit,
        isCrit,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[bonusAttacksHandler:roll]", e); });

    if (hit && damageResult) {
        const displayFormula = damageFormula;
        addEntry(campaignName, {
            type: 'roll',
            characterName: playerName,
            rollType: 'damage',
            name: featureName,
            formula: displayFormula,
            rolls: damageResult.rollResult?.rolls || [],
            total: damageResult.rawDamage,
            modifier: damageResult.rollResult?.modifier || 0,
            damageType,
            targetName,
            finalDamage: damageResult.finalDamage,
            isCrit: damageResult.isCrit,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[bonusAttacksHandler:log-error]", e); });

        addEntry(campaignName, {
            type: 'hp_change',
            targetName,
            delta: -(damageResult.finalDamage),
            currentHp: snapshot.currentHp - damageResult.finalDamage,
            maxHp: snapshot.maxHp,
            isHealing: false,
            sourceName: playerName,
            note: `${featureName} attack`,
        }).catch((e) => { console.error("[bonusAttacksHandler:log-error]", e); });
    }
}

// CLA-144: Hand of Harm has casting_time '1 reaction' so feature
// categorization files it under playerStats.reactions (featureCategorizationUtils
// CASTING_TIME_CATEGORY) — a specialActions-only search found nothing and the
// Hand of Harm save never armed. Search the row arrays, then the built
// automation.reactions (reaction_damage builder output already carries the
// level-scaled damageExpression and the WIS-based saveDc).
function resolveHandOfHarmAutomation(playerStats) {
    const specialActionRow = (playerStats.specialActions || []).find(a => a.name === 'Hand of Harm');
    if (specialActionRow?.automation) {
        // fixpass#345: the same WIS stamp the reactions branch below applies —
        // buildSaveDc's 'ability' path defaults to CON without it.
        return { ...specialActionRow.automation, saveAbility: specialActionRow.automation.saveAbility || 'WIS' };
    }

    const reactionRow = (playerStats.reactions || []).find(a => a.name === 'Hand of Harm');
    if (reactionRow?.automation) {
        // Monk spellcasting ability is Wisdom — buildSaveDc's 'ability' path
        // defaults to CON without this stamp.
        return { ...reactionRow.automation, saveAbility: reactionRow.automation.saveAbility || 'WIS' };
    }

    const builtReaction = (playerStats.automation?.reactions || []).find(r => r.type === 'reaction_damage' && r.name === 'Hand of Harm');
    if (builtReaction) return builtReaction;

    return null;
}

function resolveHandOfHealingAutomation(playerStats) {
    const row = (playerStats.bonusActions || []).find(a => a.name === 'Hand of Healing')
        || (playerStats.specialActions || []).find(a => a.name === 'Hand of Healing')
        || (playerStats.reactions || []).find(a => a.name === 'Hand of Healing');
    return row?.automation || null;
}

function resolveFlurryHealingHarm(playerStats, campaignName) {
    const hasFlurryHealingHarm = playerStats.specialActions?.some(f => f.name === "Flurry of Healing and Harm");
    let flurryHealingHarmUses = 0;
    let handOfHarmAuto = null;
    let handOfHealingAuto = null;

    if (hasFlurryHealingHarm) {
        flurryHealingHarmUses = Number(getRuntimeValue(playerStats.name, 'flurryHealingHarmUses', campaignName) || 0);
        handOfHarmAuto = resolveHandOfHarmAutomation(playerStats);
        handOfHealingAuto = resolveHandOfHealingAutomation(playerStats);
        if (!handOfHarmAuto) {
            console.error('[bonusAttacksHandler] Flurry of Healing and Harm held but Hand of Harm automation not found in specialActions/reactions/automation.reactions — the flurry refuses cleanly:', playerStats.name);
            // PP58/W13=A (owner ruling 2026-11-30): row shape mirrors the
            // in-file dead-branch template in registerHandOfHarmSave (the
            // hand_of_harm_refused automationType + the "automation could not
            // be resolved — no CON save" clause), placed per
            // armorOfAgathysHandler MA-1215 (refusal row BEFORE any write —
            // this setup precedes every flurry damage write). The row stays
            // byte-identical; SESSION 10 ruling #7 (A) (2026-12-15) closes the
            // old 🗑 behavior carve-out AROUND it: applyFlurryOfBlows now
            // REFUSES CLEANLY on this face (zero application + the
            // automation_info refusal popup) instead of applying the degraded
            // full-damage flurry with no CON save — the no-fallback doctrine
            // forbids silently applying a degraded effect.
            logFeatureRefusal(campaignName, {
                featureName: 'Hand of Harm',
                characterName: playerStats.name,
                reason: 'automation_unresolvable',
                why: 'the automation could not be resolved — no Constitution save will be armed for this Flurry of Healing and Harm.',
            });
        }
    }

    // SESSION 10 ruling #7 (A): the unresolvable fact is derived ONCE here
    // (the same place the W13=A refusal row fires) and reported to
    // applyFlurryOfBlows, which refuses the whole usage on it.
    return { hasFlurryHealingHarm, flurryHealingHarmUses, handOfHarmAuto, handOfHealingAuto, handOfHarmUnresolvable: hasFlurryHealingHarm && !handOfHarmAuto };
}

// CLA-143: attackType:'unarmed_strike' rows (Flurry of Blows / Heightened
// Flurry of Blows, both rulesets) must roll the Unarmed Strike entry's die
// (lv20 2024 = 1d12), NOT attacks[0] — with a Quarterstaff equipped first the
// old code silently dealt staff 1d6 on "unarmed" Flurry. Rows without
// attackType (e.g. disengage_dodge) keep the attacks[0] behavior byte-identical.
function resolveFlurryWeaponStats(playerStats, auto) {
    const attacks = Array.isArray(playerStats?.attacks) ? playerStats.attacks : [];
    const entry = (auto?.attackType === 'unarmed_strike'
        ? (attacks.find(a => a?.weaponType === 'unarmed') || attacks.find(a => a?.name === 'Unarmed Strike'))
        : null) || attacks[0];
    return {
        attackBonus: entry?.hitBonus ?? 0,
        damageFormula: entry?.damage ?? '1d4+0',
        damageType: entry?.damageType || 'Bludgeoning',
    };
}

function attachPendingOpenHandTargets(result, pendingOpenHandTargets) {
    if (pendingOpenHandTargets.size === 0) return;
    result.openHandTargets = Array.from(pendingOpenHandTargets.values()).map(target => ({
        targetName: target.targetName,
        action: target.action,
        playerStats: target.playerStats,
        campaignName: target.campaignName,
        mapName: target.mapName,
    }));
}

function rollFlurryAttackRoll(d20Roll, attackBonus, ac) {
    const totalAttack = d20Roll + attackBonus;
    const isCrit = DEBUG_FORCE_CRIT || d20Roll === 20;
    const isAutoMiss = d20Roll === 1;
    // fixpass⚠#310 (PP39 tri-state): a nullish ac makes the verdict null — the
    // caller's damage gate is null-exact (no damage on an unconfirmed hit).
    // NEVER `totalAttack >= ac` with a null ac: null coerces to 0 and would
    // hit every strike. A natural 1 stays a definitive MISS (rules auto-miss).
    const hit = isAutoMiss ? false : (ac != null ? totalAttack >= ac : null);
    return { totalAttack, isCrit, hit };
}

function buildFlurryAbilityDesc(playerName, featureName, numAttacks, totals, hasFlurryHealingHarm) {
    if (hasFlurryHealingHarm) {
        return `${playerName} used ${featureName} (Flurry of Healing and Harm), making ${numAttacks} strikes. Total damage: ${totals.applied}.`;
    }
    // CLA-143: applied totals death-clamp to 0 on corpses — report rolled
    // honestly when they diverge.
    const clampNote = totals.rolled > totals.applied ? ` (rolled ${totals.rolled}, clamped by resistances or death)` : '';
    return `${playerName} used ${featureName}, making ${numAttacks} unarmed strikes. Total damage dealt: ${totals.applied}${clampNote}.`;
}

// Ruling 4.6 (#883 residual — owner-adjudicated 2026-12-21): the MA
// bonus-action use row fires ONLY when the RAW conditions hold, BOTH
// editions — the #42/B2-5 template gate (attackWeaponUtils.canUseMartialArts:
// a Monk, unarmed or wielding only monk weapons, wearing no armor and no
// shield — ONE shared gate; the 2014 and 2024 PHB Martial Arts texts carry
// the same conditions, quoted in the gate's doc). LOG ROW ONLY: the strikes,
// damage, heals and spend economy are untouched (#973's guarded face + the
// picker/success lanes) — when the conditions fail the flurry still resolves
// and the ledger simply never claims the use. The catalog is
// playerStats.equipment — the SAME in-scope catalog the attack lanes' gate
// consumes (rules.js assigns it for BOTH rulesets); the `|| []` normalization
// is the repo idiom for this field (speedUtils.js:103).
function logFlurryAbilityUse({ playerStats, campaignName, playerName, featureName, numAttacks, totals, hasFlurryHealingHarm }) {
    if (!canUseMartialArts(playerStats, playerStats.equipment || [])) return;
    const abilityDesc = buildFlurryAbilityDesc(playerName, featureName, numAttacks, totals, hasFlurryHealingHarm);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: abilityDesc,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[bonusAttacksHandler:log-error]", e); });
}

export async function applyFlurryOfBlows({ action, playerStats, campaignName, _mapName, distribution, numAttacks, healingTarget = null }) {
    const playerName = playerStats.name;
    const featureName = action.name;

    if (!distribution) {
        return null;
    }

    const cs = getCombatSummary(campaignName);
    if (!cs) return null;

    const { attackBonus, damageFormula, damageType } = resolveFlurryWeaponStats(playerStats, action.automation);

    const targetSnapshots = buildFlurryTargetSnapshots(cs, playerName);

    const attackResults = [];
    const totalDamageRef = { value: 0 };
    const totalRolledRef = { value: 0 };
    const pendingOpenHandTargets = new Map();
    const handOfHarmSavePromises = [];

    const openHandFeature = playerStats.automation?.actions?.find(a => a.type === 'open_hand_technique');

    const flurryHarmSetup = resolveFlurryHealingHarm(playerStats, campaignName);
    const { hasFlurryHealingHarm, handOfHarmAuto, handOfHealingAuto, handOfHarmUnresolvable } = flurryHarmSetup;
    let flurryHealingHarmUses = flurryHarmSetup.flurryHealingHarmUses;

    // SESSION 10 ruling #7 (A) REFUSE CLEANLY (2026-12-15): the unresolvable
    // face logs its W13=A refusal row in setup (hand_of_harm_refused /
    // automation_unresolvable, once per flurry); the behavior now matches —
    // ZERO application (no strikes, no damage, no heal, no save, no runtime
    // writes, no riders), never the old degraded full-damage flurry with no
    // CON save. Popup per the file's handle() refusal idiom + armorOfAgathys
    // MA-1215 precedent; callers surface any { type: 'popup' } envelope.
    if (handOfHarmUnresolvable) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Hand of Harm refused: the automation could not be resolved — Flurry of Healing and Harm is refused cleanly (no strikes, no damage, no Constitution save). Nothing spent.',
            },
        };
    }

    for (const [targetName, attackCount] of Object.entries(distribution)) {
        if (!attackCount || attackCount <= 0) continue;

        const snapshot = targetSnapshots[targetName];
        if (!snapshot) continue;

        for (let i = 0; i < attackCount; i++) {
            const d20Roll = rollD20();
            const { totalAttack, isCrit, hit } = rollFlurryAttackRoll(d20Roll, attackBonus, snapshot.ac);

            let damageResult = null;

            if (hit) {
                const outcome = await resolveFlurryHitStrike({
                    cs, targetName, damageFormula, damageType, isCrit, campaignName, playerName,
                    hasFlurryHealingHarm, healingTarget, handOfHarmAuto, handOfHealingAuto, openHandFeature,
                    pendingOpenHandTargets, playerStats, featureName, targetSnapshots,
                    handOfHarmSavePromises, totalDamageRef, totalRolledRef, flurryHealingHarmUses, _mapName,
                });
                damageResult = outcome.damageResult;
                flurryHealingHarmUses = outcome.flurryHealingHarmUses;
            }

            const attackResult = {
                targetName,
                attackNumber: i + 1,
                d20Roll,
                totalAttack,
                ac: snapshot.ac,
                hit,
                isCrit,
                damageResult,
                _damageType: damageType,
            };
            attackResults.push(attackResult);

            logFlurryStrikeRolls(attackResult, {
                playerName, featureName, attackBonus, damageFormula, damageType, campaignName, snapshot,
            });
        }
    }

    logFlurryAbilityUse({
        playerStats, campaignName, playerName, featureName, numAttacks,
        totals: { applied: totalDamageRef.value, rolled: totalRolledRef.value },
        hasFlurryHealingHarm,
    });

    const hitCount = attackResults.filter(r => r.hit).length;
    const critCount = attackResults.filter(r => r.isCrit).length;

    let description = `${hitCount}/${numAttacks} hits (${critCount} critical${critCount !== 1 ? 's' : ''}), ${totalDamageRef.value} damage<br/><br/>`;
    description += buildAttackResultLines(attackResults);

    const result = {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
        },
    };

    if (handOfHarmSavePromises.length > 0) {
        result.handOfHarmSavePromises = handOfHarmSavePromises;
    }

    attachPendingOpenHandTargets(result, pendingOpenHandTargets);

    return result;
}
