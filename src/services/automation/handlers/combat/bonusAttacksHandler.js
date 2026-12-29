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
import { resolveElementalStrikesOffer, applyElementalStrikesSave } from './elementalStrikesHandler.js';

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
    // Class A (no-fallback law) + family direct-row shape (the dieRefusal face
    // above / the summonSpirit getWisdomModifier twin): the `|| 0` tail
    // LAUNDERED a missing/corrupt Wisdom row into a finite 0 — the fold below
    // bakes it into the heal formula ('1d4 + 0') that applyHealingStrike rolls
    // into a resolving heal write + hp_change row + uses decrement. Same
    // refusal shape as the die face: the caller refuses the heal leg (loud
    // console.error, zero writes, flurryHealingHarmUses NOT consumed).
    // Rules-true 0/negative WIS is finite and folds signed unchanged (the
    // sign-aware fold below stays byte-identical).
    const wisRow = playerStats.abilities?.find(a => a.name === 'Wisdom');
    const wisBonus = Number(wisRow?.bonus);
    if (!Number.isFinite(wisBonus)) {
        return { resolved: null, wisBonus: 0, wisRefusal: true, rawWis: wisRow?.bonus };
    }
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

    const { resolved: resolvedHealFormula, wisBonus, dieRefusal, rawDie, wisRefusal, rawWis } = resolveHealingStrikeFormula(handOfHealingAuto, playerStats);
    // No-fallback law (B5-13 / charter Class A): a missing/corrupt martial-arts
    // die REFUSES the heal leg here — the Q13-shape refusal above (loud
    // console.error, zero writes, flurryHealingHarmUses not consumed), never a
    // fabricated 1d4 roll laundered through `healResult?.total || 0`.
    if (dieRefusal) {
        console.error(`[bonusAttacksHandler:heal] refusing Hand of Healing strike on ${healingTarget} — martial arts die is missing or corrupt (raw: ${rawDie}). No heal, no writes, flurryHealingHarmUses not consumed.`);
        return { flurryHealingHarmUses, damageResult: null };
    }
    // No-fallback law (B5-13 / charter Class A — modifier-laundering census):
    // a missing/corrupt Wisdom row REFUSES the heal leg here — the SAME
    // dieRefusal shape (loud console.error, zero writes, flurryHealingHarmUses
    // not consumed), never a fabricated +0 fold laundered through the heal
    // formula's `|| 0` tail.
    if (wisRefusal) {
        console.error(`[bonusAttacksHandler:heal] refusing Hand of Healing strike on ${healingTarget} — Wisdom modifier is missing or corrupt (raw: ${rawWis}). No heal, no writes, flurryHealingHarmUses not consumed.`);
        return { flurryHealingHarmUses, damageResult: null };
    }
    const healResult = rollExpression(resolvedHealFormula);
    // No-fallback law (charter Class A — fixpass#1054, the #1047 A13 roll-tail
    // shape): the `healResult?.total || 0` tail FABRICATED a heal 0 — it
    // console.error'd the null roll but CONTINUED: applyHealingDirectly(0) + a
    // delta-0 hp_change row + a rolls:[] roll row + the uses decrement —
    // fabricated writes for a roll that never happened (the dice-roller
    // contract returns NULL for an unparseable formula, #945). The null roll
    // also reached logFlurryStrikeRolls' `|| []`/`|| 0` tails through this
    // leg's damageResult.rollResult — the two faces are fixed together (#1051
    // dispatch). Validate-first on the roll RESULT: finiteness, not truthiness
    // — a legal total: 0 rides through untouched (PP48 legal-0). The refusal is
    // this function's established heal-leg shape (the Q13/dieRefusal faces
    // above): loud console.error, zero writes, flurryHealingHarmUses NOT
    // consumed, the strike logs its real attack roll and applies nothing.
    const healAmount = healResult?.total;
    if (!Number.isFinite(healAmount)) {
        console.error(`[bonusAttacksHandler:heal] refusing Hand of Healing strike on ${healingTarget} — the heal roll returned no valid result (unparseable heal formula):`, { resolvedHealFormula, playerName, healingTarget, healResult });
        return { flurryHealingHarmUses, damageResult: null };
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
        // The roll is VALIDATED above (a non-null rollExpression exit always
        // carries rolls/total/modifier) — no `|| []` fallback face launders a
        // missing roll (the #1047/#1051 idiom).
        rolls: healResult.rolls,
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

    // No-fallback law (charter Class A — fixpass#1045): a corrupt/missing
    // weapon row refuses honestly (loud console.error inside the resolver +
    // this popup), ZERO writes — never the fabricated 0/1d4+0/Bludgeoning.
    const flurryStats = resolveFlurryWeaponStats(playerStats, auto);
    if (!flurryStats) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No weapon damage type found. Cannot use ${action.name}.`,
                automation: auto,
            },
        };
    }
    const { attackBonus, damageFormula, damageType } = flurryStats;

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
    // No-fallback law (charter Class A — fixpass#1051, the #1047 A13 roll-tail
    // shape): the `rollResult?.total || 0` tail FABRICATED a 0-damage roll —
    // the dice-roller contract returns NULL for an unparseable formula (#945:
    // "junk fails honestly to null … must never fabricate a {total: 0} roll").
    // The old tail fed the fabricated 0 into applyDamageToTarget (0 passes
    // isUsableRawDamage — the engine applied "damage" that never rolled), the
    // damage log row (a roll that never happened) and the popup's damage
    // clause. Validate-first on the roll RESULT: finiteness, not truthiness —
    // a legal total: 0 rides through untouched (PP48 legal-0). The roll runs
    // BEFORE the apply's lastAttack stamp (A13's roll-before-spend invariant)
    // so a corrupt formula refuses with zero writes.
    const rollResult = rollFn(damageFormula);
    const rawDamage = rollResult?.total;
    if (!Number.isFinite(rawDamage)) {
        console.error('[bonusAttacksHandler] Refusing — flurry damage roll returned no valid result (unparseable damage formula):', damageFormula, rollResult);
        return null;
    }

    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    // CLA-144: applyDamageToTarget is ASYNC — calling it un-awaited made
    // applyResult a Promise, so finalDamage read 0 on every flurry strike and
    // silently gated every finalDamage>0 consumer (Hand of Harm saves never armed).
    const applyResult = await applyDamageToTarget(cs, targetName, rawDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });

    // No-fallback law (charter Class A — fixpass#1051, the #1047 A14 apply-tail
    // shape): the `applyResult?.finalDamage || 0` tail FABRICATED a 0-damage
    // outcome — applyDamageToTarget's null is its documented REFUSAL contract
    // (entry refusals + the fixpass#395 HP-leg stop: "the lane stops here —
    // the damage is never applied"), and an INTERCEPTED row carries no
    // finalDamage at all (the applied amount rides damageDealt —
    // applyDamage.js:852). The old tail laundered every refusal into "0
    // damage" and the lane continued (damage row, hp_change row, invisibility
    // gate) against the stop contract. Validate-first: null OR non-finite
    // finalDamage refuses loudly, before the damage/hp rows and every
    // downstream write. A legal finalDamage: 0 (immunity/absorb) rides through.
    if (applyResult == null || !Number.isFinite(applyResult.finalDamage)) {
        console.error('[bonusAttacksHandler] Refusing — applyDamageToTarget returned no damage result (its null is the documented refusal contract — no HP write, no hp_change):', targetName, rawDamage, applyResult);
        return null;
    }

    const finalDamage = applyResult.finalDamage;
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
    // No-fallback law (charter Class A — fixpass#1054, the #1047 A13 roll-tail
    // shape): the `damageResult2?.total || 0` tail FABRICATED a 0 necrotic roll
    // for an unparseable damage formula (the #945 null contract), and the
    // `<= 0` return below made the corrupt roll SILENT — zero faces,
    // indistinguishable from a legal 0 roll. Validate-first: a corrupt roll
    // refuses loudly with zero writes; a legal total: 0 rides through the
    // `<= 0` gate untouched (PP48 legal-0 — 0 damage applies nothing,
    // correctly).
    if (!Number.isFinite(damageResult2?.total)) {
        console.error('[bonusAttacksHandler:harm] Refusing — the Hand of Harm roll returned no valid result (unparseable damage formula):', damageExpression, damageResult2);
        return;
    }
    const necroticDamage = damageResult2.total;

    if (necroticDamage <= 0) return;

    const harmDamageType = handOfHarmAuto.damageType || 'Necrotic';
    const harmCharacters = getRuntimeValue('characters', 'characters', campaignName) || [];
    const harmApplyResult = await applyDamageToTarget(cs, targetName, necroticDamage, [harmDamageType], { campaignName, characters: harmCharacters, ignoreResistance: false, attackerName: playerName });

    // No-fallback law (charter Class A — fixpass#1054, the #1047 A14 apply-tail
    // shape — the same guard applyFlurryAttackDamage carries): applyDamageToTarget's
    // null is its documented REFUSAL contract, and an INTERCEPTED row carries no
    // finalDamage at all (the applied amount rides damageDealt — applyDamage.js:852).
    // The old `harmApplyResult.finalDamage || 0` fabricated a 0 outcome for BOTH
    // faces and the lane continued (roll row, hp_change row, alsoInflicts te
    // commit) against the stop contract. Validate-first: null OR non-finite
    // finalDamage refuses loudly, before every row/write. A legal
    // finalDamage: 0 (immunity/absorb) rides through. (The #667-style
    // damageDealt-on-intercept read is a SEPARATE later dispatch — the #1051
    // intercept-blind extension.)
    if (harmApplyResult == null || !Number.isFinite(harmApplyResult.finalDamage)) {
        console.error('[bonusAttacksHandler:harm] Refusing — applyDamageToTarget returned no damage result (its null is the documented refusal contract — no HP write, no hp_change):', targetName, necroticDamage, harmApplyResult);
        return;
    }

    const finalHarmDamage = harmApplyResult.finalDamage;
    totalDamageRef.value += finalHarmDamage;

    const snapshot = targetSnapshots[targetName] || {};

    addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'damage',
        name: 'Hand of Harm',
        formula: damageExpression,
        // The roll is VALIDATED above (a non-null rollExpression exit always
        // carries rolls/total/modifier) — no `|| []` fallback face launders a
        // missing roll (the #1047/#1051 idiom).
        rolls: damageResult2.rolls,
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

// S288 (fixpass — Flurry of Blows EA per-strike extension) — the Flurry lane's
// per-strike Elemental Strikes chooser seam. The book grants the elemental
// choice per HIT ("Whenever you hit with your Unarmed Strike, you can cause it
// to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather
// than its normal damage type" — 2024/classes.json:6713-6726); this lane
// resolves it by pausing EACH hit strike on the host's chooser
// (requestElementalChoice — the host opens the modal and resolves the promise
// on the monk's answer) BEFORE the strike's damage is rolled/applied, so the
// typed damage lands as the book's "deal your choice of ... damage rather than
// its normal damage type". Returns the chosen book type, or null = the strike
// lands at its NORMAL type (an explicit skip, or a validate-first refusal — the
// EA face is honestly refused, never fabricated: the strike's damage itself is
// real and lands untouched).
async function resolveFlurryElementalStrikeChoice({ eaOffer, targetName, playerName, requestElementalChoice, attackNumber, numAttacks }) {
    // Validate-first (no-fallback law, charter Class A): the host MUST thread the
    // chooser for an EA-active monk. A missing callback is a host defect — refuse
    // the EA face LOUDLY (the strike still lands at its normal type — the same
    // per-strike degrade shape the pipeline face's corrupt-contract refusal
    // carries: "choice not offered; the strike lands at its normal damage
    // type"), never fabricate a type or a save.
    if (typeof requestElementalChoice !== 'function') {
        console.error(`[bonusAttacksHandler] Refusing Elemental Strikes on ${targetName} for ${playerName} — the Flurry host threaded no elemental-choice chooser (requestElementalChoice). The strike lands at its normal damage type; no save forced.`);
        return null;
    }
    const answer = await requestElementalChoice({ targetName, attackNumber, numAttacks, types: eaOffer.types });
    // Validate-first on the answer: the book FIXES the five types — a chooser
    // face that is neither one of them nor an explicit skip is refused loudly,
    // and the strike lands at its normal type (the EA face is never fabricated).
    if (answer && typeof answer.chosenType === 'string' && eaOffer.types.includes(answer.chosenType)) {
        return answer.chosenType;
    }
    if (answer && answer.skipped === true) {
        return null;
    }
    console.error(`[bonusAttacksHandler] Refusing Elemental Strikes on ${targetName} for ${playerName} — the elemental chooser answered with neither a book elemental type (${eaOffer.types.join('/')}) nor an explicit skip:`, answer);
    return null;
}

// S288 — resolve this Flurry strike's Elemental Strikes face BEFORE the damage
// roll: the shared offer gate (elementalStrikesHandler.resolveElementalStrikesOffer
// — row + flag + contract + DC, ONE canonical resolver with the pipeline face) +
// the per-strike chooser pause. Returns { damageType, elementalStrike }: the
// strike's damage type (the chosen book type, else the weapon row's normal type)
// and the offer to fire the shared save-or-move leg for (null = no typed strike,
// no save). A MISS never reaches here (the host gates on hit — "whenever you
// hit"); the Hand of Healing leg is a heal, not a typed strike (its own branch).
async function resolveFlurryStrikeElementalFace({ playerStats, campaignName, targetName, playerName, requestElementalChoice, attackNumber, numAttacks, normalDamageType }) {
    const eaOffer = resolveElementalStrikesOffer(playerStats, campaignName);
    if (!eaOffer) return { damageType: normalDamageType, elementalStrike: null };
    const chosenType = await resolveFlurryElementalStrikeChoice({ eaOffer, targetName, playerName, requestElementalChoice, attackNumber, numAttacks });
    if (!chosenType) return { damageType: normalDamageType, elementalStrike: null };
    return { damageType: chosenType, elementalStrike: eaOffer };
}

async function resolveFlurryHitStrike(ctx) {
    const {
        cs, targetName, damageFormula, damageType, isCrit, campaignName, playerName,
        hasFlurryHealingHarm, healingTarget, handOfHarmAuto, handOfHealingAuto, openHandFeature,
        pendingOpenHandTargets, playerStats, featureName,
    } = ctx;

    let damageResult = null;
    let finalDamage = 0;
    // S288: the strike's EFFECTIVE damage type for the ledger — the weapon
    // row's normal type by default (a heal lands it, as do a skipped or a
    // refused EA face — the documented normal-type landing, never a
    // fabrication); a TYPED Elemental Strikes strike replaces it with the
    // chosen book type below.
    let strikeDamageType = damageType;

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
        // S288 (fixpass — Flurry of Blows EA per-strike extension): Elemental
        // Attunement ELEMENTAL STRIKES — this lane's per-strike EA face. The book
        // grants the per-hit elemental choice on EVERY Unarmed Strike hit, and
        // every Flurry strike IS an Unarmed Strike (both rulesets author
        // attackType:'unarmed_strike'). This lane fires rollExpression +
        // applyDamageToTarget directly — it BYPASSES the attack pipeline, so the
        // pipeline's EA face (attackRollPostDamage.js damageTypeModifiers step)
        // cannot fire here; this face gives the lane the book grant through the
        // SAME shared machinery: the shared offer gate
        // (elementalStrikesHandler.resolveElementalStrikesOffer), the per-strike
        // chooser pause (the host's requestElementalChoice — each hit strike
        // awaits its own answer BEFORE its damage is rolled, so the typed damage
        // lands as the book's "deal your choice of ... damage rather than its
        // normal damage type"), and the shared save-or-move leg
        // (applyElementalStrikesSave — the canonical commit shape both pipeline
        // lanes call).
        const elemental = await resolveFlurryStrikeElementalFace({
            playerStats, campaignName, targetName, playerName,
            requestElementalChoice: ctx.requestElementalChoice,
            attackNumber: ctx.attackNumber, numAttacks: ctx.numAttacks,
            normalDamageType: damageType,
        });
        const outcome = await applyFlurryAttackDamage({ cs, targetName, damageFormula, damageType: elemental.damageType, isCrit, campaignName, playerName });
        // No-fallback law (charter Class A — fixpass#1051, the #1047 A13/A14
        // shape): null is applyFlurryAttackDamage's refusal (it logged the
        // defect loudly) — hand the host the stop BEFORE the ledger/roll
        // accumulations, the Hand of Harm save arming and the rider queue (the
        // lane stops against the engine's stop contract). The EA save leg below
        // sits AFTER this gate: a strike that never landed forces no save.
        if (outcome == null) {
            return { refusal: true };
        }
        damageResult = outcome.damageResult;
        finalDamage = outcome.finalDamage;
        ctx.totalDamageRef.value += finalDamage;
        // CLA-143: track rolled totals too — finalDamage death-clamps to 0 on
        // corpses, so "Total damage dealt: 0" alone was dishonest in the ledger.
        ctx.totalRolledRef.value += damageResult.rawDamage;
        // S288: the ledger's effective type — the chosen book type for a typed
        // strike, the weapon row's normal type otherwise (the face's own
        // normal-type landing).
        strikeDamageType = elemental.damageType;

        // S288: a TYPED strike forces the shared save-or-move leg —
        // fire-and-forget exactly like the pipeline lanes' commit faces
        // (useModalHandlers.handleElementalStrikesChoice / the standalone twin
        // in useAttackDamageResolution): the typed damage has landed, the save
        // prompt parks on the target's screen until answered (adjudication
        // prompts wait indefinitely — no game timer), and the 10-foot move is
        // LOG-ONLY (GM-enforced token position — the OHT-push precedent).
        if (elemental.elementalStrike) {
            applyElementalStrikesSave({
                targetName,
                saveType: elemental.elementalStrike.saveType,
                saveDc: elemental.elementalStrike.saveDc,
                playerName,
                featureName: elemental.elementalStrike.featureName,
                campaignName,
            }).catch((e) => { console.error('[bonusAttacksHandler] elementalStrikesSave error:', e); });
        }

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

    return { damageResult, finalDamage, flurryHealingHarmUses, strikeDamageType };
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
        // The rollResult is VALIDATED by both producers (the #1051 damage-leg
        // roll-tail guard + the #1054 heal-leg roll-tail guard — a null
        // rollResult never reaches this row), so the fields read directly: a
        // validated diceRoller exit always carries rolls/total/modifier, and no
        // `|| []`/`|| 0` fallback face launders a missing roll (the #1047
        // idiom — the logWeaponDamageRoll twin).
        addEntry(campaignName, {
            type: 'roll',
            characterName: playerName,
            rollType: 'damage',
            name: featureName,
            formula: displayFormula,
            rolls: damageResult.rollResult.rolls,
            total: damageResult.rawDamage,
            modifier: damageResult.rollResult.modifier,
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

// Shared string-face validator — the fleet idiom (the #1027 sibling
// concentrationBonusAttackHandler.js resolveMeleeWeapon block): the declared
// string faces must be present and non-blank on a valid row; a corrupt/absent
// face refuses, never fabricates a default.
function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim() !== '';
}

// CLA-143: attackType:'unarmed_strike' rows (Flurry of Blows / Heightened
// Flurry of Blows, both rulesets) must roll the Unarmed Strike entry's die
// (lv20 2024 = 1d12), NOT attacks[0] — with a Quarterstaff equipped first the
// old code silently dealt staff 1d6 on "unarmed" Flurry. Rows without
// attackType (e.g. disengage_dodge) keep the attacks[0] behavior byte-identical.
// No-fallback law (charter Class A — fixpass#1045 family sweep, the #1027
// sibling resolveMeleeWeapon idiom): the `|| 'Bludgeoning'` face is DELETED —
// every attack row the builders author carries damageType (monk unarmed rows
// stamp 'Bludgeoning' explicitly in both rulesets; weapon rows derive it from
// the equipment damage_type). A missing/corrupt entry face is not a monk row:
// validate-first — loud console.error naming the defect + the corrupt row,
// null back, and BOTH call sites (handle modal + applyFlurryOfBlows recompute)
// refuse honestly with ZERO writes (the guard precedes every roll/damage
// write).
function resolveFlurryWeaponStats(playerStats, auto) {
    const attacks = Array.isArray(playerStats?.attacks) ? playerStats.attacks : [];
    const entry = (auto?.attackType === 'unarmed_strike'
        ? (attacks.find(a => a?.weaponType === 'unarmed') || attacks.find(a => a?.name === 'Unarmed Strike'))
        : null) || attacks[0];
    // No-fallback law (charter Class A — fixpass#1065, the #1045 sibling faces
    // in this resolver — the #1054 warMagicSpellHandler resolveWeaponAttackStats
    // triplet + the #1027 resolveMeleeWeapon idiom): the `entry?.hitBonus ?? 0`
    // + `entry?.damage ?? '1d4+0'` tails FABRICATED a 0 to-hit (no ability
    // modifier) and a 1d4+0 formula (no die the row ever authored) for a row
    // that kept its damageType but lost hitBonus/damage — and both flow into
    // the modal payload + the dice roller. Every builder row authors all faces
    // (monk unarmed rows stamp hitBonus + the martial-arts die; weapon rows
    // stamp the equipment to-hit + damage; the weapon-less case rides the
    // canonical fallback Unarmed Strike row — attackWeaponUtils), so absence
    // is a defect row, never a book-legal face. Validate-first, the #1054
    // combined-corrupt shape: finite hitBonus (a legal 0/negative rides
    // through — PP48 legal-0) + non-empty damage/damageType, else loud
    // console.error naming the defect + the corrupt row + null — BOTH call
    // sites (handle modal + applyFlurryOfBlows recompute) refuse with ZERO
    // writes (the guard precedes every roll/damage write).
    const corrupt = !Number.isFinite(entry?.hitBonus)
        || !isNonEmptyString(entry?.damage)
        || !isNonEmptyString(entry?.damageType);
    if (corrupt) {
        console.error('[bonusAttacksHandler] Refusing — flurry weapon row carries corrupt fields (needs finite hitBonus + non-empty damage/damageType):', playerStats.name, entry);
        return null;
    }
    return {
        attackBonus: entry.hitBonus,
        damageFormula: entry.damage,
        damageType: entry.damageType,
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

// fixpass#1045 (the Class A corrupt-row guard pushed applyFlurryOfBlows to
// complexity 16 — past the ratchet): the tail popup construction moves out
// VERBATIM (the fleet idiom — attackCalc2024.js resolveBardicInspirationDie's
// "extracted to stay at the complexity ratchet"). Byte-identical behavior:
// the main-lane popup pins (hit/crit counts, description, save-promise attach)
// ride through applyFlurryOfBlows's return unchanged.
function buildFlurryResultPopup({ featureName, attackResults, numAttacks, totalDamageRef, handOfHarmSavePromises, pendingOpenHandTargets }) {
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

export async function applyFlurryOfBlows({ action, playerStats, campaignName, _mapName, distribution, numAttacks, healingTarget = null, requestElementalChoice }) {
    const playerName = playerStats.name;
    const featureName = action.name;

    if (!distribution) {
        return null;
    }

    const cs = getCombatSummary(campaignName);
    if (!cs) return null;

    // No-fallback law (charter Class A — fixpass#1045): the corrupt-face
    // refusal precedes every roll/damage/log write (ZERO writes), popup per
    // this function's refusal idiom — callers surface any { type: 'popup' }
    // envelope.
    const flurryStats = resolveFlurryWeaponStats(playerStats, action.automation);
    if (!flurryStats) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No weapon damage type found. Cannot use ${action.name}.`,
            },
        };
    }
    const { attackBonus, damageFormula, damageType } = flurryStats;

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

    // S288: the GLOBAL strike index (across the whole distribution — the
    // per-target `i + 1` attackNumber resets per target) the Elemental Strikes
    // chooser request carries, so the modal can name the strike honestly
    // ("Strike 2 of 3").
    let strikeIndex = 0;
    for (const [targetName, attackCount] of Object.entries(distribution)) {
        if (!attackCount || attackCount <= 0) continue;

        const snapshot = targetSnapshots[targetName];
        if (!snapshot) continue;

        for (let i = 0; i < attackCount; i++) {
            strikeIndex += 1;
            const d20Roll = rollD20();
            const { totalAttack, isCrit, hit } = rollFlurryAttackRoll(d20Roll, attackBonus, snapshot.ac);

            let damageResult = null;
            // S288: the miss/heal default is the weapon row's normal type (the
            // existing ledger face); a hit's typed strike replaces it from the
            // strike resolver's effective type.
            let strikeDamageType = damageType;

            if (hit) {
                const outcome = await resolveFlurryHitStrike({
                    cs, targetName, damageFormula, damageType, isCrit, campaignName, playerName,
                    hasFlurryHealingHarm, healingTarget, handOfHarmAuto, handOfHealingAuto, openHandFeature,
                    pendingOpenHandTargets, playerStats, featureName, targetSnapshots,
                    handOfHarmSavePromises, totalDamageRef, totalRolledRef, flurryHealingHarmUses, _mapName,
                    // S288: the per-strike Elemental Strikes chooser seam — the
                    // host's callback (undefined for a non-choosing host; the EA
                    // face's validate-first guard refuses loudly then, and the
                    // strike lands at its normal type).
                    requestElementalChoice, attackNumber: strikeIndex, numAttacks,
                });
                // No-fallback law (charter Class A — fixpass#1051): the strike's
                // damage leg REFUSED (loud console.error inside applyFlurryAttackDamage)
                // — the flurry stops HERE: no strike row, no ledger rows, no
                // ability_use claim, no further strikes. Popup per this function's
                // refusal idiom (callers surface any { type: 'popup' } envelope).
                if (outcome.refusal) {
                    return {
                        type: 'popup',
                        payload: {
                            type: 'automation_info',
                            name: action.name,
                            description: 'Flurry stopped: the damage roll or the damage application returned no valid result — the flurry refuses cleanly (no further strikes, no further damage, no ledger claim). Nothing further spent.',
                        },
                    };
                }
                damageResult = outcome.damageResult;
                flurryHealingHarmUses = outcome.flurryHealingHarmUses;
                strikeDamageType = outcome.strikeDamageType;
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
                _damageType: strikeDamageType,
            };
            attackResults.push(attackResult);

            logFlurryStrikeRolls(attackResult, {
                playerName, featureName, attackBonus, damageFormula, damageType: strikeDamageType, campaignName, snapshot,
            });
        }
    }

    logFlurryAbilityUse({
        playerStats, campaignName, playerName, featureName, numAttacks,
        totals: { applied: totalDamageRef.value, rolled: totalRolledRef.value },
        hasFlurryHealingHarm,
    });

    return buildFlurryResultPopup({ featureName, attackResults, numAttacks, totalDamageRef, handOfHarmSavePromises, pendingOpenHandTargets });
}
