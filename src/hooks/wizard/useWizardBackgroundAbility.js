import { useState, useEffect, useCallback, useMemo } from 'react';
import { fetchBackgroundData } from '../../services/ui/dataLoader.js';
import { defaultBackgroundAssignments } from '../../config/abilityAdvice.js';

function parseBackgroundAbilityScores(abilityScoresStr) {
  if (!abilityScoresStr) return [];
  return abilityScoresStr.split(/[,;]|\s+and\s+/i)
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

function getPreSelectedBgAbilities(formData) {
  if (!formData.background || formData.rules !== '2024') return null;

  const abilityKey = `_background_abilities_${formData.background}`;
  const stored = localStorage.getItem(abilityKey);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch (_e) {
      return null;
    }
  }
  return null;
}

function setPreSelectedBgAbilities(formData, abilitiesMap) {
  if (!formData.background || formData.rules !== '2024') return;

  const abilityKey = `_background_abilities_${formData.background}`;
  if (abilitiesMap && Object.keys(abilitiesMap).length > 0) {
    localStorage.setItem(abilityKey, JSON.stringify(abilitiesMap));
  } else {
    localStorage.removeItem(abilityKey);
  }
}

function useWizardBackgroundAbility(formData, setFormData) {
  const [backgroundAbilityNames, setBackgroundAbilityNames] = useState([]);
  const [backgroundAbilityAssignments, setBackgroundAbilityAssignments] = useState({});

  useEffect(() => {
    const loadBgAbilities = async () => {
      if (formData.rules !== '2024' || !formData.background) {
        setBackgroundAbilityNames([]);
        setBackgroundAbilityAssignments({});
        return;
      }
      try {
        const bgData = await fetchBackgroundData(formData.background, '2024');
        if (bgData?.ability_scores) {
          const names = parseBackgroundAbilityScores(bgData.ability_scores);
          setBackgroundAbilityNames(names);
          const stored = getPreSelectedBgAbilities(formData);
          if (stored) {
            setBackgroundAbilityAssignments(stored);
          } else {
            setBackgroundAbilityAssignments(defaultBackgroundAssignments(formData.class?.name, names));
          }
        } else {
          setBackgroundAbilityNames([]);
          setBackgroundAbilityAssignments({});
        }
      } catch (error) {
        console.error('Error loading background ability scores:', error);
        setBackgroundAbilityNames([]);
        setBackgroundAbilityAssignments({});
      }
    };
    loadBgAbilities();
  }, [formData]);

  useEffect(() => {
    if (!formData.background || formData.rules !== '2024' || Object.keys(backgroundAbilityAssignments).length === 0) {
      return;
    }
    let needsUpdate = false;
    const abilities = (formData.abilities || []).map(ability => {
      const newIncrease = backgroundAbilityAssignments[ability.name];
      if (newIncrease !== undefined && ability.backgroundIncrease !== newIncrease) {
        needsUpdate = true;
        return { ...ability, backgroundIncrease: newIncrease };
      }
      return ability;
    });
    if (needsUpdate) {
      setFormData(p => ({ ...p, abilities }));
    }
  }, [backgroundAbilityAssignments, formData.background, formData.rules, setFormData]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateBackgroundIncrease = useCallback((abilityName, newIncrease) => {
    const validIncrease = Math.max(0, Math.min(2, parseInt(newIncrease) || 0));
    setBackgroundAbilityAssignments(prev => {
      const newAssignments = { ...prev, [abilityName]: validIncrease };
      setPreSelectedBgAbilities({ rules: formData.rules, background: formData.background }, newAssignments);
      return newAssignments;
    });
    setFormData(p => {
      const abilities = (p.abilities || []).map(ability => {
        if (ability.name === abilityName) {
          return { ...ability, backgroundIncrease: validIncrease };
        }
        return ability;
      });
      return { ...p, abilities };
    });
  }, [setFormData, formData]);

  const totalAssigned = Object.values(backgroundAbilityAssignments).reduce((sum, val) => sum + val, 0);
  const isValid = totalAssigned === 3;
  const maxSingleBonus = Math.max(...Object.values(backgroundAbilityAssignments), 0);
  const hasMaxSingleBonus = maxSingleBonus > 2;

  // In-step warnings for the 2024 background pool — the ONE source the live
  // host renders (WizardStepAbilities' local copy was dead behind the props
  // lane and was deleted with it). The copy is the book-fixed 3-point-pool
  // law and is pinned byte-exact by this hook's tests + the panel test.
  const backgroundValidationWarnings = useMemo(() => {
    if (formData.rules !== '2024' || backgroundAbilityNames.length === 0) return [];
    const warnings = [];
    if (totalAssigned < 3) {
      warnings.push(`You must assign at least 3 points to your background abilities (+2 and +1, or +1 to all three). Currently assigned: ${totalAssigned}.`);
    }
    if (totalAssigned > 3) {
      warnings.push(`You have assigned ${totalAssigned} points to background abilities. The maximum is 3 (+2 and +1, or +1 to all three).`);
    }
    if (maxSingleBonus > 2) {
      warnings.push('No single ability can receive more than +2 from your background.');
    }
    return warnings;
  }, [formData.rules, backgroundAbilityNames, totalAssigned, maxSingleBonus]);

  // Save-gate predicate (the FT-002 caps-belt twin): the panel is live
  // (2024 + a loaded background pool) and the pool breaks the 3-point law —
  // an over/under-alloc total, or a single bonus past the +2 ceiling (only
  // reachable through a stored `_background_abilities_*` draft, which the
  // selects' 0-2 options cannot produce).
  const backgroundPoolBroken = formData.rules === '2024'
    && backgroundAbilityNames.length > 0
    && (!isValid || hasMaxSingleBonus);

  return {
    backgroundAbilityNames,
    backgroundAbilityAssignments,
    updateBackgroundIncrease,
    totalAssigned,
    isValid,
    hasMaxSingleBonus,
    backgroundValidationWarnings,
    backgroundPoolBroken,
  };
}

export default useWizardBackgroundAbility;
