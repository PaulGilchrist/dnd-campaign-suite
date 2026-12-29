// S275 (book-verified 2026-12-23 — THREE mirrors verbatim: sage5e.wikidot.com/
// subclass:the-archfey · dnd5e.wikidot.com/warlock:archfey ·
// tgla.wikidot.com/warlock:archfey): the 2014 PHB Archfey siblings Fey Presence
// (lv1) + Dark Delirium (lv14) carried book rest clauses in their descriptions
// but NO automation block. Both are BUILT here per the owner's 2026-12-23
// build ruling ("all book written rules to be honestly implemented and accurate
// to those rules") on the S265 landed feature-build shape: strict resolveRowUses
// at entry + a gated tracked-key latch with the FENCE W two-operand guard +
// handler-owned spend at activation + rest-refill via the restRules-constants
// registrations (SHORT_REST_RESOURCES + LONG_REST_RESOURCES — the CLA-130 law:
// a latch missing from the reset lists dies permanently).
//
// BOOK TEXTS (three mirrors, identical):
//   Fey Presence — "As an action, you can cause each creature in a 10-foot cube
//     originating from you to make a Wisdom saving throw against your warlock
//     spell save DC. The creatures that fail their saving throws are all charmed
//     or frightened by you (your choice) until the end of your next turn. Once
//     you use this feature, you can't use it again until you finish a short or
//     long rest."
//   Dark Delirium — "As an action, choose a creature that you can see within 60
//     feet of you. It must make a Wisdom saving throw against your warlock spell
//     save DC. On a failed save, it is charmed or frightened by you (your choice)
//     for 1 minute or until your concentration is broken (as if you are
//     concentrating on a spell). This effect ends early if the creature takes any
//     damage. ... You must finish a short or long rest before you can use this
//     feature again."
//
// 2014-ONLY census (the B2-9 split has nothing to split): 2024/classes.json
// Archfey Patron ships Steps of the Fey / Misty Escape / Beguiling Defenses /
// Bewitching Magic — NO Fey Presence and NO Dark Delirium row exists in the 2024
// data (byte-verified 2024/classes.json:12104-12219). Each type therefore has
// EXACTLY ONE producer (the 2014 classes.json row) and no ruleset branch is
// authored here — a 2024 leg would be unreachable dead code (charter Class E).
//
// Face split (landed precedents):
//   - Fey Presence = the fearHandler multi-target shape: combat context →
//     eligible creatures (AreaEffectTargetModalBase's gridless idiom: distance
//     filter WHEN token positions exist, table adjudication when gridless) →
//     sequential save prompts → per-failed-save charmed/frightened choice.
//   - Dark Delirium = the postCastRiderHandler single-target shape:
//     resolveTarget → save prompt → choice. Dark Delirium's concentration /
//     damage early-end clauses ride the log note as GM-adjudicated copy — the
//     landed Beguiling Defenses B2-9 shape for this exact clause family
//     ("The charm ends if X takes any damage (GM-adjudicated) or after 1
//     minute", beguilingDefensesHandler.js:295) behind the owner-duration-law
//     finite 10-round 'combat' backstop clock.
// Deterministic: both handle() faces are pure over the mocked runtime store /
// save-prompt / combat-context / map-service seams.
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { addCondition } from '../../../combat/conditions/conditionSaveService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { infoPopup } from '../../common/infoPopup.js';
import * as mapsService from '../../../maps/mapsService.js';
import { getDistanceFeet, rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { isDistanceInRange } from '../../../rules/combat/rangeCheck.js';
import { isCreaturePresent } from '../../../combat/creaturePresence.js';
import utils from '../../../ui/utils.js';

const FEY_PRESENCE_USES_KEY = 'feyPresenceUses';
const DARK_DELIRIUM_USES_KEY = 'darkDeliriumUses';

// The book's choice token — the SAME authored face the 2024 College of Glamour
// riderSave row uses (2024/classes.json:1946 "condition": "Charmed or
// Frightened"). STRICT map: a row that authors anything else is a corrupt face
// (the retired postCastRider `|| [auto.condition.toLowerCase()]` tail would
// have fabricated a single-condition grant from it — no-fallback law, charter
// Class A). Both producers (classes.json Fey Presence lv1 + Dark Delirium lv14)
// author exactly this token (census 2026-12-23).
const CONDITION_CHOICES = {
    'Charmed or Frightened': ['charmed', 'frightened'],
};

// No-fallback law (charter Class A — the illusorySelfHandler.js /
// mistyEscapeHandler.js resolveRowUses sibling): strict positive-finite face.
// The 2014 book GRANTS the limit (the rest clauses above), so an ABSENT or
// corrupt uses face on either row is a data defect — fail-closed: a loud
// refusal, never an unlimited grant against a book-capped feature.
function resolveRowUses(automation) {
    const uses = automation?.uses;
    return typeof uses === 'number' && Number.isFinite(uses) && uses >= 1 ? uses : null;
}

// Fey Presence duration — "until the end of your next turn": the canonical
// conversion (conditionHandler.resolveDurationRounds, pinned by
// conditionHandler-necroticShroud.test.js) is 2 rounds; sub-minute ⇒ NO sweep
// marker (owner duration law — a plain finite count, expirationQueue ladder).
function feyPresenceExpiry(duration) {
    if (String(duration || '').toLowerCase() === 'until_end_of_next_turn') {
        return { rounds: 2, until: null, note: 'The condition lasts until the end of your next turn (2 rounds).' };
    }
    return null;
}

// Dark Delirium duration — "for 1 minute": the owner-duration-law canonical
// parser (clauseDurationClock — the postCastRiderHandler.riderDurationToExpiry
// twin): 1 minute → 10 rounds at 1 round = 6 seconds + the 'combat' ladder
// marker (≥1 min <1 h — swept early at a new initiative roll or a rest). The
// concentration / damage early-end clauses are GM-adjudicated copy behind this
// backstop (the landed Beguiling Defenses B2-9 shape — see the file header).
function darkDeliriumExpiry(duration) {
    const clock = clauseDurationClock(String(duration || '').toLowerCase().replace(/_/g, ' '));
    if (clock) {
        return { ...clock, note: null }; // the DD note is target-specific — built at apply time
    }
    return null;
}

// The choice event pair — a LOCAL copy of the landed postCastRiderHandler.js:44-65
// shape (the module-private showConditionChoice is not exported; the per-handler
// local-copy idiom mirrors the repo's resolveRowUses twins). The global
// ConditionChoiceModal (App.jsx-mounted) answers via condition-choice-selected /
// condition-choice-skipped.
function showConditionChoice(targetName, conditions) {
    const promptId = `condition-choice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
        const handleChoice = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('condition-choice-selected', handleChoice);
            window.removeEventListener('condition-choice-skipped', handleSkip);
            resolve(event.detail.condition);
        };
        const handleSkip = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('condition-choice-selected', handleChoice);
            window.removeEventListener('condition-choice-skipped', handleSkip);
            resolve(null);
        };
        window.addEventListener('condition-choice-selected', handleChoice);
        window.addEventListener('condition-choice-skipped', handleSkip);
        window.dispatchEvent(new CustomEvent('condition-choice-show', {
            detail: { promptId, targetName, conditions },
        }));
    });
}

// The S265 latch gate (mistyEscapeHandler.gateAndSpend5eLatch shape): the
// stored counter defaults to the row's entry-proven maxUses (null/absent =
// re-armed); the FENCE W TWO-OPERAND presence guard refuses only a PRESENT
// non-finite stored bucket (the default leg is provably finite >= 1 — a corrupt
// store is NOT an exhaustion face: no refusal row, zero writes); the exhaustion
// arm logs the W13=G12c refusal row before the popup; the spend write lands
// HERE — the handler owns it (the activation IS the use; a refusal never
// reaches this write, and a save-prompt dismissal never refunds it — the §9
// pay-early family). Rest-refill: both latch keys are registered in
// SHORT_REST_RESOURCES + LONG_REST_RESOURCES (null re-arm at both seams).
async function gateAndSpend({ usesKey, maxUses, auto, playerName, featureName, campaignName }) {
    const storedCount = getRuntimeValue(playerName, usesKey, campaignName);
    const currentCount = Number(storedCount ?? maxUses);

    if (storedCount != null && !Number.isFinite(currentCount)) {
        console.error(`[archfeyPresence] Refusing ${featureName} — stored ${usesKey} is not a finite number:`, playerName, storedCount);
        return { refusal: infoPopup(featureName, `${featureName} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`, auto) };
    }

    if (currentCount <= 0) {
        // The rest name is the row's OWN declared cadence — both 2014 book
        // texts say "short or long rest" (three mirrors).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Short or Long Rest).' });
        return { refusal: infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a Short or Long Rest.`, auto) };
    }

    await setRuntimeValue(playerName, usesKey, currentCount - 1, campaignName);
    return { count: currentCount };
}

// Apply the chosen condition to a failed-save target — the canonical
// conditionSaveService.addCondition face (SetConditionModal / beguilingDefenses
// consumer): aura suppression (Aura of Courage/Devotion) + the target's own
// condition immunity (Protection from Evil and Good lane — the target's stats
// resolved from `characters`, SetConditionModal.applyConditionToCreature shape)
// ride INSIDE the call; the activeConditionMeta stamp powers the repeat-save
// DC badge. Suppression logs the honest immunity advisory (SetConditionModal
// logImmunity shape) and arms NO clock; a landed condition arms the finite
// expiry clock ({ type: 'condition', condition } — the clearExpirationEffects
// registry shape, :657) + the condition-applied row.
function applyChosenCondition({ cs, characters, targetName, condition, saveDc, saveType, playerName, featureName, campaignName, expiry, note }) {
    const targetCharacter = characters?.find(c => utils.getName(c.name) === targetName);
    const targetStats = targetCharacter?.computedStats || targetCharacter;
    const conditionLabel = condition.charAt(0).toUpperCase() + condition.slice(1);
    const result = addCondition({
        combatSummary: cs,
        creatureName: targetName,
        conditionDef: { key: condition, label: conditionLabel },
        dc: saveDc,
        ability: saveType,
        getRuntimeValue,
        setRuntimeValue,
        campaignName,
        playerStats: targetStats,
    });

    if (result?.suppressed) {
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'condition_immune_advisory',
            characterName: targetName,
            sourceName: playerName,
            abilityName: featureName,
            description: `${targetName} failed ${saveType} save against ${featureName} but is immune to ${conditionLabel} — condition not applied.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[archfeyPresence] Error logging immunity advisory:', e); });
        return 'immune';
    }

    addExpiration({
        attackerName: playerName,
        targetName,
        effects: [{ type: 'condition', condition }],
        campaignName,
        rounds: expiry.rounds,
        until: expiry.until ?? undefined,
    });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: conditionLabel,
        reason: featureName,
        note: `${targetName} is ${conditionLabel} by ${playerName} — ${featureName}. ${note}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[archfeyPresence] Error logging condition:', e); });
    return 'applied';
}

// The Fey Presence area geometry — conditionHandler.resolveAttackerMapPosition
// + AreaEffectTargetModalBase.findTargetGridPosition shapes (both module-private
// locals; copied per the per-handler idiom). The gridless idiom is the base
// lane's own: with no map / no attacker position / no target position, distance
// is unmeasurable — the creature stays eligible and the table adjudicates the
// cube (AreaEffectTargetModalBase.jsx:106-112 `if (!mapData || !attackerPos)
// return true` / `if (!targetPos) return true`).
async function resolveAreaGeometry(campaignName, mapName, playerName) {
    if (!mapName) return { mapData: null, attackerPos: null };
    try {
        const mapData = await mapsService.loadMapData(campaignName, mapName);
        const attackerPlayer = mapData?.players?.find(p => p.name === playerName);
        return {
            mapData,
            attackerPos: attackerPlayer ? { gridX: attackerPlayer.gridX, gridY: attackerPlayer.gridY } : null,
        };
    } catch (error) {
        console.warn('[archfeyPresence] Attacker position unavailable for the area filter:', error);
        return { mapData: null, attackerPos: null };
    }
}

function isWithinAreaFeet(mapData, attackerPos, targetName, rangeFeet) {
    if (!mapData || !attackerPos) return true;
    const targetPos = mapData.players?.find(p => p.name === targetName)
        || mapData.placedItems?.find(i => i.name === targetName);
    // Owner ruling 2026-12-29 ("unplaced creature should be in range"): a token
    // present but WITHOUT finite coordinates is unplaced — distance is
    // UNMEASURABLE (getDistanceFeet yields NaN, which no `<=` comparison accepts
    // and isDistanceInRange would then reject). Attacker and target therefore
    // stay area-ELIGIBLE (fail-open), mirroring the universal isWithinRange
    // rule; only a placed↔placed pair genuinely beyond rangeFeet is excluded.
    const hasPosition = t => !!t && Number.isFinite(t.gridX) && Number.isFinite(t.gridY);
    if (!hasPosition(attackerPos) || !hasPosition(targetPos)) return true;
    return isDistanceInRange(getDistanceFeet(attackerPos, { gridX: targetPos.gridX, gridY: targetPos.gridY }), rangeFeet);
}

// The shared entry validation — the S265 canon (resolveDreadAmbushRowFaces
// placement): the row faces validate at handle() ENTRY, BEFORE the combat read
// and every spend. Each corrupt face refuses loudly naming the defect with
// ZERO writes. uses/condition are player-facing refusals (W13=A fleet row);
// duration/range are developer-only data-hole guards (refusalLog.js:7-8 —
// console-only, never a table refusal row).
function validateRowFaces({ auto, featureName, playerName, campaignName, resolveExpiry, requireRange }) {
    const maxUses = resolveRowUses(auto);
    if (maxUses == null) {
        console.error('[archfeyPresence] Refusing — automation row carries no usable uses count (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'uses_invalid', why: "the automation row's use count could not be resolved" });
        return { refusal: infoPopup(featureName, `${featureName} refused: the automation row's use count could not be resolved. Nothing spent.`, auto) };
    }

    const choices = CONDITION_CHOICES[auto?.condition] || null;
    if (!choices) {
        console.error('[archfeyPresence] Refusing — automation row carries no usable Charmed-or-Frightened condition face (never fabricate):', auto);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'condition_invalid', why: "the automation row's condition face could not be resolved to the book's Charmed-or-Frightened choice" });
        return { refusal: infoPopup(featureName, `${featureName} refused: the automation row's condition face could not be resolved. Nothing spent.`, auto) };
    }

    const expiry = resolveExpiry(auto.duration);
    if (!expiry) {
        console.error('[archfeyPresence] Refusing — automation row carries no parseable duration (never fabricate a clock):', auto);
        return { refusal: infoPopup(featureName, `${featureName} refused: the automation row's duration could not be resolved. Nothing spent.`, auto) };
    }

    let rangeFeet = null;
    if (requireRange) {
        const parsed = rangeToFeet(auto.range);
        if (typeof parsed !== 'number' || !Number.isFinite(parsed) || parsed <= 0) {
            console.error('[archfeyPresence] Refusing — automation row carries no usable range (never fabricate):', auto);
            return { refusal: infoPopup(featureName, `${featureName} refused: the automation row's range could not be resolved. Nothing spent.`, auto) };
        }
        rangeFeet = parsed;
    }

    return { maxUses, choices, expiry, rangeFeet };
}

// Fey Presence (2014 Archfey lv1) — the fearHandler multi-target shape.
export async function handleFeyPresence(action, playerStats, campaignName, mapName, characters) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Fey Presence';

    const faces = validateRowFaces({ auto, featureName, playerName, campaignName, resolveExpiry: feyPresenceExpiry, requireRange: true });
    if (faces.refusal) return faces.refusal;
    const { maxUses, choices, expiry, rangeFeet } = faces;

    // Target face FIRST (the zero-spend refusal ruling): the book's effect is
    // entirely on the creatures ("each creature in a 10-foot cube ... to make a
    // Wisdom saving throw") — an empty area effects nothing, so it charges
    // nothing (the landed no-target refusals — saveOnlyHandler 'no_target' —
    // are zero-spend too; the spend-first mistyEscape shape fits a SELF-effect
    // feature, not this one).
    const cs = await getCombatContext(campaignName);
    const { mapData, attackerPos } = await resolveAreaGeometry(campaignName, mapName, playerName);
    const eligibleTargets = (cs?.creatures || [])
        .filter(c => isCreaturePresent(c) && c.name !== playerName)
        .filter(c => isWithinAreaFeet(mapData, attackerPos, c.name, rangeFeet))
        .map(c => c.name);

    if (eligibleTargets.length === 0) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_targets_in_area', why: 'no creatures in combat within the 10-foot cube originating from you' });
        return infoPopup(featureName, `No creatures within the 10-foot cube originating from you. ${featureName} has no effect. Nothing spent.`, auto);
    }

    // The latch gate + spend (the activation IS the use).
    const gate = await gateAndSpend({ usesKey: FEY_PRESENCE_USES_KEY, maxUses, auto, playerName, featureName, campaignName });
    if (gate.refusal) return gate.refusal;

    const saveDc = buildSaveDc(auto, playerStats);
    const saveType = auto.saveType;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} — each creature in a 10-foot cube originating from you must make a ${saveType} saving throw (DC ${saveDc}) or become charmed or frightened by you (your choice) until the end of your next turn.`,
    }).catch((e) => { console.error('[archfeyPresence:log-error]', e); });

    // Sequential per-target saves (the fearHandler shape — one prompt at a
    // time; the GM rolls monsters, players roll themselves in the shared
    // SavePromptModal queue). A failed save presents the book's choice
    // (postCastRider shape); a Skip applies nothing.
    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const targetName of eligibleTargets) {
        const { promise } = createSaveListener(campaignName, {
            targetName,
            saveType,
            saveDc,
            // CLA-034 threading: the save is rolled against a Charmed-or-
            // Frightened effect — both conditions ride so conditional_advantage
            // passives can key on the save's own condition.
            saveConditions: choices,
        });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            results.push(`${targetName} succeeded on the ${saveType} save.`);
            continue;
        }

        const chosen = await showConditionChoice(targetName, choices);
        if (chosen === null) {
            results.push(`${targetName} failed the save — no condition chosen.`);
            continue;
        }

        const outcome = applyChosenCondition({
            cs, characters, targetName, condition: chosen, saveDc, saveType,
            playerName, featureName, campaignName, expiry, note: expiry.note,
        });
        if (outcome === 'applied') {
            affectedCount++;
            results.push(`${targetName} is ${chosen}.`);
        }
    }

    return infoPopup(featureName, `${featureName}: ${affectedCount} creature(s) affected, ${savedCount} saved. ${results.join(' ')} Each affected creature is charmed or frightened by you (your choice) until the end of your next turn.`, auto);
}

// Dark Delirium (2014 Archfey lv14) — the postCastRiderHandler single-target
// shape. The 60-foot face is the target SELECTION's job (the book: "choose a
// creature that you can see within 60 feet of you" — the landed single-target
// save lanes saveOnlyHandler/postCastRider trust the selection face exactly
// this way; no handler-side distance re-check).
export async function handleDarkDelirium(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Dark Delirium';

    const faces = validateRowFaces({ auto, featureName, playerName, campaignName, resolveExpiry: darkDeliriumExpiry, requireRange: false });
    if (faces.refusal) return faces.refusal;
    const { maxUses, choices, expiry } = faces;

    // Target face FIRST (zero-spend refusal — saveOnlyHandler 'no_target'
    // shape): "choose a creature that you can see within 60 feet of you" —
    // no chosen creature, no activation.
    const targetInfo = await resolveTarget(campaignName, playerName);
    const targetName = targetInfo?.target?.name || null;
    if (!targetName) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_target', why: 'no target selected — the feature requires a creature you can see within 60 feet of you' });
        return infoPopup(featureName, `No target selected — ${featureName} requires a creature you can see within 60 feet of you. Select a target in combat first. Nothing spent.`, auto);
    }

    // The latch gate + spend (the activation IS the use).
    const gate = await gateAndSpend({ usesKey: DARK_DELIRIUM_USES_KEY, maxUses, auto, playerName, featureName, campaignName });
    if (gate.refusal) return gate.refusal;

    const cs = targetInfo.cs;
    const saveDc = buildSaveDc(auto, playerStats);
    const saveType = auto.saveType;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} — ${targetName} must make a ${saveType} saving throw (DC ${saveDc}) or become charmed or frightened by you (your choice) for 1 minute or until your concentration is broken (as if you are concentrating on a spell). The effect ends early if the creature takes any damage (GM-adjudicated).`,
    }).catch((e) => { console.error('[archfeyPresence:log-error]', e); });

    const { promise } = createSaveListener(campaignName, {
        targetName,
        saveType,
        saveDc,
        saveConditions: choices,
    });

    const saveResult = await promise;

    if (saveResult.success) {
        return infoPopup(featureName, `${targetName} succeeded on the ${saveType} save (DC ${saveDc}) — ${featureName} has no effect on it.`, auto);
    }

    const chosen = await showConditionChoice(targetName, choices);
    if (chosen === null) {
        return infoPopup(featureName, `${targetName} failed the save — no condition chosen.`, auto);
    }

    // The DD early-end note is target-specific (the book's two GM-adjudicated
    // clauses) — the shared expiry note stays null for this lane.
    const note = `The illusion lasts for 1 minute (10 rounds, combat-scoped) or until your concentration is broken (as if you are concentrating on a spell), and ends early if ${targetName} takes any damage (GM-adjudicated). Until it ends, ${targetName} thinks it is lost in a misty realm and can see and hear only itself, you, and the illusion.`;
    const outcome = applyChosenCondition({
        cs, characters, targetName, condition: chosen, saveDc, saveType,
        playerName, featureName, campaignName, expiry, note,
    });

    if (outcome === 'immune') {
        return infoPopup(featureName, `${targetName} failed the save but is immune to ${chosen} — condition not applied.`, auto);
    }
    return infoPopup(featureName, `${targetName} is ${chosen} by you for 1 minute (or until your concentration is broken — GM-adjudicated; the effect also ends early if ${targetName} takes any damage).`, auto);
}