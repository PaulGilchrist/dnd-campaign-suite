import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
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
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + proficiency` rung FABRICATED a DC on a corrupt row (the builder
    // caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only; the rung also dropped the spellcasting-ability modifier and
    // fabricated NaN on a missing PB) — validate-first, loud refusal BEFORE the
    // holyAuraSaveDc write (zero writes), never a fabricated DC.
    const spellSaveDc = playerStats.spellAbilities?.saveDc;
    if (!spellSaveDc) {
        console.error('[holyAura] playerStats.spellAbilities.saveDc is missing — refusing to fabricate a DC (corrupt character row):', casterName);
        throw new Error('spell save DC is required for holy aura');
    }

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

        // Register targetEffect for badge display on CreatureCard. S249 F1
        // (owner ruling 2026-12-23 — "all book written rules to be honestly
        // implemented"): the caster's ruleset rides the te row as rider-clock
        // provenance — armHolyAuraBlindedClock below branches the blinded
        // rider's clock on it (2014 "blinded until the spell ends" vs 2024
        // "until the end of its next turn"). The reader applies the
        // rulesFactory.js:27 `rules || '5e'` settled default, so an absent
        // field is the 5e face, never a guess. registerTargetEffect REPLACES
        // the (target, effect, source) row on re-registration (:1858-1860), so
        // the byte is fresh on every cast — no skip-if-exists staleness.
        registerTargetEffect(campaignName, targetName, 'holy_aura', casterName, { rules: playerStats.rules });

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
    if (!combatSummary) {
        // #481 null-guard: addConcentration derefs combatSummary.creatures
        // (concentrationService.js:99) — a null summary would TypeError. The
        // summary is a CACHE read (combatData.js getCombatSummary → `?? null`),
        // evicted by a cleared-board null echo (App.jsx syncCombatSummaryCache)
        // and null pre-load — a mid-transition edge. Loud + skip the stamp
        // (POST-SPEND: the per-target buff/te/clock legs already landed — the
        // guard refuses the stamp, never fabricates, never rolls back); the
        // targets-key/log legs are unaffected.
        console.error('[holyAura] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):', casterName);
    } else {
        addConcentration(combatSummary, casterName, 'Holy Aura', spellSaveDc);
    }

    const targetList = appliedTargets.join(', ');
    setRuntimeValue(casterName, HOLY_AURA_TARGETS_KEY, appliedTargets, campaignName);

    // S249 F1 (owner ruling 2026-12-23 — book-honest rider copy; #1273 F1:
    // this popup used to stamp the 2024 clause for BOTH editions). Each
    // edition's own book text for the Fiend/Undead CON-save rider:
    // 2014 (SRD 5.1 / PHB 251): "The attacker must succeed on a constitution
    // saving throw or be blinded until the spell ends."; 2024 (SRD 5.2.1):
    // "the attacker must succeed on a Constitution saving throw or have the
    // Blinded condition until the end of its next turn."
    const riderClause = (playerStats.rules || '5e') === '2024'
        ? 'Fiends and Undead that hit an affected creature with a melee attack must succeed on a CON saving throw or be Blinded until the end of their next turn.'
        : 'Fiends and Undead that hit an affected creature with a melee attack must succeed on a CON saving throw or be blinded until the spell ends.';

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `<b>${targetList}</b> gained Advantage on saving throws and other creatures have Disadvantage on attack rolls against them. ${riderClause}`,
            automation: auto,
            targetCount: appliedTargets.length,
            targetNames: appliedTargets,
        },
    };
}

// S249 F1 (owner ruling 2026-12-23 — "all book written rules to be honestly
// implemented and accurate to those rules"): the DURATION-LINKED blinded clock
// for the Fiend/Undead CON-save rider — the mechanism #1273 F1 found absent
// ("the app's addCondition arms no duration-linked clock"; its "No-clock
// policy" premise — the blinded lifetime rides addCondition/its expiry lanes —
// was FALSE: addCondition takes no duration). The BOOK answers the mechanic,
// per edition:
//   • 2014 (SRD 5.1 / PHB 251, verbatim): "The attacker must succeed on a
//     constitution saving throw or be blinded UNTIL THE SPELL ENDS." — the
//     blinded condition sits on the ATTACKER (a third party to the spell's
//     targets) and is tied to the SPELL's duration. The clock anchors to the
//     spell's OWN backstop entry (the remove_active_buff 'Holy Aura' clock
//     applyHolyAura arms per target — rounds:10, until:'combat'): the rider
//     matures at the SAME round as the spell's clock (remaining = spellEnd −
//     currentRound, clamped at 0 — a clock at/past maturity this round fires
//     at the next seam together with the spell's), and INHERITS the spell
//     clock's sweep marker so a new combat/rest drains BOTH at the same seam
//     (re-deriving from `remaining` would drop the marker for sub-10 remainders
//     and let the rider outlive the spell across the boundary). The
//     concentration-break seam flushes it with the rest of the caster's queue
//     (clearPendingExpirations, concentrationService.js:276-283) — the primary
//     ender, the D5 doctrine at the top of this file.
//   • 2024 (SRD 5.2.1, verbatim): "the attacker must succeed on a Constitution
//     saving throw or have the Blinded condition UNTIL THE END OF ITS NEXT
//     TURN." — the MA-0073 rounds:2 idiom (saveProcessing.js ac_penalty grant
//     shape; #1273 F1: "The 2024 clock IS derivable"). Sub-minute ⇒ NO sweep
//     marker (class 1 — sweepClassForRounds(2) undefined), round-seam maturity
//     only: the S291 Color Spray bare-condition + finite-clock shape.
// No live spell clock on the caster ⇒ LOUD refusal + NO clock (the no-clock
// law — never fabricate; the condition then ends only by manual GM action, the
// class-5 posture). The ruleset rides the holy_aura te row (stamped at cast
// from playerStats.rules); absent ⇒ the rulesFactory.js:27 settled '5e'
// default (the spell-duration tie), never a guessed ruleset.
export function armHolyAuraBlindedClock({ casterName, blindedName, rules, campaignName }) {
    if (rules === '2024') {
        addExpiration({
            attackerName: casterName,
            targetName: blindedName,
            effects: [{ type: 'condition', condition: 'blinded' }],
            campaignName,
            rounds: 2,
            until: sweepClassForRounds(2),
        });
        return;
    }

    // 2014: anchor to the spell's own clock entry — the S73 predicate shape
    // (dropQueuedBuffExpiry above): a live remove_active_buff 'Holy Aura'
    // entry IS the spell's duration clock. Max end across entries = when the
    // LAST buff ends = the spell's end (multi-target casts arm one entry per
    // target, all at the cast round).
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    let spellEndRound = null;
    let spellUntil = null;
    for (const entry of Array.isArray(expirations) ? expirations : []) {
        if (!entry || !Array.isArray(entry.effects)) continue;
        const isAuraClock = entry.effects.some(ef => ef?.type === 'remove_active_buff' && ef?.buffName === HOLY_AURA_BUFF_NAME);
        if (!isAuraClock) continue;
        if (!Number.isFinite(entry.appliedRound) || !Number.isFinite(entry.expiryRounds)) continue;
        const endRound = entry.appliedRound + entry.expiryRounds;
        if (spellEndRound == null || endRound > spellEndRound) {
            spellEndRound = endRound;
            spellUntil = entry.until ?? null;
        }
    }
    if (spellEndRound == null) {
        console.error('[holyAura] blinded rider armed with NO clock — no live Holy Aura spell clock on the caster (manual-GM ender only; never fabricate):', { casterName, blindedName });
        return;
    }

    const remaining = Math.max(spellEndRound - getCurrentCombatRound(campaignName), 0);
    addExpiration({
        attackerName: casterName,
        targetName: blindedName,
        effects: [{ type: 'condition', condition: 'blinded' }],
        campaignName,
        rounds: remaining,
        until: spellUntil,
    });
}

export function getHolyAuraTargets(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, HOLY_AURA_TARGETS_KEY, campaignName);
    return Array.isArray(stored) ? stored : [];
}

export function isHolyAuraActive(targetName, playerName, campaignName) {
    const targets = getHolyAuraTargets(playerName, campaignName);
    return targets.includes(targetName);
}
