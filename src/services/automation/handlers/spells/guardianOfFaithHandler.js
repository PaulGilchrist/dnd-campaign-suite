import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { applyDamageToTarget, computeDamageAfterSave } from '../../../rules/combat/applyDamage.js';
import { loadCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { createSaveListener, buildSaveDc } from '../../common/savePrompt.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

/**
 * LANE GZ (GX4=C owner ruling 2026-11-30) — Guardian of Faith engine lane.
 *
 * DISK AUTHORITY (quoted, both rulesets — the GX brief's "Until Dispelled /
 * class 5" guess is REJECTED by the bytes: duration is '8 hours',
 * concentration FALSE on both):
 *   5e   spells.json: duration "8 hours", concentration false, range "30
 *        feet", level 4, conjuration, damage {Radiant, {'4':'20'}}, dc
 *        {DEX, half}, area_of_effect {cylinder, 10} — "Any creature hostile
 *        to you that moves to a space within 10 feet of the guardian for the
 *        first time on a turn must succeed on a dexterity saving throw. The
 *        creature takes 20 radiant damage on a failed save, or half as much
 *        damage on a successful one. The guardian vanishes when it has dealt
 *        a total of 60 damage."
 *   2024 spells.json: same '8 hours'/non-conc/20-Radiant/DEX-half bytes;
 *        trigger clause "moves to a space within 10 feet … for the first
 *        time on a turn OR STARTS ITS TURN THERE".
 *
 * LANE SHAPE: spiritualWeaponService force-record precedent (SP-112, verified
 * 2026-11-30): the guardian is persisted as an activeBuff on the CASTER with
 * its own marker name; token space is not grid-modeled (pool-only precedent),
 * the 10-ft gate goes through isWithinRange (gridless → lenient §7).
 * DURATION LAW: authored '8 hours' ⇒ FINITE 4800 rounds (8×600) + sweep
 * class 'rest' via clauseDurationClock — short OR long rest sweeps it
 * early, an initiative roll never does; the generic short-rest buff wipe is
 * the same-class belt.
 * EFFECT SEAM: turn-start adjudication — turnStartEffects.js pre-playerStats
 * seam (applyHolyNimbusDamage/whirlwind sibling family, the "G10 starry 4th
 * sibling" shape named in the brief). The engine has NO move-into-zone seam
 * (grep census: no Spirit Guardians/Wall of Fire consumer either), so the
 * 2024 "starts its turn there" clause is the modeled trigger and the 2014
 * move-in clause rides the same seam as its elapsed-time proxy; the cast
 * popup/log carry the written wording honestly.
 * Save prompts WAIT INDEFINITELY (no-timers law): the tick registers a
 * createSaveListener and resolves via the 'save-result' event — the turn
 * itself never blocks on the answer. Pool accounting: the guardian's
 * remaining budget decrements by the damage actually dealt (post-save
 * halving, post-resistance finalDamage from the verified applyDamageToTarget
 * return) and the guardian vanishes at 0.
 */

const GUARDIAN_BUFF_NAME = 'Guardian of Faith';
const GUARDIAN_EFFECT = 'guardian_of_faith';
// Disk-authored constants (quoted above): 10-ft radius and the written
// 60-damage vanish clause. Class A #1074: the DEX-save/half/Radiant faces
// are NOT constants — both rulesets' disk rows author damage_type 'Radiant',
// dc_type 'DEX', dc_success 'half', and the retired `|| 'Radiant'` /
// `|| GUARDIAN_SAVE_TYPE` / `|| GUARDIAN_DC_SUCCESS` tails fabricated them
// for corrupt rows (validate-first, never fabricate — even a book-true value).
const GUARDIAN_RADIUS_FT = 10;
const GUARDIAN_POOL_TOTAL = 60;
// W11=A canonical duration token (badge formatter time-words); disk prose
// '8 hours' keeps flowing verbatim into log copy.
const GUARDIAN_DURATION_TOKEN = '8_hours';

// Disk damage-ladder read with the house highest-below fallback
// (resolveHealExpression twin): both rows author '20' flat at every level.
// Class A #1076-fu1: the slot level is the caller's validate-first face
// (handle()'s parseFiniteFace(spell.level) guard) — the retired
// `spell.level || 4` tail never re-fabricates a level here.
function resolveGuardianDamage(spell, slotLevel) {
    const ladder = spell?.damage?.damage_at_slot_level;
    if (!ladder || typeof ladder !== 'object') return null;
    const levels = Object.keys(ladder).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
    const expression = ladder[String(slotLevel)] ?? ladder[slotLevel]
        ?? (levels.filter(l => l <= slotLevel).length ? ladder[levels.filter(l => l <= slotLevel).pop()] : null);
    if (expression == null) return null;
    const amount = Number(expression);
    return Number.isFinite(amount) && amount > 0 ? amount : null;
}

// Class A #1062 (the #1060 faithfulHound cast-face duration sibling): the
// validated duration face (null = corrupt/missing — the caller refuses loudly,
// never fabricates; the resolveGuardianDamage twin). The disk rows (BOTH
// rulesets, quoted above) author duration '8 hours', so a row without one is
// corrupt. Out-of-line to keep handle() inside the eslint complexity budget
// (§45 hoist precedent — resolveHoundDurationText).
function resolveGuardianDurationText(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// Class A #1074 (the #1062 duration sibling — the WRITE-side buff faces):
// the validated spell faces for the buff row (null = corrupt/missing — the
// caller refuses loudly, never fabricates; the resolveGuardianDurationText
// twin). The disk rows (BOTH rulesets, quoted above) author damage_type
// 'Radiant', dc_type 'DEX', dc_success 'half', so a row missing any of them
// is corrupt — the retired `|| 'Radiant'` / `|| GUARDIAN_SAVE_TYPE` /
// `|| GUARDIAN_DC_SUCCESS` tails laundered fabricated faces into the stored
// buff row the turn-start lane later rolls through. Multi-face validator, the
// #1057 isValidHoundForce shape; out-of-line to keep handle() inside the
// eslint complexity budget (§45 hoist precedent).
function isAuthoredText(value) {
    return typeof value === 'string' && value.trim() !== '';
}

// Finite-number face read (fixpass#1076-fu1) — the CharActionModals parseHp /
// ShortRestModal isCorruptStoredHp NaN-GATE idiom: finite faces (numeric
// strings included) pass; null/''/non-numeric = UNRESOLVED → null. Callers
// refuse loudly on null, never fabricate (the #1074 validate-first family).
function parseFiniteFace(value) {
    if (value == null || value === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}

function resolveGuardianBuffFaces(spell) {
    const damageType = spell?.damage?.damage_type;
    const saveType = spell?.dc?.dc_type;
    const dcSuccess = spell?.dc?.dc_success;
    return isAuthoredText(damageType) && isAuthoredText(saveType) && isAuthoredText(dcSuccess)
        ? { damageType, saveType, dcSuccess }
        : null;
}

// Class A #1074 (the READ-side twins): the stored-record validity gate —
// the turn-start save prompt and the damage roll through damageType /
// saveType / dcSuccess, so a corrupt record refuses LOUDLY at the
// consumption seam, BEFORE the prompt write + pool accounting (zero writes;
// console-only per refusalLog.js:7-8 — a data-hole guard is never a
// campaign-log row). The cast lane always writes the three faces validated
// (resolveGuardianBuffFaces above), so a stored record missing any of them
// is corrupt — the retired `|| 'Radiant'` / `|| GUARDIAN_SAVE_TYPE` /
// `|| GUARDIAN_DC_SUCCESS` tails silently fabricated the written faces for
// exactly those rows.
function isValidGuardianRecord(guardian) {
    return isAuthoredText(guardian.damageType) && isAuthoredText(guardian.saveType) && isAuthoredText(guardian.dcSuccess);
}

// The success-consequence faces (Class D copy honesty — the #1074
// validate-first family's copy siblings, fixpass#1095): the record/row's
// ROW-SOURCED dcSuccess decides what a successful save pays, and
// computeDamageAfterSave's OWN bounded arms own that semantics ('half'
// halves, 'full' pays full per MA-0367, every other value zeroes per
// MA-0218 'none' semantics — applyDamage.js). The copy states the outcome
// the lane will actually produce, never an author-remembered default. BOTH
// rulesets' disk rows author 'half' (quoted above) — the uniform faces stay
// byte-identical to the historical copy; the divergent faces state the
// engine's real outcome (#1090's 'none' fixture test pins the no-damage
// save-success row; no production row sources a non-'half' value, so the
// divergent faces are future-proofing, not a live lie).
function describePromptSuccessFace(dcSuccess) {
    if (dcSuccess === 'half') return '(half on a success)';
    if (dcSuccess === 'full') return '(full damage on a success)';
    return '(no damage on a success)';
}

// The summons-copy twin of describePromptSuccessFace — the same engine arms
// in the summons row's own framing (the cast lane's face: buffFaces.dcSuccess).
function describeSummonsSuccessFace(dcSuccess) {
    if (dcSuccess === 'half') return 'or half as much on a successful one';
    if (dcSuccess === 'full') return 'or full damage on a successful one';
    return 'or no damage on a successful one';
}

function dropQueuedGuardianExpiry(casterName, campaignName) {
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(Array.isArray(e?.effects) && e.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === GUARDIAN_BUFF_NAME)));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, KEY, kept, campaignName);
    }
}

function buildGuardianBuffRow({ faces, slotLevel, damage, saveDc, markerName, activatedRound, casterName }) {
    return {
        name: GUARDIAN_BUFF_NAME,
        effect: GUARDIAN_EFFECT,
        spell: GUARDIAN_BUFF_NAME,
        duration: GUARDIAN_DURATION_TOKEN,
        slotLevel,
        damage,
        // Class A #1074: bare pass-through of the caller's validate-first-
        // proven faces (the retired `|| 'Radiant'` / `|| GUARDIAN_SAVE_TYPE`
        // / `|| GUARDIAN_DC_SUCCESS` fabrications — the #1055 damageType twin).
        damageType: faces.damageType,
        saveType: faces.saveType,
        dcSuccess: faces.dcSuccess,
        saveDc,
        radiusFt: GUARDIAN_RADIUS_FT,
        poolMax: GUARDIAN_POOL_TOTAL,
        poolRemaining: GUARDIAN_POOL_TOTAL,
        markerName,
        activatedRound,
        sourceCharacter: casterName,
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    // No-fallback law (charter Class A — fixpass#1076-fu1, the #1067 spell.level
    // sibling — the orphaned slot-level face): the retired `spell.level || 4`
    // tails laundered a fabricated slot level 4 for a corrupt/missing-level
    // spell row into the damage-ladder rung pick AND the stored buff row's
    // slotLevel (the summons log copy quotes it). The disk rows (BOTH rulesets,
    // quoted above) author level 4, so a row without a finite level is corrupt.
    // Validate-first with the identical sibling shape (the duration + buff-face
    // guards below — same cast lane, same data-hole class): loud console.error +
    // refusal row + popup, ZERO state writes — no buff row, no clock, no
    // summons log.
    const slotLevel = parseFiniteFace(spell.level);
    if (slotLevel == null) {
        console.error('[guardianOfFaithHandler] Spell row carries no finite level — no guardian, no clock (never fabricate):', spell);
        logFeatureRefusal(campaignName, {
            featureName: GUARDIAN_BUFF_NAME,
            characterName: playerStats.name,
            reason: 'slot_level_missing',
            why: "the spell row's level could not be resolved",
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${GUARDIAN_BUFF_NAME} refused: the spell row's level could not be resolved. Nothing spent.`,
            },
        };
    }

    const damage = resolveGuardianDamage(spell, slotLevel);

    if (damage == null) {
        // MA-1215 data hole — the row must author the 20-Radiant ladder.
        console.error(`[guardianOfFaithHandler] Disk damage ladder unresolvable for slot level ${slotLevel} — no guardian, no clock (never fabricate).`);
        // W13=A (owner ruling 2026-11-30) refusal row — the identical
        // unresolvable-ladder class as armorOfAgathysHandler MA-1215 (token +
        // why byte-exact); popup kept, zero state writes, row BEFORE the return.
        logFeatureRefusal(campaignName, {
            featureName: GUARDIAN_BUFF_NAME,
            characterName: playerStats.name,
            reason: 'damage_ladder_unresolvable',
            why: 'the spell row\'s damage ladder could not be resolved for the cast slot level',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${GUARDIAN_BUFF_NAME} refused: the spell row's damage ladder could not be resolved. Nothing spent.`,
            },
        };
    }

    // No-fallback law (charter Class A — fixpass#1062, the #1060 faithfulHound
    // cast-face duration sibling): the `spell.duration || '8 hours'` fabrication
    // is DELETED. The disk rows (both rulesets, quoted above) author duration
    // '8 hours', so the face only ever fired on a corrupt/missing spell row —
    // laundering a fabricated duration into the {4800,'rest'} expiration clock
    // and the summons log copy. Validate-first with the MA-1215 sibling shape
    // directly above (same cast lane, same data-hole class): loud console.error
    // + refusal row + popup, ZERO state writes — no buff row, no clock, no
    // summons log.
    const durationText = resolveGuardianDurationText(spell);
    if (!durationText) {
        console.error('[guardianOfFaithHandler] Spell row carries no duration — no guardian, no clock (never fabricate):', spell);
        logFeatureRefusal(campaignName, {
            featureName: GUARDIAN_BUFF_NAME,
            characterName: playerStats.name,
            reason: 'duration_missing',
            why: "the spell row's duration could not be resolved",
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${GUARDIAN_BUFF_NAME} refused: the spell row's duration could not be resolved. Nothing spent.`,
            },
        };
    }

    // No-fallback law (charter Class A — fixpass#1074, the #1062 duration
    // sibling — the WRITE-side buff faces): the `spell.damage?.damage_type ||
    // 'Radiant'` / `spell.dc?.dc_type || GUARDIAN_SAVE_TYPE` /
    // `spell.dc?.dc_success || GUARDIAN_DC_SUCCESS` fabrications in the buff
    // row are DELETED. The disk rows (BOTH rulesets, quoted above) author
    // 'Radiant' / 'DEX' / 'half', so the faces only ever fired on a
    // corrupt/missing spell row — laundering fabricated faces into the stored
    // buff row the turn-start lane rolls through (computeDamageAfterSave's
    // dc_success gate, applyDamageToTarget's damageTypes, createSaveListener's
    // saveType). Validate-first with the identical sibling shape (the ladder
    // + duration guards above — same cast lane, same data-hole class): loud
    // console.error + refusal row + popup, ZERO state writes — no buff row,
    // no clock, no summons log.
    const buffFaces = resolveGuardianBuffFaces(spell);
    if (!buffFaces) {
        console.error('[guardianOfFaithHandler] Spell row carries no damage_type/dc_type/dc_success — no guardian, no buff row (never fabricate):', spell);
        logFeatureRefusal(campaignName, {
            featureName: GUARDIAN_BUFF_NAME,
            characterName: playerStats.name,
            reason: 'spell_faces_missing',
            why: "the spell row's damage type and saving-throw faces could not be resolved",
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${GUARDIAN_BUFF_NAME} refused: the spell row's damage type and saving-throw faces could not be resolved. Nothing spent.`,
            },
        };
    }

    const clock = clauseDurationClock(durationText);
    if (!clock) {
        console.error(`[guardianOfFaithHandler] Unparseable authored duration "${durationText}" — no ladder clock armed (rest sweeps/GM manual remain the enders; MA-1215: never fabricate).`);
    }

    const saveDc = playerStats.spellAbilities?.saveDc ?? buildSaveDc({ saveDc: 'spell_save_dc' }, playerStats);
    const markerName = `${GUARDIAN_BUFF_NAME} (${playerStats.name})`;

    const stored = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const buffRow = buildGuardianBuffRow({
        faces: buffFaces,
        // Class A #1076-fu1: the validate-first face (handle()'s guard above) —
        // the retired `spell.level || 4` fabrication never reaches the stored row.
        slotLevel,
        damage,
        saveDc,
        markerName,
        activatedRound: getCurrentCombatRound(campaignName),
        casterName: playerStats.name,
    });
    // Single standing guardian per caster: a re-cast REFRESHES the record and
    // re-arms the pool+clock (simultaneous multiple guardians are unmodeled
    // pool-only infrastructure — same accepted boundary as the Spiritual
    // Weapon force's single name-keyed record).
    const refreshed = buffs.some(b => b.name === GUARDIAN_BUFF_NAME)
        ? buffs.map(b => b.name === GUARDIAN_BUFF_NAME ? { ...b, ...buffRow } : b)
        : [...buffs, buffRow];
    await setRuntimeValue(playerStats.name, 'activeBuffs', refreshed, campaignName);

    dropQueuedGuardianExpiry(playerStats.name, campaignName);
    if (clock) {
        addExpiration({
            attackerName: playerStats.name,
            targetName: playerStats.name,
            effects: [{ type: 'remove_active_buff', buffName: GUARDIAN_BUFF_NAME }],
            campaignName,
            rounds: clock.rounds,
            ...(clock.until ? { until: clock.until } : {}),
        });
    }

    // Copy honesty (the #1074 validate-first family's copy sibling): the
    // summons copy + the cast popup state the ROW-SOURCED faces (buffFaces —
    // the disk rows author dc_type 'DEX' / damage_type 'Radiant', validated
    // above), never author-remembered hardcodes; the turn-start faces
    // interpolate the stored record's validated faces the same way.
    addEntry(campaignName, {
        type: 'summons',
        characterName: playerStats.name,
        summonName: GUARDIAN_BUFF_NAME,
        summonSource: 'spell',
        description: `${playerStats.name} casts ${GUARDIAN_BUFF_NAME} (slot level ${buffRow.slotLevel}) — a Large spectral guardian hovers within 30 feet (${markerName}). Any creature hostile to ${playerStats.name} that comes within ${GUARDIAN_RADIUS_FT} feet for the first time on a turn (engine seam: at its turn start) makes a ${buffFaces.saveType} saving throw (DC ${saveDc}), taking ${damage} ${buffFaces.damageType} damage on a failed save, ${describeSummonsSuccessFace(buffFaces.dcSuccess)}. The guardian vanishes when it has dealt a total of ${GUARDIAN_POOL_TOTAL} damage${clock ? `; ${clock.rounds} rounds armed (authored ${durationText} at 1 round = 6 seconds, swept early by a rest)` : ''}.`,
        summonedCreatures: [markerName],
        timestamp: Date.now(),
    }).catch((e) => { console.error('[guardianOfFaithHandler:cast-log-error]', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${GUARDIAN_BUFF_NAME} appears (DC ${saveDc} ${buffFaces.saveType} save, ${damage} ${buffFaces.damageType}, ${GUARDIAN_POOL_TOTAL}-damage budget, ${durationText}).`,
        },
    };
}

// The holder's surviving characters — players carry the spell (the engine
// does not route monster casts through this lane).
function charactersHoldingGuardian(characters, campaignName) {
    if (!Array.isArray(characters)) return [];
    return characters.filter(c => {
        const stored = getRuntimeValue(c.name, 'activeBuffs', campaignName);
        return Array.isArray(stored) && stored.some(b => b && b.name === GUARDIAN_BUFF_NAME && b.effect === GUARDIAN_EFFECT);
    });
}

// Clone-first write (#1420 shared-reference law): mutate a clone, persist via
// map-swap — never touch the live store object.
async function updateGuardianBuff(holderName, campaignName, patch) {
    const stored = getRuntimeValue(holderName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const next = buffs
        .filter(b => !(patch.__remove && b.name === GUARDIAN_BUFF_NAME))
        .map(b => b.name === GUARDIAN_BUFF_NAME ? { ...b, ...(patch.__remove ? {} : patch) } : b);
    await setRuntimeValue(holderName, 'activeBuffs', next, campaignName);
}

// Turn-start tick (turnStartEffects pre-playerStats seam — PC AND monster
// victims, whirlwind/holy-nimbus sibling shape). One save prompt per victim
// per turn (the caller's `${round}:${name}` turn-start latch is the
// once-per-turn guarantee); the damage lands when the prompt is answered.
// Per-holder eligibility scan for the active victim: standing guardian,
// hostile-to-holder (ally-list convention, aura lanes' stance), alive, and
// within the 10-ft marker gate (gridless → lenient §7).
async function guardianForVictim(holderName, activeName, campaignName) {
    if (holderName === activeName) return null;
    const stored = getRuntimeValue(holderName, 'activeBuffs', campaignName);
    const guardian = (Array.isArray(stored) ? stored : []).find(b => b.name === GUARDIAN_BUFF_NAME && b.effect === GUARDIAN_EFFECT);
    if (!guardian) return null;
    if (!(Number(guardian.damage) > 0) || !(Number(guardian.poolRemaining) > 0)) return null;
    const allies = getAllyList(holderName);
    if (Array.isArray(allies) && allies.includes(activeName)) return null;
    // No-fallback law (charter Class A — fixpass#1076-fu1, the #1074 read-side
    // sibling): the retired `guardian.markerName || GUARDIAN_BUFF_NAME` /
    // `guardian.radiusFt || GUARDIAN_RADIUS_FT` tails fabricated the range-gate
    // inputs for corrupt stored records — radiusFt gates isWithinRange's
    // distance comparison (a fabricated 10 ft decides the gate, the falsy-0
    // case laundering included), and a fabricated markerName misidentifies the
    // target token. The cast lane always writes both faces, so a record missing
    // either is corrupt: refuse LOUDLY here, BEFORE the gate read (zero writes).
    const radiusFt = parseFiniteFace(guardian.radiusFt);
    if (!isAuthoredText(guardian.markerName) || !(radiusFt > 0)) {
        console.error('[guardianOfFaithHandler] Skipping turn-start tick — stored guardian record is corrupt (markerName/radiusFt missing/corrupt; the fabricated-default tails are retired):', guardian);
        return null;
    }
    const inRange = await isWithinRange(activeName, guardian.markerName, radiusFt);
    if (!inRange) return null;
    return guardian;
}

// Save-resolution continuation (runs when the indefinite prompt is answered):
// half-on-success damage, verified-damage-lane application, pool decrement,
// and the written 60-damage vanish clause.
async function applyGuardianSaveOutcome({ guardian, holderName, activeName, characters, campaignName, cs, detail }) {
    if (!detail || detail.dismissed) return;
    const baseDamage = Number(guardian.damage) || 0;
    const saveSuccess = detail.success === true;
    // Class A #1074: bare read — the turn-start loop's validate-first gate
    // (isValidGuardianRecord) proved guardian.dcSuccess before the prompt was
    // armed (the retired `|| GUARDIAN_DC_SUCCESS` fabrication; an unknown
    // dc_success would otherwise zero the save-success damage silently).
    const damageAfterSave = computeDamageAfterSave(baseDamage, saveSuccess, guardian.dcSuccess);
    if (!(damageAfterSave > 0)) {
        await addEntry(campaignName, {
            type: 'automation',
            automationType: `${GUARDIAN_EFFECT}_save_result`,
            characterName: holderName,
            targetName: activeName,
            abilityName: GUARDIAN_BUFF_NAME,
            description: `${activeName} succeeded its ${guardian.saveType} save (DC ${guardian.saveDc}) against ${holderName}'s Guardian of Faith — no damage.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[guardianOfFaithHandler:save-success-log-error]', e); });
        return;
    }
    const fresh = await loadCombatSummary(campaignName);
    // Class A #1074: bare read — the validate-first gate proved
    // guardian.damageType before the prompt was armed (the retired
    // `|| 'Radiant'` fabrication).
    const result = await applyDamageToTarget(fresh || cs, activeName, damageAfterSave, [guardian.damageType], {
        campaignName,
        characters: characters || [],
        ignoreResistance: false,
        attackerName: holderName,
    });
    if (!result) {
        console.error(`[guardianOfFaithHandler] Guardian damage ${damageAfterSave} could not be applied to ${activeName} (victim absent from combat summary) — pool unchanged (loud no-op).`);
        return;
    }
    const dealt = Number.isFinite(result.finalDamage) ? result.finalDamage : damageAfterSave;
    const poolAfter = Math.max(0, (Number(guardian.poolRemaining) || 0) - dealt);
    if (poolAfter <= 0) {
        await updateGuardianBuff(holderName, campaignName, { __remove: true });
        await addEntry(campaignName, {
            type: 'automation',
            automationType: `${GUARDIAN_EFFECT}_vanishes`,
            characterName: holderName,
            targetName: activeName,
            abilityName: GUARDIAN_BUFF_NAME,
            description: `${holderName}'s Guardian of Faith deals ${dealt} ${guardian.damageType} to ${activeName} and vanishes — it has dealt a total of ${GUARDIAN_POOL_TOTAL} damage.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[guardianOfFaithHandler:vanish-log-error]', e); });
        return;
    }
    await updateGuardianBuff(holderName, campaignName, { poolRemaining: poolAfter });
    await addEntry(campaignName, {
        type: 'automation',
        automationType: `${GUARDIAN_EFFECT}_save_result`,
        characterName: holderName,
        targetName: activeName,
        abilityName: GUARDIAN_BUFF_NAME,
        description: `${activeName} ${saveSuccess ? 'succeeded' : 'failed'} its ${guardian.saveType} save (DC ${guardian.saveDc}) against ${holderName}'s Guardian of Faith — ${dealt} ${guardian.damageType} damage; ${poolAfter} of ${GUARDIAN_POOL_TOTAL} damage remaining before the guardian vanishes.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[guardianOfFaithHandler:pool-log-error]', e); });
}

export async function applyGuardianOfFaithTurnStart(activeName, campaignName, characters = []) {
    if (!activeName) return;
    const holders = charactersHoldingGuardian(characters, campaignName);
    if (holders.length === 0) return;

    const cs = await loadCombatSummary(campaignName);
    if (!cs) return;
    const victim = (cs.creatures || []).find(c => c.name === activeName);
    if (!victim) return;
    // No-fallback law (charter Class A — fixpass#1076-fu1, the NaN-GATE W2(c)
    // sibling — HP truth §2: PC = runtime currentHitPoints, monster = combat-
    // summary currentHp): the retired `?? 1` tails fabricated an ALIVE verdict
    // for an unresolved HP face — a missing/corrupt PC HP key or monster row
    // launders "1 HP" through the alive gate and the tick proceeds on the
    // fabrication (prompt write + damage). Validate-first with the in-repo HP
    // idiom (CharActionModals parseHp / ShortRestModal isCorruptStoredHp —
    // finite faces, numeric strings included): unresolved ⇒ loud console.error
    // + skip, ZERO writes — the guardian stays armed and a GM-repaired face
    // ticks again next turn. An EXPLICIT 0 is honest — the alive gate below
    // handles it (the dead-victim skip, no fabrication involved).
    const rawHp = victim.type === 'player'
        ? getRuntimeValue(activeName, 'currentHitPoints', campaignName)
        : victim.currentHp;
    const victimHp = parseFiniteFace(rawHp);
    if (victimHp == null) {
        console.error('[guardianOfFaithHandler] Skipping turn-start tick — victim HP face unresolved (HP truth §2: PC = runtime currentHitPoints, monster = combat-summary currentHp; never fabricate an alive verdict):', activeName, victim);
        return;
    }
    if (!(victimHp > 0)) return;

    for (const holder of holders) {
        const guardian = await guardianForVictim(holder.name, activeName, campaignName);
        if (!guardian) continue;

        // Class A #1074 (the READ-side twins — the #1057 isValidHoundForce
        // shape): validate-first on the stored record — the save prompt and
        // the damage roll through damageType/saveType/dcSuccess, so a corrupt
        // record refuses LOUDLY here, BEFORE the prompt write + pool
        // accounting (zero writes; console-only — refusalLog.js:7-8 keeps
        // data-hole guards out of the campaign log). The retired
        // `|| 'Radiant'` / `|| GUARDIAN_SAVE_TYPE` / `|| GUARDIAN_DC_SUCCESS`
        // tails fabricated the written faces for exactly these rows.
        if (!isValidGuardianRecord(guardian)) {
            console.error('[guardianOfFaithHandler] Skipping turn-start tick — stored guardian record is corrupt (damageType/saveType/dcSuccess missing/corrupt; the fabricated-default tails are retired):', guardian);
            continue;
        }

        const { promptId, promise } = createSaveListener(campaignName, {
            targetName: activeName,
            attackerName: holder.name,
            // Class A #1074: bare read — the validate-first gate above proved
            // guardian.saveType before the prompt is armed (the retired
            // `|| GUARDIAN_SAVE_TYPE` fabrication).
            saveType: guardian.saveType,
            saveDc: guardian.saveDc,
        });

        addEntry(campaignName, {
            type: 'automation',
            automationType: `${GUARDIAN_EFFECT}_save_prompt`,
            characterName: holder.name,
            targetName: activeName,
            abilityName: GUARDIAN_BUFF_NAME,
            // Class A #1076-fu1: bare read — guardianForVictim's validate-first
            // guard proved radiusFt finite (and markerName authored) before the
            // prompt is armed (the retired `|| GUARDIAN_RADIUS_FT` fabrication).
            description: `${activeName} starts its turn within ${guardian.radiusFt} feet of ${holder.name}'s Guardian of Faith — ${guardian.saveType} saving throw (DC ${guardian.saveDc}) for ${guardian.damage} ${guardian.damageType} ${describePromptSuccessFace(guardian.dcSuccess)}; ${GUARDIAN_POOL_TOTAL}-damage pool has ${guardian.poolRemaining} left.`,
            promptId,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[guardianOfFaithHandler:prompt-log-error]', e); });

        // Non-blocking resolution (no-timers law: the prompt waits
        // indefinitely; the turn seam never stalls on it).
        promise.then(detail => applyGuardianSaveOutcome({ guardian, holderName: holder.name, activeName, characters, campaignName, cs, detail }))
            .catch((e) => { console.error('[guardianOfFaithHandler:save-resolution-error]', e); });
    }
}

export { GUARDIAN_BUFF_NAME, GUARDIAN_EFFECT, GUARDIAN_POOL_TOTAL, GUARDIAN_RADIUS_FT };
