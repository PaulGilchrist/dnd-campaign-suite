import { rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { featureSlug } from '../../common/refusalLog.js';
import { healTargetIsDead } from '../../../shared/hpModifier.js';

// SP-008 family (#1196/S175+S176 — the SP-008 adjudication for aura_of_life,
// commit 87a0f78b8, extended via the #1191 holyAura twin to this instance):
// RAW duration is Concentration, up to 1 minute (both editions — the lane's
// own cast-log copy says so) — 10 rounds per minute (owner duration law,
// 1 round = 6 s; "duration 1 minute" = 10 rounds is the CANONICAL example).
// Single rounds:10 clock, NO round anchor, class derived via
// sweepClassForRounds(10) ⇒ 'combat' as a BACKSTOP only — CONCENTRATION is
// the primary ender (the break seam flushes the clock via
// clearPendingExpirations and sweeps the duration:'concentration' te's).
// The RETIRED shape { rounds: undefined, expireOnCreatureName: casterName }
// carried a remove_active_buff leg for a PHANTOM 'Aura of Vitality' buff row:
// the #1191/S174 + #1196/S175 census proved NO lane stamps that buff (the
// generic concentration-buff producer is HM/Hex-whitelist-gated), so the
// clock was a dead no-op when it fired — AND the sustained faces (the two
// aura_of_vitality te's + concentration) carried NO finite clock, so
// unbroken concentration outlived the book's 1-minute duration (the
// free-recast window stayed open past the book end).
const AURA_OF_VITALITY_DURATION_ROUNDS = 10;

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
            type: 'automation_info',
            name: action.name,
            creatureTargets,
            maxTargets: 1,
            automation: action.automation || {},
        },
    };
}

function resolveHealExpression(auto, action) {
    const healAtSlotLevel = action.spell?.heal_at_slot_level;
    // Class A #1077 (B5-13 no-fallback law — #1072-fu2 handler-side slot family):
    // the retired `|| 3` tail FABRICATED Aura of Vitality's slot onto a corrupt
    // cast row (no disk automation.slotLevel byte — the 2024 row authors none —
    // and no paid slot) — the fabricated 3 selected the heal_at_slot_level
    // expression that drove the heal roll. Validate-first (== null — a legal
    // level 0 flows through), loud console.error naming the defect + the corrupt
    // row, honest refusal (null — console-only per the B3-1/A5 family shape),
    // zero writes, no popup. The live confirm lane always forwards
    // spellSlotLevel (useSimpleSpellHandlers auraOfVitality spec), so this face
    // only ever fired on a corrupt row.
    if (auto.slotLevel == null && action.spellSlotLevel == null) {
        console.error(`[auraOfVitalityHandler] resolveHealExpression: refusing — no slot level resolves (automation.slotLevel and spellSlotLevel both missing); corrupt cast row ${JSON.stringify(action.spell ?? null)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    const spellLevel = auto.slotLevel || action.spellSlotLevel;
    // Charter Class C (#1221/S197 — heal-ladder sibling-face completion): the
    // ladder read is EXACT-slot-key only. The retired highestBelow adjacent
    // read (no rung for the cast slot → the highest rung below it answered as
    // the slot's) was SHAPE-DIVERGENT from #1219's retired highest-key face,
    // so it got its own book-verify census: the 2024 disk row is the ONLY
    // Aura of Vitality row (no 5e twin exists in public/data/spells.json) and
    // authors rung '3' ('2d6') PLUS automation.healExpression ('2d6') with no
    // higher-level clause recorded; the live lane forwards the paid slot
    // (useSimpleSpellHandlers auraOfVitality spec — spellSlotLevel), so a
    // rung-less slot resolves through the row's AUTHORED healExpression — the
    // same '2d6' the adjacent read returned from rung '3' (value-neutral on
    // the healthy row) — and a row with NEITHER an exact rung NOR healExpression
    // refuses loudly via the #1077-fu1 guard below instead of laundering a
    // below-rung (B5-13). The data-side question (whether the 2024 row should
    // carry a 3-9 ladder if the physical 2024 PHB scales the spell) is a
    // Class B owner-ruling follow-on, NOT this face.
    if (healAtSlotLevel?.[spellLevel]) return healAtSlotLevel[spellLevel];
    // Charter Class A (B5-13 no-fallback law — #1077-fu1 expression family):
    // the retired `|| '2d6'` tail FABRICATED Aura of Vitality's heal expression
    // onto a corrupt cast row (no heal_at_slot_level match and no
    // automation.healExpression), hardcoding the spell's printed heal into the
    // code against the data-authority law. The 2024 disk row authors BOTH
    // heal_at_slot_level and healExpression, so this face only ever fired on a
    // corrupt row. Validate-first (== null), loud console.error naming the
    // defect + the corrupt row, honest refusal (null — console-only per the
    // B3-1/A5 family shape, identical to the #1077 slot guard above), ZERO
    // writes.
    if (auto.healExpression == null) {
        console.error(`[auraOfVitalityHandler] resolveHealExpression: refusing — no heal expression resolves (heal_at_slot_level did not match and healExpression is missing); corrupt spell row ${JSON.stringify(action.spell ?? null)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    return auto.healExpression;
}

// HP-truth resolution mirrors the display-side twin resolveLiveTargetHp
// (liveTargetHp.js — the exact law the heal picker arms rows with, so the
// commit lane can never contradict the chooser, bug-aov-free-recast-refuses-
// thin-bucket-target-picker-promised 2026-12-07): player buckets read FIRST,
// the combatSummary row only as FALLBACK. A thin {currentHitPoints} bucket —
// the app-documented legitimate shape (liveTargetHp.js "thin {currentHitPoints}
// buckets must tolerate a missing max") — previously read maxHp null with no
// row fallback and refused a heal the picker had honestly armed
// (`Select HexWarlock, 20 of 103 HP`). currentHp stays bucket-only: the max-only
// bucket direction is SUPPRESSED by the twin's interleave guard (never armed
// by the picker), so the commit lane keeps failing closed there with the
// unresolved_target_current_hp refusal. Monsters carry their HP truth on the cs
// row and have no runtime HP keys at all — the row read is unchanged (CLA-303).
function targetHpValues(creature, targetName, campaignName) {
    const isPlayer = creature.type === 'player';
    return {
        maxHp: isPlayer ? (getRuntimeValue(targetName, 'hitPoints') ?? creature.maxHp) : creature.maxHp,
        currentHp: isPlayer ? getRuntimeValue(targetName, 'currentHitPoints', campaignName) : creature.currentHp,
    };
}

// Post-payment refusal face for the two unresolved-HP loud-skips (run AN backlog,
// 2026-12-04): the W13=A refuse-must-log law with the animalFriendshipHandler
// dead_target / spellCast unresolved_target_max_hp post-payment idiom (execution/
// index.js:680-708) — this heal lane sits AFTER the casting payment, so the copy
// NEVER claims "Nothing spent." Activation casts (slot already expended) and the
// aura-active free recasts (spellPreparationService.js:379 auraOfVitalityFreeCast)
// each get their own honest disclosure. Exactly ONE aura_of_vitality_refused
// automation row (type 'automation', machine reason token, targets named); zero
// other writes — no heal, no hp_change/ability_use row, no badge, no clock, no
// concentration stamp. The console.error stays as the data-hole belt BEHIND the
// user-facing disclosure, mirroring the converted sibling (:557, pinned by
// index.genericHealFortified.test.js:738).
// MISSING-SOURCE HONESTY (bug-aov-free-recast-refuses-thin-bucket-target-picker-
// promised, 2026-12-07): the copy previously hardcoded "(no runtime row or
// combatSummary row)" regardless of which source actually resolved — a lie when
// the combatSummary row DID carry the value (the belt printed creature.maxHp=103
// while the log claimed no row existed). It now names only the source(s) that
// genuinely lack a usable value, derived from the runtime bucket + row values.
function missingSourceClause(bucketValue, rowValue) {
    const unusable = (v) => v === null || v === undefined || v === '' || Number.isNaN(Number(v));
    const missing = [];
    if (unusable(bucketValue)) missing.push('runtime row');
    if (unusable(rowValue)) missing.push('combatSummary row');
    return missing.length ? `no ${missing.join(' or ')}` : 'no resolvable value';
}

function unresolvedHpRefusal({ action, casterName, targetName, campaignName, reason, what, bucketValue, rowValue, consoleMessage }) {
    console.error(consoleMessage);
    const freeRecast = isAuraOfVitalityActive(casterName, campaignName);
    const paidClause = freeRecast
        ? 'aura still active, no additional spell slot expended'
        : 'spell slot expended';
    addEntry(campaignName, {
        type: 'automation',
        automationType: `${featureSlug(action.name)}_refused`,
        reason,
        characterName: casterName,
        abilityName: action.name,
        spellName: action.name,
        targetName,
        description: `${action.name} refused: could not resolve ${targetName}'s ${what} (${missingSourceClause(bucketValue, rowValue)}) — ${paidClause}. No healing.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[auraOfVitality] Error:', e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} could not heal ${targetName} — the target's ${what} could not be resolved. ${freeRecast ? 'No additional spell slot was expended (the aura stays active);' : 'The spell slot was expended;'} no healing applied.`,
        },
    };
}

// Death gate (bug-heal-lanes-revive-dead-creatures, 2026-12-06): ordinary
// healing does not revive the dead — a defeated board creature (canonical
// healTargetIsDead verdict: monster row at 0 HP, PC with the terminal isDead
// latch) is refused BEFORE the roll with the lane's own aura_of_vitality_refused
// idiom (reason dead_target per the animalFriendshipHandler token; same
// refuse-must-log stance as unresolvedHpRefusal above — the paid/free honest
// spend clause stays, activation casts already spent the slot). Exactly ONE
// refusal row, zero other writes: no heal, no hp_change/ability_use row, no
// badge, no clock, no concentration stamp.
function deadTargetRefusal({ action, casterName, targetName, campaignName }) {
    const freeRecast = isAuraOfVitalityActive(casterName, campaignName);
    const paidClause = freeRecast
        ? 'aura still active, no additional spell slot expended'
        : 'spell slot expended';
    addEntry(campaignName, {
        type: 'automation',
        automationType: `${featureSlug(action.name)}_refused`,
        reason: 'dead_target',
        characterName: casterName,
        abilityName: action.name,
        spellName: action.name,
        targetName,
        description: `${action.name} refused: ${targetName} is dead — healing does not revive a dead creature (a resurrection feature such as Revivify is required) — ${paidClause}. No healing.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[auraOfVitality] Error:', e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} cannot heal ${targetName} — the target is dead and healing does not revive the dead. ${freeRecast ? 'No additional spell slot was expended (the aura stays active);' : 'The spell slot was expended;'} no healing applied.`,
        },
    };
}

// Honesty belt (bug-heal-lanes-revive-dead-creatures): log what the seam
// ACTUALLY committed, not this lane's pre-clamp intent — a target that died
// during the picker dwell is refused at the shared heal gate (as is a
// no_healing-blocked one), and the raw intent bytes would have stamped a
// resurrecting delta over a zero write. Unresolved results (mocked/absent
// seams) keep the historical intent bytes; a zero intent skips the seam call.
function commitAuraHeal({ combatSummary, targetName, healAmount, campaignName, maxHp, currentHp }) {
    const applied = healAmount > 0
        ? applyHealingToTarget(combatSummary, targetName, healAmount, campaignName)
        : null;
    const actualHeal = applied ? (applied.actualHeal ?? healAmount) : healAmount;
    const newHp = applied?.newHp ?? Math.min(maxHp, currentHp + actualHeal);
    return { actualHeal, newHp };
}

export async function applyAuraOfVitality(action, playerStats, campaignName, mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const auto = action.automation || {};
    const casterName = playerStats.name;
    const targetName = targetNames[0];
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

    const creature = combatSummary.creatures.find(c => c.name === targetName);
    if (!creature) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Target ${targetName} not found in combat.`,
            },
        };
    }

    if (healTargetIsDead(combatSummary, targetName, campaignName)) {
        return deadTargetRefusal({ action, casterName, targetName, campaignName });
    }

    const expression = resolveHealExpression(auto, action);
    // Class A #1077: the slot guard inside resolveHealExpression refuses a
    // corrupt slotless row with null (console-only per the B3-1/A5 family
    // shape) — ZERO writes: no heal, no badge, no clock, no concentration, no
    // log row.
    if (expression == null) return null;

    const result = rollExpression(expression);
    if (!result) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Failed to roll healing for ${action.name}.`,
            },
        };
    }

    const { maxHp, currentHp } = targetHpValues(creature, targetName, campaignName);

    if (maxHp == null) {
        const bucketMaxHp = getRuntimeValue(targetName, 'hitPoints');
        return unresolvedHpRefusal({
            action,
            casterName,
            targetName,
            campaignName,
            reason: 'unresolved_target_max_hp',
            what: 'Hit Points maximum',
            bucketValue: bucketMaxHp,
            rowValue: creature.maxHp,
            consoleMessage: `[auraOfVitality] Cannot determine maxHp for ${targetName} (creature.maxHp=${creature.maxHp}, hitPoints=${bucketMaxHp})`,
        });
    }

    if (currentHp == null) {
        const bucketCurrentHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
        return unresolvedHpRefusal({
            action,
            casterName,
            targetName,
            campaignName,
            reason: 'unresolved_target_current_hp',
            what: 'current Hit Points',
            bucketValue: bucketCurrentHp,
            rowValue: creature.currentHp,
            consoleMessage: `[auraOfVitality] Cannot determine currentHp for ${targetName} (creature.currentHp=${creature.currentHp}, currentHitPoints=${bucketCurrentHp})`,
        });
    }

    const healAmount = Math.min(result.total, Math.max(0, maxHp - currentHp));

    const { actualHeal, newHp } = commitAuraHeal({ combatSummary, targetName, healAmount, campaignName, maxHp, currentHp });

    addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: actualHeal,
        currentHp: newHp,
        maxHp,
        isHealing: true,
        sourceName: casterName,
        note: action.name,
        formula: expression,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[auraOfVitality] Error:', e); });

    // Badge on the healed creature (for display on their card)
    registerTargetEffect(campaignName, targetName, 'aura_of_vitality', casterName);

    // Also store on the caster (for free cast checking)
    registerTargetEffect(campaignName, casterName, 'aura_of_vitality', casterName);

    // SP-008 family (#1196/S175+S176): the SP-008-family 1-minute BACKSTOP —
    // rounds 10 + until 'combat' (sweepClassForRounds(10)), NO caster round
    // anchor. The dead phantom-buffName remove_active_buff leg is DELETED
    // (census: no lane stamps an 'Aura of Vitality' buff row — the clock was
    // a no-op when it fired); the leg is the LANDED te-strip type
    // (remove_target_effect — the symbolHandler finite-clock precedent, the
    // protectionFromPoison/resistance/compelledDuel no-target-scope precedent)
    // with NO target scope so BOTH te faces die at the seam: the target's
    // badge AND the caster's free-recast gate (spellPreparationService
    // gate #13 reads the caster's own aura_of_vitality te). The retired
    // anchor fired at the caster's round-2 turn-start — a truncation the
    // SP-008 family retired for every sustained aura.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'aura_of_vitality', source: casterName },
    ], campaignName, rounds: AURA_OF_VITALITY_DURATION_ROUNDS, until: sweepClassForRounds(AURA_OF_VITALITY_DURATION_ROUNDS) });

    const cs = getCombatSummary(campaignName);
    addConcentration(cs, casterName, 'Aura of Vitality', 10 + Math.floor(playerStats.concentrationBonus || 0));

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts ${action.name} on ${targetName}. Target heals ${actualHeal} HP (rolled ${expression}: ${result.total}). Concentration, up to 1 minute.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[auraOfVitality] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${casterName} casts ${action.name} on ${targetName}. Target heals ${actualHeal} HP (${expression} rolled ${result.total}). Concentration maintained.`,
            automation: auto,
        },
    };
}

export function isAuraOfVitalityActive(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.some(te => te.effect === 'aura_of_vitality' && te.target === targetName);
}
