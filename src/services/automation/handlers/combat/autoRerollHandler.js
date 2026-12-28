import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { automationInfoPopup } from '../../../shared/popupResponse.js';
import { infoPopup } from '../../common/infoPopup.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getClassFeatures } from '../../../../services/character/classFeatures.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';

// B5-13 no-fallback resolver (fixpass#1259): the retired `?? 2` default
// FABRICATED 2 Channel Divinity uses on any row that authors none — levels the
// book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd) received
// a fake grant. Absent authorship is a corrupt row, not a grant: loud
// console.error + honest refusal (max 0 → the exhaustion gate refuses with
// no_channel_divinity_charges, zero writes). Never fabricate.
function resolveMaxChannelDivinityCharges(playerStats) {
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
    if (authoredCharges == null) {
        console.error('[autoRerollHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
        return 0;
    }
    return authoredCharges;
}

// fixpass#1147 (S82 — the #1142 face [a] outcome-faithful #661 shape, Class C
// twin of reactionBonusHandler's landed restoreTypelessReversalStamp): after
// a TYPELESS apply the engine stamps the campaign lastAttack record VERBATIM
// (buildLastAttackUpdate, applyDamage.js:218) — the bare [undefined] single-
// entry apply array would persist as damageTypes: [null], a shape #658
// forbids ("honest, never [null]") that the Thought Shield reader crashes on
// (reactionDamageHandler.js:1309). The typeless face restores the honest []
// record after the apply (the #661 AOE-summary overwrite shape); typed faces
// get zero extra calls — byte-identical.
async function restoreTypelessRerollStamp(campaignName, targetName) {
    const record = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (record) {
        await setRuntimeValue('campaign', 'lastAttack', { ...record, damageTypes: [] }, campaignName);
    } else {
        console.error('[autoReroll] Typeless reroll record read-back missing — the lastAttack damageTypes stamp could not be restored to honest []:', targetName);
    }
}

async function applyMissTurnedHitDamage({ campaignName, attackEvent, playerStats, characterName, logName }) {
    const damageFormula = attackEvent.damageFormula;
    if (!damageFormula) return;
    const damageResult = rollExpression(damageFormula);
    if (!damageResult || damageResult.total <= 0) return;
    const cs = await getCombatContext(campaignName);
    const characters = [playerStats];
    try {
        // fix#337S-LIVE (a): options were SCRAMBLED one slot ({campaignName: characters,
        // characters: false, ignoreResistance: characterName}) — the array landed in the
        // campaign slot and a truthy name in ignoreResistance BYPASSED resistance.
        // Contract: applyDamage.js:1023 { campaignName, characters, ignoreResistance = false,
        // attackerName = null, ... }. Unscrambled + result-read law fix#116: await so
        // appliedDmg.finalDamage (:34) is the real number, rejection lands in catch(:37),
        // and the damage log cannot race ahead of combatSummary persistence (applyDamage.js:1082).
        // fixpass#1147 (S82 — the #658/#661 honest-absence idiom): the
        // `[attackEvent.damageType || 'unknown']` fabrication is RETIRED. A real
        // type rides byte-identically; an ABSENT type rides as the bare
        // single-entry array, which the engine's classifyDamageTypeDetails skips
        // (applyDamage.js:66) — nothing resists "nothing", mechanically identical
        // to the old fabricated 'unknown'. NEVER pass the filter(Boolean) empty
        // list through this seam: the engine THROWS on an empty damageTypes
        // (computeDamageAfterResistancesWithDetails, applyDamage.js:82). The
        // typeless face restores the honest [] record after the apply (the #661
        // overwrite shape — see restoreTypelessRerollStamp), and the damage log
        // row stamps the honest null absence (the fleet's single-type-field
        // null idiom — damageRollback.js:193 / savePrompt.js:76 / the engine's
        // own primaryDamageType stamp, applyDamage.js:214), never 'unknown'.
        const appliedDmg = await applyDamageToTarget(cs, attackEvent.targetName, damageResult.total, [attackEvent.damageType], { campaignName, characters, ignoreResistance: false, attackerName: characterName });
        if (appliedDmg) {
            if (!attackEvent.damageType) {
                await restoreTypelessRerollStamp(campaignName, attackEvent.targetName);
            }
            addEntry(campaignName, {
                type: 'roll',
                characterName,
                rollType: 'damage',
                name: logName,
                formula: damageFormula,
                rolls: damageResult.rolls,
                total: damageResult.total,
                modifier: damageResult.modifier,
                damageType: attackEvent.damageType || null,
                targetName: attackEvent.targetName,
                finalDamage: appliedDmg.finalDamage,
            }).catch((e) => { console.error("[autoReroll] Damage log error:", e); });
        }
    } catch (e) {
        console.error('[autoReroll] applyDamageToTarget failed:', e);
    }
}

function describeAttackRerollOutcome(hit, modifiedHit) {
    const label = modifiedHit == null ? 'N/A' : modifiedHit ? 'HIT' : 'MISS';
    if (hit === true) return { label, text: `<br/><i>Attack already hit — no effect.</i>`, missTurnedHit: false };
    if (hit === false && modifiedHit === true) return { label, text: `<br/><i>Miss turned into a hit!</i>`, missTurnedHit: true };
    if (hit === false && modifiedHit === false) return { label, text: `<br/><i>Still a miss.</i>`, missTurnedHit: false };
    return { label, text: '', missTurnedHit: false };
}

async function handleAttackRoll({ action, bonus, lastAttack, playerStats, campaignName, skipDamageRoll = false }) {
    const auto = action.automation;
    if (!lastAttack || lastAttack.rollType !== 'attack') {
        // W13=A refusal row (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet
        // idiom): this popup-only guard now logs the fleet <feature-slug>_refused
        // row alongside its byte-identical popup (twin token: illusorySelfHandler's
        // no_recent_attack). DEAD-LEGEND caveat: every router caller gates freshness
        // (isFreshPlayerRoll / homingStrikeRefusal / findAllyMissedAttack) BEFORE
        // entering, so this guard is defense-in-depth — unreachable via handle()
        // (miscPaths honest-gaps note); the row is the fleet-shape safety net, not
        // a live table event. Nothing spent — the spend legs sit downstream.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_recent_attack', why: 'no recent attack roll found. This feature can only be used shortly after an attack roll.' });
        return infoPopup(action.name, `No recent attack roll found. This feature can only be used shortly after an attack roll.`, auto);
    }

    const { d20, bonus: atkBonus, targetAc, effectiveAc, hit } = lastAttack;
    // effectiveAc-precedence (item #15 unification): the reroll verdict faces the
    // EFFECTIVE AC the attack faced (cover/slow/warding folded in — the
    // resolver's adjudicated AC); targetAc is the base fallback when no effective
    // value is present. Same precedence as the rerollAttackLeg/handleHomingStrikes
    // legs and the bardic/psionic log lines.
    const ac = effectiveAc ?? targetAc;
    const modifiedD20 = d20 + bonus;
    const modifiedTotal = modifiedD20 + atkBonus;
    const modifiedHit = ac != null ? (modifiedTotal >= ac) : null;
    const acLabel = ac != null ? ac : '—';
    const outcome = describeAttackRerollOutcome(hit, modifiedHit);

    let description = `<b>${action.name}</b><br/>`;
    description += `Bonus: +${bonus}<br/>`;
    description += `Attack roll: d20(${d20}) + ${atkBonus} = ${d20 + atkBonus} vs AC ${acLabel} → <b>${hit ? 'HIT' : 'MISS'}</b><br/>`;
    description += `Modified: d20(${modifiedD20}) + ${atkBonus} = ${modifiedTotal} vs AC ${acLabel} → <b>${outcome.label}</b><br/>`;
    description += outcome.text;

    if (outcome.missTurnedHit && !skipDamageRoll) {
        await applyMissTurnedHitDamage({ campaignName, attackEvent: lastAttack, playerStats, characterName: playerStats.name, logName: action.name });
    }

    // ledger #21 Design I — the reroll COMMITTED (the calling sublane spends its
    // resource before returning this face); the resolution marker charges the
    // reaction at CharReactions' result seam.
    return infoPopup(action.name, description, auto, { resolved: true });
}

function handleAbilityCheck(action, bonus, lastAttack, campaignName, playerName) {
    const auto = action.automation;
    const isCheck = lastAttack?.rollType === 'check' || lastAttack?.rollType === 'skill';
    if (!isCheck) {
        // W13=A refusal row (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet
        // idiom): this popup-only guard now logs the fleet <feature-slug>_refused
        // row alongside its byte-identical popup (twin token: tacticalMindHandler's
        // no_recent_check). DEAD-LEGEND caveat: every router caller gates freshness
        // (isFreshPlayerRoll abilityFresh) BEFORE entering, so this guard is
        // defense-in-depth — unreachable via handle() (miscPaths honest-gaps note);
        // the row is the fleet-shape safety net, not a live table event. Nothing
        // spent — the spend legs sit downstream.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_check', why: 'no recent ability check found. This feature can only be used shortly after an ability check.' });
        return infoPopup(action.name, `No recent ability check found. This feature can only be used shortly after an ability check.`, auto);
    }

    const { d20, bonus: checkBonus, checkName } = lastAttack;
    const originalTotal = d20 + checkBonus;
    const modifiedD20 = d20 + bonus;
    const modifiedTotal = modifiedD20 + checkBonus;

    const description = `<b>${action.name}</b><br/>` +
        `Bonus: +${bonus}<br/>` +
        `${checkName}: d20(${d20}) + ${checkBonus} = ${originalTotal}` +
        ` → Modified: d20(${modifiedD20}) + ${checkBonus} = <b>${modifiedTotal}</b>`;

    return infoPopup(action.name, description, auto, { resolved: true }); // ledger #21 Design I — committed reroll (sublane spends before returning)
}

function handleSaveRoll(action, bonus, lastAttack) {
    const auto = action.automation;
    if (!lastAttack || lastAttack.rollType !== 'save') {
        return infoPopup(action.name, `No recent saving throw found. This feature can only be used shortly after a saving throw.`, auto);
    }

    const { d20, bonus: saveBonus, saveType } = lastAttack;
    const originalTotal = d20 + saveBonus;
    const modifiedD20 = d20 + bonus;
    const modifiedTotal = modifiedD20 + saveBonus;

    const saveLabel = saveType ? saveType.toUpperCase() : 'Save';
    const description = `<b>${action.name}</b><br/>` +
        `Bonus: +${bonus}<br/>` +
        `${saveLabel}: d20(${d20}) + ${saveBonus} = ${originalTotal}` +
        ` → Modified: d20(${modifiedD20}) + ${saveBonus} = <b>${modifiedTotal}</b>`;

    return infoPopup(action.name, description, auto);
}

async function consumeChannelDivinity(action, auto, playerStats, campaignName) {
    const storedCharges = getRuntimeValue(playerStats.name, 'channelDivinityCharges');
    const maxCharges = resolveMaxChannelDivinityCharges(playerStats);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric channelDivinityCharges bucket coerces
    // to NaN through Number(), and `NaN <= 0` is FALSE — the gate below would
    // PASS and the spend would write NaN into the runtime store. Refuse loudly
    // naming the defect, ZERO writes, no refusal-log row (a corrupt store is NOT
    // a W13=A exhaustion row). Finite faces untouched — finiteness, not typeof.
    if (storedCharges != null && !Number.isFinite(currentCharges)) {
        console.error('[autoRerollHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name, storedCharges);
        // Q14 corrupt-face extension (owner ruling 2026-12-19): the popup
        // names the DEFECT, not exhaustion — the #708/PP143 copy shape
        // ('could not be used — its stored X counter is invalid. Nothing was
        // spent.'). A corrupt store must never masquerade as the zero-charge
        // face below.
        return infoPopup(playerStats.name, 'Channel Divinity could not be used — its stored channelDivinityCharges counter is invalid. Nothing was spent.', auto);
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): <feature-slug>_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return infoPopup(playerStats.name, 'No Channel Divinity charges remaining.', auto);
    }

    await setRuntimeValue(playerStats.name, 'channelDivinityCharges', currentCharges - 1, campaignName);
    return null;
}

async function consumeFocusPoints(action, auto, playerStats, campaignName) {
    // fixpass#1259 twin shape (adjudication 2026-12-27 #18/#19): the index-based
    // read class_levels[(level||1)-1] MISSED the level-matching row on sparse
    // class_levels shapes — a character WITH authored focus silently refused —
    // and `|| 1` FABRICATED level 1 on a falsy level. The fleet .find idiom
    // (trackedResources.js:237 / classRules2024.getFocusPoints /
    // resolveMaxChannelDivinityCharges above) reads the row BY LEVEL; a missing
    // row is a corrupt character, not a grant — loud console.error + max 0 →
    // the zero-pool gate below refuses (W13=A row, zero writes). ?? honors an
    // authored focus_points: 0 over the getClassFeatures face (the
    // channel_divinity twin's #1259 shape); the getClassFeatures rung still
    // covers a row that exists but omits focus_points.
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    if (!classLevel) {
        console.error('[autoRerollHandler] Refusing Focus Points max — no class_levels row matches the character level:', playerStats.name, playerStats.level);
    }
    const maxFocus = classLevel?.focus_points ?? getClassFeatures(playerStats)?.maxFocusPoints ?? 0;
    const storedFocus = getRuntimeValue(playerStats.name, 'focusPoints');
    const currentFocus = Number(storedFocus ?? maxFocus);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom): a non-numeric
    // focusPoints bucket coerces to NaN through Number(), and `NaN <= 0` is
    // FALSE — the gate below would PASS and the spend would write NaN into the
    // runtime store. Refuse loudly naming the defect, ZERO writes. Finite faces
    // untouched — finiteness, not typeof.
    if (storedFocus != null && !Number.isFinite(currentFocus)) {
        console.error('[autoRerollHandler] Refusing Focus Points spend — stored focusPoints is not a finite number:', playerStats.name, storedFocus);
        // Q14 corrupt-face extension (owner ruling 2026-12-19): the same
        // defect-naming copy as the Channel Divinity guard above — a corrupt
        // store must never masquerade as the zero-pool face below.
        return infoPopup(playerStats.name, 'Focus Points could not be used — its stored focusPoints counter is invalid. Nothing was spent.', auto);
    }

    if (currentFocus <= 0) {
        // W13=A refusal row (popup kept): <feature-slug>_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_focus_points', why: 'no Focus Points remaining.' });
        return infoPopup(playerStats.name, 'No Focus Points remaining.', auto);
    }

    await setRuntimeValue(playerStats.name, 'focusPoints', currentFocus - 1, campaignName);
    return null;
}

async function consumeResourceCost(action, auto, playerStats, campaignName) {
    if (auto.resourceCost === 'channel_divinity') {
        return consumeChannelDivinity(action, auto, playerStats, campaignName);
    }
    if (auto.resourceCost === 'focus_points') {
        return consumeFocusPoints(action, auto, playerStats, campaignName);
    }
    return null;
}

async function findAllyMissedAttack(playerStats, campaignName, _mapName, rangeFt) {
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (!lastAttack) return null;
    if (lastAttack.rollType !== 'attack' || lastAttack.hit !== false) return null;
    if (lastAttack.attackerName === playerStats.name) return null;

    if (_mapName && rangeFt != null) {
        const inRange = await isWithinRange(playerStats.name, lastAttack.attackerName, rangeFt);
        if (!inRange) return null;
    }

    return { name: lastAttack.attackerName, attackEvent: lastAttack };
}

// Owner ruling 1.5 (2026-12-21, Theme-1 die family — #955 dual-key wave
// extended to this lane, fixpass#1023): the old single-2024-key read
// (`classLevel?.bardic_die || 0`) SILENTLY SKIPPED every 5e bard — 5e authors
// the die at `class_specific.bardic_inspiration_die` (public/data/classes.json),
// so a 5e bard firing a bonusExpression:'bardic_inspiration_die' row (Peerless
// Skill) never reached handleBardicInspiration. DUAL-KEY read per ruleset —
// 2024 authors `bardic_die` flat on every Bard row (public/data/2024/classes.json),
// 5e authors `class_specific.bardic_inspiration_die`; the disk holds the
// per-level ladder, so the code never duplicates it. VALIDATE-FIRST (B5-13 /
// charter Class A, the #935 getMartialArtsDie shape): the authored face (first
// key present — undefined means absent; an authored null/0 IS corrupt and NEVER
// falls through to the other key) is Number-normalized + integer-and-positive,
// else loud console.error + null. The caller refuses honestly (defect-naming
// popup, ZERO writes — a missing/corrupt die is NOT a feature row). Finiteness,
// not typeof. File-local resolver per the fleet idiom (initiativeHandler /
// bardicInspirationHandler / reactionDebuffHandler twins).
function resolveBardicInspirationDie(playerStats) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const rawFlat = classLevel?.bardic_die;
    const rawSpecific = classLevel?.class_specific?.bardic_inspiration_die;
    const rawDie = rawFlat !== undefined ? rawFlat : rawSpecific;
    const die = Number(rawDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) {
        console.error('[autoRerollHandler] Refusing Bardic Inspiration reroll — Bardic Inspiration die is missing or corrupt:', playerStats.name, rawDie);
        return null;
    }
    return die;
}

function isFreshPlayerRoll(lastAttack, playerName) {
    const isAttackMiss = lastAttack?.rollType === 'attack' && lastAttack.hit === false;
    const isPlayerAttack = lastAttack?.attackerName === playerName;
    const isCheck = (lastAttack?.rollType === 'check' || lastAttack?.rollType === 'skill');
    const isPlayerCheck = lastAttack?.attackerName === playerName;

    return { attackFresh: isAttackMiss && isPlayerAttack, abilityFresh: isCheck && isPlayerCheck };
}

async function handleGuardedMind(action, auto, playerName, lastAttack, campaignName) {
    const trackingKey = `_guardedMind_usedRest`;
    const usedRest = getRuntimeValue(playerName, trackingKey);
    if (usedRest === 'rest') {
        return infoPopup(action.name, `${action.name} can only be used once per Short or Long Rest.`, auto);
    }

    const isSave = lastAttack?.rollType === 'save';
    const isPlayerSave = lastAttack?.targetName === playerName;

    if (!isSave || !isPlayerSave) {
        return infoPopup(action.name, `No recent saving throw found for ${playerName}. This feature can only be used shortly after a saving throw.`, auto);
    }

    const { saveType } = lastAttack;
    const validAbilities = ['Intelligence', 'Wisdom', 'Charisma'];
    const abbr = saveType ? saveType.substring(0, 3).toUpperCase() : '';
    const abilityAbbrMap = { INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };
    const isValidSave = validAbilities.includes(saveType) || Object.keys(abilityAbbrMap).includes(abbr);

    if (!isValidSave) {
        return infoPopup(action.name, `${action.name} only works on Intelligence, Wisdom, or Charisma saving throws.`, auto);
    }

    await setRuntimeValue(playerName, trackingKey, 'rest', campaignName);

    const saveLabel = saveType ? saveType.toUpperCase() : 'Save';
    const description = `<b>${action.name}</b><br/>` +
        `${saveLabel}: d20(${lastAttack.d20}) + ${lastAttack.bonus} = ${lastAttack.d20 + lastAttack.bonus}` +
        ` → <strong>SUCCESS (Guarded Mind)</strong>`;

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name} to override a failed ${saveLabel} save.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[autoReroll] Error:", e); });

    return infoPopup(action.name, description, auto);
}

async function handleSavingThrowReroll({ action, auto, playerName, playerStats, lastAttack, campaignName }) {
    const costError = await consumeResourceCost(action, auto, playerStats, campaignName);
    if (costError) return costError;

    const isSave = lastAttack?.rollType === 'save';
    const isPlayerSave = lastAttack?.targetName === playerName;

    if (!isSave || !isPlayerSave) {
        return infoPopup(action.name, `No recent saving throw found for ${playerName}. This feature can only be used shortly after a saving throw.`, auto);
    }

    const result = handleSaveRoll(action, 0, lastAttack);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name} to reroll a saving throw.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[autoReroll] Error:", e); });

    return result;
}

async function bardicAttackOutcome({ action, playerName, playerStats, lastAttack, campaignName, biDieRoll, bardicDieSize }) {
    const { d20, bonus: atkBonus, targetAc, effectiveAc, hit } = lastAttack;
    // effectiveAc-precedence (item #15) — the log must claim the SAME resolved AC
    // the resolution faces (handleAttackRoll), never the base AC alone.
    const ac = effectiveAc ?? targetAc;
    const modifiedD20 = d20 + biDieRoll;
    const modifiedTotal = modifiedD20 + atkBonus;
    const modifiedHit = ac != null ? (modifiedTotal >= ac) : null;
    const originalTotal = d20 + atkBonus;

    const logDescription = `${playerName} used ${action.name} on attack: d20(${d20}) + ${atkBonus} = ${originalTotal} vs AC ${ac != null ? ac : '—'} → ${hit ? 'HIT' : 'MISS'}. Bonus: +${biDieRoll} → Modified: d20(${modifiedD20}) + ${atkBonus} = ${modifiedTotal} vs AC ${ac != null ? ac : '—'} → ${modifiedHit == null ? 'N/A' : modifiedHit ? 'HIT' : 'MISS'}. Bardic Inspiration die: 1d${bardicDieSize} (${biDieRoll}).`;
    const result = await handleAttackRoll({ action, bonus: biDieRoll, lastAttack, playerStats, campaignName });
    return { logDescription, result };
}

function bardicAbilityCheckOutcome({ action, playerName, lastAttack, biDieRoll, bardicDieSize, campaignName }) {
    const { d20, bonus: checkBonus, checkName } = lastAttack;
    const originalTotal = d20 + checkBonus;
    const modifiedD20 = d20 + biDieRoll;
    const modifiedTotal = modifiedD20 + checkBonus;

    const logDescription = `${playerName} used ${action.name} on ${checkName || 'ability check'}: d20(${d20}) + ${checkBonus} = ${originalTotal}. Bonus: +${biDieRoll} → Modified: d20(${modifiedD20}) + ${checkBonus} = ${modifiedTotal}. Bardic Inspiration die: 1d${bardicDieSize} (${biDieRoll}).`;
    const result = handleAbilityCheck(action, biDieRoll, lastAttack, campaignName, playerName);
    return { logDescription, result };
}

async function handleBardicInspiration({ action, auto, playerName, playerStats, lastAttack, campaignName, bardicDieSize }) {
    const usesMax = playerStats.proficiency || 0;

    let currentUses = usesMax;
    if (usesMax > 0) {
        const storedUses = getRuntimeValue(playerName, 'bardicInspirationUses');
        currentUses = storedUses != null ? Number(storedUses) : usesMax;

        // Validate-first guard (fixpass#18 NaN-GATE family idiom — the
        // consumeChannelDivinity/consumeFocusPoints twins in this file): a
        // non-numeric stored bucket coerces to NaN through Number(), and
        // `NaN <= 0` is FALSE — the zero-uses gate below would PASS and the
        // spend would write NaN−1 into the runtime store. Refuse loudly naming
        // the defect, ZERO writes, no refusal-log row (a corrupt store is NOT a
        // W13=A exhaustion row). The unset leg keeps the usesMax baseline.
        // Finiteness, not typeof.
        if (storedUses != null && !Number.isFinite(currentUses)) {
            console.error('[autoRerollHandler] Refusing Bardic Inspiration spend — stored bardicInspirationUses is not a finite number:', playerName, storedUses);
            return infoPopup(action.name, `${action.name} could not be used — its stored bardicInspirationUses counter is invalid. Nothing was spent.`, auto);
        }

        if (currentUses <= 0) {
            // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
            // popup-only; log the '<feature>_refused' row before the popup.
            logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
            return infoPopup(action.name, `${action.name} has no uses remaining. Recharges on a Long Rest.`, auto);
        }
    }

    const biDieRoll = Math.floor(Math.random() * bardicDieSize) + 1;

    const { attackFresh, abilityFresh } = isFreshPlayerRoll(lastAttack, playerName);

    if (!attackFresh && !abilityFresh) {
        return infoPopup(action.name, `No recent failed ability check or attack roll found. ${action.name} can only be used shortly after a failure.`, auto);
    }

    const { logDescription, result } = attackFresh
        ? await bardicAttackOutcome({ action, playerName, playerStats, lastAttack, campaignName, biDieRoll, bardicDieSize })
        : bardicAbilityCheckOutcome({ action, playerName, lastAttack, biDieRoll, bardicDieSize, campaignName });

    if (usesMax > 0) {
        await setRuntimeValue(playerName, 'bardicInspirationUses', currentUses - 1, campaignName);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDescription,
        biDieRoll,
        biDieSize: bardicDieSize,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[autoReroll] Error:", e); });

    return result;
}

function homingStrikeRefusal(action, auto, lastAttack, playerName) {
    const attackFresh = lastAttack?.rollType === 'attack' && lastAttack.hit === false && lastAttack.attackerName === playerName;
    if (!attackFresh) {
        return infoPopup(action.name, `${action.name}: No recent missed attack found — Homing Strikes can only be used when one of your own attack rolls misses.`, auto);
    }
    if (lastAttack.isPsychicBlade !== true) {
        return infoPopup(action.name, `${action.name}: your last miss was with ${lastAttack.attackName || 'a normal attack'} — Homing Strikes only works with Psychic Blade attacks.`, auto);
    }
    if (lastAttack.d20 === 1) {
        return infoPopup(action.name, `${action.name}: you rolled a natural 1 — an attack roll of 1 always misses, and Homing Strikes cannot be used.`, auto);
    }
    if (lastAttack.homingStrikesAttempted || lastAttack.homingStrikesUsed) {
        return infoPopup(action.name, `${action.name}: Homing Strikes has already resolved this attack roll. Manifest a new Psychic Blade and attack again.`, auto);
    }
    return null;
}

// No-fallback law (B5-13 family / charter Class A — A3b die-guard wave, the
// protectiveFieldHandler resolveValidatedPsionicDie template): validate-first
// gate on the resolver's die face, shared by BOTH psionic-die legs below
// (handleHomingStrikes + the generic handlePsionicEnergyDie leg). The
// resolver refuses a corrupt/missing energy_die_type with a non-numeric face
// (the token survives verbatim — getPsionicEnergyDieSize returns null, no
// pair emitted); rolling the face as-is rolls NaN into the reroll bonus, and
// a silent `|| 6` would fabricate a d6. A valid die is used as-is; a
// corrupt/missing/non-positive die is refused LOUDLY (the helper names holder
// + raw face) and returns null — the caller's refusal rerolls nothing and
// spends nothing.
function resolveValidatedPsionicDie(resolvedDie, playerName) {
    const dieSize = Number(resolvedDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(dieSize) || dieSize <= 0) {
        console.error('[autoRerollHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:', playerName, resolvedDie);
        return null;
    }
    return dieSize;
}

async function handleHomingStrikes({ action, auto, playerName, playerStats, lastAttack, campaignName, usesKey, currentUses, defaultMax }) {
    const refusal = homingStrikeRefusal(action, auto, lastAttack, playerName);
    if (refusal) return refusal;

    // No-fallback law (A3b die-guard wave): validate-first on the resolver's
    // die face BEFORE the roll — a corrupt face rolls NaN into the boosted
    // total; the helper logged the defect loudly and returns null. The refusal
    // rerolls nothing, spends nothing, stamps no lastAttack record, and logs
    // no row (developer guard: corrupt data is not a feature face, so no
    // W13=A row), zero writes.
    const resolvedDie = evaluateAutoExpression('psionic_energy_die', playerStats);
    const psionicDieSize = resolveValidatedPsionicDie(resolvedDie, playerName);
    if (psionicDieSize == null) {
        return infoPopup(action.name, `${action.name} could not be used — its Psionic Energy die is invalid. Nothing was spent.`, auto);
    }
    const dieRoll = Math.floor(Math.random() * psionicDieSize) + 1;
    const { d20, bonus: atkBonus, targetAc } = lastAttack;
    const ac = lastAttack.effectiveAc ?? targetAc;
    const modifiedD20 = d20 + dieRoll;
    const modifiedTotal = modifiedD20 + atkBonus;
    const modifiedHit = ac != null ? (modifiedTotal >= ac) : null;
    const originalTotal = d20 + atkBonus;
    const acText = ac != null ? ac : '—';
    const modifiedHitText = modifiedHit == null ? 'N/A' : modifiedHit ? 'HIT' : 'MISS';
    const struck = modifiedHit === true;

    let logDescription = `${playerName} used ${action.name} (Homing Strikes) on Psychic Blade attack: d20(${d20}) + ${atkBonus} = ${originalTotal} vs AC ${acText} → MISS. Psionic die: 1d${psionicDieSize} (${dieRoll}) → Modified: d20(${modifiedD20}) + ${atkBonus} = ${modifiedTotal} vs AC ${acText} → ${modifiedHitText}.`;
    let result;
    if (struck) {
        await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
        logDescription += ` Miss turned into a hit — 1 Psionic Energy expended. Psionic Energy: ${currentUses - 1}/${defaultMax}.`;
        result = await handleAttackRoll({ action, bonus: dieRoll, lastAttack, playerStats, campaignName });
    } else {
        logDescription += ` Still a miss — Psionic Energy die NOT expended. Psionic Energy: ${currentUses}/${defaultMax}.`;
        result = handleAttackRoll({ action, bonus: dieRoll, lastAttack, playerStats, campaignName });
    }

    await setRuntimeValue('campaign', 'lastAttack', {
        ...lastAttack,
        hit: struck,
        homingStrikesAttempted: true,
        homingStrikesUsed: struck,
        homingStrikesBonus: struck ? dieRoll : null,
    }, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDescription,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[autoReroll] Error:", e); });

    return result;
}

function buildPsionicAttackRerollText({ playerName, actionName, lastAttack, dieRoll, psionicDieSize, currentUses, defaultMax }) {
    const { d20, bonus: atkBonus, targetAc, effectiveAc, hit } = lastAttack;
    // effectiveAc-precedence (item #15) — the log must claim the SAME resolved AC
    // the resolution faces (handleAttackRoll), never the base AC alone.
    const ac = effectiveAc ?? targetAc;
    const modifiedD20 = d20 + dieRoll;
    const modifiedTotal = modifiedD20 + atkBonus;
    const modifiedHit = ac != null ? (modifiedTotal >= ac) : null;
    const originalTotal = d20 + atkBonus;
    const acText = ac != null ? ac : '—';
    const modifiedHitText = modifiedHit == null ? 'N/A' : modifiedHit ? 'HIT' : 'MISS';
    return `${playerName} used ${actionName} on attack: d20(${d20}) + ${atkBonus} = ${originalTotal} vs AC ${acText} → ${hit ? 'HIT' : 'MISS'}. Bonus: +${dieRoll} → Modified: d20(${modifiedD20}) + ${atkBonus} = ${modifiedTotal} vs AC ${acText} → ${modifiedHitText}. Psionic Energy Die: 1d${psionicDieSize} (${dieRoll}). Psionic Energy: ${currentUses - 1}/${defaultMax}.`;
}

async function handlePsionicEnergyDie({ action, auto, playerName, playerStats, lastAttack, campaignName }) {
    const usesKey = 'psionicEnergy';
    // Canonical resolver shape (A3 protectiveFieldHandler fixpass#583 /
    // guardedMindHandler CLA-027 canon): max via ?? so an explicit max:0 is
    // honored — `||` resurrected the 6 default over a genuine 0 pool.
    const defaultMax = playerStats._trackedResources?.[usesKey]?.max ?? 6;
    const storedUses = getRuntimeValue(playerName, usesKey);
    const currentUses = storedUses != null ? Number(storedUses) : defaultMax;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom — the same lane
    // shape as the consumeChannelDivinity/consumeFocusPoints twins; SINGLE-operand
    // form per the SESSION 29 wave-77 absent-stored ruling, digest #25
    // residual): a non-numeric stored bucket coerces to NaN through Number(),
    // AND — the divergent face the TIER-2 two-operand presence form missed
    // (stored absent → first operand FALSE) — an ABSENT stored bucket flows the
    // corrupt defaultMax leg (raw, unwrapped) into currentUses the same way.
    // `NaN <= 0` is FALSE: the zero-pool gate below would PASS and the spend
    // would write NaN−1 into the runtime store. The guard sits ABOVE the homing
    // dispatch, so both spend legs (handleHomingStrikes and the generic leg)
    // are covered with the zero-pool gate's ordering. Refuse loudly naming the
    // defect, ZERO writes, no refusal-log row (a corrupt pool is NOT a W13=A
    // exhaustion row). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[autoRerollHandler] Refusing Psionic Energy spend — psionicEnergy is not a finite number (corrupt stored bucket or corrupt tracked max):', playerName, { storedUses, defaultMax });
        return infoPopup(action.name, `${action.name} could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.`, auto);
    }

    if (currentUses <= 0) {
        // W13=A refusal row (popup kept): 'no_psionic_energy' — the shared
        // Psionic Energy pool token (guardedMindHandler / confirmPsychicWhispers
        // precedent), not the per-feature no_uses_remaining. Before any spend.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'no_psionic_energy',
            why: 'no Psionic Energy remaining (recharges on a Short or Long Rest).',
        });
        return infoPopup(action.name, `${action.name}: No Psionic Energy remaining. Recharges on a Short or Long Rest.`, auto);
    }

    // CLA-320: Homing Strikes (Soulknife Soul Blades) is the only
    // psionic_energy_die auto_reroll in the 2024 data. RAW gates: the
    // trigger is a missed Psychic Blade attack roll (not a natural 1,
    // not a check, not an already-resolved miss), and the Psionic Energy
    // die is expended ONLY if the boosted total turns the miss into a hit.
    const isHomingStrikes = auto.trigger === 'psychic_blade_miss' || auto.condition === 'psychic_blade_miss';
    if (isHomingStrikes) {
        return handleHomingStrikes({ action, auto, playerName, playerStats, lastAttack, campaignName, usesKey, currentUses, defaultMax });
    }

    // No-fallback law (A3b die-guard wave): validate-first on the resolver's
    // die face BEFORE the roll — a corrupt face rolls NaN into the reroll
    // bonus; the helper logged the defect loudly and returns null. The
    // refusal rerolls nothing, spends nothing, and logs no row (developer
    // guard: corrupt data is not a feature face, so no W13=A row), zero
    // writes. Sits at the die-resolution site (above the freshness gate —
    // the same ordering the pool gates keep above the dispatch).
    const resolvedDie = evaluateAutoExpression('psionic_energy_die', playerStats);
    const psionicDieSize = resolveValidatedPsionicDie(resolvedDie, playerName);
    if (psionicDieSize == null) {
        return infoPopup(action.name, `${action.name} could not be used — its Psionic Energy die is invalid. Nothing was spent.`, auto);
    }
    const dieRoll = Math.floor(Math.random() * psionicDieSize) + 1;

    const { attackFresh, abilityFresh } = isFreshPlayerRoll(lastAttack, playerName);

    if (!attackFresh && !abilityFresh) {
        return infoPopup(action.name, `No recent failed ability check or attack roll found. ${action.name} can only be used shortly after a failure.`, auto);
    }

    let logDescription;
    let result;
    if (attackFresh) {
        logDescription = buildPsionicAttackRerollText({ playerName, actionName: action.name, lastAttack, dieRoll, psionicDieSize, currentUses, defaultMax });
        result = await handleAttackRoll({ action, bonus: dieRoll, lastAttack, playerStats, campaignName });
    } else {
        const { d20, bonus: checkBonus, checkName } = lastAttack;
        const originalTotal = d20 + checkBonus;
        const modifiedD20 = d20 + dieRoll;
        const modifiedTotal = modifiedD20 + checkBonus;

        logDescription = `${playerName} used ${action.name} on ${checkName || 'ability check'}: d20(${d20}) + ${checkBonus} = ${originalTotal}. Bonus: +${dieRoll} → Modified: d20(${modifiedD20}) + ${checkBonus} = ${modifiedTotal}. Psionic Energy Die: 1d${psionicDieSize} (${dieRoll}). Psionic Energy: ${currentUses - 1}/${defaultMax}.`;
        result = handleAbilityCheck(action, dieRoll, lastAttack, campaignName, playerName);
    }

    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDescription,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[autoReroll] Error:", e); });

    return result;
}

// Shared reroll leg for a fresh failed attack roll (own or ally): applies
// miss-turned-hit damage, builds the reroll popup, and logs the ability use.
async function rerollAttackLeg({ action, bonus, attackEvent, playerName, playerStats, campaignName, damageCharacterName, damageLogName, logDescription, logTargetName }) {
    const ac = attackEvent.effectiveAc ?? attackEvent.targetAc;
    const modifiedD20 = attackEvent.d20 + bonus;
    const modifiedTotal = modifiedD20 + attackEvent.bonus;
    const modifiedHit = ac != null ? (modifiedTotal >= ac) : attackEvent.hit;

    if (attackEvent.hit === false && modifiedHit === true) {
        await applyMissTurnedHitDamage({ campaignName, attackEvent, playerStats, characterName: damageCharacterName, logName: damageLogName });
    }

    const result = handleAttackRoll({
    action,
    bonus,
    lastAttack: attackEvent,
    playerStats,
    campaignName,
    skipDamageRoll: true,
});
    const entry = logTargetName
        ? { type: 'ability_use', characterName: playerName, abilityName: action.name, description: logDescription, targetName: logTargetName, timestamp: Date.now() }
        : { type: 'ability_use', characterName: playerName, abilityName: action.name, description: logDescription, timestamp: Date.now() };
    addEntry(campaignName, entry).catch((e) => { console.error("[autoReroll] Error:", e); });
    return result;
}

async function handleBonusReroll({ action, auto, playerName, playerStats, lastAttack, campaignName, _mapName }) {
    const bonus = Number(auto.bonus);

    const costError = await consumeResourceCost(action, auto, playerStats, campaignName);
    if (costError) return costError;

    const { attackFresh, abilityFresh } = isFreshPlayerRoll(lastAttack, playerName);

    if (attackFresh) {
        return rerollAttackLeg({
            action, bonus, attackEvent: lastAttack, playerName, playerStats, campaignName,
            damageCharacterName: playerName, damageLogName: action.name,
            logDescription: `${playerName} used ${action.name}: +${bonus} to own failed attack roll.`,
        });
    }
    if (abilityFresh) {
        const result = handleAbilityCheck(action, bonus, lastAttack, campaignName, playerName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} used ${action.name}: +${bonus} to own failed ability check.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[autoReroll] Error:", e); });
        return result;
    }

    if (auto.range) {
        const rangeFt = rangeToFeet(auto.range);
        const ally = await findAllyMissedAttack(playerStats, campaignName, _mapName, rangeFt);
        if (ally) {
            const attackEvent = ally.attackEvent;
            return rerollAttackLeg({
                action, bonus, attackEvent, playerName, playerStats, campaignName,
                damageCharacterName: ally.name,
                damageLogName: attackEvent.attackName || attackEvent.name || 'Attack',
                logDescription: `${playerName} used ${action.name}: +${bonus} to ${ally.name}'s failed attack roll.`,
                logTargetName: ally.name,
            });
        }
    }

    return infoPopup(action.name, 'No recent failed attack roll or ability check found for you or any ally within range.', auto);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName) || null;

    if (auto.target === 'saving_throw') {
        if (auto.effect === 'override_fail_to_success' && auto.oncePer) {
            return handleGuardedMind(action, auto, playerName, lastAttack, campaignName);
        }
        return handleSavingThrowReroll({ action, auto, playerName, playerStats, lastAttack, campaignName });
    }

    // fixpass#1023 (#955 dual-key wave): the die resolves INSIDE the bardic
    // branch — non-bardic rows never consult (or console.error over) a die
    // they don't use. Corrupt/missing face: the resolver logged the defect
    // loudly and returned null; refuse honestly here (No-fallback law, A3b
    // die-guard wave — the resolveValidatedPsionicDie twin below): rerolls
    // nothing, spends nothing, logs no row (developer guard: corrupt data is
    // not a feature face), ZERO writes.
    if (auto.bonusExpression === 'bardic_inspiration_die') {
        const bardicDieSize = resolveBardicInspirationDie(playerStats);
        if (bardicDieSize == null) {
            return infoPopup(action.name, `${action.name} could not be used — its Bardic Inspiration die is invalid. Nothing was spent.`, auto);
        }
        return handleBardicInspiration({ action, auto, playerName, playerStats, lastAttack, campaignName, bardicDieSize });
    }

    if (auto.bonusExpression === 'psionic_energy_die') {
        return handlePsionicEnergyDie({ action, auto, playerName, playerStats, lastAttack, campaignName });
    }

    if (auto.bonus != null) {
        return handleBonusReroll({ action, auto, playerName, playerStats, lastAttack, campaignName, _mapName });
    }

    return automationInfoPopup(action);
}
