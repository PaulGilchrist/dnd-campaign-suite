import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const BARKSKIN_BUFF_NAME = 'Barkskin';

// S73 (fixpass #1139 — owner ruling 2026-12-22 #4→(a)): clock-replace-on-stamp.
// Drop any queued remove_active_buff expiry for THIS buff on THIS target from
// the CASTER's store BEFORE arming the fresh one, so a lingering old clock (the
// buff was consumed early — manual removal — and its entry rode on) can never
// strip the re-granted buff at its older seam. The landed re-grant-hygiene
// shape — foresightService.js:86-101 revert-then-arm, the dropQueuedBuffExpiry
// idiom (armorOfAgathysHandler/trueSeeingHandler), and its TARGET-SCOPED twin
// protectionFromPoisonHandler:208-213 — extended to the skip-if-exists lanes;
// scoped to (targetName, buffName) because this lane is multi-target: a sibling
// target's live clock is NOT stale and must survive byte-identical. Idempotent:
// no matching entry ⇒ zero writes; the arm proceeds regardless.
function dropQueuedBuffExpiry(casterName, targetName, buffName, campaignName) {
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(e?.target === targetName
        && Array.isArray(e?.effects)
        && e.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === buffName)));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, KEY, kept, campaignName);
    }
}

// AC floor is RULESET-AWARE (owner ruling W5(a), SESSION 25 adjudication):
// neither disk automation row carries a floor field — the numbers live in the
// spell TEXT only: 5e spells.json "the target's AC can't be less than 16" vs
// 2024 spells.json "an Armor Class of 17 if its AC is lower than that". The
// floor follows the casting character's rules field — the spell list the cast
// draws from (rulesFactory.js:27 defaults a falsy rules field to '5e').
function barkskinAcFloor(playerStats) {
    return playerStats.rules === '2024' ? 17 : 16;
}

// No-fallback law (B5-13, charter Class A): never fabricate a duration. BOTH
// barkskin disk rows author a duration (5e 'Up to 1 hour' / 2024 '1 hour' —
// public/data/spells.json + public/data/2024/spells.json), so this never fires
// on healthy data — but a missing/corrupt byte (undefined/null/non-string/
// whitespace-only) must NOT silently claim 5e's 'Up to 1 hour': that is
// edition-wrong for the 2024 row AND would fabricate the 600-round 'rest'
// clock downstream. LOUD + honest null: the buff stands with NO duration claim
// and NO expiry clock (the designed-immortal dead-hold ruling below — removal
// stays GM/concentration/rest-owned). MA-1215 idiom (heroesFeastHandler
// resolveFeastClock / trueSeeingHandler precedents).
function getBarkskinDuration(spell) {
    if (typeof spell.duration !== 'string' || spell.duration.trim() === '') {
        console.error(`[barkskin] Missing/invalid spell.duration (action.spell.duration = ${JSON.stringify(spell.duration)}) — NO duration stamped and NO clock armed (B5-13/MA-1215: never fabricate 'Up to 1 hour'; both barkskin disk rows author a duration — investigate the row)`);
        return null;
    }
    return spell.duration;
}

// Duration → expiry-clock verdict (owner duration law, AGENTS.md restated
// 2026-11-29 — supersedes "anything ≥1 minute is combat-scoped ⇒ Infinity"
// policy T3: 1 round = 6 seconds; authored durations ≥1 minute store a
// FINITE minutes×10 / hours×600 count AND the UNIVERSAL ELAPSED-TIME LADDER
// class from sweepClassForRounds (lane C: ≥1 min <1 h 'combat' — initiative
// roll or any rest drains early; ≥1 h <24 h 'rest' — short OR long rest
// only, NEVER an initiative roll). Re-uses the canonical parsers from
// zoneDurationClock.js
// (webAreaSaveHandler.parseWebDurationExpiry twin): sub-minute "N rounds"
// arms a finite rounds:N clock; the disk durations ('Up to 1 hour' 5e → 600
// rounds / '1 hour' 2024 → 600 rounds — class 'rest') and any ≥1-minute text
// ride clauseDurationClock's canonical finite+class shape — the retired
// 2026-10 rounds: Infinity sentinel is never emitted or shadowed here.
// Unparseable durations arm NO clock (designed-immortal dead-hold ruling,
// backlog :367 / fixpass#30): the caller writes NO hold entry —
// addExpiration's `rounds ?? Infinity` default would land a DEAD never-
// maturing hold (store pollution). The buff stands until manual removal
// (removal stays GM/concentration/rest-owned).
function parseBarkskinDurationExpiry(duration) {
    const lower = String(duration || '').toLowerCase();
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    return null;
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Barkskin rows (BOTH rulesets) author range
// 'Touch' top-level, and every dispatch lane threads the sheet row
// (action.spell.range), so a row without one is corrupt: the retired
// `spell.range || 'Touch'` tail silently fabricated the range onto the picker
// popup. Owner adjudication lineage (#1092 S16, 2026-12-22): the row is the
// sole author — the handler must never author ANY range (a book-true default
// is still a fabrication; the corrupt-only face refuses).
function resolveBarkskinRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1092 refuseMissingDeathWardRange twin. Returns the refusal popup for the
// caller. (applyBarkskin does NOT consume range — the buff row carries no
// range field — so the range face lives on handle()/the picker only.)
function refuseMissingBarkskinRange(action, playerStats, campaignName) {
    console.error('[barkskinHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: BARKSKIN_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${BARKSKIN_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated 'Touch'.
    const range = resolveBarkskinRange(spell);
    if (!range) return refuseMissingBarkskinRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'barkskin_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration: getBarkskinDuration(spell),
            attackerPos,
        },
    };
}

function getActiveBuffList(targetName, campaignName) {
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    return Array.isArray(activeBuffs) ? activeBuffs : [];
}

function processBarkskinTarget({ targetName, targetCharacter, casterName, duration, expiry, acFloor, campaignName, skippedTargets, alreadyTargets }) {
    const targetAc = targetCharacter?.computedStats?.armorClass ?? targetCharacter?.armorClass ?? 10;

    if (targetAc >= acFloor) {
        skippedTargets.push({ name: targetName, ac: targetAc });
        return false;
    }

    const buffs = getActiveBuffList(targetName, campaignName);
    const existingBarkskin = buffs.some(b => b.name === BARKSKIN_BUFF_NAME);
    if (existingBarkskin) {
        // Re-application to a target that already has Barkskin has no effect
        // per the spell's effect (triage #15 re-application family, twin of
        // hasteHandler): no expiry-clock re-arm, no log row, and no "gained"
        // count — the popup states the honest no-effect instead.
        alreadyTargets.push(targetName);
        return false;
    }

    buffs.push({
        name: BARKSKIN_BUFF_NAME,
        effect: 'barkskin',
        duration,
        sourceCharacter: casterName,
    });
    setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);

    // Designed-immortal dead-hold ruling (backlog :367 / fixpass#30):
    // unparseable/missing duration ⇒ NO expiry entry — the dead Infinity
    // hold is never written; the buff still stands until manual removal
    // (precedent: monsterSummon.js armDurationClockIfEnforced).
    if (expiry) {
        // S73: clock-replace-on-stamp — the old clock for this buff on this
        // target dies BEFORE the fresh one arms (dropQueuedBuffExpiry above;
        // foresight re-grant-hygiene shape).
        dropQueuedBuffExpiry(casterName, targetName, BARKSKIN_BUFF_NAME, campaignName);
        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'remove_active_buff', buffName: BARKSKIN_BUFF_NAME }
        ], campaignName, rounds: expiry.rounds, until: expiry.until });
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: BARKSKIN_BUFF_NAME,
        description: `${casterName} cast ${BARKSKIN_BUFF_NAME} on ${targetName}. Target's AC can't be less than ${acFloor}.`,
    }).catch((e) => { console.error('[barkskin] Error logging:', e); });

    return true;
}

// SP-013: EB-joined combatants are absent from the PC characters list —
// resolve their AC from the combat summary so targets at or above the
// ruleset AC floor skip honestly instead of defaulting to 10 and logging a
// false "AC becomes <floor>".
function buildTargetAcFallbackMap(campaignName) {
    const csAcMap = {};
    const creatures = (getCombatSummary(campaignName) || {}).creatures || [];
    for (const c of creatures) {
        if (c && c.name != null && typeof c.ac === 'number') csAcMap[c.name] = c.ac;
    }
    return csAcMap;
}

function resolveTargetCharacter(targetName, characters, csAcMap) {
    const map = {};
    for (const char of (characters || [])) {
        map[char.name] = char;
    }
    const character = map[targetName];
    if (character) return character;
    if (csAcMap[targetName] != null) return { name: targetName, armorClass: csAcMap[targetName] };
    return undefined;
}

export async function applyBarkskin({ action, playerStats, campaignName, targetNames, characters }) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    const duration = getBarkskinDuration(spell);
    const expiry = parseBarkskinDurationExpiry(duration);
    const casterName = playerStats.name;
    const acFloor = barkskinAcFloor(playerStats);
    const csAcMap = buildTargetAcFallbackMap(campaignName);

    let appliedTargets = [];
    let skippedTargets = [];
    let alreadyTargets = [];

    for (const targetName of targetNames) {
        const targetCharacter = resolveTargetCharacter(targetName, characters, csAcMap);
        if (processBarkskinTarget({
    targetName,
    targetCharacter,
    casterName,
    duration,
    expiry,
    acFloor,
    campaignName,
    skippedTargets,
    alreadyTargets,
})) {
            appliedTargets.push(targetName);
        }
    }

    const popupDescription = buildDescription(appliedTargets, skippedTargets, alreadyTargets, targetNames.length, acFloor);
    const popupPayload = {
        type: 'automation_info',
        name: action.name,
        description: popupDescription,
        automation: action.automation || {},
    };

    return {
        type: 'popup',
        payload: popupPayload,
    };
}

function buildDescription(applied, skipped, already, totalRequested, acFloor) {
    const parts = [];

    if (applied.length > 0) {
        const targetsList = applied.length === 1 ? applied[0] : applied.join(', ');
        if (skipped.length > 0) {
            parts.push(`${applied.length} target(s) gained Barkskin: ${targetsList}.`);
        } else {
            parts.push(`${applied.length} target(s) gained Barkskin from ${applied.length === 1 ? 'a' : 'the'} cast: ${targetsList}.`);
        }
    }

    if (skipped.length > 0) {
        const skippedDetails = skipped.map(s => `${s.name} (AC ${s.ac})`).join(', ');
        if (skipped.length === totalRequested) {
            parts.push(`Barkskin failed on all ${totalRequested} target(s) — they already have AC ${acFloor} or higher: ${skippedDetails}.`);
        } else {
            parts.push(`Barkskin would not improve: ${skippedDetails}.`);
        }
    }

    if (already.length > 0) {
        const alreadyList = already.length === 1 ? already[0] : already.join(', ');
        parts.push(`Barkskin has no effect on ${alreadyList} — ${already.length === 1 ? 'the target already has' : 'the targets already have'} Barkskin.`);
    }

    return parts.join(' ');
}

export function isBarkskinActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === BARKSKIN_BUFF_NAME && b.effect === 'barkskin');
}
