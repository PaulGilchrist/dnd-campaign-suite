// Kit-stabilize lane — the 5e Healer feat's benefit 1. Owner ruling (SESSION 10
// adjudications 2026-12-15, verbatim): "i new disk row" = option (i): build a
// kit-stabilize automation lane (NEW disk row). [STOP-REPORT #109 census: no
// existing kit-stabilize lane — every stabilize write is self-attributed death
// saves / Spare the Dying / GM resets.] Rules text (owner-quoted verbatim,
// gated-ruling-package item 7): "Stabilize and heal: When you use a healer's
// kit to stabilize a dying creature, that creature also regains 1 hit point."
// Owner scope answer (verbatim): "A, and yes 1 HP versus just stabalizing is
// part of the fix if they have that feat."
//
// SEMANTICS MIRROR (leg-2 census): the stabilize half is Spare the Dying's
// (spareTheDyingHandler.js SP-110) VERBATIM — stamp deathSaves [true,true,true]
// (the app's canonical Stable model, deathSaveRules.isStable), preserve existing
// deathFailures (default the empty track), and re-validate the target through
// the ONE app-wide '0 HP, not dead, living' predicate (isSpareTheDyingTarget —
// #109 follow-up 4: the natural predicate a future kit-stabilize lane reuses).
// The +1 HP half rides the tend lane's heal idiom (handleFlatHeal family): the
// disk healExpression resolves through the house resolver, the amount applies
// through the bucket choke (applyHealingDirectly — playerHealIsDead hpModifier.js
// refuses ONLY the terminal isDead latch, so a 0-HP dying PC is healable), and
// the hp_change audit rides logHealingToSSE. A 0-HP heal here is NOT a wake:
// the bucket choke writes currentHitPoints directly and never crosses the
// death→life seam, so the Stable stamp survives the +1 HP (the CLA-092 crossing
// in applyHealingToTarget — which resets the tracks — is a different, WAKE
// semantic this lane deliberately does not ride).
//
// CONSTITUTION: NO latch (benefit-2-only per the #108 handoff). NO kit-use
// tracking (data-authority question per #108 — the kit economy is unmodeled;
// the disk row authors no uses budget, uses stay unlimited-per-disk). NO
// monster death machinery (#109 follow-up 3 — a 0-HP monster is terminal in the
// app's model; the dying-modelled-monster face is test-only: nothing in
// production writes deathSaves onto a monster cs row). NO game-state timers.
// Server-first runtime state (getRuntimeValue/setRuntimeValue — the handlers'
// documented standalone lane). Loud refusals (W13=A logFeatureRefusal rows +
// popups, zero writes) — never a silent fallback.
//
// Press shape: the feat-row idiom (handleHealersKit — the 2024 Battle Medic
// kit lane sibling): resolveTarget armed target (self-default; a conscious
// healer fails the 0-HP predicate loudly — you cannot stabilize yourself),
// single handle, popup result. SURFACING STATUS: the 5e display lane dedupes
// feat rows by name (rules.js categorizeFeatEntry nameIn), so this row's press
// surface is pending an owner ruling — the disk row + registry + handler are
// built and tested here; see the dispatch STOP-REPORT for the trace + options.

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { applyHealingDirectly, logHealingToSSE } from '../../common/healingRoll.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { isSpareTheDyingTarget } from '../../../../hooks/combat/spellGateHelpers.js';
import { healTargetIsDead } from '../../../shared/hpModifier.js';
import { hasHealersKit } from '../healing/healingHandler.js';
import { resolveLiveTargetHp } from '../healing/liveTargetHp.js';

// Hoisted from handle (ESLint complexity ceiling — the #108 helper-hoisting
// idiom): the disk healExpression ('1' per the benefit-1 text) through the
// house resolver; NaN on any non-numeric resolution (the caller refuses
// loudly with zero writes — the data-error face never half-commits).
function resolveKitHealAmount(auto, playerStats) {
    if (typeof auto.healExpression !== 'string') return NaN;
    const evaluated = evaluateAutoExpression(auto.healExpression, playerStats, playerStats.proficiency || 0, playerStats.level || 1);
    return typeof evaluated === 'number' && Number.isFinite(evaluated) ? evaluated : NaN;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};

    // Kit-possession gate — the ONE kit law, one definition (handleHealersKit's
    // gate, reused rather than duplicated). W13=A refusal row + popup, zero writes.
    if (!hasHealersKit(playerStats)) {
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'no_healers_kit',
            why: "requires a Healer's Kit.",
        });
        return infoPopup(action.name, `${action.name} requires a Healer's Kit.`, auto);
    }

    // Armed-target resolution (handleHealersKit idiom): the GM-armed target or
    // self. Self fails the 0-HP predicate below (a conscious healer is not
    // dying) — a loud refusal, never a silent self-stabilize.
    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || playerStats.name;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        // Infra face (spareTheDyingHandler idiom): console-only, no refusal row.
        return infoPopup(action.name, `No combat context found. Cannot apply ${action.name}.`, auto);
    }

    // Target validation — the app's ONE '0 HP, not dead, living' predicate
    // (isSpareTheDyingTarget; #109 follow-up 4), re-validated here exactly as
    // spareTheDyingHandler re-validates at apply time. W13=A row, zero writes.
    if (!isSpareTheDyingTarget(combatSummary, targetName)) {
        console.error(`[kitStabilize] Invalid target refused: ${targetName}`);
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'invalid_target',
            why: `${targetName} is not a dying creature — the target must be a living creature at 0 Hit Points, not dead, not undead or a construct, and not already Stable.`,
        });
        return infoPopup(action.name, `${targetName} is not a valid target. The target must be a living creature at 0 Hit Points, not dead, not undead or a construct, and not already Stable.`, auto);
    }

    // The +1 HP amount — the disk healExpression through the house resolver
    // (resolveKitHealAmount). A non-numeric resolution refuses LOUDLY with
    // ZERO writes (before the stamp — the data-error face never half-commits).
    const healAmount = resolveKitHealAmount(auto, playerStats);
    if (!Number.isFinite(healAmount)) {
        console.error(`[kitStabilize] ${action.name}: healExpression "${auto.healExpression}" did not resolve to a numeric amount — refused, no writes`);
        return null;
    }

    // Stabilize stamp — Spare the Dying verbatim (SP-110): three successful
    // death saves (the app's canonical Stable model), existing deathFailures
    // preserved (default the empty track). NO HP write here — the +1 HP below
    // is the feat's separate heal half (RAW: the stabilize lands regardless;
    // the rider is what the heal seams gate).
    setRuntimeValue(targetName, 'deathSaves', [true, true, true], campaignName);
    setRuntimeValue(targetName, 'deathFailures', getRuntimeValue(targetName, 'deathFailures', campaignName) || [false, false, false], campaignName);

    // Heal-law gate — the app's canonical dead-to-healing verdict
    // (healTargetIsDead: a 0-HP monster is TERMINAL to healing; hpModifier.js).
    // The dying-modelled-monster face is test-only (#109 follow-up 3: no
    // production lane writes deathSaves onto a monster cs row), and a
    // bucket-less monster row would make applyHealingDirectly fall back to
    // currentHp = maxHp — writing a bogus alive-at-max bucket over a terminal
    // board row. So the stabilize half lands (the stamp above — Spare the
    // Dying's monster face) and the +1 HP rider refuses LOUDLY. Never a
    // silent partial, never the bogus write. The asymmetry is reported, not
    // papered over with monster machinery.
    if (healTargetIsDead(combatSummary, targetName, campaignName)) {
        console.error(`[kitStabilize] ${targetName} is dead-to-healing — the +1 Hit Point rider cannot land (stabilize landed).`);
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'dead_to_healing',
            why: `${targetName} is at 0 Hit Points and dead to healing — the +1 Hit Point rider cannot land; the creature is stabilized.`,
        });
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} used ${action.name} on ${targetName}: ${targetName} is stabilized and becomes Stable; the +1 Hit Point rider was refused (${targetName} is dead to healing at 0 Hit Points).`,
            targetName,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[kitStabilize] Error logging:', e); });
        return infoPopup(action.name, `${targetName} becomes Stable. The +1 Hit Point was not regained — ${targetName} is dead to healing at 0 Hit Points.`, auto);
    }

    // +1 HP — the tend lane's heal idiom: the bucket choke clamps against the
    // TARGET's max (resolveLiveTargetHp — bucket-first, the same precedence
    // resolveTargetMaxHp uses; the 0→1 heal is clamp-invariant for any living
    // target, the frame keeps the hp_change audit honest), then the SSE audit.
    const row = combatSummary.creatures.find(c => c.name === targetName);
    const targetMaxHp = row ? resolveLiveTargetHp(row).maxHp : undefined;
    const { newHp, maxHp, actualHeal } = applyHealingDirectly(playerStats, targetName, healAmount, campaignName, targetMaxHp);

    logHealingToSSE(campaignName, {
        targetName,
        sourceName: action.name,
        actualHeal,
        newHp,
        maxHp,
        rollInfo: `${healAmount}`,
        maximize: false,
        healingName: action.name,
        bonusDetails: [],
    });

    // Every-automation-logs: the act row (the file family's addEntry idiom).
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} used ${action.name} on ${targetName}: ${targetName} is stabilized and becomes Stable, regaining ${actualHeal} Hit Point.`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[kitStabilize] Error logging:', e); });

    return infoPopup(action.name, `${targetName} becomes Stable and regains ${actualHeal} Hit Point.`, auto);
}