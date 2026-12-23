import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';

const HOLY_AURA_TARGETS_KEY = 'holyAuraTargets';
const HOLY_AURA_BUFF_NAME = 'Holy Aura';

// SP-008 family (#1191/S174 census — the SP-008 adjudication for aura_of_life,
// commit 87a0f78b8, extended to this identical instance): RAW duration is
// Concentration, up to 1 minute (both editions — book-verified; the disk rows,
// this buff row's own duration label and the te definition all agree) — 10
// rounds per minute (owner duration law, 1 round = 6 s); single rounds:10
// clock, NO round anchor (the retired anchor shape fired at the caster's
// round-2 turn-start and truncated the aura buff to ~1 round while
// concentration and the te badges lived on). Owner ruling D5 shape: the clock
// arms with the class DERIVED via sweepClassForRounds(10) ⇒ 'combat' as a
// BACKSTOP only — CONCENTRATION is the primary ender (the break seam flushes
// the clock via clearPendingExpirations, and cleanupHolyAuraEffects strips
// buff + te + caster keys together).
const HOLY_AURA_DURATION_ROUNDS = 10;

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
// no matching entry ⇒ zero writes; the arm proceeds regardless. This lane arms
// its clock on EVERY cast (the buff stamp is the skip-if-exists face), so the
// drop rides the arm unconditionally — one live clock per (buff, target) at all
// times, never a stacked twin (the tricksterBlessingClock 6.6(2) doctrine).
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

export async function handle(action, playerStats, campaignName, _mapName) {
    const combatSummary = await getCombatSummary(campaignName);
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

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'holy_aura_target_selection',
            name: action.name,
            creatureTargets,
            automation: action.automation || {},
        },
    };
}

export async function applyHolyAura(action, playerStats, campaignName, mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const auto = action.automation || {};
    const casterName = playerStats.name;
    const appliedTargets = [];
    const spellSaveDc = playerStats.spellAbilities?.saveDc || 8 + playerStats.proficiency;

    setRuntimeValue(casterName, 'holyAuraSaveDc', spellSaveDc, campaignName);

    for (const targetName of targetNames) {
        const buffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const existingAura = buffs.some(b => b.name === HOLY_AURA_BUFF_NAME);
        if (!existingAura) {
            buffs.push({
                name: HOLY_AURA_BUFF_NAME,
                effect: 'holy_aura',
                duration: 'Concentration, up to 1 minute',
                sourceCharacter: casterName,
                auraRange: auto.auraRange || 30,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        // Register targetEffect for badge display on CreatureCard
        registerTargetEffect(campaignName, targetName, 'holy_aura', casterName);

        // S73: clock-replace-on-stamp — the old clock for this buff on this
        // target dies BEFORE the fresh one arms (dropQueuedBuffExpiry above).
        dropQueuedBuffExpiry(casterName, targetName, HOLY_AURA_BUFF_NAME, campaignName);
        // SP-008 family (#1191/S174): explicit 1-minute clock (rounds 10),
        // NO caster round anchor — the retired anchor leg expired at the
        // caster's round-2 turn-start, truncating the aura buff to ~1 round
        // (the exact shape SP-008 retired for aura_of_life, 87a0f78b8).
        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'remove_active_buff', buffName: HOLY_AURA_BUFF_NAME }
        ], campaignName, rounds: HOLY_AURA_DURATION_ROUNDS, until: sweepClassForRounds(HOLY_AURA_DURATION_ROUNDS) });

        appliedTargets.push(targetName);

        await addEntry(campaignName, {
            type: 'spell_effect',
            characterName: casterName,
            spellName: action.name,
            targetName,
            effects: ['Advantage on all saving throws', 'Other creatures have Disadvantage on attack rolls against them'],
            timestamp: Date.now(),
        }).catch((e) => { console.error('[holyAura] Error:', e); });
    }

    const combatSummary = getCombatSummary(campaignName);
    addConcentration(combatSummary, casterName, 'Holy Aura', spellSaveDc);

    const targetList = appliedTargets.join(', ');
    setRuntimeValue(casterName, HOLY_AURA_TARGETS_KEY, appliedTargets, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `<b>${targetList}</b> gained Advantage on saving throws and other creatures have Disadvantage on attack rolls against them. Fiends and Undead that hit an affected creature with a melee attack must succeed on a CON saving throw or be Blinded until the end of their next turn.`,
            automation: auto,
            targetCount: appliedTargets.length,
            targetNames: appliedTargets,
        },
    };
}

export function getHolyAuraTargets(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, HOLY_AURA_TARGETS_KEY, campaignName);
    return Array.isArray(stored) ? stored : [];
}

export function isHolyAuraActive(targetName, playerName, campaignName) {
    const targets = getHolyAuraTargets(playerName, campaignName);
    return targets.includes(targetName);
}
