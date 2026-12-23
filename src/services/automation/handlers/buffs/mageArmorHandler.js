import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const MAGE_ARMOR_BUFF_NAME = 'Mage Armor';

// S73 (fixpass #1139 — owner ruling 2026-12-22 #4→(a)): clock-replace-on-stamp.
// Drop any queued remove_active_buff expiry for THIS buff on THIS target from
// the CASTER's store BEFORE arming the fresh one, so a lingering old clock (the
// buff was consumed early — manual removal / intercept — and its entry rode on)
// can never strip the re-granted buff at its older seam. The landed re-grant-
// hygiene shape — foresightService.js:86-101 revert-then-arm, the
// dropQueuedBuffExpiry idiom (armorOfAgathysHandler/trueSeeingHandler), and
// its TARGET-SCOPED twin protectionFromPoisonHandler:208-213 — extended to the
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
// — the caller refuses loudly, never fabricates). The disk Mage Armor rows
// (BOTH rulesets) author duration '8 hours' (top-level + the mage_armor
// automation entry), and every dispatch lane threads the sheet row
// (action.spell.duration — the generic picker dispatch passes `spell: <row>`,
// the confirm lane's applySpell passes `spell: pending.spell`), so a row
// without one is corrupt: the retired `spell.duration || '8 hours'` tail
// silently fabricated the duration into the picker popup AND the buff row.
// Owner adjudication 2026-12-22 (the #1062-fu3 contract is RETIRED): the
// 8-hour value is book-true for Mage Armor, but the handler must never author
// it — the row is the sole author.
function resolveMageArmorDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingLongstriderDuration twin), re-shaped to the POST-SPEND
// doctrine. applyMageArmor runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS mageArmor spec), and handle()'s picker popup
// (mage_armor_target_selection) has ZERO JSX consumers — a dead-end reached
// only via the slot-charging trigger/pipeline route. The W13=A refusal row
// (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is TRUE
// only BEFORE a spend) would be a FALSE claim here. Loud console.error + honest
// popup carrying NO spend claim + ZERO writes (no buff row, no clock, no log) —
// the #1153 post-spend reference shape. Shared by handle() (the picker lane) +
// applyMageArmor() (the post-spend confirm lane); both call sites take the
// console-only shape (one row class → one shape).
function refuseMissingMageArmorDuration(action) {
    console.error('[mageArmorHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${MAGE_ARMOR_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// SP-074 (§38 clock family, mirrors parseBarkskinDurationExpiry): owner
// duration law (AGENTS.md restated 2026-11-29 — supersedes policy T3) — the
// disk duration '8 hours' (BOTH rulesets) is ≥1 HOUR ⇒ the canonical
// FINITE count at 1 round = 6 seconds: 8×600 = 4800 rounds, carrying the
// universal-ladder class until:'rest' (lane C: a short OR long rest drains
// it even before the count matures — an initiative roll never does;
// wardingBondHandler SP-125
// remove_active_buff twin). The 2026-10 rounds: Infinity sentinel is RETIRED
// — never emitted or shadowed here. Sub-minute "N rounds" stays finite;
// unparseable durations arm NO clock (designed-immortal dead-hold ruling,
// backlog :367 / fixpass#30 — no hold entry is written at all; the buff
// stands until manual removal).
function parseMageArmorDurationExpiry(duration) {
    const lower = String(duration || '').toLowerCase();
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    return null;
}

// Class A #1092 (S16 — the #1086 duration sibling, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Mage Armor rows (BOTH rulesets) author range
// 'Touch' top-level, and every dispatch lane threads the sheet row
// (action.spell.range — the generic picker dispatch passes `spell: <row>`, the
// confirm lane's applySpell passes `spell: pending.spell`), so a row without
// one is corrupt: the retired `spell.range || 'Touch'` tail silently
// fabricated the range onto the picker popup. Owner adjudication 2026-12-22
// (S16): the row is the sole author — the handler must never author ANY range.
// (The book range IS Touch — 2014 SRD + 2024 SRD 5.2.1 verified — but a
// fabricated default is still a fabrication; the corrupt-only face refuses.)
function resolveMageArmorRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1086 refuseMissingMageArmorDuration twin. Returns the refusal popup for the
// caller. (applyMageArmor does NOT consume range — the buff row carries
// baseAc/duration, no range — so the range face lives on handle()/the picker
// only.)
function refuseMissingMageArmorRange(action, playerStats, campaignName) {
    console.error('[mageArmorHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: MAGE_ARMOR_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${MAGE_ARMOR_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    // Class A #1086: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), never laundered onto the
    // picker popup or (via applyMageArmor) the buff row.
    const duration = resolveMageArmorDuration(spell);
    if (!duration) return refuseMissingMageArmorDuration(action);

    // Class A #1092 (S16): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated 'Touch'.
    const range = resolveMageArmorRange(spell);
    if (!range) return refuseMissingMageArmorRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creatureTargets = combatSummary.creatures
        .filter(c => c.name !== playerStats.name)
        .map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'mage_armor_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyMageArmor(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1086: validate-first — the fabricated duration never launders
    // into the buff row / expiry clock (the #1062 idiom; zero writes on
    // refusal).
    const duration = resolveMageArmorDuration(spell);
    if (!duration) return refuseMissingMageArmorDuration(action);

    const expiry = parseMageArmorDurationExpiry(duration);

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingMageArmor = buffs.some(b => b.name === MAGE_ARMOR_BUFF_NAME);
        if (!existingMageArmor) {
            buffs.push({
                name: MAGE_ARMOR_BUFF_NAME,
                effect: 'mage_armor',
                baseAc: 13,
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
            // SP-074 D3: ONE addExpiration clock registered in the same pass as
            // the activeBuffs stamp — barkskinHandler remove_active_buff twin.
            // Owner duration law: '8 hours' ⇒ 4800 rounds + until:'rest' marker
            // (≥1 h <24 h rung, lane C fix#43 reclass — this comment line
            // carried the stale pre-ladder 'combat' claim until the G12a
            // relabel 2026-11-30; an initiative roll never drains it).
            // Designed-immortal dead-hold ruling (backlog :367 /
            // fixpass#30): unparseable duration ⇒ NO expiry entry —
            // the dead Infinity hold is never written; the buff still stands
            // until manual removal. (Missing/empty durations never reach here
            // — the #1086 validate-first guard above refuses them.)
            if (expiry) {
                // S73: clock-replace-on-stamp — the old clock for this buff on
                // this target dies BEFORE the fresh one arms (dropQueuedBuffExpiry
                // above; foresight re-grant-hygiene shape).
                dropQueuedBuffExpiry(playerStats.name, targetName, MAGE_ARMOR_BUFF_NAME, campaignName);
                addExpiration({ attackerName: playerStats.name, targetName, effects: [
                    { type: 'remove_active_buff', buffName: MAGE_ARMOR_BUFF_NAME }
                ], campaignName, rounds: expiry.rounds, until: expiry.until });
            }
        }

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: MAGE_ARMOR_BUFF_NAME,
            description: `${playerStats.name} cast ${MAGE_ARMOR_BUFF_NAME} on ${targetName}. Target's base AC becomes 13 + Dexterity modifier.`,
        }).catch((e) => { console.error('[mageArmorHandler] Error logging:', e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetNames.length} target(s) received Mage Armor from ${action.name}. Base AC becomes 13 + Dexterity modifier.`,
        },
    };
}
