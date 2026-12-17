import { useState, useEffect, useCallback } from 'react';
import { getRuntimeValue, setRuntimeValue, addStorageChangeListener } from '../runtime/useRuntimeState.js';
import { getClassFeatures } from '../../services/character/classFeatures.js';
import utils from '../../services/ui/utils.js';
import { addEntry } from '../../services/ui/logService.js';

export function spendSorceryPoints(characterName, amount, campaignName, fallback = 0) {
  const stored = getRuntimeValue(characterName, 'sorceryPoints');
  const current = Number(stored ?? fallback);
  // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a corrupt
  // sorceryPoints bucket coerces to NaN through the ?? selector (which only catches
  // null/undefined — the fallback default leg is class-derived/literal and provably
  // finite), Math.max(0, NaN − amount) RETURNS NaN → NaN written to the bucket by the
  // commit below. This is the app-wide sorceryPoints write chokepoint (9 callers), so
  // the guard protects every spend lane at once. Two-operand: the absent face
  // legitimately falls back to `fallback`. Refuse loudly naming the defect with ZERO
  // writes; the NaN return fails every caller comparison closed (no false "spend
  // succeeded" decision), no W13=A refusal row. Finite faces (numeric strings
  // included) are untouched — this checks finiteness, not typeof.
  if (stored != null && !Number.isFinite(current)) {
    console.error('[useMetamagic] Refusing sorcery-point spend — stored sorceryPoints bucket is not a finite number:', characterName, stored);
    return NaN;
  }
  const newValue = Math.max(0, current - amount);
  setRuntimeValue(characterName, 'sorceryPoints', newValue, campaignName);
  window.dispatchEvent(new CustomEvent('sorcery-points-updated'));
  return newValue;
}

export function getCurrentSorceryPoints(characterName, fallback = null) {
  const val = getRuntimeValue(characterName, 'sorceryPoints');
  return val != null ? Number(val) : fallback;
}

export function getMaxSorceryPoints(playerStats) {
  const features = getClassFeatures(playerStats);
  return features?.maxSorceryPoints || 0;
}

export function logMetamagicUse(campaignName, characterName, spellName, options, spCost) {
  const remaining = getCurrentSorceryPoints(characterName);
  const entry = {
    type: 'metamagic_use',
    characterName,
    spellName,
    options: Array.isArray(options) ? options : [options],
    sorceryPointsSpent: spCost,
    remainingSorceryPoints: remaining,
    timestamp: Date.now(),
    id: utils.guid(),
  };
  addEntry(campaignName, entry).catch((e) => { console.error("[useMetamagic] Error:", e); });
}

export default function useMetamagic(playerStats, campaignName) {
  const characterName = playerStats?.name || '';
  const maxSP = getMaxSorceryPoints(playerStats);

  const [currentSP, setCurrentSP] = useState(() => {
    const stored = getRuntimeValue(characterName, 'sorceryPoints');
    return stored != null ? Number(stored) : maxSP;
  });

  useEffect(() => {
    const customEventHandler = () => {
      const stored = getRuntimeValue(characterName, 'sorceryPoints');
      setCurrentSP(stored != null ? Number(stored) : maxSP);
    };

    const storeChangeHandler = () => {
      const stored = getRuntimeValue(characterName, 'sorceryPoints');
      setCurrentSP(stored != null ? Number(stored) : maxSP);
    };

    window.addEventListener('sorcery-points-updated', customEventHandler);
    const removeListener = addStorageChangeListener(characterName, storeChangeHandler);

    return () => {
      window.removeEventListener('sorcery-points-updated', customEventHandler);
      removeListener();
    };
  }, [characterName, maxSP]);

  useEffect(() => {
    const stored = getRuntimeValue(characterName, 'sorceryPoints');
    if (stored != null) {
      setCurrentSP(Number(stored));
    } else {
      setCurrentSP(maxSP);
    }
  }, [characterName, maxSP, playerStats]);

  const spend = useCallback((amount) => {
    const remaining = spendSorceryPoints(characterName, amount, campaignName, maxSP);
    setCurrentSP(remaining);
    window.dispatchEvent(new CustomEvent('sorcery-points-updated'));
    return remaining;
  }, [characterName, campaignName, maxSP]);

  const logUse = useCallback((spellName, options, spCost) => {
    logMetamagicUse(campaignName, characterName, spellName, options, spCost);
  }, [campaignName, characterName]);

  return {
    currentSP,
    maxSP,
    spendSorceryPoints: spend,
    logMetamagic: logUse,
  };
}
