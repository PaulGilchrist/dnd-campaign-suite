import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { applyDamageToTarget } from '../../services/rules/combat/applyDamage.js'
import { applyHealingToTarget } from '../../services/rules/combat/applyHealing.js'
import { getCombatContext } from '../../services/rules/combat/damageUtils.js'
import { executeEmpoweredReroll } from '../../services/rules/spells/empoweredSpellService.js'
import { getManeuversForRules } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js'
// INEFFECTIVE_DYNAMIC_IMPORT cleanup (2026-12-22): these four were function-local
// `await import()` calls behind the #788 graph-drag fence — all four already ride
// this file's static graph (refusalLog via logService.js below; combatSuperiorityUtils
// via the combatSuperiorityHandler barrel), so the dynamic form never split a chunk.
import { logFeatureRefusal } from '../../services/automation/common/refusalLog.js'
import { infoPopup } from '../../services/automation/common/infoPopup.js'
import { checkSuperiorityDice, rollManeuverDie, expendSuperiorityDie, buildNoDiceRemainingPopup } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js'
import { evaluateAutoExpression } from '../../services/combat/automation/automationExpressions.js'
import { loadCombatSummary } from '../../services/encounters/combatData.js'
import * as storageService from '../../services/ui/storage.js'
import { addEntry } from '../../services/ui/logService.js'
import { isProficientSkillOrToolCheck } from '../../services/rules/psiBolsteredKnack.js'
import { computeSecondWindMax } from '../../services/rules/trackedResources.js'
import { getClassFeatures } from '../../services/character/classFeatures.js'
import { markBoonOfCombatProwessUsed } from '../../services/rules/features/boonOfCombatProwess.js'
import { clearInitiativeArrival } from '../../services/combat/creaturePresence.js'
import { computeFinalRoll } from './DiceRollResult.computed.js'
import { persistConvertedAttackHit } from './persistConvertedAttackHit.js'

export function handleReroll(playerStats, campaignName, conditionEffects, rerollInfo) {
    if (!playerStats) return;
    const rerollBonus = conditionEffects.autoRerollBonus || 0;
    const rollDetail = rerollInfo ? ` New d20 ${rerollInfo.roll}, total ${rerollInfo.total}.` : ''
    if (conditionEffects.autoRerollCondition === 'raging') {
        setRuntimeValue(playerStats.name, 'fanaticalFocusUsed', true, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Fanatical Focus',
            description: `${playerStats.name} used Fanatical Focus to reroll a failed saving throw.${rollDetail}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[CharSheet] Error logging Fanatical Focus reroll:', e); });
    } else if (conditionEffects.autoRerollCondition === 'disciplined_survivor') {
        // #360/#361 complexity ratchet extraction (the applyIndomitableReroll
        // twin): the leg moved out VERBATIM once the family-canon resolver + the
        // W13=A loud refusal pushed handleReroll past the complexity:15 ceiling;
        // the baseline is NEVER raised. The return forwards the refusal payload
        // (the #814/#B6-5 contract — the spend path returns nothing).
        return applyDisciplinedSurvivorReroll(playerStats, campaignName, rollDetail);
    } else {
        // The #814/#B6-5 executor contract: the refusal payload flows OUT (the
        // spend path returns nothing) so a consuming wrapper can tell a refusal
        // from a spend — the handleDarkOnesLuck twin's shape (adjudication
        // 2026-12-27 #13).
        return applyIndomitableReroll(playerStats, campaignName, rerollBonus, rollDetail);
    }
}

// Behavior-preserving extraction of handleReroll's Indomitable leg (the NaN-GATE
// family complexity ratchet, #360/#361 precedent — the two corrupt-bucket guards
// pushed handleReroll past the complexity:15 ceiling; the baseline is NEVER raised).
// The leg's bytes — guard comment, guard, max ladder, exhaustion gate, write and
// log row — moved verbatim; handleReroll's else branch forwards the return (the
// #814/#B6-5 refusal-payload contract — adjudication 2026-12-27 #13: the
// exhaustion gate now returns the infoPopup payload, not a bare undefined).
function applyIndomitableReroll(playerStats, campaignName, rerollBonus, rollDetail) {
    const storedUses = getRuntimeValue(playerStats.name, 'indomitableUses', campaignName);
    const current = Number(storedUses ?? 0);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
    // corrupt indomitableUses bucket coerces to NaN through the ?? 0 selector
    // (which only catches null/undefined), and `NaN >= max` is FALSE — the
    // exhaustion gate below would PASS and spend NaN+1 into the bucket (the #361
    // illusorySelf shape). Single-operand: the ?? 0 default leg is provably finite,
    // so non-finite can ONLY be a corrupt stored bucket. Refuse loudly naming the
    // defect, ZERO writes, no W13=A refusal row (a data hole, not a player-facing
    // rules refusal — refusalLog.js law; the exhausted-use face below IS a
    // player-facing refusal and carries its W13=A row). Finite faces untouched.
    if (!Number.isFinite(current)) {
        console.error('[CharSheet] Refusing reroll spend — stored indomitableUses bucket is not a finite number:', playerStats.name, storedUses);
        return;
    }
    const max = (playerStats.level || 0) >= 17 ? 3 : (playerStats.level || 0) >= 13 ? 2 : 1;
    if (current >= max) {
        // W13=A loud refusal (owner ruling 2026-11-30 fleet law; adjudication
        // 2026-12-27 #13): the over-cap click used to `return` SILENTLY — no trace
        // anywhere. Mirror the handleDarkOnesLuck zero-uses leg: one
        // '<feature>_refused' row (fleet token no_uses_remaining — the
        // tacticalMindHandler.js:44 twin) + the infoPopup return contract. Recharge
        // copy is book-verified both rulesets: "you can't use this feature again
        // until you finish a long rest" (5e classes.json Indomitable lv9; 2024
        // classes.json lv9/13/17). ZERO writes.
        logFeatureRefusal(campaignName, { featureName: 'Indomitable', characterName: playerStats.name, reason: 'no_uses_remaining', why: 'no Indomitable uses remaining (recharges on a Long Rest).' });
        return infoPopup('Indomitable', 'Indomitable has no uses remaining. Recharges on a Long Rest.');
    }
    setRuntimeValue(playerStats.name, 'indomitableUses', current + 1, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Indomitable',
        description: `${playerStats.name} used Indomitable to reroll a failed saving throw${rerollBonus ? ` (+${rerollBonus})` : ''}. Uses used: ${current + 1}/${max}.${rollDetail}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[CharSheet] Error logging Indomitable reroll:', e); });
}

// #360/#361 complexity ratchet extraction (the applyIndomitableReroll twin —
// adjudication 2026-12-27 #12/#13): the Disciplined Survivor leg moved out of
// handleReroll VERBATIM once the family-canon resolver + the W13=A loud refusal
// pushed the parent past the complexity:15 ceiling; the baseline is NEVER raised.
// Returns the infoPopup refusal payload on the refuse faces (the #814/#B6-5
// contract); the spend path returns nothing.
function applyDisciplinedSurvivorReroll(playerStats, campaignName, rollDetail) {
    const storedFocus = getRuntimeValue(playerStats.name, 'focusPoints', campaignName);
    // Family-canon maxFocus resolution (autoRerollHandler.js consumeFocusPoints
    // — fixpass#1259 twin shape; adjudication 2026-12-27 #12): the retired
    // `playerStats.focusPoints` TOP-LEVEL read was a field engine-built chars
    // never carry (focus lives on the class-level focus_points ladder — the
    // 2024 Monk, this lane's only producer), so an UNSEEDED bucket resolved to
    // NaN: the two-operand guard below skipped (storedFocus == null), `NaN <= 0`
    // was FALSE, and the spend wrote NaN−1 plus a false "1 Focus Point" log row —
    // the lane bricked until GM repair. The fleet .find idiom reads the row BY
    // LEVEL; a missing row is a corrupt character, not a grant — loud
    // console.error + max 0 → the zero-pool gate below refuses. ?? honors an
    // authored focus_points: 0 over the getClassFeatures face (the
    // channel_divinity twin's #1259 shape); the getClassFeatures rung still
    // covers a row that exists but omits focus_points.
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    if (!classLevel) {
        console.error('[CharSheet] Disciplined Survivor — no class_levels row matches the character level:', playerStats.name, playerStats.level);
    }
    const maxFocus = classLevel?.focus_points ?? getClassFeatures(playerStats)?.maxFocusPoints ?? 0;
    const currentFocus = Number(storedFocus ?? maxFocus);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
    // corrupt focusPoints bucket coerces to NaN through the ?? selector (which only
    // catches null/undefined — the ladder default leg is class-derived), and
    // `NaN <= 0` is FALSE — the gate below would PASS and spend NaN−1 into the
    // bucket (the PP130 root-cause shape). Two-operand: the absent face
    // legitimately falls back to the class ladder. Refuse loudly naming the
    // defect, ZERO writes, no W13=A refusal row (a data hole, not a player-facing
    // rules refusal — refusalLog.js law). Finite faces (numeric strings included)
    // untouched — this checks finiteness, not typeof.
    if (storedFocus != null && !Number.isFinite(currentFocus)) {
        console.error('[CharSheet] Refusing reroll spend — stored focusPoints bucket is not a finite number:', playerStats.name, storedFocus);
        return;
    }
    if (currentFocus <= 0) {
        // W13=A loud refusal (owner ruling 2026-11-30 fleet law; adjudication
        // 2026-12-27 #13): this leg used to `return` SILENTLY — the reroll click
        // at zero focus left no trace anywhere, unlike the auto lane's identical
        // gate. Mirror the handleDarkOnesLuck zero-uses leg below + the auto-lane
        // no_focus_points canon (autoRerollHandler.js:260-264 — same fleet reason
        // token): one '<feature>_refused' row + the infoPopup return contract.
        // ZERO writes. (The reroll trigger button carries NO remaining-pool offer
        // gate — DiceRollResult.jsx TRIGGER_BUTTON_SPECS — so this refusal is the
        // lane's only visible feedback.)
        logFeatureRefusal(campaignName, { featureName: 'Disciplined Survivor', characterName: playerStats.name, reason: 'no_focus_points', why: 'no Focus Points remaining.' });
        return infoPopup('Disciplined Survivor', 'Disciplined Survivor has no Focus Points remaining.');
    }
    setRuntimeValue(playerStats.name, 'focusPoints', currentFocus - 1, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Disciplined Survivor',
        description: `${playerStats.name} used Disciplined Survivor (1 Focus Point) to reroll a failed saving throw.${rollDetail}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[CharSheet] Error logging Disciplined Survivor reroll:', e); });
}

// QA 2026-11-06: one shape for "miss→hit converted" log copy — both
// conversion handlers (FT-007 Boon of Combat Prowess, Stroke of Luck attack
// face) end their ability_use description with this exact sentence so
// log-scanning tests/players match a single string. Feature-specific
// roll-detail prefixes (= N vs TARGET / d20 X → 20 (total A → B)) may
// legitimately differ; check/save conversions never append it.
const MISS_TO_HIT_CONVERSION = 'Miss converted to Hit.'

// B6-7 (#827 template applied per-site — the rolls[0]+||0 log-arithmetic
// family): the log face reads the MODE-SELECTED d20 — the face the popup
// displays and recomputes (computeFinalRoll: advantage → higher,
// disadvantage → lower, normal → first), not rolls[0]: the producer stamps
// BOTH raw dice under advantage/disadvantage (buildPopupData — rolls: [r1, r2])
// and rolls[0] can be the discarded one. The #33b no-fabrication gate keys on
// the raw die(s) the mode reads plus the bonus — computeFinalRoll's `|| 0`
// would launder a missing die into a fabricated 0 — and a dice-less popup
// returns null: the honest-omission signal (the site's action still happens,
// the log drops the arithmetic clause; never a fabricated "(0 + 0)"). The
// Lucky-reroll shape stamps a single die, which IS the selected face in any
// mode (the #827 template law) — normalized to 'normal' so the rerolled face
// is never laundered through a two-die min/max (under disadvantage
// computeFinalRoll's `|| 0` would fabricate a 0 for the absent second die).
// The strict RAW finiteness gate is load-bearing: computeFinalRoll passes raw
// values through, so a numeric-string die would concatenate ('10' + 9 =
// '109') instead of summing — the gate refuses rather than launders.
function resolvePopupLogFace(popupHtml) {
    const safeRolls = Array.isArray(popupHtml?.rolls) ? popupHtml.rolls : [];
    const mode = popupHtml?.luckyRerolled ? 'normal' : (popupHtml?.forcedMode || 'normal');
    const twoDieMode = mode === 'advantage' || mode === 'disadvantage';
    const readDice = twoDieMode ? [safeRolls[0], safeRolls[1]] : [safeRolls[0]];
    if (!(readDice.every(Number.isFinite) && Number.isFinite(popupHtml?.bonus))) {
        console.error(`[CharSheet] resolvePopupLogFace: popup carries no numeric d20/bonus (rolls: ${JSON.stringify(popupHtml?.rolls)}, bonus: ${JSON.stringify(popupHtml?.bonus)}) — log arithmetic omitted (no fabricated zeros)`);
        return null;
    }
    return { d20: computeFinalRoll(mode, safeRolls), bonus: popupHtml.bonus };
}

// FT-007 Boon of Combat Prowess: convert a missed attack roll into a hit,
// stamp the once-per-turn round latch (re-arms at the holder's next turn /
// round-wrap clears), rewrite the persisted last-attack records so hit-riders
// see the hit, and log the spend (mirrors the Stroke-of-Luck sibling —
// every automation resolution logs).
async function handleBoonOfCombatProwess(playerStats, campaignName, popupHtml) {
    const playerName = playerStats.name;
    // B6-7 (#827 template): the log's d20 is the MODE-SELECTED die (the
    // discarded-die read is gone); a dice-less popup keeps the AUTHORITATIVE
    // conversion (latch + record rewrite — the miss really was converted) but
    // the log drops the arithmetic clause instead of fabricating "(0 + 11)".
    const face = resolvePopupLogFace(popupHtml);
    const subject = popupHtml?.name || 'an attack roll';
    const targetNote = popupHtml?.targetName ? ` vs ${popupHtml.targetName}` : '';
    await markBoonOfCombatProwessUsed(playerName, campaignName);
    persistConvertedAttackHit(playerName, campaignName, popupHtml, 'Boon of Combat Prowess');
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Boon of Combat Prowess',
        description: face
            ? `${playerName} used Boon of Combat Prowess on ${subject}: d20 ${face.d20} + ${face.bonus} = ${face.d20 + face.bonus}${targetNote} — ${MISS_TO_HIT_CONVERSION}`
            : `${playerName} used Boon of Combat Prowess on ${subject}${targetNote} — ${MISS_TO_HIT_CONVERSION}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[CharSheet] Error logging Boon of Combat Prowess:', e); });
}

// 2024 Stroke of Luck turns the d20 FACE into a 20 — on an attack roll that
// is a natural 20 → crit the persisted records. Gated so the 5e twin ("turn
// the miss into a hit", non-crit by its own canonical wording), check/save
// conversions, and the Boon of Combat Prowess twin ("hit instead") never
// arm it. Extracted to keep handleStrokeOfLuck under the complexity ceiling.
function isStrokeConvertedNat20(playerStats, popupHtml) {
    return popupHtml?.hit === false && playerStats?.rules === '2024';
}

export async function handleStrokeOfLuck(playerStats, campaignName, popupHtml, featureKey) {
    if (!playerStats) return;
    if (featureKey === 'boonOfCombatProwess') {
        return handleBoonOfCombatProwess(playerStats, campaignName, popupHtml);
    }
    setRuntimeValue(playerStats.name, 'strokeOfLuckUsed', true, campaignName);
    // B6-7 (#827 template): the log's d20 is the MODE-SELECTED die; a dice-less
    // popup keeps the conversion (write + record rewrite above stand) and the
    // log drops the arithmetic clause instead of fabricating "d20 0 → 20".
    const face = resolvePopupLogFace(popupHtml);
    // Attack-roll face converts a MISS into a hit — flip the persisted records
    // too (guard inside the helper skips check/save conversions). On a 2024
    // host the converted face IS a natural 20 → crit side lands in both records
    // (the Done dispatch doubles the damage pool on the same channel).
    persistConvertedAttackHit(playerStats.name, campaignName, popupHtml, 'Stroke of Luck',
        isStrokeConvertedNat20(playerStats, popupHtml));
    const hitNote = popupHtml?.hit === false ? ` ${MISS_TO_HIT_CONVERSION}` : '';
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Stroke of Luck',
        description: face
            ? `${playerStats.name} used Stroke of Luck on ${popupHtml?.name || 'a D20 Test'}: d20 ${face.d20} → 20 (total ${face.d20 + face.bonus} → ${20 + face.bonus}).${hitNote}`
            : `${playerStats.name} used Stroke of Luck on ${popupHtml?.name || 'a D20 Test'}.${hitNote}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[CharSheet] Error logging Stroke of Luck:', e); });
}

export async function handleBardicInspiration(playerStats, campaignName, popupHtml, dieValue, dieSize) {
    if (!playerStats) return;
    const playerName = playerStats.name;
    const biDie = Number(dieValue);
    if (!Number.isFinite(biDie) || biDie <= 0) {
        console.error('[CharSheet] handleBardicInspiration: popup passed no rolled BI die value — aborting spend:', { dieValue, dieSize });
        return;
    }
    // B5-13 no-fallback law (the CharSheet.handlers sibling of the DRL :93
    // guard — the `|| 6` is GONE): a d6 default is not rule-defined, it is a
    // fabrication. Validate the resolved die (call arg, then the stored grant):
    // a valid die is used as-is; a corrupt/missing/non-positive die is a loud
    // refusal — no log, no grant-clear writes, no die math (zero writes).
    const biDieSize = Number(dieSize) || Number(getRuntimeValue(playerName, 'bardicInspirationDie', campaignName));
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(biDieSize) || biDieSize <= 0) {
        console.error('[CharSheet] handleBardicInspiration: no valid BI die size (call arg or stored grant) — refusing to fabricate a die:', { dieSize, biDieSize });
        return;
    }
    const dieSizeLabel = `d${biDieSize}`;
    const grantedBy = getRuntimeValue(playerName, 'bardicInspirationGrantedBy', campaignName) || 'unknown';
    const ph = popupHtml || {};
    const checkName = ph.name || 'Ability Check';
    // B6-7 (#827 template): the log's d20 is the MODE-SELECTED die; a dice-less
    // popup still spends + clears the grant (the action happened) and logs the
    // honest die fact WITHOUT the check-total arithmetic.
    const face = resolvePopupLogFace(ph);
    let description;
    if (face) {
        const modTotal = ph.bonus;
        const originalTotal = face.d20 + modTotal;
        const modifiedTotal = originalTotal + biDie;
        description = `${playerName} used Bardic Inspiration (1${dieSizeLabel}): +${modifiedTotal} to ${checkName} (d20 ${face.d20} + ${modTotal} = ${originalTotal} → ${modifiedTotal}). Inspiration granted by ${grantedBy}.`;
    } else {
        description = `${playerName} used Bardic Inspiration (1${dieSizeLabel}, rolled ${biDie}) on ${checkName}. Inspiration granted by ${grantedBy}.`;
    }
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Bardic Inspiration',
        description,
        dieValue: biDie,
        dieSize: dieSizeLabel,
        timestamp: Date.now(),
    });
    setRuntimeValue(playerName, 'bardicInspirationDie', null, campaignName);
    setRuntimeValue(playerName, 'bardicInspirationGrantedBy', null, campaignName);
}

export async function handleBiDefenseCombatSummary(playerStats, campaignName, { dieValue, newAc, willMiss }) {
    if (!playerStats) return;
    const cs = await loadCombatSummary(campaignName);
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const la = lastAttack;
    if (la) {
        la.effectiveAc = newAc;
        la.bardicInspirationDefense = { used: true, biRoll: dieValue, newEffectiveAc: newAc };
        if (willMiss) {
            la.hit = false;
            la.isAutoMiss = true;
        }
        storageService.default.set('combatSummary', cs, campaignName);
    }
}

function resolveBardicInspirationUses(biUsesRaw, playerStats) {
    if (typeof biUsesRaw === 'object' && biUsesRaw !== null) return biUsesRaw.current;
    if (biUsesRaw != null) return Number(biUsesRaw);
    return playerStats?._trackedResources?.bardicInspirationUses?.current ?? 0;
}

export async function handleBardicInspirationOffense(playerStats, campaignName, characters, dieValue, dieSize) {
    if (!playerStats) return;
    const playerName = playerStats.name;
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const la = lastAttack;
    const targetName = la?.targetName;
    const damageType = la?.damageType;
    // No-fallback law (charter Class A — fixpass#1055, the #1052 follow-on #3
    // sibling face): the `la?.damageType || 'Bludgeoning'` fabrication is
    // DELETED. The BI die is applied as damage THROUGH the resistance engine
    // (applyDamageToTarget below) — a fabricated type re-profiles every
    // resistance/immunity outcome and stamps a false type into the damage
    // breakdown. The lastAttack writers treat a missing damage type as an
    // honest null (check records carry none; attackPostProcessing
    // LAST_ATTACK_CONTEXT_DEFAULTS and the handleNpcSaveDamage/handleAutoMiss
    // writers stamp `damageType || null`) — when a target IS armed but the
    // record carries no type, the lane cannot honor its contract ("add the
    // number rolled to the attack's damage"): validate-first LOUD refusal,
    // ZERO writes (the uses decrement below never runs, the grant stays armed,
    // no damage, no combatSummary persist — a corrupt record is not a spent
    // die).
    if (targetName && !damageType) {
        console.error('[CharSheet.handlers] Refusing Combat Inspiration - Offense — lastAttack carries no damageType (a fabricated damage type is forbidden; the BI die would re-profile resistance on applied damage):', la);
        return;
    }
    const biUsesNum = resolveBardicInspirationUses(getRuntimeValue(playerName, 'bardicInspirationUses', campaignName), playerStats);
    if (biUsesNum > 0) {
        await setRuntimeValue(playerName, 'bardicInspirationUses', biUsesNum - 1, campaignName);
    }
    const cs = await loadCombatSummary(campaignName);
    const damageTypes = Array.isArray(damageType) ? damageType : [damageType];
    if (targetName) {
        // fixpass#630 (census :1163): ASYNC engine (applyDamage.js:1286) — un-awaited,
        // `if (applyResult)` saw a truthy Promise (dead gate: the persist fired even on
        // refusal). Awaited, the gate distinguishes refusal (null → skip).
        const applyResult = await applyDamageToTarget(cs, targetName, dieValue, damageTypes, { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
        if (applyResult) {
            storageService.default.set('combatSummary', cs, campaignName);
        }
    }
    setRuntimeValue(playerName, 'bardicInspirationDie', null, campaignName);
    setRuntimeValue(playerName, 'bardicInspirationCombatOptions', null, campaignName);
    setRuntimeValue(playerName, 'bardicInspirationGrantedBy', null, campaignName);
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Combat Inspiration - Offense',
        description: `${playerName} used Combat Inspiration - Offense, rolling ${dieValue} (d${dieSize}) bonus damage${targetName ? ` on ${targetName}` : ''}.`,
        biDieRoll: dieValue,
        timestamp: Date.now(),
    });
}

export async function handleEmpoweredSpell(playerStats, campaignName, characters, popupHtml, lastEventData) {
    if (!playerStats || !campaignName) return null;
    const result = await executeEmpoweredReroll({
        campaignName,
        playerStats,
        lastEvent: lastEventData,
        chaMod: popupHtml?.empoweredSpellChaMod || 0,
        characters,
    });
    if (result?.popupState?.result) {
        return result.popupState.result;
    }
    return null;
}

// fix#345: settle a signed reroll delta ("You must use the new rolls." —
// empoweredSpellService.js:261/:263 REPLACE semantics, implemented post-settle as a
// delta vs the already-applied rawDamage). A HIGHER reroll = extra damage owed
// to the DAMAGE lane (mirror choose-higher sibling handleSavageAttackerChoice:325);
// a LOWER reroll = refund of over-applied damage owed back through the HEAL lane —
// the damage lane loud-refuses negatives (applyDamage.js:985 fix#143), so refunds
// mirror the canonical rollback idiom damageRollback.js:76/:323 (applyHealingToTarget).
// Zero stays a verbatim no-op (fix#143 zero-preserved contract). Returns false when
// the positive-delta leg refuses (unresolvable damage type) — the caller aborts
// before the use-flag stamp / claim row / popup rewrite.
async function settleRerollDelta({ combatSummary, damageDifference, targetName, damageTypes, popupHtml, campaignName, characters, playerName, setPopupHtml }) {
    if (damageDifference > 0) {
        // Length check, NOT `||`: the upstream builder emits `[]` (truthy) for a
        // popup with no damageType — `||` dispatched it verbatim, and
        // applyDamageToTarget throws on an empty array ('damageTypes is
        // required'). Fallback = the popup's own authored type. No-fallback
        // law (charter Class A — the #1045/#1098 attack-lane family, the
        // handleSavageAttackerChoice twin below): the retired `|| 'Piercing'`
        // lane default is GONE. Both legs are authored (the puncture builder
        // stamps `damageTypes: [damageType]` from the popup's own type —
        // DiceRollResult.handlers.js:240; the popup type derives from the
        // attack row's damageType — equipment.json census: zero typeless), so
        // an unresolvable pair is corrupt-only: refuse LOUDLY with this file's
        // refusal idiom (logFeatureRefusal row + popup — the Savage Attacker
        // precedent), ZERO fabricated writes (no delta damage, no use-flag
        // stamp, no "Piercer - Puncture" claim row, no popup rewrite).
        const punctureDamageTypes = damageTypes?.length ? damageTypes : (popupHtml?.damageType ? [popupHtml.damageType] : null);
        if (!punctureDamageTypes) {
            console.error('[CharSheet] Refusing Piercer Puncture reroll delta — neither the puncture payload nor the popup carries a damage type (never fabricate):', targetName);
            logFeatureRefusal(campaignName, { featureName: 'Piercer - Puncture', characterName: playerName, reason: 'damage_type_missing', why: `the damage type of the reroll against ${targetName} could not be resolved` });
            setPopupHtml({ type: 'automation_info', name: 'Piercer - Puncture', description: `<b>Piercer - Puncture</b><br/>The reroll delta against ${targetName} could not be applied — the damage type could not be resolved. Nothing applied.` });
            return false;
        }
        applyDamageToTarget(combatSummary, targetName, damageDifference, punctureDamageTypes, { campaignName, characters, ignoreResistance: false, attackerName: playerName });
    } else if (damageDifference < 0) {
        applyHealingToTarget(combatSummary, targetName, -damageDifference, campaignName);
    }
    return true;
}

export async function handlePuncture({ playerStats, campaignName, characters, popupHtml, setPopupHtml, punctureData }) {
    if (!playerStats || !campaignName || !punctureData) return null;
    
    const playerName = playerStats.name;
    const usedKey = 'piercerPunctureUsedThisTurn';
    const used = getRuntimeValue(playerName, usedKey, campaignName);
    if (used) return null;
    
    const { rawDamage, targetName, damageTypes, originalRolls, newRolls, rerolledIndex, originalValue, newValue } = punctureData;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary || !targetName) return null;

    const damageDifference = newRolls.reduce((sum, r) => sum + r, 0) + (popupHtml?.modifier || 0) - rawDamage;

    // The settle leg owns the damage-type refusal (settleRerollDelta guard): an
    // unresolvable type aborts the whole puncture BEFORE the use-flag stamp /
    // claim row / popup rewrite — zero fabricated writes.
    const settled = await settleRerollDelta({ combatSummary, damageDifference, targetName, damageTypes, popupHtml, campaignName, characters, playerName, setPopupHtml });
    if (!settled) return null;

    await setRuntimeValue(playerName, usedKey, true, campaignName);
    
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Piercer - Puncture',
        description: `${playerName} used Piercer - Puncture: rerolled die ${rerolledIndex + 1} from ${originalValue} → ${newValue} (${originalRolls.join(', ')} → ${newRolls.join(', ')}).`,
        timestamp: Date.now(),
    });
    
    const newTotal = newRolls.reduce((sum, r) => sum + r, 0) + (popupHtml?.modifier || 0);
    const newFinalDamage = Math.max(0, newTotal);
    
    setPopupHtml({
        ...popupHtml,
        total: newTotal,
        adjustedTotal: newTotal,
        rolls: newRolls,
        finalDamage: newFinalDamage,
    });
    
    return {
        originalDice: originalRolls,
        newDice: newRolls,
        rerolledIndex,
        originalValue,
        newValue,
    };
}

export async function handleSavageAttacker({ playerStats, campaignName, savageData }) {
    if (!playerStats || !campaignName || !savageData) return null;

    const playerName = playerStats.name;
    const usedKey = '_Savage_Attacker_usedRound';
    const stored = getRuntimeValue(playerName, usedKey, campaignName);
    if (stored) return null;

    const { targetName, originalRolls, newRolls } = savageData;
    if (!targetName) return null;

    const originalTotal = originalRolls.reduce((s, r) => s + r, 0);
    const newTotal = newRolls.reduce((s, r) => s + r, 0);
    const better = newTotal > originalTotal;

    await setRuntimeValue(playerName, usedKey, true, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Savage Attacker',
        description: better
            ? `${playerName} used Savage Attacker against ${targetName}: rolled ${originalRolls.join(', ')} (${originalTotal}) then rerolled ${newRolls.join(', ')} (${newTotal}). Awaiting choice of which total to keep.`
            : `${playerName} used Savage Attacker against ${targetName}: rolled ${originalRolls.join(', ')} (${originalTotal}) then rerolled ${newRolls.join(', ')} (${newTotal}) — kept original total ${originalTotal}.`,
        timestamp: Date.now(),
    });

    return {
        original: originalRolls.join(', '),
        rerolled: newRolls.join(', '),
        originalTotal,
        newTotal,
        better,
        awaitingChoice: better,
    };
}

function buildSavageRerollPopup(popupHtml, popupTotal, newRolls, damageDelta) {
    const updatedPopup = {
        ...popupHtml,
        total: popupTotal,
        adjustedTotal: popupTotal,
        rolls: newRolls,
    };
    if (popupHtml?.finalDamage !== undefined) updatedPopup.finalDamage = popupHtml.finalDamage + damageDelta;
    if (popupHtml?.targetCurrentHp !== undefined) updatedPopup.targetCurrentHp = popupHtml.targetCurrentHp - damageDelta;
    return updatedPopup;
}

export async function handleSavageAttackerChoice({ playerStats, campaignName, characters, popupHtml, setPopupHtml, choiceData }) {
    if (!playerStats || !campaignName || !choiceData) return null;

    const playerName = playerStats.name;
    const { keep, originalRolls, newRolls, rawDamage, targetName, damageTypes } = choiceData;

    const originalTotal = originalRolls.reduce((s, r) => s + r, 0);
    const newTotal = newRolls.reduce((s, r) => s + r, 0);

    if (keep === 'reroll' && newTotal > originalTotal) {
        const combatSummary = await getCombatContext(campaignName);
        if (!combatSummary || !targetName) return null;

        // FT-069: rawDamage is the popup total (adjustedTotal — flat mod and
        // mastery/feature riders baked in) and was already applied to the
        // target. The reroll swaps only the weapon dice, so the delta to
        // apply on top must be dice-vs-dice, never dice+mod vs rawDamage.
        const damageDifference = newTotal - originalTotal;
        if (damageDifference > 0) {
            // Same length-check leg as settleRerollDelta: the builder's `[]`
            // no-type shape is truthy, so the fallback only fires on an
            // ABSENT/empty types array — then the popup's own authored type.
            // No-fallback law (charter Class A — the #1045/#1098 attack-lane
            // family): the retired `|| 'Slashing'` lane default is GONE. Both
            // legs are authored (the choice builder stamps `damageTypes:
            // [damageType]` from the popup's own type — DiceRollResult.handlers
            // .js; the popup type derives from the attack row's damageType —
            // equipment.json census: zero typeless), so an unresolvable pair
            // is corrupt-only: refuse LOUDLY with this file's refusal idiom
            // (logFeatureRefusal row + popup — the handleTacticalMind
            // precedent), ZERO fabricated writes (no delta damage, no
            // "kept reroll" claim row, no popup rewrite).
            const rerollDamageTypes = damageTypes?.length ? damageTypes : (popupHtml?.damageType ? [popupHtml.damageType] : null);
            if (!rerollDamageTypes) {
                console.error('[CharSheet] Refusing Savage Attacker reroll delta — neither the choice payload nor the popup carries a damage type (never fabricate):', targetName);
                logFeatureRefusal(campaignName, { featureName: 'Savage Attacker', characterName: playerName, reason: 'damage_type_missing', why: `the damage type of the reroll against ${targetName} could not be resolved` });
                setPopupHtml({ type: 'automation_info', name: 'Savage Attacker', description: `<b>Savage Attacker</b><br/>The reroll delta against ${targetName} could not be applied — the damage type could not be resolved. Nothing applied.` });
                return null;
            }
            applyDamageToTarget(combatSummary, targetName, damageDifference, rerollDamageTypes, { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
        }

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Savage Attacker',
            description: `${playerName} kept Savage Attacker reroll total ${newTotal} over original ${originalTotal} (+${Math.max(0, damageDifference)} damage to ${targetName}).`,
            timestamp: Date.now(),
        });

        const newPopupTotal = rawDamage + Math.max(0, damageDifference);
        setPopupHtml(buildSavageRerollPopup(popupHtml, newPopupTotal, newRolls, Math.max(0, damageDifference)));

        return { kept: 'reroll', damageDifference };
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Savage Attacker',
        description: `${playerName} kept original Savage Attacker total ${originalTotal} (reroll was ${newTotal}). No damage change.`,
        timestamp: Date.now(),
    });

    return { kept: 'original', damageDifference: 0 };
}

function extractTacticalMindRoll(popupHtml) {
    return {
        checkName: popupHtml?.name || 'Ability Check',
        // B6-7 (#827 template): the check's d20 + bonus read is the shared
        // MODE-SELECTED face (null = the dice-less honest-omission signal —
        // never a fabricated 0); the d10 boost rides RAW (the `|| 0`
        // fabrication is gone) and is finiteness-gated at the use site.
        face: resolvePopupLogFace(popupHtml),
        dieValue: popupHtml?.tacticalMindDie,
    };
}

export async function handleTacticalMind(playerStats, campaignName, popupHtml, setPopupHtml) {
    if (!playerStats) return;
    const playerName = playerStats.name;
    const { checkName, face, dieValue } = extractTacticalMindRoll(popupHtml);
    const boostDie = Number(dieValue);
    const boostHonest = Number.isFinite(boostDie) && boostDie > 0;

    // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
    // the hand-rolled 'attempted … — refused:' ability_use rows are GONE — each
    // refusal path logs one fleet <feature-slug>_refused row via logFeatureRefusal
    // (twin: tacticalMindHandler.js's three paths) alongside its byte-identical
    // popup (static import — the #788 dynamic-import fence is retired, see the
    // import block).
    const showRefusalPopup = (reason) => {
        if (setPopupHtml) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Tactical Mind',
                description: `<b>Tactical Mind</b><br/>${reason}`,
            });
        }
    };

    // B6-7: the natural-20 leg keys on the MODE-SELECTED face — a dice-less
    // popup can claim neither way (no fabricated 20, no fabricated non-20), so
    // there the declared-success leg alone gates.
    if (popupHtml?.success === true || (face !== null && face.d20 === 20)) {
        // The check already succeeded (or came up a natural 20) — Tactical Mind
        // only applies to a FAILED check. 'check_already_succeeded' is the honest
        // merged token: natural_20_no_bonus does NOT cover the success===true leg
        // (a 19 can succeed with a big bonus). Nothing spent — the spend is below.
        showRefusalPopup('Tactical Mind can only be used when the ability check fails.');
        logFeatureRefusal(campaignName, { featureName: 'Tactical Mind', characterName: playerName, reason: 'check_already_succeeded', why: 'the ability check already succeeded — this feature can only be used when the check fails.' });
        return;
    }
    // S285 convergence (darkOnesLuck twin — handleDarkOnesLuck below reads
    // `storedUses ?? maxUses`): an UNSEEDED bucket is a legitimate mid-session-add
    // state (#1317), NOT zero uses — it absorbs the BOOK-GRANTED pool
    // (computeSecondWindMax: 5e Fighter = 1 use at every level; 2024 reads the
    // disk second_wind ladder), so a mid-session-add Fighter is never refused
    // with the book-untrue 'No Second Wind uses remaining'. A STORED zero stays
    // zero — CLA-352 never auto-refills a zeroed pool.
    const currentUses = Number(getRuntimeValue(playerName, 'secondWindUses', campaignName) ?? computeSecondWindMax(playerStats));
    if (!(currentUses > 0)) {
        // CLA-352 zero-uses face — token/why twin: tacticalMindHandler.js:44.
        showRefusalPopup('No Second Wind uses remaining.');
        logFeatureRefusal(campaignName, { featureName: 'Tactical Mind', characterName: playerName, reason: 'no_uses_remaining', why: 'no Second Wind uses remaining (recharges on a Short or Long Rest).' });
        return;
    }

    // CLA-352: expend only if the boosted total succeeds (GM adjudication,
    // mirrors the verified Psi-Bolstered Knack flow — sheet checks carry no DC).
    const succeeded = popupHtml?.tacticalSuccess === true;
    if (succeeded) {
        await setRuntimeValue(playerName, 'secondWindUses', currentUses - 1, campaignName);
    }
    // B6-7 honest-omission face: the (d20 ... → ...) parenthetical needs BOTH
    // the honest mode-selected face and the honest d10 boost; the +N clause
    // needs the boost alone. Each cluster drops independently when its operand
    // is not honest — the spend + outcome facts always stand (the GM declared).
    const boostClause = boostHonest ? `+${boostDie} to ${checkName}` : checkName;
    const arithmeticClause = (face !== null && boostHonest)
        ? ` (d20 ${face.d20} + ${face.bonus} = ${face.d20 + face.bonus} → ${face.d20 + face.bonus + boostDie})`
        : '';
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: 'Tactical Mind',
        description: `${playerName} used Tactical Mind: ${boostClause}${arithmeticClause}. ${succeeded ? 'Check succeeded — Second Wind use expended.' : 'Check still failed — Second Wind use not expended.'}`,
        d10Roll: dieValue,
        timestamp: Date.now(),
    });
}

function darkOnesLuckRollInfo(popupHtml) {
    return {
        rollName: popupHtml?.name || 'Ability Check',
        // B6-7 (#827 template): the check's d20 + bonus read is the shared
        // MODE-SELECTED face (null = the dice-less honest-omission signal —
        // never a fabricated 0); the wrapper-supplied d10 rides RAW (the
        // `|| 0` fabrications are gone) and is finiteness-gated at the use
        // site. One content-locate fixes the whole :538-540 read family.
        face: resolvePopupLogFace(popupHtml),
        luckValue: popupHtml?.darkOnesLuckValue,
    };
}

export async function handleDarkOnesLuck(playerStats, campaignName, popupHtml) {
    if (!playerStats) return;
    const playerName = playerStats.name;
    const usesKey = 'darkOnesLuckUses';
    // Max uses — ruleset-split onto the rules-true seed (fix#346; the
    // trackedResources.js addFiendBlessing seed is canonical): the 5e row
    // ("...until you finish a short or long rest") seeds EXACTLY ONE use —
    // NO CHA pool; the 2024 row ("Uses = Charisma modifier (minimum once)")
    // is the ONLY ruleset that scales by CHA.
    const chaMod = playerStats.abilities?.find(a => a.name === 'Charisma')?.bonus || 0;
    const maxUses = playerStats.rules === '2024' ? Math.max(1, chaMod) : 1;
    const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(storedUses ?? maxUses);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a corrupt
    // darkOnesLuckUses bucket coerces to NaN through the ?? selector (which only catches
    // null/undefined), and `NaN <= 0` is FALSE — the gate below would PASS and spend
    // NaN−1 into the bucket (the PP130 root-cause shape). Single-operand: the default
    // leg maxUses (constant 1 on 5e; the `|| 0`-coerced CHA clamp on 2024) is
    // class-derived and provably finite, so non-finite can ONLY be a corrupt stored
    // bucket. Refuse loudly naming the defect, console-only, ZERO writes, no
    // W13=A refusal row (a data hole, not a player-facing rules refusal). Finite
    // faces (numeric strings included) untouched.
    if (!Number.isFinite(currentUses)) {
        console.error('[CharSheet] Refusing uses spend — stored darkOnesLuckUses bucket is not a finite number:', playerName, storedUses);
        return;
    }
    if (currentUses <= 0) {
        // Q14 (#732 family) W13 alignment: this leg used to `return` SILENTLY —
        // the luck-row click at zero uses left no trace anywhere, unlike the
        // handler's own zero-uses face (loud since W13=G12c). Mirror it: one
        // '<feature>_refused' row with the same reason/why shape (per-ruleset
        // rest name — the #586 conditional idiom the handler keys on) + the
        // handler's infoPopup return contract. ZERO writes. (Static imports —
        // the #788 dynamic-import fence is retired, see the import block.)
        const restName = playerStats.rules === '2024' ? 'a Long Rest' : 'a Short or Long Rest';
        logFeatureRefusal(campaignName, {
            featureName: "Dark One's Own Luck",
            characterName: playerName,
            reason: 'no_uses_remaining',
            why: `no uses remaining (recharges on ${restName}).`,
        });
        return infoPopup("Dark One's Own Luck", `Dark One's Own Luck has no uses remaining. Recharges on ${restName}.`);
    }
    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
    const { rollName, face, luckValue } = darkOnesLuckRollInfo(popupHtml);
    const luckDie = Number(luckValue);
    const luckHonest = Number.isFinite(luckDie) && luckDie > 0;
    // B6-7 honest-omission face: the (d20 ... → ...) parenthetical needs BOTH
    // the honest mode-selected face and the honest wrapper-supplied d10; the
    // +1d10(N) clause needs the d10 alone. Each cluster drops independently —
    // the spend + uses-remaining facts always stand (the use happened).
    const boostClause = luckHonest ? `+1d10(${luckDie}) to ${rollName}` : rollName;
    const arithmeticClause = (face !== null && luckHonest)
        ? ` (d20 ${face.d20} + ${face.bonus} = ${face.d20 + face.bonus} → ${face.d20 + face.bonus + luckDie})`
        : '';
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: "Dark One's Own Luck",
        description: `${playerName} used Dark One's Own Luck: ${boostClause}${arithmeticClause}. Uses remaining: ${currentUses - 1}/${maxUses}.`,
        timestamp: Date.now(),
    });
}

async function adjustInitiativeTrackerForManeuver(campaignName, playerName, newTotal) {
    const cs = await loadCombatSummary(campaignName);
    if (!cs) return;
    const creature = cs.creatures.find(
        c => c.type === 'player' && c.name === playerName
    );
    if (!creature) return;
    creature.initiative = String(newTotal);
    // Maneuver adjust is not a rejoin landing — void any leftover arrival tie
    // key (creaturePresence.js seam law, 2026-12-09).
    clearInitiativeArrival(creature);
    cs.creatures.sort((a, b) => b.initiative - a.initiative);
    console.error('[CharSheet initiative adjust] set activeCreatureName:', cs.creatures[0]?.name);
    storageService.default.set('combatSummary', cs, campaignName);
}

// Q12 manual-popup Combat Superiority FULL PARITY (owner ruling 2026-12-19):
// the manual lane's executor routes through the canonical maneuver-die
// machinery — checkSuperiorityDice gate (Relentless-aware hasDiceRemaining),
// rollManeuverDie (the CLA-286 Relentless latch + the level-table die size),
// expendSuperiorityDie (expendedDie-gated spend) — the no-latch-duplication
// law: NEVER re-implement the die face here. The retired ad-hoc faces: the
// client-side Math.random roll (DiceRollResult.handlers.js) and the direct
// `superiorityDice - 1` decrement below are GONE; the dice-log row lands like
// the automated lane's (executeSkillCheckManeuver idiom: `Used ${name}.
// ${dieDescription} ...` with the canonical dieDescription — the Relentless
// copy rides verbatim). PP107/#337 retroactive-landing leg (DESIGN verdict):
// the skill-check bonus lands retroactively on the popup check — the display
// + log carry `oldTotal → newTotal` (the pinned retroactive-lane design); NO
// pendingSkillCheckBonus write (arming the NEXT check would double-dip a
// consumed die) and no lane rewrites a logged check total. The honest roll
// RETURNS so the popup lane's result row lands from one arithmetic source.
// DYNAMIC import of the canonical utils (the #788 precedent): a STATIC import
// would drag the utils graph into every suite that mocks the
// combatSuperiorityHandler re-export layer (collection-time failures —
// fixpass#770 class); the handler is async and in production the module is
// already loaded (CharSheet.handlers.js → combatSuperiorityHandler.js →
// executeManeuver.js → combatSuperiorityUtils.js), so this resolves from the
// module cache at the one moment the executor needs it.
export async function handleSuperiorityManeuver({ playerStats, campaignName, setPopupHtml, popupHtml, maneuverName }) {
    if (!playerStats) return null;
    try {
        const allManeuvers = await getManeuversForRules(playerStats.rules || '2024');
        const maneuver = allManeuvers.find(m => m.name === maneuverName);
        if (!maneuver) return null;

        // B6-7 (#827 template — the adjudication's "Precision Attack CHECK
        // face" cite, content-located): the adjusted-total base reads the
        // MODE-SELECTED die via the shared face helper, never rolls[0] (the
        // discarded-die read) and never the `+ (ph.bonus || 0)` NaN face. The
        // gate sits BEFORE the spend (the PP102 die-state-gate idiom + the
        // #33b unreachable-from-producers loud refusal): a dice-less popup is
        // a corrupt face — refusing here rolls nothing (rollManeuverDie's
        // CLA-286 Relentless latch stays untouched), spends nothing, logs
        // nothing, and the null return is the lane's established refusal
        // signal (DiceRollResult.handlers.js: "nothing expended, the maneuver
        // stays offered").
        const face = resolvePopupLogFace(popupHtml);
        if (face == null) return null;

        const { superiorityDice, hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);
        if (!hasDiceRemaining) {
            // S262 (refusal-row family closure): a genuine dice-exhaustion
            // refusal at press (the spend sits below). Canonical refusal face
            // (buildNoDiceRemainingPopup copy — single source) on the lane's own
            // popup channel; token 'no_dice_remaining' REUSED — the fleet
            // dice-exhaustion canon (the maneuver lane's landed confirm-spend
            // twin executeActionManeuvers.js:80); why rides the popup copy
            // first-letter-lowercased. Row before the popup; ZERO game-state
            // writes (the null return keeps the maneuver offered).
            logFeatureRefusal(campaignName, {
                featureName: maneuverName,
                characterName: playerStats.name,
                reason: 'no_dice_remaining',
                why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
            });
            setPopupHtml(buildNoDiceRemainingPopup(maneuverName).payload);
            return null;
        }

        const { dieValue, dieDescription, expendedDie, superiorityDieSize } = rollManeuverDie(maneuver, playerStats, campaignName);
        await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);

        const ph = popupHtml || {};
        const skillName = ph.name || 'Ability Check';
        const oldTotal = face.d20 + face.bonus;
        const newTotal = oldTotal + dieValue;

        // Update initiative tracker if this was an initiative roll
        if (skillName === 'Initiative' || ph.rollType === 'initiative') {
            await adjustInitiativeTrackerForManeuver(campaignName, playerStats.name, newTotal);
            window.dispatchEvent(new CustomEvent('initiative-rolled', {
                detail: { characterName: playerStats.name, roll: newTotal },
            }));
        }

        const logEntry = {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuverName,
            description: `Used ${maneuverName} on ${skillName} check. ${dieDescription} Adjusted total: ${oldTotal} → ${newTotal}.`,
        };

        // Show result popup — canonical dieDescription (Relentless copy rides)
        const desc = `<b>${maneuverName}</b><br/>${dieDescription}<br/>${skillName}: ${oldTotal} → <b>${newTotal}</b> (+${dieValue})`;
        setPopupHtml({
            type: 'automation_info',
            name: maneuverName,
            description: desc,
        });

        try {
            await addEntry(campaignName, logEntry);
        } catch (e) {
            console.error('[CharSheet] Error logging superiority maneuver:', e);
        }

        return { maneuverName, dieValue, superiorityDieSize, newTotal };
    } catch (e) {
        console.error('[CharSheet] Superiority maneuver execution failed:', e);
        return null;
    }
}

function refusePsiBolsteredKnack(campaignName, name, popupName, popupHtml, setPopupHtml) {
    console.error('[CharSheet] Psi-Bolstered Knack refused in ineligible context:', { checkName: popupHtml?.name, rollType: popupHtml?.rollType, success: popupHtml?.success });
    if (setPopupHtml) {
        setPopupHtml({
            type: 'automation_info',
            name: 'Psi-Bolstered Knack',
            description: '<b>Psi-Bolstered Knack</b><br/>Psi-Bolstered Knack only applies when you fail a proficient skill or tool check.',
        });
    }
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: name,
        abilityName: 'Psi-Bolstered Knack',
        description: `${name} attempted Psi-Bolstered Knack on ${popupName} — refused: Psi-Bolstered Knack only applies when you fail a proficient skill or tool check.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[CharSheet] Error logging Psi-Bolstered Knack refusal:', e); });
}

// Returns whether a point was ACTUALLY expended (zero-energy success expends nothing).
async function expendPsiEnergyOnSuccess(campaignName, name, success, playerStats) {
    if (!success) return false;
    // Absorbing read (S279 census — the A3 canonical resolver shape, the
    // hitResolution.js Homing Strikes twin): an ABSENT bucket is the
    // legitimate unseeded state (#1317 mid-session add), so fall back to the
    // book-granted pool — never a fabricated 0 that turns a mid-session
    // Soulknife's Knack success into a free, unexpended roll.
    const defaultMax = playerStats._trackedResources?.psionicEnergy?.max ?? 0;
    const currentEnergy = Number(getRuntimeValue(name, 'psionicEnergy', campaignName) ?? defaultMax);
    if (currentEnergy > 0) {
        await setRuntimeValue(name, 'psionicEnergy', currentEnergy - 1, campaignName);
        return true;
    }
    return false;
}

// The Knack base-total read — the check's logged-total base (mode-selected
// d20 + bonus). Shared by the B6-8 roll leg + the declare leg so BOTH land
// from ONE arithmetic site (the #360/#361 complexity-ratchet extraction idiom
// — the stage-1 branch pushed handlePsiBolsteredKnack past complexity:15; the
// baseline is NEVER raised). B6-7 (#827 template) landed the rolls[0]+||0
// replacement here — the ONE content-locate the B6-8 handoff sequenced: the
// base is the MODE-SELECTED face via resolvePopupLogFace; null = the dice-less
// honest-omission signal (never a fabricated 0 base).
function psiKnackBaseTotal(popupHtml) {
    const face = resolvePopupLogFace(popupHtml);
    return face ? face.d20 + face.bonus : null;
}

export async function handlePsiBolsteredKnack({ playerStats, campaignName, popupHtml, dieValue, dieSize, success, setPopupHtml }) {
    if (!playerStats) return;
    const name = playerStats.name;
    const popupName = popupHtml?.name || 'Ability Check';

    const isIneligibleContext = popupHtml?.success === true
        || !isProficientSkillOrToolCheck(playerStats, popupHtml?.name);
    if (isIneligibleContext) {
        refusePsiBolsteredKnack(campaignName, name, popupName, popupHtml, setPopupHtml);
        return;
    }

    // B6-8 (owner ruling 2026-12-20 — the #791/Q12 template): the ROLL leg.
    // The popup lane dispatches with NO die value — nothing rolls client-side
    // anymore — and the executor rolls the Psionic Energy die through the
    // canonical lane (evaluateAutoExpression('psionic_energy_die') — the idiom
    // every automated psionic handler rides: psionicStrikeHandler /
    // psychicTeleportationHandler / protectiveFieldHandler) and RETURNS the
    // honest roll so the popup's result row lands from ONE arithmetic source
    // (the retroactive popup total IS the logged total). No expend, no log
    // here — the outcome is undetermined until the GM declares (the sheet
    // check carries no DC; the energy spends only if the boosted total
    // succeeds). The DECLARE leg below carries the rolled dieValue and runs
    // the spend + log. (Static import — the #788 graph-drag fence is retired;
    // see the import block.)
    if (dieValue === undefined) {
        // B6-7: the base gate sits BEFORE the canonical roll — a dice-less
        // popup refuses (the helper already console.error'd) with Math.random
        // never called, nothing written; the falsy return is
        // the lane's refusal contract (B6-8: "falsy result = refusal — no row,
        // nothing expended, offer stays").
        const baseTotal = psiKnackBaseTotal(popupHtml);
        if (baseTotal == null) return undefined;
        const psionicDieSize = evaluateAutoExpression('psionic_energy_die', playerStats);
        const rolledDie = Math.floor(Math.random() * psionicDieSize) + 1;
        return { dieValue: rolledDie, dieSize: psionicDieSize, newTotal: baseTotal + rolledDie };
    }

    // DECLARE leg: the GM declared the outcome — spend (only on success) +
    // log the executor's own rolled values. The base-total read is the shared
    // psiKnackBaseTotal helper (ONE arithmetic site for both legs).
    const oldTotal = psiKnackBaseTotal(popupHtml);
    const newTotal = oldTotal == null ? null : oldTotal + dieValue;

    const energyExpended = await expendPsiEnergyOnSuccess(campaignName, name, success, playerStats);

    // Honest-state law (#49 fourth-arm / #1517 family): prose describes truth —
    // at zero energy nothing was expended (siblings: 'No HP Change',
    // 'No Psionic Energy remaining. Recharges on a Short or Long Rest.').
    const outcome = success
        ? (energyExpended ? ' — Succeeded, energy expended' : ' — Succeeded, no Psionic Energy remaining to expend')
        : ' — Still failed, energy not expended';
    // B6-7 honest-omission face: the total clause needs the honest base; the
    // rolled-die + outcome facts always stand (the GM declared; the spend
    // follows the declaration). A dice-less popup here is unreachable in
    // production (the stage-1 roll leg refuses first — no rolled die reaches
    // the declare dispatch), but the face never fabricates a 0 base either way.
    const totalClause = oldTotal == null ? popupName : `${popupName}: ${oldTotal} → <b>${newTotal}</b> (+${dieValue})`;
    const desc = `<b>Psi-Bolstered Knack</b><br/>Rolled d${dieSize} for ${dieValue}.<br/>${totalClause}${outcome}`;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: name,
        abilityName: 'Psi-Bolstered Knack',
        description: desc,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[CharSheet] Error logging Psi-Bolstered Knack:', e); });
}
