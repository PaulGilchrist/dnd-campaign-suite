import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { healTargetIsDead, playerHealIsDead } from '../../shared/hpModifier.js';

// MA-0016: heal-block te ('no_healing', e.g. Aberrant Spirit (Slaad) Claw —
// "the target can't regain Hit Points until the start of the spirit's next
// turn"). Single consumer seam for the canonical HP-regain helpers
// (applyHealingToTarget + applyHealingDirectly): Second Wind, spell heals,
// hit dice, short-rest bonus and aura/reaction heals all route through those
// two helpers, so gating both blocks the app-wide heal paths.
// Residual (GM-enforced, CLA-325 precedent): direct currentHitPoints writers
// (turn-start ticks, long-rest restore, GM initiative-card HP input) bypass
// this gate — adjudicate manually.
function getHealingBlockEffect(targetName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName);
    if (!Array.isArray(storedEffects)) return null;
    return storedEffects.find(te => te.target === targetName && te.effect === 'no_healing') || null;
}

function isHealingBlocked(targetName, campaignName, healAmount) {
    if (!(Number(healAmount) > 0)) return null;
    const effect = getHealingBlockEffect(targetName, campaignName);
    if (!effect) return null;
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'healing_blocked',
        characterName: targetName,
        abilityName: 'no_healing',
        description: `${targetName} can't regain Hit Points — ${Number(healAmount)} healing refused (Claw of ${effect.source || 'the spirit'}; lasts until the start of the spirit's next turn). GM-enforced for scattered direct-HP writes.`,
        timestamp: Date.now(),
    }).catch(e => console.error('[healingBlock] refusal log failed:', e));
    return effect;
}

// Dead-target gate (bug-heal-lanes-revive-dead-creatures, 2026-12-06): ordinary
// healing does not revive the dead (5e/2024 — only resurrection features like
// Revivify do; a dying 0-HP PC without the terminal isDead latch is NOT dead
// and stays healable, per the healTargetIsDead verdict in hpModifier.js). The
// canonical HP-regain helpers (applyHealingToTarget + applyHealingDirectly)
// consult this gate BEFORE crediting HP, so every heal lane — spell pickers,
// auras, riders, delegated monster cards — refuses at one seam. One named
// healing_refused row per refusal with the animalFriendshipHandler dead_target
// reason token (the refuse-must-log law — never a silent no-op); a
// zero-heal result rides back so the calling lane logs honestly. Revive lanes
// that legitimately cross death→life opt out at applyHealingToTarget via
// { reviveAuthorized: true } (revivifyService).
function logDeadHealRefusal(campaignName, targetName, healAmount) {
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'healing_refused',
        reason: 'dead_target',
        characterName: targetName,
        abilityName: 'dead_target',
        targetName,
        description: `${targetName} is dead — ${Number(healAmount)} HP of healing refused: healing does not revive a dead creature (a resurrection feature such as Revivify is required).`,
        timestamp: Date.now(),
    }).catch(e => console.error('[healingBlock] dead-target refusal log failed:', e));
}

// Board-aware gate for applyHealingToTarget: monster rows are dead at 0 HP,
// player rows only carry the terminal isDead latch (HP-consistent belt).
function isDeadHealRefused(combatSummary, targetName, campaignName, healAmount) {
    if (!(Number(healAmount) > 0)) return false;
    if (!healTargetIsDead(combatSummary, targetName, campaignName)) return false;
    logDeadHealRefusal(campaignName, targetName, healAmount);
    return true;
}

// Combined pre-HP-write verdict for the applyHealingToTarget choke: the
// MA-0016 no_healing block first, then the dead-target gate unless the caller
// is a sanctioned resurrection lane ({ reviveAuthorized: true } — Revivify).
function seamHealRefused(combatSummary, targetName, healAmount, campaignName, options) {
    if (isHealingBlocked(targetName, campaignName, healAmount)) return true;
    if (options && options.reviveAuthorized) return false;
    return isDeadHealRefused(combatSummary, targetName, campaignName, healAmount);
}

// Bucket-only gate for applyHealingDirectly (player-choke lanes: post-cast
// self-heals, bonus-attack healing — characters, never board monsters): the
// terminal isDead latch decides with the same HP-consistent belt.
function isDeadPlayerHealRefused(targetName, campaignName, healAmount) {
    if (!(Number(healAmount) > 0)) return false;
    if (!playerHealIsDead(targetName, campaignName)) return false;
    logDeadHealRefusal(campaignName, targetName, healAmount);
    return true;
}

// Zero-heal result shape for blocked applyHealingToTarget calls.
function blockedHealResult(combatSummary, targetName, campaignName) {
    const creature = combatSummary?.creatures?.find(c => c.name === targetName);
    const oldHp = creature?.type === 'player'
        ? (getRuntimeValue(targetName, 'currentHitPoints', campaignName) ?? 0)
        : (creature?.currentHp ?? 0);
    return { actualHeal: 0, oldHp, newHp: oldHp, maxHp: creature?.maxHp ?? null };
}

export { getHealingBlockEffect, isHealingBlocked, blockedHealResult, isDeadHealRefused, isDeadPlayerHealRefused, seamHealRefused };
