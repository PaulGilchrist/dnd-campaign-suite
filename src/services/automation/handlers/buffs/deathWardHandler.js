import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rangeToFeet } from '../../../../services/rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const DEATH_WARD_BUFF_NAME = 'Death Ward';

// S73 (fixpass #1139 — owner ruling 2026-12-22 #4→(a)): clock-replace-on-stamp.
// Drop any queued remove_active_buff expiry for THIS buff on THIS target from
// the CASTER's store BEFORE arming the fresh one, so a lingering old clock (the
// buff was consumed early — the 0-HP intercept / manual removal — and its entry
// rode on) can never strip the re-granted buff at its older seam. The landed
// re-grant-hygiene shape — foresightService.js:86-101 revert-then-arm, the
// dropQueuedBuffExpiry idiom (armorOfAgathysHandler/trueSeeingHandler), and its
// TARGET-SCOPED twin protectionFromPoisonHandler:208-213 — extended to the
// skip-if-exists lanes; scoped to (targetName, buffName) because this lane is
// multi-target: a sibling target's live clock is NOT stale and must survive
// byte-identical. Idempotent: no matching entry ⇒ zero writes; the arm
// proceeds regardless (the #1105 remove_active_buff-leg idempotency trace).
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

// Class A #1086 (the #1078 duration sibling — longstriderHandler
// resolveLongstriderDuration / refuseMissingLongstriderDuration idiom, VERBATIM
// shape; same buffs folder): the validated duration face (null = corrupt/missing
// — the caller refuses loudly, never fabricates). The disk Death Ward rows
// (BOTH rulesets) author '8 hours' top-level (the 2014 row also on the
// death_ward automation entry), and every dispatch lane threads the sheet row
// (action.spell.duration — the generic picker dispatch passes `spell: <row>`,
// the confirm lane's applySpell passes `spell: pending.spell`), so a row
// without one is corrupt: the retired `spell.duration || '8 hours'` tail
// silently fabricated the duration onto the buff row. Owner adjudication
// 2026-12-22 (the #1062-fu3 contract is RETIRED): the retired literal was
// BOOK-INCORRECT on top of being a fabrication — Death Ward is Concentration,
// up to 1 minute (the '8 hours' value is Mage Armor's duration conflated onto
// this spell); the handler must never author ANY duration — the row is the
// sole author. (The rows' own '8 hours' book-error is a DATA matter reported
// separately — a row that authors a value is not a missing-duration gap.)
//
// ── CORRECTION (Class B #1092 / S16, 2026-12-22 — book-verified) ──────────
// The "Death Ward is Concentration, up to 1 minute" + "'8 hours' is Mage
// Armor's duration conflated onto this spell" claims ABOVE are FALSE.
// Verified against the OFFICIAL book text: the 2014 SRD (D&D Beyond Basic
// Rules 2014, Ch.11 Spells — "Death Ward / 4th-level abjuration / Casting
// Time: 1 action / Range: Touch / Components: V, S / Duration: 8 hours", no
// concentration) AND the 2024 SRD 5.2.1 (D&D Beyond Death Ward entry + the
// SRD-5.2.1-derived dd2024.fr/open5e — "Duration: 8 hours", no
// concentration). Death Ward is 8 hours / NON-concentration in BOTH editions
// — identical to Mage Armor — so the disk rows ('8 hours', concentration:
// false) are BOOK-TRUE and there was never a data book-error here (the
// in-repo deathWardService.test.js disk-canon note — "NOT concentration,
// duration '8 hours'" — agrees). The no-fallback guard BELOW stands
// unchanged (the handler never authors a duration — the row is the sole
// author; a missing duration is still corrupt and still refuses); only its
// BOOK-INCORRECT justification is retired.
function resolveDeathWardDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingLongstriderDuration twin), re-shaped to the POST-SPEND
// doctrine. applyDeathWard runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS deathWard spec), and handle()'s picker popup
// (death_ward_target_selection) has ZERO JSX consumers — a dead-end reached
// only via the slot-charging trigger/pipeline route. The W13=A refusal row
// (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is TRUE
// only BEFORE a spend) would be a FALSE claim here. Loud console.error + honest
// popup carrying NO spend claim + ZERO writes (no buff row, no clock, no log) —
// the #1153 post-spend reference shape. Shared by handle() (the picker lane) +
// applyDeathWard() (the post-spend confirm lane); both call sites take the
// console-only shape (one row class → one shape).
function refuseMissingDeathWardDuration(action) {
    console.error('[deathWardHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${DEATH_WARD_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// SP-074 §38 clock family (the mageArmorHandler parseMageArmorDurationExpiry
// twin, VERBATIM shape — S34/#1105 Class C follow-on): owner duration law
// (AGENTS.md restated 2026-11-29 — supersedes policy T3) — the disk duration
// '8 hours' (BOTH rulesets) is ≥1 HOUR ⇒ the canonical FINITE count at
// 1 round = 6 seconds: 8×600 = 4800 rounds, carrying the universal-ladder
// class until:'rest' (a short OR long rest drains it even before the count
// matures — an initiative roll never does). Sub-minute "N rounds" stays
// finite; unparseable durations arm NO clock (designed-immortal dead-hold
// ruling, backlog :367 / fixpass#30 — no hold entry is written at all; the
// buff stands until manual removal or the 0-HP intercept ends it).
function parseDeathWardDurationExpiry(duration) {
    const lower = String(duration || '').toLowerCase();
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    return null;
}

// Class A #1092 (S16 — the #1086 duration sibling, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Death Ward rows (BOTH rulesets) author range
// 'Touch' top-level, and every dispatch lane threads the sheet row
// (action.spell.range — the generic picker dispatch passes `spell: <row>`, the
// confirm lane's applySpell passes `spell: pending.spell`), so a row without
// one is corrupt: the retired `spell.range || 'Touch'` tail silently
// fabricated the range onto the picker popup. Owner adjudication 2026-12-22
// (S16): the row is the sole author — the handler must never author ANY range.
// (The book range IS Touch — 2014 SRD + 2024 SRD 5.2.1 verified — but a
// fabricated default is still a fabrication; the corrupt-only face refuses.)
function resolveDeathWardRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1086 refuseMissingDeathWardDuration twin. Returns the refusal popup for the
// caller. (applyDeathWard does NOT consume range — the buff row carries no
// range field — so the range face lives on handle()/the picker only.)
function refuseMissingDeathWardRange(action, playerStats, campaignName) {
    console.error('[deathWardHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: DEATH_WARD_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${DEATH_WARD_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    // Class A #1086: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), never laundered onto the
    // picker popup or (via applyDeathWard) the buff row.
    const duration = resolveDeathWardDuration(spell);
    if (!duration) return refuseMissingDeathWardDuration(action);

    // Class A #1092 (S16): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated 'Touch'.
    const range = resolveDeathWardRange(spell);
    if (!range) return refuseMissingDeathWardRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'death_ward_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyDeathWard(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1086: validate-first — the fabricated duration never launders
    // into the buff row / expiry clock (the #1062 idiom; zero writes on
    // refusal).
    const duration = resolveDeathWardDuration(spell);
    if (!duration) return refuseMissingDeathWardDuration(action);

    const expiry = parseDeathWardDurationExpiry(duration);

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingDeathWard = buffs.some(b => b.name === DEATH_WARD_BUFF_NAME);
        if (!existingDeathWard) {
            buffs.push({
                name: DEATH_WARD_BUFF_NAME,
                effect: 'death_ward',
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
            // SP-074 D3 twin (S34/#1105 — mageArmorHandler remove_active_buff
            // twin): ONE addExpiration clock registered in the same pass as
            // the activeBuffs stamp. Owner duration law: '8 hours' ⇒ 4800
            // rounds + until:'rest' marker (≥1 h <24 h rung — a short OR long
            // rest drains it even before the count matures; an initiative
            // roll never does). Designed-immortal dead-hold ruling (backlog
            // :367 / fixpass#30): unparseable duration ⇒ NO expiry entry —
            // the buff still stands until manual removal or the 0-HP
            // intercept (deathWardService.checkDeathWard) ends it; that
            // intercept consumes the buff only — the armed clock's
            // remove_active_buff leg is an idempotent name filter against the
            // consumed buff (coexistence pinned in deathWardHandler.test.js).
            // (Missing/empty durations never reach here — the #1086
            // validate-first guard above refuses them.)
            if (expiry) {
                // S73: clock-replace-on-stamp — the old clock for this buff on
                // this target dies BEFORE the fresh one arms (dropQueuedBuffExpiry
                // above; foresight re-grant-hygiene shape).
                dropQueuedBuffExpiry(playerStats.name, targetName, DEATH_WARD_BUFF_NAME, campaignName);
                addExpiration({ attackerName: playerStats.name, targetName, effects: [
                    { type: 'remove_active_buff', buffName: DEATH_WARD_BUFF_NAME }
                ], campaignName, rounds: expiry.rounds, until: expiry.until });
            }
        }

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: DEATH_WARD_BUFF_NAME,
            description: `${playerStats.name} cast ${DEATH_WARD_BUFF_NAME} on ${targetName}. Target is protected from death.`,
        }).catch((e) => { console.error("[deathWard] Error:", e); });
    }

    const targetsList = targetNames.length === 1 ? targetNames[0] : targetNames.join(', ');
    const description = targetNames.length === 1
        ? `${targetNames[0]} gained Death Ward protection from ${action.name}.`
        : `${targetNames.length} targets gained Death Ward protection from ${action.name}: ${targetsList}.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

export function isDeathWardActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === DEATH_WARD_BUFF_NAME && b.effect === 'death_ward');
}
