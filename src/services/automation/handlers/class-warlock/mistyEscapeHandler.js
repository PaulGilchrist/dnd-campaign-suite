import { addEntry } from '../../../ui/logService.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { infoPopup } from '../../common/infoPopup.js';

// S265 (book-verified 2026-12-23 — THREE mirrors verbatim: sage5e.wikidot.com/
// subclass:the-archfey · dnd5e.wikidot.com/warlock:archfey ·
// tgla.wikidot.com/warlock:archfey): the 2014 PHB Archfey Misty Escape carries
// a rest clause — "Once you use this feature, you can't use it again until you
// finish a short or long rest" — and NO uses count. The 2014 subclass has NO
// Steps of the Fey feature: the pool this handler ran for BOTH rulesets is the
// 2024 Archfey's (Steps of the Fey — 2024/classes.json uses_expression 'CHA
// modifier_min_1' + recharge 'long_rest'), whose economy (CHA-mod-min-1 cap,
// LR-only refill) diverges from the 2014 book (cap 1, short-OR-long refill).
// The ruleset gate splits the lanes: the 2024 leg keeps the pool (the 2024
// book: the Misty Escape effects ride "among your Steps of the Fey options");
// the 2014 leg enforces the book clause — the row declares uses:1 +
// recharge:'short_or_long_rest' (the Illusory Self row shape) and the handler
// latches mistyEscapeUses, null-re-armed at BOTH rest seams (the
// SHORT_REST_RESOURCES + LONG_REST_RESOURCES registration — CLA-130: a latch
// missing from the reset lists dies permanently).
const USES_KEY = 'mistyEscapeUses';

// No-fallback law (charter Class A — the illusorySelfHandler.js resolveRowUses
// sibling): strict positive-finite face. The 2014 book GRANTS the limit (the
// rest clause above), so an ABSENT or corrupt uses face on this row is a data
// defect — NOT the S260 Beguiling unlimited shape (that row is book-silent on
// uses; this one is not). Fail-closed: a loud refusal, never an unlimited
// grant against a book-capped feature.
function resolveRowUses(automation) {
    const uses = automation?.uses;
    return typeof uses === 'number' && Number.isFinite(uses) && uses >= 1 ? uses : null;
}

// 2024 leg — the Steps-of-the-Fey pool read + FENCE W guard (the pre-S265
// lane, extracted to keep handle() under the complexity ceiling — the #295
// ratchet law; the guard bytes are unchanged). Returns { refusal } or
// { count, freeCastCountKey }.
function readStepsOfTheFeyPool(auto, playerStats, playerName, featureName, campaignName) {
    // Read Steps of the Fey count for the modal
    const usesMax = evaluateAutoExpression(auto.uses_expression || 'CHA modifier_min_1', playerStats) || 1;
    const freeCastCountKey = '_Steps_of_the_Fey_freeCastCount';
    const storedCount = getRuntimeValue(playerName, freeCastCountKey, campaignName);
    const currentCount = Number(storedCount ?? usesMax);

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 (c) defense-in-
    // depth — census lane 5; mistyWandererHandler readFreeCastCount FENCE W
    // shape — the SAME _Steps_of_the_Fey_freeCastCount bucket family): a
    // corrupt stored bucket coerces to NaN; the 2024 leg has NO zero gate
    // (exhaustion is the taunt modal's presentation — its hasUses blocks
    // option selection), so the NaN rode into the modal payload as
    // newCount: a "NaN remaining" display leak plus a live free-cast Skip
    // leg over a corrupt counter (bounded: the modal blocks selection so no
    // decrement write lands). The default leg is the evaluator-backed
    // usesMax (NOT provably finite from this expression — the FENCE W
    // ruling), so the TWO-operand presence form applies: only a PRESENT
    // non-finite stored bucket is refused; an absent key keeps the
    // rules-true usesMax default. The guard sits BEFORE the combat context,
    // the save DC, and the ability_use log row: FAILS CLOSED with a
    // defect-naming popup, ZERO writes, no log row (a corrupt store is NOT
    // an exhaustion face). Finiteness, not typeof.
    if (storedCount != null && !Number.isFinite(currentCount)) {
        console.error(`[mistyEscapeHandler] Refusing ${featureName} — stored ${freeCastCountKey} is not a finite number:`, playerName, storedCount);
        return { refusal: infoPopup(featureName, `${featureName} could not be used — its stored ${freeCastCountKey} counter is invalid. Nothing was spent.`, auto) };
    }
    return { count: currentCount, freeCastCountKey };
}

// 2014 leg — the book clause gate + spend: cap from the row's declared uses
// face (entry-proven), short-OR-long refill via the null-re-armed latch.
// Returns { refusal } or { count } — the PRE-spend count (the modal's hasUses
// display face). The spend write lands HERE: the handler owns it, because the
// modal's free-cast/chooser-skip lanes never decrement the counter they are
// handed (StepsOfTheFeyTauntModal handleFreeCastSkip/handleSkip carry no
// decrementCount call) — a modal-decrement design would leave the "Misty Step
// only (free cast)" lane unlimited.
async function gateAndSpend5eLatch(maxUses, auto, playerName, featureName, campaignName) {
    const storedCount = getRuntimeValue(playerName, USES_KEY, campaignName);
    const currentCount = Number(storedCount ?? maxUses);

    // Validate-first guard — the SAME two-operand presence form the 2024 leg
    // carries (FENCE W): the default leg (maxUses) is provably finite >= 1
    // (resolveRowUses at entry), so only a PRESENT non-finite stored bucket
    // is refused. Fail-closed, ZERO writes, no log row (a corrupt store is
    // NOT an exhaustion face). Finiteness, not typeof.
    if (storedCount != null && !Number.isFinite(currentCount)) {
        console.error(`[mistyEscapeHandler] Refusing ${featureName} — stored ${USES_KEY} is not a finite number:`, playerName, storedCount);
        return { refusal: infoPopup(featureName, `${featureName} could not be used — its stored ${USES_KEY} counter is invalid. Nothing was spent.`, auto) };
    }

    if (currentCount <= 0) {
        // W13=G12c fleet refusal row (the illusorySelfHandler exhausted-uses
        // twin): log before the popup, nothing spent. The rest name is the
        // row's OWN declared cadence — the 2014 book says "short or long
        // rest" (three mirrors).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Short or Long Rest).' });
        return { refusal: infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a Short or Long Rest.`, auto) };
    }

    // The use stamps here, before the ability_use row in handle() (the
    // activation IS the use — a refusal never reaches this write).
    await setRuntimeValue(playerName, USES_KEY, currentCount - 1, campaignName);
    return { count: currentCount };
}

// S282 face #4 — the save-DC face and the 2024-framed spell title are
// 2024-leg faces only: the 2024 row authorizes saveDc/saveAbility and the
// modal's Dreadful/Taunting saves consume the DC; the stripped 2014 row
// (S273 — no save faces; the 2014 book grants this feature NO save) carries
// none, and buildSaveDc would hit its no-saveDc sentinel — a FALSE-ALARM
// console.error (the row is not defective). The modal's 2014 face
// (renderMistyEscape5e) renders featureName (the book's "Misty Escape") and
// never reads saveDc — carrying the 2024-framed title on the 2014 leg would
// leak "Misty Step" into the shared result-view header (the modal's
// `title || featureName`). Honest absence: null saveDc / undefined title.
function resolveModalSaveFace(is2024, auto, playerStats) {
    if (!is2024) return { saveDc: null, title: undefined };
    return { saveDc: buildSaveDc(auto, playerStats), title: 'Misty Step' };
}

// S282 face #3 — the activation log is ruleset-split: the 2024 leg keeps the
// step-choice claim (the 2024 row authorizes the 2d10 Psychic Dreadful Step);
// the shared line's Dreadful Step claim was book-WRONG on the 2014 leg
// post-strip (the 2014 feature has NO Disappearing/Dreadful Step — "you can
// use your reaction to turn invisible and teleport up to 60 feet", three
// mirrors).
function activationLogDescription(is2024, playerName, featureName) {
    if (is2024) {
        return `${playerName} used ${featureName} — Reaction Misty Step cast. Choose Disappearing Step (Invisible) or Dreadful Step (2d10 Psychic damage) for nearby creatures.`;
    }
    return `${playerName} used ${featureName} — Reaction: turn invisible and teleport up to 60 feet to an unoccupied space you can see.`;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Misty Escape';

    // B2-9 ruleset gate idiom (beguilingDefensesHandler.js — the two editions'
    // Misty Escape are different economies: 2024 = the shared Steps-of-the-Fey
    // pool; 2014 = the book's once-per-short-or-long-rest clause). Rules
    // absent → '5e' (rulesFactory.js:27 app-wide canonical; #695/B5-7).
    const is2024 = (playerStats.rules || '5e') === '2024';

    // 2014 lane: the row's uses face validates at handle() ENTRY — BEFORE the
    // combat read and every spend (the resolveDreadAmbushRowFaces placement
    // canon). A corrupt/absent face refuses loudly naming the defect:
    // console.error + refusal row + popup, ZERO writes.
    let maxUses5e = null;
    if (!is2024) {
        maxUses5e = resolveRowUses(auto);
        if (maxUses5e == null) {
            console.error('[mistyEscapeHandler] Refusing — automation row carries no usable uses count (never fabricate):', auto);
            logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'uses_invalid', why: "the automation row's use count could not be resolved" });
            return infoPopup(featureName, `${featureName} refused: the automation row's use count could not be resolved. Nothing spent.`, auto);
        }
    }

    // Check that the player has recently taken damage
    // Intentional non-attack reader — ungated per ruling 2026-12-19 :1119.
    // Feature text (2014 + 2024 classes.json): "When you take damage, you can use
    // your reaction…" / "cast Misty Step as a Reaction in response to taking
    // damage" — the trigger is DAMAGE taken (any source), not an attack roll, so
    // the #803 attack-only rollType gate does NOT apply to this lane.
    const attackResult = await findLastAttack(campaignName);
    const damageEvent = attackResult.attackEvent;
    if (!damageEvent || attackResult.targetName !== playerName || !attackResult.totalDamage) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `No recent damage taken. ${featureName} can only be used as a Reaction when you take damage.`,
                automation: auto,
            },
        };
    }

    // The uses economy — ruleset-split (S265): the 2024 leg runs the Steps-of-
    // the-Fey pool; the 2014 leg enforces the book clause on its own latch.
    // freeCastCountKey stays null on the 2014 leg = the modal's existing
    // no-count-text path (the handler owns that spend). modalNewCount is the
    // modal's hasUses/display face.
    let freeCastCountKey = null;
    let modalNewCount = 0;
    if (is2024) {
        const pool = readStepsOfTheFeyPool(auto, playerStats, playerName, featureName, campaignName);
        if (pool.refusal) return pool.refusal;
        freeCastCountKey = pool.freeCastCountKey;
        modalNewCount = pool.count;
    } else {
        const gate = await gateAndSpend5eLatch(maxUses5e, auto, playerName, featureName, campaignName);
        if (gate.refusal) return gate.refusal;
        modalNewCount = gate.count;
    }

    // Get combat context for eligible targets (creatures within 5 ft of the space you left/appear in)
    const cs = await getCombatContext(campaignName);
    const eligibleTargets = cs?.creatures?.filter(c => c.name !== playerName) || [];

    // S282 faces #3/#4 — the ruleset-split save face + title and the
    // ruleset-split activation log line (see the helpers above).
    const { saveDc, title } = resolveModalSaveFace(is2024, auto, playerStats);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: activationLogDescription(is2024, playerName, featureName),
    }).catch((e) => { console.error("[mistyEscapeHandler:log-error]", e); });

    return {
        type: 'modal',
        modalName: 'stepsOfTheFeyTaunt',
        payload: {
            mode: 'mistyEscape',
            title,
            targets: eligibleTargets,
            action,
            playerStats,
            campaignName,
            saveDc,
            featureName,
            newCount: modalNewCount,
            freeCastCountKey,
        },
    };
}