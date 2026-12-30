import { useEffect, useCallback } from 'react';
import { getPointBuyCosts, getPointBuyCostsSync } from '../../config/utils.js';
import { computeRaceBuffs } from '../../services/character/raceBuffService.js';
import { loadValidationRules, fetchRaceData } from '../../services/ui/dataLoader.js';

/**
 * Resolve the wizard's SLIM formData.race ({ name, subrace } — the shape
 * WizardStepRace writes) to the FULL race row on disk, then make ONE merged
 * computeRaceBuffs call: the service already folds the resolved subrace's
 * ability_bonuses into the race's (shared abilities summed, new ones appended).
 * A second subrace-only pass re-adds the race bonuses and doubles every
 * subrace draft's ASI — the #77 family (fixed here 2026-12-14; template:
 * quickBuildService.computeRacialIncreases). Feeding the slim row straight to
 * computeRaceBuffs (which reads race.ability_bonuses / race.subraces) computed
 * [] → racialIncrease 0 → the sync effect overwrote service-computed values.
 */
async function computeRacialIncreases(race, ruleset) {
  if (ruleset !== '5e' || !race?.name) return {};
  const fullRace = await fetchRaceData(race.name, ruleset);
  if (!fullRace) {
    console.error(`[useWizardAbilities] Race "${race.name}" not found in ${ruleset} race data — racial increases not computed`);
    return {};
  }
  const increases = {};
  computeRaceBuffs(fullRace, { race: { name: fullRace.name, subrace: race.subrace || null }, rules: ruleset }, '5e')
    .abilityScoreIncreases.forEach(b => {
      increases[b.name] = (increases[b.name] || 0) + b.amount;
    });
  return increases;
}

function useWizardAbilities(formData, currentStep, setErrors, updateAbility) {
  const { rules: ruleset, race, abilities } = formData;

  useEffect(() => {
    if (ruleset !== '5e' || !race?.name) {
      return;
    }
    const syncRacialIncreases = async () => {
      const racialIncreases = await computeRacialIncreases(race, ruleset);
      abilities.forEach((ability, index) => {
        const racialIncrease = racialIncreases[ability.name] || 0;
        if (racialIncrease !== (ability.racialIncrease || 0)) {
          updateAbility(index, 'racialIncrease', racialIncrease);
        }
      });
    };
    syncRacialIncreases();
  }, [race, ruleset, abilities, updateAbility]);

  useEffect(() => {
    const validateAbilities = async () => {
      if (currentStep === 5) {
        const abilityErrors = {};
        const rules = await getPointBuyCosts(ruleset || '5e');
        const rulesData = await loadValidationRules(ruleset || '5e');
        const maxPoints = rulesData?.point_buy?.total_points ?? 27;
        let totalPointsSpent = 0;
        const racialIncreases = await computeRacialIncreases(race, ruleset);

        abilities.forEach((ability, index) => {
          const baseScore = parseInt(ability.baseScore) || 8;
          const featIncrease = parseInt(ability.featIncrease) || 0;
          const bgIncrease = parseInt(ability.backgroundIncrease) || 0;
          const misc = parseInt(ability.miscIncrease) || 0;
          const racialIncrease = racialIncreases[ability.name] || 0;

          const totalScore = baseScore + featIncrease + bgIncrease + misc + racialIncrease;

          const cost = rules[baseScore] || 0;
          totalPointsSpent += cost;

          if (baseScore < 8) {
            abilityErrors[`ability_${index}_baseScore`] = 'Base score must be at least 8';
           }
          if (baseScore > 15) {
            abilityErrors[`ability_${index}_baseScore`] = 'Base score cannot exceed 15 (point buy max)';
           }
          if (totalScore > 20) {
            abilityErrors[`ability_${index}_totalScore`] = `Total score (base + feat + background + racial + misc) cannot exceed 20`;
           }
          if (misc < 0) {
            abilityErrors[`ability_${index}_miscIncrease`] = 'Misc bonus must be 0 or above';
           }
          });

        if (totalPointsSpent > maxPoints) {
          abilityErrors.pointsExceeded = `You have spent ${totalPointsSpent} points. You only have ${maxPoints} points to spend.`;
         }

        // Clear stale ability errors from previous validation
        const abilityErrorKeys = abilities.flatMap((_, index) => [
          `ability_${index}_baseScore`,
          `ability_${index}_miscIncrease`,
          `ability_${index}_totalScore`,
        ]).concat('pointsExceeded');

        setErrors(prev => {
          const cleaned = { ...prev };
          abilityErrorKeys.forEach(key => delete cleaned[key]);
          return { ...cleaned, ...abilityErrors };
        });
       }
    };

    validateAbilities();
   }, [abilities, currentStep, ruleset, race, setErrors]);

  const calculateTotalPointsSpent = useCallback(async (abilities, newIndex, newBaseScore) => {
    const rules = await getPointBuyCosts(formData.rules || '5e');
    return abilities.reduce((sum, ability, i) => {
      if (i === newIndex) {
        return sum + (rules[newBaseScore] || 0);
       }
      const baseScore = parseInt(ability.baseScore) || 8;
      return sum + (rules[baseScore] || 0);
     }, 0);
   }, [formData.rules]);

  const onAbilityBaseScoreChange = useCallback((index, value) => {
    // No fallback: an unparsable or out-of-range value is REFUSED (no commit).
    // The old `|| 8` fabricated 8 for '0' (0 is falsy) and committed it to the
    // character JSON while the sibling '5' was honestly refused — same invalid
    // class, divergent treatment. The range gate now refuses every invalid
    // input; WizardStepAbilities' NaN gate stays as defense-in-depth.
    const parsed = parseInt(value, 10);
    if (Number.isNaN(parsed) || parsed < 8 || parsed > 15) {
      return;
    }
    const rules = getPointBuyCostsSync(formData.rules || '5e');
    const maxPoints = 27;
    const newTotalSpent = abilities.reduce((sum, ability, i) => {
      if (i === index) {
        return sum + (rules[parsed] || 0);
       }
      const baseScore = parseInt(ability.baseScore) || 8;
      return sum + (rules[baseScore] || 0);
     }, 0);
    if (newTotalSpent > maxPoints) {
      return;
    }
    updateAbility(index, 'baseScore', parsed);
  }, [abilities, formData.rules, updateAbility]);

  const onAbilityMiscIncreaseChange = useCallback(async (index, value) => {
    const misc = parseInt(value) || 0;
    const ability = abilities[index];
    const baseScore = parseInt(ability.baseScore) || 8;
    const featIncrease = parseInt(ability.featIncrease) || 0;
    const bgIncrease = parseInt(ability.backgroundIncrease) || 0;

    const racialIncreases = await computeRacialIncreases(race, ruleset);
    const racialIncrease = racialIncreases[ability.name] || 0;

    const totalScore = baseScore + featIncrease + bgIncrease + misc + racialIncrease;
    if (misc < 0 || totalScore > 20) return;
    updateAbility(index, 'miscIncrease', misc);
  }, [abilities, ruleset, race, updateAbility]);

  return {
    calculateTotalPointsSpent,
    onAbilityBaseScoreChange,
    onAbilityMiscIncreaseChange,
  };
}

export default useWizardAbilities;
