// Shared pre-roll save-bonus breakdown (player-experience-polish P9: the
// concentration prompt earns the same pre-roll face its save-prompt sibling
// already shipped). The compute is the display-only twin of the roll seam:
// same base-bonus resolution (character bucket → combat-creature fallback) and
// the same computeAuraBonus call the resolve lanes run, so the header sum
// equals the modifier a pending roll will use even when buffs are stamped
// mid-prompt (DG 2026-11-06 header-stale fix, preserved verbatim from
// SavePromptModal.jsx where this family lived).
//
// Lane split: this module owns the PURE reads + the live hook; the badge-row
// component lives in PreRollBreakdown.jsx so both modals render one face.

import { useState, useEffect, useMemo, useRef } from 'react';
import utils from '../../services/ui/utils.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { normalizeSaveType } from '../../services/rules/combat/applyDamage.js';

export function signedBonus(n) {
  return n >= 0 ? `+${n}` : `${n}`;
}

export function findTargetCharacter(current, characters) {
  if (!current) return null;
  return (characters || []).find(c => {
    const name = typeof c === 'string' ? c : c.name;
    return name && utils.getName(name) === utils.getName(current.targetName);
  }) || null;
}

function safeFindTargetCharacter(current, characters) {
  try {
    return findTargetCharacter(current, characters);
  } catch { /* ignore */ }
  return null;
}

function characterSaveFields(character, current) {
  let saveBonus = 0;
  let saveModifiers = null;
  let activeConditions = [];
  try {
    saveBonus = getAbilitySaveBonus(character.computedStats || character, current.saveType);
    saveModifiers = character.saveModifiers || character.computedStats?.saveModifiers;
    activeConditions = getRuntimeValue(current.targetName, 'activeConditions') || [];
  } catch { /* ignore */ }
  return { saveBonus, saveModifiers, activeConditions };
}

function findCombatCreatureSaveBonus(targetName, saveType, campaignName) {
  const combatSummary = getCombatSummary(campaignName);
  const creature = combatSummary?.creatures?.find(
    c => utils.getName(c.name) === utils.getName(targetName)
  );
  return creature ? (creature.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0) : 0;
}

export function resolveTargetSaveBonus(current, characters, campaignName) {
  const character = safeFindTargetCharacter(current, characters);
  if (character) {
    if (typeof character === 'string') return { saveBonus: 0, saveModifiers: null, activeConditions: [] };
    return characterSaveFields(character, current);
  }
  return {
    saveBonus: findCombatCreatureSaveBonus(current.targetName, current.saveType, campaignName),
    saveModifiers: null,
    activeConditions: [],
  };
}

// Pre-roll save-bonus breakdown for the prompt panel (display-only — the Roll
// seam recomputes everything at commit time). Aura + base come from the
// prompt-open read; the flat buff folds ride the reactive store read at render
// time so a mid-prompt buff stamp re-renders the line without a prompt swap.
export function buildPreRollBreakdown(abilityLabel, saveBonus, aura, buffParts = []) {
  const auraBonus = aura?.bonus > 0 ? aura.bonus : 0;
  // Phantom-bearer caveat (backlog 2026-11-06): computeAuraBonus flags
  // assumedCoPresent when the active map exists but the bearer has no token
  // there and no board membership — co-presence is assumed by the
  // gridless-lenient doctrine. Display-honesty only; bonus values unchanged.
  const assumedCaveat = aura?.assumedCoPresent ? ' — assumed co-present (no token)' : '';
  // Tokened-bearer drop note (backlog 2026-11-06): computeAuraBonus flags
  // targetUnpositionedBearer when the aura was dropped SOLELY because the
  // target has no positioned token on an active positioned map. The bonus is
  // NOT applied (total stays honest) — the note only explains the absence,
  // mirroring the phantom caveat above.
  const unmeasuredNote = aura?.targetUnpositionedBearer
    ? `Aura of Protection from ${aura.targetUnpositionedBearer} — target not positioned, unmeasured`
    : null;
  const buffTotal = buffParts.reduce((sum, part) => sum + part.value, 0);
  return {
    promptId: null,
    baseLabel: `${abilityLabel} ${signedBonus(saveBonus)}`,
    auraLabel: auraBonus > 0 ? `${signedBonus(auraBonus)} (Aura of Protection)` : null,
    auraTooltip: auraBonus > 0 && aura.sourceName
      ? `Aura of Protection from ${aura.sourceName}${assumedCaveat}`
      : 'Aura of Protection',
    auraUnmeasuredNote: unmeasuredNote,
    buffChips: buffParts,
    totalLabel: `= ${signedBonus(saveBonus + auraBonus + buffTotal)}`,
  };
}

// Live per-prompt aura/base read: re-derived whenever the front prompt
// changes (promptId is the staleness key — an aura resolved for a previous
// prompt is discarded via the active-flag guard, never shown on a new one).
// The flat activeBuffs contribution is layered at RENDER time from the
// reactive store read, so a mid-prompt buff stamp re-renders the line
// without waiting for a prompt swap.
//
// `abilityLabelOverride` exists for the concentration lane: its prompt payload
// carries no saveType (the check is always Constitution), while the save lane
// derives the label from current.saveType.
export function usePreRollSaveBreakdown({ current, characters, campaignName, activeMapName, buffParts, abilityLabelOverride }) {
  const [core, setCore] = useState(null);
  const latestRef = useRef(null);
  latestRef.current = { current, characters, activeMapName };
  const promptId = current?.promptId || null;
  const abilityLabel = abilityLabelOverride || (current ? (current.saveType || '').toUpperCase() : '');
  // Replay-adopt freshness keys (bug-replayed-save-prompt-header-shows-zero-
  // modifier): a reload-replayed prompt is adopted at the enter seam BEFORE
  // the roster hydrates — that first read zero-defaults and, with promptId as
  // the only refresh key, the header never re-derived once the real stats
  // landed. These two value keys flip when the roster arrives (or the target's
  // resolved bonus changes); both are scalars, so the unstable `characters`
  // prop identity still never re-loops the effect.
  const charactersCount = (characters || []).length;
  const liveSaveBonus = current
    ? resolveTargetSaveBonus(current, characters, campaignName).saveBonus
    : null;

  useEffect(() => {
    setCore(null);
    if (!promptId) return undefined;
    let active = true;
    (async () => {
      const snapshot = latestRef.current;
      const prompt = snapshot.current;
      if (!prompt || prompt.promptId !== promptId) return;
      const { saveBonus } = resolveTargetSaveBonus(prompt, snapshot.characters, campaignName);
      const aura = await computeAuraBonus({
        targetName: prompt.targetName,
        characters: snapshot.characters,
        campaignName,
        activeMapName: snapshot.activeMapName,
        allCreatures: getCombatSummary(campaignName)?.creatures,
      });
      if (active) {
        setCore({ promptId, saveBonus, aura });
      }
    })().catch((e) => { console.error('[savePromptBreakdown] Pre-roll save breakdown failed:', e); });
    return () => { active = false; };
    // promptId/campaignName are the intended refresh keys, plus the two
    // roster-hydration scalars above; the other inputs are read from
    // latestRef at effect time so unstable prop identities never re-loop.
  }, [promptId, campaignName, charactersCount, liveSaveBonus]);

  // Recomposed on EVERY live buff change (DG 2026-11-06): base + aura come
  // from the prompt-open read, the flat buff folds from the live store.
  return useMemo(() => {
    if (!core || core.promptId !== promptId) return null;
    return { ...buildPreRollBreakdown(abilityLabel, core.saveBonus, core.aura, buffParts), promptId };
  }, [core, promptId, abilityLabel, buffParts]);
}

// MA-1510/DG flat activeBuffs folds (Warding Bond / Burst of Ingenuity) — the
// display-side twins of the roll lane's folds. Same effect keys. warding_bond:
// MAX single-bond scan — the roll readers take the HIGHEST single bond's
// saveBonus (owner ruling 2026-12-18, gated addendum 11, verbatim: "They do
// not sum or take first. The highest AC is used from any single warding
// bond."; SavePromptModal.resolveWardingBondSaveBonus + saveProcessing.
// resolveWardingBondSaveBonus both scan for the max), truthy gate preserved
// (zero stays hidden); burst: bare effect find (consumeBurstOfIngenuityBuff
// folds Number(saveBonus)). So the header breakdown line equals the modifier
// the Roll seam will fold — including WHICH warding_bond row wins when a
// store holds more than one.
const LIVE_BUFF_SAVE_BONUSES = [
  // takeMaxSingleBond: mirror the roll readers' MAX scan exactly — the
  // highest truthy saveBonus among the warding_bond rows wins (never first,
  // never sum); a bond without saveBonus is SKIPPED, never shadows a later
  // bonded stamp (the truthy gate lives inside the scan).
  { effect: 'warding_bond', label: 'Warding Bond', icon: 'fa-ring', takeMaxSingleBond: true },
  { effect: 'burst_of_ingenuity', label: 'Burst of Ingenuity', icon: 'fa-lightbulb' },
];

export function getLiveBuffSaveBonusParts(activeBuffs) {
  const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
  const parts = [];
  for (const def of LIVE_BUFF_SAVE_BONUSES) {
    let saveBonus;
    if (def.takeMaxSingleBond) {
      // MAX single-bond scan — mirrors resolveWardingBondSaveBonus's loop:
      // skip non-matching rows and falsy saveBonus (truthy gate preserved),
      // keep the highest raw value (negative bonds compare honestly).
      let highest = null;
      for (const buff of buffs) {
        if (!buff || buff.effect !== def.effect || !buff.saveBonus) continue;
        if (highest === null || buff.saveBonus > highest) highest = buff.saveBonus;
      }
      saveBonus = highest;
    } else {
      saveBonus = buffs.find(b => b && b.effect === def.effect)?.saveBonus;
    }
    // warding_bond folds the MAX single bond; burst folds Number(saveBonus)
    // (non-numeric → 0). A 0 fold adds nothing — no chip, matching the roll's
    // effective contribution.
    const value = Number(saveBonus) || 0;
    if (!value) continue;
    parts.push({
      key: def.effect,
      value,
      icon: def.icon,
      cls: value < 0 ? 'effect-debuff' : 'effect-buff',
      label: `${signedBonus(value)} (${def.label})`,
      tooltip: `${def.label}: ${signedBonus(value)} to saving throws — folded into the pending roll`,
    });
  }
  return parts;
}