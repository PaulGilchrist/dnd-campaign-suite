import { rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import * as mapsService from '../../../maps/mapsService.js';
import { getCombatContext, getAttackerTargetName } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { resolveUses, resolveScaling } from '../../../combat/automation/automationExpressions.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { fetchSpellOverlays, overlayTargetId } from '../../../maps/spellOverlayService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const AREA_SHAPES = new Set(['emanation', 'cone', 'line', 'sphere', 'cube', 'cylinder', 'square', 'circle', 'wall', 'cage', 'floor', 'area']);

function isAreaShape(shape) {
    if (!shape) return false;
    const lower = shape.toLowerCase();
    return AREA_SHAPES.has(lower) || AREA_SHAPES.has(lower.split('_')[0]);
}

// Class A (B5-13 no-fallback; beguilingTwistHandler.js:77-83 /
// conditionHandler.js:176-182 resolveRangeFeet template — the ROW is the sole
// author): ONE resolution order feeding all three modal legs — the row's
// authored range, then feet the shape token itself carries. A THIRD
// Aquatic-Affinity runtime-key authority USED to sit here and was a LEAK
// (self-adjudicated #2): PHB 2024 scopes Aquatic Affinity to the
// Wrath-of-the-Sea Emanation ONLY, so the key CharSheet.jsx:184 writes for
// that feature's own consumption lane must NEVER override a save-attack
// picker's range — the read is DELETED (the consumption-side wiring lives in
// wrathOfTheSeaHandler/CharSheet — other lanes, untouched here).
// The retired universal `emanation_30ft ? 30 : 10` tail FABRICATED a range
// the book never grants as a universal default (every book emanation range is
// per-feature authored), and the condition leg never read the row's authored
// range at all — Grease/Web gated their picker at a fabricated 10 ft against
// their authored 60 ft. Absent/corrupt on every leg is a corrupt row, not a
// default: loud console.error + null — the caller refuses honestly (zero
// writes; every caller is a picker route that has only GATEd at this point),
// never a silent 30/10. The corrupt-row face carries NO W13=A refusal row —
// this file's NaN-GATE idiom: a corrupt row is not an in-game exhaustion face.
function getEmanationRange(auto, playerStats, playerName) {
    if (auto.range) {
        const authored = rangeToFeet(auto.range);
        if (authored != null && Number.isFinite(authored) && authored > 0) return authored;
        console.error('[saveAttackHandler] Refusing emanation range — authored range is unparseable or non-positive (corrupt row, never fabricate, B5-13):', auto.range);
        return null;
    }
    const baseRange = rangeToFeet(auto.shape);
    if (baseRange && baseRange > 0) return baseRange;
    console.error('[saveAttackHandler] Refusing emanation range — automation block authors no usable range (no parseable feet on the shape; corrupt row, never fabricate, B5-13):', playerName, auto);
    return null;
}

// Lane-inactive law: the tracked-uses consumption lane is active ONLY when
// the automation explicitly declares a budget (uses or usesMax). No
// declaration ⇒ inactive — no read, no decrement, no refusal, no phantom
// <action>Uses write.
function isTrackedUsesLaneActive(auto) {
    return auto.uses !== undefined || auto.usesMax !== undefined;
}

function getRiderDescription(effect, effectValue) {
    if (!effect) return '';
    switch (effect) {
        case 'speed_reduction': {
            const feet = effectValue?.replace('_ft', '')?.replace('_', '') || '15';
            return `the target's Speed is reduced by ${feet} ft`;
        }
        case 'push': {
            // Copy-honesty census (fixpass#1251, S221 H4 — the priority face):
            // the retired `|| '10'` tail laundered a valueless effectValue
            // into "pushed 10 ft" — copy that CONTRADICTS the book's 15 ft
            // (Wrath of the Sea / Oceanic Gift) if it ever fired. Every live
            // producer authors "15_ft" (2024/classes.json:4262/:4316/:4332 —
            // the only effectValue rows in public/data), so the tail was
            // corrupt-only → the lane's honest-absence idiom (fix#167,
            // useAttackDamageResolution.js:1429-1438): no fabricated distance,
            // loud error. The push claim itself stays true; the enforcement
            // value rides the te lane's own writes (this face is copy-only —
            // #1247 faces #10/#11).
            const dist = effectValue?.replace('_ft', '')?.replace('_', '');
            if (!dist) {
                console.error('[saveAttackHandler] push rider authors no effectValue distance — logging the push without a fabricated distance (B5-13):', effectValue);
                return 'the target is pushed';
            }
            return `the target is pushed ${dist} ft`;
        }
        default:
            return effect;
    }
}

function dcSuccessLabel(dcSuccess) {
    return dcSuccess === 0 ? 'none' : (dcSuccess === 0.5 ? 'half' : dcSuccess);
}

// Resolve per-option details if applicable
function applyOptionDetails(auto, action, playerStats, campaignName) {
    if (!(auto.hasOptions && auto.optionDetails)) return;
    const optionKey = `_${action.name.replace(/\s+/g, '_')}_option`;
    const chosenOption = getRuntimeValue(playerStats.name, optionKey, campaignName);
    if (chosenOption && auto.optionDetails[chosenOption]) {
        Object.assign(auto, auto.optionDetails[chosenOption]);
    }
}

// Resource consumption for save attacks: Channel Divinity, Wild Shape (with
// area expiration setup), or tracked uses (with rage-point fallback).
// Returns a refusal popup, or null when the cost was paid.
//
// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 5 — the
// celestialRevelationGates / zealousPresenceHandler idiom): the consumeUses
// flag splits the lane in two. The PICKER routes (saveAttackHeal / setCondition /
// saveAttackAoe) pass false at handle() — GATE ONLY, zero writes, so a
// cancelled pick wastes nothing — and their confirm legs re-run the whole cost
// with true via confirmSaveAttackPickerSpend (the bucket re-reads FRESH at
// confirm: picker-dwell drain refuses honestly with zero spend). The IMMEDIATE
// routes (condition popup, effect popup, damage roll) pass true at handle() —
// their spend-at-open IS the commit, unchanged. One canonical spend shape per
// path class; no dual spend paths.
async function consumeSaveAttackCost(action, auto, playerStats, campaignName, spend) {
    if (auto.resourceCost === 'channel_divinity') {
        return consumeChannelDivinity(action, auto, playerStats, campaignName, spend.consumeUses);
    }

    if (auto.resourceCost === 'wild_shape') {
        return consumeWildShapeUses(action, auto, playerStats, campaignName, spend);
    }

    return consumeTrackedUses(action, auto, playerStats, campaignName, spend.consumeUses);
}

// W10(a) spend-on-confirm transport predicate: true when the action declares a
// saveAttackHandler resource lane (Channel Divinity, Wild Shape, or a
// tracked-uses budget). The picker confirm legs consult this BEFORE awaiting
// confirmSaveAttackPickerSpend — a lane-less action (the MonsterCardModal
// monster host's automation-less rows, the uses-less Grease/Web/Necrotic
// Shroud spell rows) takes NO await, keeping its confirm dispatch synchronous.
export function hasSaveAttackPickerSpendLane(action) {
    const auto = action?.automation;
    if (!auto) return false;
    return auto.resourceCost === 'channel_divinity'
        || auto.resourceCost === 'wild_shape'
        || isTrackedUsesLaneActive(auto);
}

// W10(a) SPEND ON CONFIRM — the picker lanes' ONE spend leg (the
// confirmZealousPresence / confirmVitalityOfTheTree re-gate precedent): the
// confirm leg re-runs the full cost with consumeUses=true. The gate re-reads
// the bucket FRESH at confirm — a concurrent tab draining the resource while
// the picker dwells refuses with the lane's own W13=A row / NaN-GATE console
// refusal and ZERO writes; the picker keeps its selection and renders the
// honest refusal face. Returns the refusal popup, or null when the cost was
// paid. Lane-less actions are inert (null) — the monster host and the
// uses-less spell rows never spend.
export async function confirmSaveAttackPickerSpend(action, playerStats, campaignName, resolvedShape) {
    if (!hasSaveAttackPickerSpendLane(action)) return null;
    return consumeSaveAttackCost(action, action.automation, playerStats, campaignName, { resolvedShape, consumeUses: true });
}

function refusalPopup(action, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
            automation: auto,
        },
    };
}

async function consumeChannelDivinity(action, auto, playerStats, campaignName, consumeUses) {
    const storedCharges = getRuntimeValue(playerStats.name, 'channelDivinityCharges');
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const maxCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges ?? 2;
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric channelDivinityCharges bucket coerces to
    // NaN through Number(), and `NaN <= 0` is FALSE — the gate below would PASS and
    // the spend would write NaN into the runtime store. Refuse loudly naming the
    // defect, ZERO writes; never repair or silently coerce the corrupt bucket. A
    // corrupt store is NOT a uses-exhausted W13=A row, so no refusal-log row is
    // added. Finite faces (numeric strings included) are untouched — this checks
    // finiteness, not typeof.
    if (storedCharges != null && !Number.isFinite(currentCharges)) {
        console.error('[saveAttackHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name, storedCharges);
        return refusalPopup(action, auto, 'No Channel Divinity charges remaining.');
    }

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): <feature-slug>_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return refusalPopup(action, auto, 'No Channel Divinity charges remaining.');
    }

    if (consumeUses) {
        await setRuntimeValue(playerStats.name, 'channelDivinityCharges', currentCharges - 1, campaignName);
    }
    return null;
}

async function consumeWildShapeUses(action, auto, playerStats, campaignName, spend) {
    const { resolvedShape, consumeUses } = spend;
    const maxWS = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.wild_shape || 0;
    const currentWS = getRuntimeValue(playerStats.name, 'wildShapeUses', campaignName);
    const resolvedWS = currentWS != null ? Number(currentWS) : maxWS;
    const cost = auto.doubleEmanation ? 2 : 1;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom): a non-numeric
    // wildShapeUses bucket coerces to NaN through Number(), and `NaN < cost` is
    // FALSE — the gate below would PASS and the spend would write NaN into the
    // runtime store. Refuse loudly naming the defect, ZERO writes. Finite faces
    // (numeric strings included) are untouched — this checks finiteness, not typeof.
    if (currentWS != null && !Number.isFinite(resolvedWS)) {
        console.error('[saveAttackHandler] Refusing Wild Shape spend — stored wildShapeUses is not a finite number:', playerStats.name, currentWS);
        return refusalPopup(action, auto, `${action.name}: Not enough Wild Shape uses remaining. ${cost} use${cost > 1 ? 's' : ''} required.`);
    }

    if (resolvedWS < cost) {
        // W13=A refusal row (popup kept): <feature-slug>_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'not_enough_wild_shape_uses', why: `not enough Wild Shape uses remaining (${cost} use${cost > 1 ? 's' : ''} required).` });
        return refusalPopup(action, auto, `${action.name}: Not enough Wild Shape uses remaining. ${cost} use${cost > 1 ? 's' : ''} required.`);
    }

    if (consumeUses) {
        await setRuntimeValue(playerStats.name, 'wildShapeUses', resolvedWS - cost, campaignName);

        // Set up duration expiration for area effects — part of the SPEND commit
        // (W10(a)): the gate-only leg stays zero-write, so the expiration arms
        // beside the decrement, on both lanes (handle-time for the immediate
        // routes, confirm-time for the picker routes).
        applyShapeDurationExpiration(action, auto, playerStats, resolvedShape, campaignName);
    }
    return null;
}

// LANE G4 (owner ruling D6=A, 2026-11-29 — parseDurationRounds RETIRED): the
// authored duration byte routes straight through the CANONICAL law parsers
// (zoneDurationClock.js) — sub-minute 'N_rounds' counts stay plain finite
// clocks (clauseDurationRounds), ≥1-minute clauses convert to the FINITE
// count at 1 round = 6 seconds carrying the DERIVED sweepClassForRounds
// marker (clauseDurationClock — the spiritualWeaponService.js pattern)
// — maturity OR sweep, whichever seam hits first. The G1 interim (0-sentinel
// backfill via parseDurationRounds) is fully collapsed: nothing but the
// authored byte is consulted. A duration naming no parseable clause is LOUD
// with no clock armed (MA-1215 never-fabricate; the shape buff drops at
// initiative/rest cleanup).
function applyShapeDurationExpiration(action, auto, playerStats, resolvedShape, campaignName) {
    if (!(auto.duration && isAreaShape(resolvedShape))) return;
    const clock = resolveAuthoredDurationClock(auto.duration);
    if (!clock) {
        console.error(`[saveAttackHandler:duration-unparseable] "${auto.duration}" — no canonical clock parsed (no minute/hour clause, no finite rounds count); no expiration armed (shape buff drops at initiative/rest cleanup).`);
        return;
    }
    addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
        { type: 'remove_active_buff', buffName: action.name }
    ], campaignName, rounds: clock.rounds, ...(clock.until ? { until: clock.until } : {}) });
}

// Shared canonical duration→clock resolution for this handler's two clock
// lanes (area-shape buff expiry + SetConditionModal thread). ONE parser pair,
// no dual-format surface: undefined clock ⇒ caller decides (LOUD leg lives at
// each site's contract).
function resolveAuthoredDurationClock(duration) {
    const rounds = clauseDurationRounds(duration);
    if (rounds != null) return { rounds };
    return clauseDurationClock(duration);
}

async function consumeTrackedUses(action, auto, playerStats, campaignName, consumeUses) {
    // Lane-inactive law (isTrackedUsesLaneActive): no uses/usesMax ⇒ the
    // tracked-uses lane is INACTIVE — no read, no decrement, no refusal, no
    // phantom <action>Uses write. Without this guard resolveUses' level
    // fallthrough (automationExpressions.js:12) phantom-decremented the 4
    // uses-less data save_attack automations (Grease, Web ×2, Necrotic Shroud)
    // and falsely refused the at-will spell after `level` casts.
    if (!isTrackedUsesLaneActive(auto)) return null;

    // fixpass#586 RECHARGE-COPY FAMILY (adjudicated FIX): the refusal copy
    // names the rest off the DATA's recharge authorship — the 5e Breath
    // Weapon row (public/data/races.json) authors recharge:'short_rest'
    // ("you cannot use it again until you complete a short or long rest"),
    // and this gate used to refuse it with fixed Long Rest copy. ONE
    // derivation feeds the lane's three copy faces (corrupt-bucket guard +
    // exhaustion why + exhaustion popup), mirroring the healingHandler
    // gateTrackedUses conditional rest-name idiom; this lane's
    // long_rest_or_expend_rage class is long-rest-based (its restore leg is
    // payWithRagePointOrRefuse), so it folds into the Long Rest side.
    const restName = auto.recharge === 'long_rest' || auto.recharge === 'long_rest_or_expend_rage'
        ? 'Long Rest'
        : 'Short Rest';

    // No-fallback law (Class A B5-13 — Batch #480): the retired
    // `?? playerStats.level` tail FABRICATED `uses = level` whenever
    // resolveUses honestly refused — DEAD before the item-9 census
    // (resolveUses never returned null), REACHABLE now that resolveUses
    // refuses loudly on a corrupt level/proficiency face
    // (automationExpressions.js). A uses budget is authored (usesMax) or
    // honestly resolved — never fabricated from the character's level.
    // Validate-first: loud console.error + the lane's honest refusal popup,
    // ZERO writes, gate BEFORE the bucket read. A corrupt budget face is NOT
    // an in-game exhaustion face — no W13=A row (this file's corrupt-row
    // idiom, the NaN-GATE guards below).
    const resolvedUses = auto.usesMax ?? resolveUses(playerStats, auto.uses);
    if (resolvedUses == null) {
        console.error('[saveAttackHandler] Refusing tracked-uses spend — the automation authors no usable uses budget (resolveUses refused a corrupt level/proficiency face; never fabricate uses from character level, B5-13):', playerStats.name, auto.uses);
        return refusalPopup(action, auto, `${action.name} refused: its automation block authors no usable uses budget. Nothing spent.`);
    }
    const maxUses = resolvedUses > 0 ? resolvedUses : 0;

    if (maxUses > 0) {
        const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
        const storedValue = getRuntimeValue(playerStats.name, usesKey);
        const currentUses = Number(storedValue ?? maxUses);
        // Validate-first guard (fixpass#18 NaN-GATE family idiom): a non-numeric
        // uses bucket coerces to NaN through Number(), and `NaN <= 0` is FALSE —
        // the gate below would PASS and the decrement would write NaN into the
        // runtime store. Refuse loudly naming the defect, ZERO writes. Finite
        // faces (numeric strings included) are untouched — finiteness, not typeof.
        if (storedValue != null && !Number.isFinite(currentUses)) {
            console.error('[saveAttackHandler] Refusing tracked-uses spend — stored uses bucket is not a finite number:', playerStats.name, usesKey, storedValue);
            return refusalPopup(action, auto, `${action.name} has been used and cannot be used again until a ${restName}.`);
        }
        if (currentUses <= 0) {
            if (auto.recharge === 'long_rest_or_expend_rage') {
                return payWithRagePointOrRefuse(action, auto, playerStats, campaignName, consumeUses);
            } else {
                // W13=A refusal row (popup kept): uses-exhausted leg — the fleet
                // tracked-uses token, why AND popup naming the rest off the
                // data's recharge authorship (fixpass#586 idiom; the fixed Long
                // Rest copy this gate used to carry is gone — the 5e Breath
                // Weapon row authors short_rest). Before any payment —
                // "Nothing spent." stays honest on both legs.
                logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_uses_remaining', why: `no uses remaining (recharges on a ${restName}).` });
                return refusalPopup(action, auto, `${action.name} has been used and cannot be used again until a ${restName}.`);
            }
        } else if (consumeUses) {
            await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
        }
    }
    return null;
}

// Pays one Rage point for a uses-exhausted long_rest_or_expend_rage feature.
// Returns the refusal popup when the rage pool is corrupt (non-finite) or
// empty, null when a point was spent. EXTRACTED from consumeTrackedUses to keep
// that function decision-neutral under the complexity ratchet (#295 law) — the
// NaN-GATE validate-first guard adds a refusal path the ratchet-capped function
// cannot carry inline. Behaviour-preserving: the spend and both refusal legs are
// verbatim from the inline form.
async function payWithRagePointOrRefuse(action, auto, playerStats, campaignName, consumeUses) {
    const storedRage = getRuntimeValue(playerStats.name, 'ragePoints', campaignName);
    const currentRage = storedRage != null ? Number(storedRage) : (playerStats._trackedResources?.ragePoints?.current ?? 0);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric ragePoints bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the spend
    // would write NaN into the runtime store. Refuse loudly naming the defect,
    // ZERO writes; never repair or silently coerce the corrupt bucket. Finite
    // faces (numeric strings included) are untouched — finiteness, not typeof.
    if (storedRage != null && !Number.isFinite(currentRage)) {
        console.error('[saveAttackHandler] Refusing rage-point spend — stored ragePoints is not a finite number:', playerStats.name, storedRage);
        return refusalPopup(action, auto, `${action.name} has been used and cannot be used again until a long rest.`);
    }
    if (currentRage <= 0) {
        // W13=A refusal row (popup kept): uses exhausted AND the rage
        // pool is empty — compound token per the illusorySelfHandler
        // no_uses_remaining_no_slots precedent (the same
        // long_rest_or_expend_rage mechanic zealousPresenceHandler.js
        // carries). Before the rage payment — "Nothing spent." honest.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_uses_remaining_no_rage_points', why: 'no uses remaining and no Rage points available to expend instead (recharges on a Long Rest).' });
        return refusalPopup(action, auto, `${action.name} has been used and cannot be used again until a long rest.`);
    }
    if (consumeUses) {
        await setRuntimeValue(playerStats.name, 'ragePoints', currentRage - 1, campaignName);
    }
    return null;
}

async function resolveAttackerPosition(mapName, campaignName, playerStats) {
    let attackerPos = null;
    let mapData = null;
    let attackerPlayer = null;
    if (!mapName) return { attackerPos, mapData, attackerPlayer };
    try {
        mapData = await mapsService.loadMapData(campaignName, mapName);
        attackerPlayer = mapData?.players?.find(p => p.name === playerStats.name);
        if (attackerPlayer) {
            attackerPos = { gridX: attackerPlayer.gridX, gridY: attackerPlayer.gridY };
        }
    } catch (error) { console.warn('[saveAttackHandler] Attacker position unavailable:', error); }
    return { attackerPos, mapData, attackerPlayer };
}

async function buildHealModal({ action, auto, playerStats, campaignName, mapName, resolved }) {
    const { resolvedShape, resolvedDamageType, saveDcValue, dcSuccess } = resolved;
    const cs = await getCombatContext(campaignName);
    const { attackerPos, mapData, attackerPlayer } = await resolveAttackerPosition(mapName, campaignName, playerStats);

    // The row's authored range is the first authority; getEmanationRange
    // loud-gates the corrupt/absent face (Class A B5-13 — null refuses here,
    // zero writes: the picker routes have only GATEd at this point).
    const rangeFeet = getEmanationRange({ ...auto, shape: resolvedShape }, playerStats, playerStats.name);
    if (rangeFeet == null) {
        return refusalPopup(action, auto, `${action.name} refused: its automation block carries no usable range. Nothing spent.`);
    }

    const damageScalingEntry = resolveScaling(playerStats, auto.scaling);
    const resolvedDamageExpressionForHealModal = damageScalingEntry?.damage || auto.damage || '';
    const healScalingEntry = resolveScaling(playerStats, auto.healScaling);
    const resolvedHealExpression = healScalingEntry?.damage || auto.healExpression || '';

    return {
        type: 'modal',
        modalName: 'saveAttackHeal',
        payload: {
            // W10(a) spend-on-confirm transport (the saveAttackAoe payload's
            // action+playerStats shape): the confirm leg re-runs the cost through
            // confirmSaveAttackPickerSpend at APPLY — handle() only gated.
            action,
            playerStats,
            combatSummary: cs,
            attackerName: playerStats.name,
            attackerPos,
            saveDc: saveDcValue,
            campaignName,
            mapData,
            featureName: action.name,
            saveType: auto.saveType || 'CON',
            rangeFeet,
            damageExpression: resolvedDamageExpressionForHealModal,
            damageType: resolvedDamageType,
            healExpression: resolvedHealExpression,
            dcSuccess: dcSuccessLabel(dcSuccess),
            shape: resolvedShape,
            attackerGridX: attackerPlayer?.gridX,
            attackerGridY: attackerPlayer?.gridY,
        },
    };
}

async function buildConditionModal({ action, auto, playerStats, campaignName, mapName, resolvedShape, saveDcValue }) {
    const cs = await getCombatContext(campaignName);
    const { attackerPos, mapData, attackerPlayer } = await resolveAttackerPosition(mapName, campaignName, playerStats);

    // Parity with the heal/aoe legs: the row's authored range is the first
    // authority (the pre-fix face called getEmanationRange unconditionally,
    // so Grease/Web gated their picker at the fabricated 10 ft against their
    // authored 60 ft). Corrupt/absent face: loud-gated inside
    // getEmanationRange, honest refusal here, zero writes.
    const rangeFeet = getEmanationRange({ ...auto, shape: resolvedShape }, playerStats, playerStats.name);
    if (rangeFeet == null) {
        return refusalPopup(action, auto, `${action.name} refused: its automation block carries no usable range. Nothing spent.`);
    }

    // LANE G4 cure (owner ruling D6=A, 2026-11-29) for the 5e Grease
    // save_attack instant-death bug: the retired parseDurationRounds stamped
    // 0 for '1 minute' (spells.json:5052) and SetConditionModal armed that as
    // expiryRounds:0 — the Prone clock matured the SAME round it landed. The
    // canonical parsers now thread a FINITE clock + derived sweep marker
    // into the modal (addExpiration-side discipline: `until` rides ONLY when
    // derived): '1 minute' ⇒ {rounds:10,'combat'} — matching its
    // grease_area_save twin (greaseAreaSaveHandler zoneDurationRounds/
    // zoneExpirationUntil), 'Concentration, up to 1 hour' (Web) ⇒
    // {rounds:600,'rest'}. Indeterminate 'until_*_turn' prose and absent
    // bytes keep their exact pre-existing plain-hold contract: undefined
    // rounds, null marker, NO new LOUD leg (that leg guards only bytes the
    // buff-expiry lane already treated as clock material).
    const clock = auto.duration ? resolveAuthoredDurationClock(auto.duration) : undefined;

    return {
        type: 'modal',
        modalName: 'setCondition',
        payload: {
            // W10(a) spend-on-confirm transport (the saveAttackAoe payload's
            // action+playerStats shape): the confirm leg re-runs the cost through
            // confirmSaveAttackPickerSpend at APPLY — handle() only gated. The
            // sibling producers (conditionHandler's channelDivinityCharges prop
            // lane, greaseAreaSaveHandler) carry no action, so their confirms
            // stay spend-inert.
            action,
            playerStats,
            combatSummary: cs,
            attackerName: playerStats.name,
            attackerPos,
            saveDc: saveDcValue,
            campaignName,
            mapData,
            featureName: action.name,
            conditionName: auto.conditionInflicted.toLowerCase(),
            saveType: auto.saveType || 'WIS',
            rangeFeet,
            durationRounds: clock?.rounds,
            expirationUntil: clock?.until ?? null,
            shape: resolvedShape,
            attackerGridX: attackerPlayer?.gridX,
            attackerGridY: attackerPlayer?.gridY,
        },
    };
}

// Handle AoE damage (not heal, not condition-only)
async function buildAoeModal({ action, auto, playerStats, campaignName, resolvedShape, resolvedDamageType, saveDcValue, dcSuccess }) {
    const cs = await getCombatContext(campaignName);
    const attackerTargetName = getAttackerTargetName(cs, playerStats.name);
    const isOverlayTargeted = attackerTargetName?.startsWith('overlay-');

    let activeOverlay = null;
    if (isOverlayTargeted) {
        const overlayId = overlayTargetId(attackerTargetName);
        const overlays = await fetchSpellOverlays(campaignName);
        activeOverlay = overlays.find(o => o.id === overlayId) || null;
    }

    // The row's authored range is the first authority; getEmanationRange
    // loud-gates the corrupt/absent face (Class A B5-13 — null refuses here,
    // zero writes: the picker routes have only GATEd at this point).
    const rangeFeet = getEmanationRange({ ...auto, shape: resolvedShape }, playerStats, playerStats.name);
    if (rangeFeet == null) {
        return refusalPopup(action, auto, `${action.name} refused: its automation block carries no usable range. Nothing spent.`);
    }

    const resolvedDamageExpression = auto.damage;
    const scalingEntry = resolveScaling(playerStats, auto.scaling);
    const resolvedDamageForModal = scalingEntry?.damage || resolvedDamageExpression;

    return {
        type: 'modal',
        modalName: 'saveAttackAoe',
        payload: {
            action,
            playerStats,
            campaignName,
            shape: resolvedShape,
            range: rangeFeet,
            damage: resolvedDamageForModal,
            damageType: resolvedDamageType,
            saveType: auto.saveType || 'DEX',
            saveDc: saveDcValue,
            dcSuccess: dcSuccessLabel(dcSuccess),
            activeOverlay,
        },
    };
}

// W10(a) SPEND ON CONFIRM split-lane router (owner ruling 2026-12-19 BATCH 5
// item 5): ONE classifier feeds BOTH the spend decision (handle() — picker
// routes gate, immediate routes spend at open) and the result dispatch, so the
// two can never disagree. Picker routes open a target picker whose confirm leg
// owns the spend (confirmSaveAttackPickerSpend); immediate routes ARE the
// commit (popup or damage roll — nothing left to cancel), so their handle-time
// spend is legitimate and stays.
const PICKER_ROUTES = new Set(['healModal', 'conditionModal', 'aoeModal']);

function resolveSaveAttackRoute(auto, resolvedShape) {
    // Handle save_attack with healing expression — use a modal for area + healing
    if (auto.healExpression && isAreaShape(resolvedShape)) return 'healModal';

    if (auto.conditionInflicted && !auto.damage) {
        return isAreaShape(resolvedShape) ? 'conditionModal' : 'conditionPopup';
    }

    // Handle effect-only (no damage) case, e.g. Cold's speed reduction
    if (!auto.damage && auto.effect) return 'effectPopup';

    // Handle AoE damage (not heal, not condition-only)
    if (isAreaShape(resolvedShape) && auto.damage && !auto.healExpression && !auto.conditionInflicted) return 'aoeModal';

    return 'rollResult';
}

function routeSaveAttack({ action, auto, playerStats, campaignName, mapName, resolved, route }) {
    const { resolvedShape, resolvedDamageType, saveDcValue, dcSuccess } = resolved;
    switch (route) {
        case 'healModal':
            return buildHealModal({ action, auto, playerStats, campaignName, mapName, resolved });
        case 'conditionModal':
            return buildConditionModal({ action, auto, playerStats, campaignName, mapName, resolvedShape, saveDcValue });
        case 'conditionPopup':
            return conditionInflictedPopup(action, auto, saveDcValue);
        case 'effectPopup':
            return effectOnlyPopup(action, auto, saveDcValue);
        case 'aoeModal':
            return buildAoeModal({ action, auto, playerStats, campaignName, resolvedShape, resolvedDamageType, saveDcValue, dcSuccess });
        default:
            return buildSaveAttackRollResult({ action, auto, playerStats, resolvedShape, resolvedDamageType, saveDcValue, dcSuccess });
    }
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    applyOptionDetails(auto, action, playerStats, campaignName);

    // Normalize pushEffect to effect for push-based effects
    if (auto.pushEffect && !auto.effect) {
        auto.effect = auto.pushEffect;
    }

    // Resolve variable damage type from subrace (e.g., Draconic Ancestry Breath Weapon)
    const resolvedDamageType = resolveSaveAttackDamageType(auto, playerStats);

    // Resolve variable shape — default to cone if variable
    let resolvedShape = auto.shape || '';
    if (resolvedShape === 'variable') {
        resolvedShape = 'cone';
    }

    // W10(a) SPEND ON CONFIRM: classify the route ONCE, then the cost lane
    // follows it — a PICKER route GATES only here (zero writes; the cancelled
    // pick wastes nothing and the confirm leg spends via
    // confirmSaveAttackPickerSpend), an IMMEDIATE route spends at open (its
    // popup/roll IS the commit — unchanged).
    const route = resolveSaveAttackRoute(auto, resolvedShape);
    const costPopup = await consumeSaveAttackCost(action, auto, playerStats, campaignName, { resolvedShape, consumeUses: !PICKER_ROUTES.has(route) });
    if (costPopup) return costPopup;

    const dcSuccess = auto.dcSuccess ?? (resolvedShape === 'cone' ? 0.5 : 0);

    const saveDcValue = buildSaveDc(auto, playerStats);

    return routeSaveAttack({ action, auto, playerStats, campaignName, mapName: _mapName, route, resolved: { resolvedShape, resolvedDamageType, saveDcValue, dcSuccess } });
}

function conditionInflictedPopup(action, auto, saveDcValue) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} — ${auto.saveType || 'WIS'} save DC ${saveDcValue}. On a failed save, target has the ${auto.conditionInflicted} condition.`,
            automation: auto,
        },
    };
}

function effectOnlyPopup(action, auto, saveDcValue) {
    const riderDesc = getRiderDescription(auto.effect, auto.effectValue);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} — ${auto.saveType || 'DEX'} save DC ${saveDcValue}. On a failed save, ${riderDesc}.`,
            automation: auto,
        },
    };
}

function resolveSaveAttackDamageType(auto, playerStats) {
    let resolvedDamageType = auto.damageType || '';
    if (resolvedDamageType !== 'variable') return resolvedDamageType;
    const subrace = playerStats.race?.subrace;
    if (subrace?.damage_resistance) {
        resolvedDamageType = subrace.damage_resistance;
    }
    return resolvedDamageType;
}

function buildSaveAttackRollResult({ action, auto, playerStats, resolvedShape, resolvedDamageType, saveDcValue, dcSuccess }) {
    const resolvedDamageExpression = auto.damage;
    const scalingEntry = resolveScaling(playerStats, auto.scaling);
    const damageExpression = scalingEntry?.damage || resolvedDamageExpression;
    const damageResult = rollExpression(damageExpression);
    if (!damageResult) return null;

    const notes = [];
    if (resolvedShape && isAreaShape(resolvedShape)) {
        notes.push('Magical Darkness in the area is dispelled.');
    }
    if (auto.effect) {
        notes.push(getRiderDescription(auto.effect, auto.effectValue));
    }

    return {
        type: 'roll',
        payload: {
            rollType: 'damage',
            name: action.name,
            formula: damageExpression,
            total: damageResult.total,
            rolls: damageResult.rolls,
            modifier: damageResult.modifier,
            notes: notes.length > 0 ? notes.join(' ') : undefined,
            contextConfig: {
                damageType: resolvedDamageType,
                saveDc: saveDcValue,
                saveType: auto.saveType || 'DEX',
                dcSuccess: dcSuccessLabel(dcSuccess),
                attackerName: playerStats.name,
                conditionInflicted: auto.conditionInflicted || null,
                shape: resolvedShape,
            },
        },
    };
}
