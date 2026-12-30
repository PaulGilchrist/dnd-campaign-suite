import { rollExpression, rollD20 } from '../../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { markOncePerTurn } from '../../common/oncePerTurn.js';
import { registerPendingSavePrompt } from '../../../combat/auras/pendingSaveRegistry.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { loadCombatSummary } from '../../../encounters/combatData.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { sendSavePrompt } from '../../../combat/conditions/savePromptService.js';
import storage from '../../../../services/ui/storage.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';

// CLA-393: once-per-turn attack latch (CLA-371/FT-094 family) — stamped at the
// attack trigger before save/damage writes, cleared at round-wrap beside
// _Slow_Fall_usedRound in initiative.jsx + navigationHandlers.js.
const USED_ROUND_KEY = '_Wrath_of_the_Sea_usedRound';
// CLA-334 recipe: minutes × 10 rounds. Canonical Wrath of the Sea lasts 10 minutes.
const WRATH_ROUNDS_PER_MINUTE = 10;
const NO_PUSH_SIZES = ['huge', 'gargantuan'];

// No-fallback law (charter Class A — B5-13, the resolveEmanationRangeFt
// precedent below): the retired ternary default `match ? parseInt(...) :
// DEFAULT_WRATH_MINUTES` SILENTLY FABRICATED 10 minutes on a corrupt/absent
// row duration token, and the fabricated minutes were CONSUMED (this resolver
// → activateWrathEmanation's addExpiration emanation clock rounds + its
// derived sweep class — game state). The canonical row authors
// `duration: "10_minutes"` (2024/classes.json, Circle of the Sea), so the
// default was redundant on valid data — this face is corrupt-only (a missing
// OR non-minutes token). FAIL CLOSED: loud console.error naming the face +
// null; the caller turns it into the defect-naming refusal popup BEFORE the
// Wild Shape spend, ZERO writes, NO refusal-log row (a corrupt row is NOT a
// feature-refusal row — this file's law).
function wrathRounds(auto, playerName) {
    const match = String(auto?.duration || '').match(/(\d+)_minutes?/);
    if (!match) {
        console.error('[wrathOfTheSeaHandler] Refusing Wrath of the Sea activation — the row authors no parseable minutes duration (corrupt/absent row; never fabricate):', playerName, auto?.duration);
        return null;
    }
    return parseInt(match[1], 10) * WRATH_ROUNDS_PER_MINUTE;
}

// W13=A fleet idiom (fixpass#501): refusal rows route through
// logFeatureRefusal — machine reason token + characterName + abilityName +
// "Nothing spent." copy, byte-identical to this file's no-Wild-Shape refusal
// row. `why` is the human clause naming the blocker and doubles as the
// popup's detail copy; the popup shape is unchanged. (The helper previously
// wrote its own divergent row shape — no machine token, `name` instead of
// `abilityName`, no "Nothing spent." — contract drift vs the sibling row.)
function refusal(action, playerName, campaignName, reasonToken, why) {
    logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: reasonToken, why });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation?.type,
            description: `${action.name} — ${why}`,
            automation: action.automation,
        },
    };
}

async function activateWrathEmanation(action, auto, playerStats, playerName, campaignName) {
    const maxWS = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.wild_shape || 0;
    const currentWS = Number(getRuntimeValue(playerName, 'wildShapeUses', campaignName) ?? maxWS);

    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // starryFormHandler #360 precedent — same wildShapeUses shape): a
    // non-numeric wildShapeUses bucket coerces to NaN through Number(), and
    // `NaN <= 0` is FALSE — the gate below would PASS and the spend would write
    // NaN−1 (plus the active flag + emanation clock behind it). The default leg
    // is provably finite (wild_shape || 0, coerced), so non-finite can ONLY be a
    // corrupt stored bucket. Refuse loudly with the gate's own popup, ZERO
    // writes, NO refusal-log row (a corrupt store is NOT a uses-exhausted row).
    // Finiteness, not typeof.
    if (!Number.isFinite(currentWS)) {
        console.error('[wrathOfTheSeaHandler] Refusing Wild Shape spend — stored wildShapeUses is not a finite number:', playerName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Wild Shape uses remaining.`,
                automation: auto,
            },
        };
    }

    if (currentWS <= 0) {
        // W13=A refusal row (popup kept): wrath_of_the_sea_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_wild_shape_uses', why: 'no Wild Shape uses remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Wild Shape uses remaining.`,
                automation: auto,
            },
        };
    }

    // No-fallback law (charter Class A — B5-13): the emanation clock's minutes
    // resolve BEFORE any spend writes — a corrupt/absent row duration refuses
    // loudly here (wrathRounds' console.error above), ZERO writes, NO
    // refusal-log row. Same validate-first shape as the wildShapeUses guard
    // above; valid data ('10_minutes' canonical) is byte-unchanged.
    const rounds = wrathRounds(auto, playerName);
    if (rounds == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: the row authors no valid duration — the activation could not be made. Nothing spent.`,
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, 'wildShapeUses', currentWS - 1, campaignName);
    await setRuntimeValue(playerName, 'wrathOfTheSeaActive', true, campaignName);

    // CLA-393: register the 10-minute emanation clock (CLA-334 minutes×10).
    // OWNER RULING D7 (2026-11-29): the clock carries the sweep class
    // DERIVED off the same wrathRounds expression via sweepClassForRounds
    // (10 min ⇒ 100 rounds ⇒ 'combat') — CLA-334 count maturity and the
    // 'combat' sweep drain whichever-first; early dismiss/re-manifest stay
    // GM-adjudicated per the row copy (§70 advisory).
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [{ type: 'wrath_of_the_sea_end' }], campaignName, rounds, until: sweepClassForRounds(rounds) });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Wrath of the Sea. Ocean spray emanation active for 10 minutes.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[wrathOfTheSeaHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated — ocean spray emanation surrounds you for 10 minutes. Once per turn on your turns, use it again as a Bonus Action to force a creature within 5 feet of the Emanation to make a Constitution save or take Cold damage and be pushed up to 15 feet away from you.`,
            automation: auto,
        },
    };
}

async function resolveNpcSaveAndDamage({ action, combatSummary, target, playerName, playerStats, damageResult, damageFormula, saveDc, pushDistanceFt, campaignName }) {
    const saveBonus = target?.saveBonuses?.['con'] ?? 0;
    const saveRoll = rollD20();
    const saveTotal = saveRoll + saveBonus;
    const saveSuccess = saveTotal >= saveDc;

    const finalDamage = saveSuccess ? 0 : damageResult.total;
    // fixpass#630 (census :1163): ASYNC engine (applyDamage.js:1286) — un-awaited,
    // the `?? finalDamage` / `?? target.currentHp` fallbacks below ALWAYS fired,
    // so results carried pre-resistance damage and pre-damage HP. Awaited, the
    // fallbacks stay only for the null-refusal leg.
    const applyResult = await applyDamageToTarget(combatSummary, target.name, finalDamage, ['cold'], { campaignName, characters: [playerStats], ignoreResistance: false, attackerName: playerName, suppressHpLog: false });

    const actualDamage = applyResult?.finalDamage ?? finalDamage;
    const newHp = applyResult?.newHp ?? target.currentHp;

    if (actualDamage > 0) {
        endInvisibilityOnHostileAction(playerName, campaignName);
    }

    // CLA-393: push record — the failed-save creature is pushed up to 15 feet
    // away from you if Large or smaller (no grid-position consumer exists;
    // instant te marker + log per WM-006/CLA-357 precedent).
    const size = String(target?.size || '').toLowerCase();
    const canBePushed = !NO_PUSH_SIZES.includes(size);
    const pushed = !saveSuccess && canBePushed;
    if (pushed) {
        registerTargetEffect(campaignName, target.name, 'push', action.name, {
            value: pushDistanceFt,
            movedDistanceFt: pushDistanceFt,
            duration: 'instant',
        });
    }

    const result = {
        targetName: target.name,
        // saveSuccess-unification ruling (Q14, 2026-12-19, #752 family): canonical
        // saveResult string — same conversion as the combined log row below.
        saveResult: saveSuccess ? 'success' : 'failure',
        saveRoll,
        saveTotal,
        saveBonus,
        damage: actualDamage,
        newHp,
        pushed,
    };

    await logNpcSaveAndDamage({ action, playerName, damageFormula, damageResult, target, saveDc, saveSuccess, saveRoll, saveBonus, actualDamage, pushed, pushDistanceFt, campaignName });

    return result;
}

async function logNpcSaveAndDamage({ action, playerName, damageFormula, damageResult, target, saveDc, saveSuccess, saveRoll, saveBonus, actualDamage, pushed, pushDistanceFt, campaignName }) {
    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'save-damage',
        name: action.name,
        formula: damageFormula,
        rolls: damageResult.rolls,
        total: damageResult.total,
        modifier: damageResult.modifier,
        damageType: 'cold',
        targetName: target.name,
        saveType: 'CON',
        saveDc,
        dcSuccess: 'none',
        saveResult: saveSuccess ? 'success' : 'failure',
        saveRoll,
        saveBonus,
        saveRawRolls: [saveRoll, saveRoll],
        finalDamage: actualDamage,
        pushedDistanceFt: pushed ? pushDistanceFt : 0,
        note: 'combined_save_damage_roll',
        timestamp: Date.now(),
    }).catch((e) => { console.error('[wrathOfTheSea] Log error:', e); });
}

function buildWrathResultsHtml({ action, saveDc, saveType, dcSuccess, damageFormula, damageResult, results, playerPrompts, pushDistanceFt }) {
    let resultsHtml = `<b>${action.name} used!</b><br/><br/>`;
    // The label renders the SAME resolved saveType the save prompts carry
    // (handle()'s `auto.saveType || 'CON'`) — fleet idiom: `${saveType}` verbatim
    // in display strings (fixpass#405 radianceOfDawnHandler, beguilingDefenses, massFear).
    resultsHtml += `<b>Save DC: ${saveDc}</b> (${saveType})<br/><br/>`;
    resultsHtml += `<b>Rolls:</b> ${damageFormula} = ${damageResult.total} Cold damage<br/><br/>`;

    for (const r of results) {
        const saveResult = r.saveResult === 'success' ? '<span style="color: #4caf50;">Passed</span>' : '<span style="color: #f44336;">Failed</span>';
        // Three-state wording per the resolved dcSuccess (fixpass#408, the #405
        // idiom): the row census carries NO half clause → dcSuccess is 'none' and a
        // successful save pays 0 ("no damage: N"); a failed save always pays full.
        // The domain keeps the fleet three-state shape.
        const damageWord = r.saveResult === 'success' ? (dcSuccess === 'half' ? 'half' : 'no') : 'full';
        resultsHtml += `<b>${r.targetName}</b>: ${saveResult} (${r.saveRoll}+${r.saveBonus}=${r.saveTotal} vs DC ${saveDc}) — ${damageWord} damage: ${r.damage}${r.pushed ? ` — pushed up to ${pushDistanceFt} feet away from you` : ''}<br/>`;
    }

    if (playerPrompts.length > 0) {
        resultsHtml += `<br/><b>${playerPrompts.length} player${playerPrompts.length !== 1 ? 's' : ''} rolling saves...</b> — on a failed save, Cold damage and pushed up to ${pushDistanceFt} feet away from you (Large or smaller).`;
    }

    return resultsHtml;
}

function resolveWrathWisdomAndDc(isAllyAttack, playerName, playerStats, campaignName) {
    if (isAllyAttack) {
        // Validate-first guard (fixpass⚠#710 NaN-GATE next-wave census REAL
        // DEFECT, 2026-12-19): the ally branch is STORE-ONLY — the grantor's
        // Ocean's Gift stamped both keys finite at grant
        // (oceanicGiftHandler.js:164-165/:179-180) and every lifecycle seam
        // nulls the whole quartet together (short rest, initiative roll), so a
        // non-finite value HERE is an out-of-contract bucket. The old folds
        // FABRICATED: `|| 1` invented a WIS mod (the real mod spans −1…+5; 1
        // is not rules-true) and `|| 0` invented DC 0 = AUTOMATIC SAVE SUCCESS
        // on every save (rules-nonsense). The ally branch cannot compute a
        // rules-true fallback (the ally's sheet is not the grantor's) → FAIL
        // CLOSED: loud console.error + null; the call site turns it into the
        // defect-naming refusal popup BEFORE the damage roll, the latch stamp
        // or any save prompt. ZERO writes, NO refusal-log row (a corrupt store
        // is NOT a feature-refusal row — this file's law). Finiteness, not
        // typeof.
        const storedWisMod = getRuntimeValue(playerName, 'wrathOfTheSeaWisMod', campaignName);
        const storedDc = getRuntimeValue(playerName, 'wrathOfTheSeaDc', campaignName);
        const wisMod = Number(storedWisMod);
        const saveDc = Number(storedDc);
        if (!Number.isFinite(wisMod) || !Number.isFinite(saveDc)) {
            console.error('[wrathOfTheSeaHandler] Refusing ally Wrath of the Sea attack — stored wrathOfTheSeaWisMod/wrathOfTheSeaDc not finite:', playerName, { storedWisMod, storedDc });
            return null;
        }
        return { wisMod, saveDc };
    }
    // No-fallback law (charter Class A — gated.md item 2 / #2-lane DC-face
    // family): the caster branch's retired `wisBonus || 1` / `proficiency || 0`
    // tails FABRICATED on a corrupt caster row — `|| 1` invented a WIS mod for
    // a +0/missing-Wisdom row (the real mod spans −1…+5; 1 is not rules-true)
    // and `|| 0` invented a DC-0-PB term on a corrupt/absent proficiency
    // (derived from level, +2..+6 — never 0 or absent; the SAME census as the
    // ally branch above (#710) and resolveCharacterProficiency in
    // automationExpressions.js). A caster sheet missing WIS/PB is corrupt-only
    // (a Druid always authors Wisdom; PB is always derived from level) — there
    // is NO rules-true fallback → validate-first, loud console.error + null,
    // the SAME shape as the ally branch. The call site (:402) turns null into
    // the defect-naming refusal popup BEFORE the damage roll, the latch stamp
    // or any save prompt. ZERO writes, NO refusal-log row (a corrupt row is NOT
    // a feature-refusal row — this file's law). Finiteness for the WIS mod (0
    // and negative are rules-true); the +2..+6 integer census for PB.
    const wisdomAbility = playerStats.abilities?.find(a => a.name === 'Wisdom');
    const wisBonus = Number(wisdomAbility?.bonus);
    const prof = Number(playerStats.proficiency);
    if (!Number.isFinite(wisBonus) || !(Number.isInteger(prof) && prof > 0)) {
        console.error('[wrathOfTheSeaHandler] Refusing caster Wrath of the Sea — Wisdom bonus or proficiency missing/corrupt (corrupt character row; never fabricate):', playerName, { wisdomBonus: wisdomAbility?.bonus, proficiency: playerStats.proficiency });
        return null;
    }
    return { wisMod: wisBonus, saveDc: 8 + wisBonus + prof };
}

// CLA-393 gate 1 — once-per-turn latch: the attack choice happens only once
// per turn as a Bonus Action (CLA-371 read from fresh combat context).
// CLA-393 gate 2 — turn gate: this Bonus Action fires only on the holder's turn.
function checkWrathTurnGates(action, csFresh, currentRound, playerName, campaignName) {
    // W11(a) single-shape read: the stamp is the markOncePerTurn { round,
    // activeCreature } record (or absent). The null face keeps the provably
    // finite 0 default leg.
    const storedLatch = getRuntimeValue(playerName, USED_ROUND_KEY, campaignName);
    const usedRound = storedLatch == null ? 0 : storedLatch.round;
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16): a corrupt stored latch resolves to a
    // non-finite round (a non-record face has no .round), and
    // `undefined === currentRound` is FALSE and the once-per-turn gate FAILS OPEN
    // (same-round re-use — a DECISION leak, not a NaN write — the stamp side writes
    // the finite markOncePerTurn round). The null-leg 0 default is provably finite,
    // so non-finite can ONLY be a corrupt stored bucket. FAIL CLOSED: loud console.error +
    // defect-naming popup in the refusal() popup shape, ZERO writes, NO
    // wrath_of_the_sea_refused row (a corrupt store is NOT an already-used row —
    // same law as this file's wildShapeUses guard). Bounded: the round-wrap /
    // initiative-roll clear lanes null this key unconditionally. Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[wrathOfTheSeaHandler] Refusing Wrath of the Sea attack — stored round latch is not a finite number:', playerName, USED_ROUND_KEY);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: action.automation?.type,
                description: `${action.name}: the stored round latch is invalid — the attack could not be made. Nothing spent.`,
                automation: action.automation,
            },
        };
    }
    if (usedRound === currentRound) {
        return refusal(action, playerName, campaignName, 'already_used_this_round', 'Once per turn — the Wrath of the Sea attack has already been used this round.');
    }

    const activeName = csFresh?.activeCreatureName;
    if (activeName && activeName !== playerName) {
        return refusal(action, playerName, campaignName, 'not_your_turn', `It is ${activeName}'s turn — Wrath of the Sea is a Bonus Action on your own turn.`);
    }

    return null;
}

async function resolveWrathActivation({ isAllyAttack, action, auto, playerStats, playerName, campaignName }) {
    if (isAllyAttack) return undefined;
    const wrathActive = getRuntimeValue(playerName, 'wrathOfTheSeaActive', campaignName);
    if (!wrathActive) {
        return await activateWrathEmanation(action, auto, playerStats, playerName, campaignName);
    }
    return undefined;
}

// Aquatic Affinity wiring (PHB 2024, Circle of the Sea level 6 —
// 2024/classes.json:4272 "The size of the Emanation created by your Wrath of
// the Sea increases to 10 feet"): the granted `aquaticAffinityEmanationRange`
// runtime key — CharSheet.jsx applyMovementPassives writes it (10) ONLY while
// the character's automation.passives carry the `aquatic_affinity` passive,
// and classRules2024.getFeatures level-gates that feature at level 6 — is the
// FIRST authority for this gate's radius and REPLACES the row's authored 5_ft
// base. The key's presence IS the level gate: an absent key (level 3-5
// druid) falls through to the authored 5-foot Emanation. PHB 2024 scopes the
// key to THIS lane only (the saveAttackHandler/warpingImplosion leak-reads
// were killed 2026-12-28). A PRESENT-but-corrupt bucket (non-finite /
// non-positive) fails CLOSED — loud console.error + honest refusal, zero
// writes, never a silent 5 (this file's NaN-GATE idiom: the wildShapeUses /
// round-latch guards above). Finiteness, not typeof (the '10'
// numeric-string face coerces through).
function resolveEmanationRangeFt(auto, playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'aquaticAffinityEmanationRange', campaignName);
    if (stored != null) {
        const granted = Number(stored);
        if (!Number.isFinite(granted) || granted <= 0) {
            console.error('[wrathOfTheSeaHandler] Refusing Emanation containment — stored aquaticAffinityEmanationRange is not a positive finite number:', playerName, { stored });
            return null;
        }
        return granted;
    }
    // Validate-first guard (charter Class A — no-fallback law, B5-13): the
    // retired tail `rangeToFeet(auto?.range) ?? DEFAULT_EMANATION_RANGE_FT`
    // SILENTLY FABRICATED a 5-foot Emanation on a corrupt/absent row range —
    // and the fabricated 5 was CONSUMED (this resolver →
    // resolveEmanationContainment → isWithinRange decides the committed
    // containment verdict). The canonical row authors `range: "5_ft"`
    // (2024/classes.json, Circle of the Sea), so the tail was redundant on
    // valid data — this face is corrupt-only (double corruption: no
    // Aquatic-Affinity grant AND no parseable row range). FAIL CLOSED: loud
    // console.error naming the face + null; the caller
    // (resolveEmanationContainment) turns it into the defect-naming refusal
    // popup BEFORE any save/damage write. ZERO writes. Same idiom as the
    // stored-grant face above.
    const authoredRange = rangeToFeet(auto?.range);
    if (authoredRange == null) {
        console.error('[wrathOfTheSeaHandler] Refusing Emanation containment — the row authors no parseable range:', playerName, auto?.range);
        return null;
    }
    return authoredRange;
}

// No-fallback law (charter Class A — B5-13, the resolveEmanationRangeFt
// precedent): the retired tail `?? DEFAULT_PUSH_DISTANCE_FT` SILENTLY
// FABRICATED a 15-foot push on a corrupt/absent row effectValue — and the
// fabricated 15 was CONSUMED (resolveNpcSaveAndDamage →
// registerTargetEffect's push value/movedDistanceFt + the log row's
// pushedDistanceFt). The canonical row authors `effectValue: "15_ft"`
// (2024/classes.json, Circle of the Sea), so the tail was redundant on
// valid data — this face is corrupt-only. FAIL CLOSED: loud console.error
// naming the face + null; the caller turns it into the defect-naming refusal
// popup BEFORE the latch stamp or any save/damage write. ZERO writes, NO
// refusal-log row (a corrupt row is NOT a feature-refusal row — this file's
// law).
function resolvePushDistanceFt(auto, playerName) {
    const authoredPushDistanceFt = rangeToFeet(auto?.effectValue);
    if (authoredPushDistanceFt == null) {
        console.error('[wrathOfTheSeaHandler] Refusing Wrath of the Sea attack — the row authors no parseable push distance (corrupt/absent effectValue; never fabricate):', playerName, auto?.effectValue);
        return null;
    }
    return authoredPushDistanceFt;
}

// CLA-393 gate 3 — emanation containment: the target must be within the
// Emanation radius of you (gridless combat resolves lenient, CLA-317).
async function resolveEmanationContainment(action, auto, playerName, target, campaignName) {
    const emanationRangeFt = resolveEmanationRangeFt(auto, playerName, campaignName);
    // Corrupt emanation-range face (NaN-GATE idiom — BOTH faces of the
    // resolver: the corrupt stored granted-key bucket AND the corrupt/absent
    // row range): defect-naming popup, ZERO writes, NO refusal-log row — a
    // corrupt store/row is NOT an out_of_range row.
    if (emanationRangeFt == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: action.automation?.type,
                description: `${action.name}: the granted Aquatic Affinity emanation range is invalid — the attack could not be made. Nothing spent.`,
                automation: action.automation,
            },
        };
    }
    const inRange = await isWithinRange(playerName, target.name, emanationRangeFt);
    if (!inRange) {
        return refusal(action, playerName, campaignName, 'out_of_range', `${target.name} is outside the ${emanationRangeFt}-foot Emanation.`);
    }
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const isAllyAttack = auto?.allyAttack === true;
    const playerName = playerStats.name;

    // fixpass#408 (the #405 idiom): the results-HTML label + save wording read
    // the handler's OWN resolved save canon. Row census: the ONLY Wrath row is
    // 2024 classes.json:4236 — it authors saveType "CON" (the unset truth for
    // saveType-less synthetic actions, same `auto.saveType || 'CON'` shape as
    // radiance's confirm) and carries NO half clause ("...succeed on a
    // Constitution saving throw ... or take Cold damage...") → success pays 0,
    // dcSuccess 'none' — what the log row + pending prompt already resolve. No
    // 5e row → no rules split (contrast radiance's rules-dependent domain).
    const saveType = auto.saveType || 'CON';
    const dcSuccess = 'none';

    // CLA-393: fresh combat context for the turn gate + round latch (CLA-371:
    // never a stale combatSummary mirror).
    const csFresh = await getCombatContext(campaignName);
    const currentRound = csFresh?.round || 1;

    const activationResult = await resolveWrathActivation({ isAllyAttack, action, auto, playerStats, playerName, campaignName });
    if (activationResult) return activationResult;

    const gateRefusal = checkWrathTurnGates(action, csFresh, currentRound, playerName, campaignName);
    if (gateRefusal) return gateRefusal;

    // #710 ally-fold refusal face (the resolver's contract above): a non-finite
    // stored ally grant refuses the attack HERE — before the damage roll, the
    // latch stamp or any save prompt. Defect-naming popup, ZERO writes, NO
    // refusal-log row (a corrupt store is NOT a feature-refusal row — the
    // file's law). The gate-resolver shape mirrors checkWrathTurnGates above.
    const wrathWisdom = resolveWrathWisdomAndDc(isAllyAttack, playerName, playerStats, campaignName);
    if (!wrathWisdom) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: the stored ally save DC / Wisdom modifier is invalid — the attack could not be made. Nothing spent.`,
                automation: auto,
            },
        };
    }
    const { wisMod, saveDc } = wrathWisdom;

    const diceCount = Math.max(1, wisMod);
    const damageFormula = `${diceCount}d6`;
    const damageResult = rollExpression(damageFormula);

    if (!damageResult) return null;

    const combatSummary = await loadCombatSummary(campaignName);
    const target = getTargetFromAttacker(combatSummary, playerName);

    if (!target) {
        return refusal(action, playerName, campaignName, 'no_armed_target', 'No current target selected — set the Target dropdown on your initiative card first.');
    }

    const containmentRefusal = await resolveEmanationContainment(action, auto, playerName, target, campaignName);
    if (containmentRefusal) return containmentRefusal;

    // Corrupt/absent row push-distance face (no-fallback law, B5-13 — the
    // resolver's contract above): defect-naming popup, ZERO writes, NO
    // refusal-log row — BEFORE the latch stamp or any save/damage write.
    const pushDistanceFt = resolvePushDistanceFt(auto, playerName);
    if (pushDistanceFt == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: the row authors no valid push distance — the attack could not be made. Nothing spent.`,
                automation: auto,
            },
        };
    }

    // CLA-371 lesson: serialize the latch — awaited stamp at the trigger, before
    // any save/damage writes, so a second same-round click reads the stamped round.
    // W11(a): canonical markOncePerTurn writer ({ round, activeCreature }).
    await markOncePerTurn(action.name, USED_ROUND_KEY, playerStats, campaignName);

    const isNpc = target.type === 'npc';
    const results = [];
    const playerPrompts = [];

    if (isNpc) {
        results.push(await resolveNpcSaveAndDamage({ action, combatSummary, target, playerName, playerStats, damageResult, damageFormula, saveDc, pushDistanceFt, campaignName }));
    } else {
        const promptId = `${action.name.replace(/\s+/g, '_')}_${target.name}_${Date.now()}`;

        registerPendingSavePrompt(promptId, {
            targetName: target.name,
            rawDamage: damageResult.total,
            saveDc,
            saveType,
            dcSuccess,
            damageType: 'cold',
            attackerName: playerName,
            name: action.name,
            formula: damageFormula,
            modifier: damageResult.modifier,
            rolls: damageResult.rolls,
            campaignName,
            setPopupHtml: () => { },
            isAoe: true,
        });

        sendSavePrompt(campaignName, {
            promptId,
            targetName: target.name,
            saveType,
            saveDc,
            sourceName: playerName,
        });

        playerPrompts.push({ promptId, targetName: target.name });
    }

    if (combatSummary) {
        storage.set('combatSummary', combatSummary, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    const resultsHtml = buildWrathResultsHtml({ action, saveDc, saveType, dcSuccess, damageFormula, damageResult, results, playerPrompts, pushDistanceFt });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: resultsHtml,
            automation: auto,
            results,
        },
    };
}
