import { useState, useEffect, useMemo } from 'react';
import './WizardStepAbilities.css';
import { loadAbilityScores, loadValidationRules, fetchBackgroundData } from '../../services/ui/dataLoader.js';
import { computeAllFeatBuffs } from '../../services/character/featBuffService.js';
import { computeRaceBuffs } from '../../services/character/raceBuffService.js';
import { getAbilityAdvice, getAbilityTier, rankByClassPriority, defaultBackgroundAssignments } from '../../config/abilityAdvice.js';

function parseBackgroundAbilityScores(abilityScoresStr) {
  if (!abilityScoresStr) return [];
  return abilityScoresStr.split(/,\s+| and /i)
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

function withDefault(value, fallback) {
  return value === undefined ? fallback : value;
}

function BackgroundAbilityPanel({ background, choices, getIncrease, onIncreaseChange, warnings }) {
  if (choices.length === 0) return null;
  return (
    <div className="step-description bg-ability-choice">
      <strong>Background Ability Scores ({background}):</strong>
      <div className="bg-ability-rule-text">
        Your background grants ability score increases. Increase one ability by 2 and another by 1, or increase all three by 1. None of these increases can raise a score above 20.
      </div>
      <div className="bg-ability-assignments">
        {choices.map((ability) => (
          <div key={ability} className="bg-ability-assignment">
            <span className="bg-ability-name">{ability}:</span>
            <select
              value={getIncrease(ability)}
              onChange={(e) => onIncreaseChange(ability, e.target.value)}
              className="bg-ability-select"
            >
              <option value={0}>+0</option>
              <option value={1}>+1</option>
              <option value={2}>+2</option>
            </select>
          </div>
        ))}
      </div>
      {warnings.length > 0 && (
        <div className="bg-ability-warnings">
          {warnings.map((warning, index) => (
            <div key={index} className="bg-ability-warning">
              <i className="fa-solid fa-triangle-exclamation"></i> {warning}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FeatChoiceCard({ group, assignment, onAbilityChange, onModeChange }) {
  const mode = (assignment && assignment.mode) || 'single';

  if (group.type === 'fixed') {
    const selected = (assignment && assignment.assignment) || group.abilityNames[0];
    return (
      <div className="feat-asi-card">
        <div className="feat-asi-card-header">
          <span className="feat-asi-card-name">{group.featName}</span>
          <select
            value={selected}
            onChange={(e) => onAbilityChange(group.id, 0, e.target.value)}
            className="bg-ability-select"
          >
            {group.abilityNames.map((abilityName) => (
              <option key={abilityName} value={abilityName}>{abilityName}</option>
            ))}
          </select>
        </div>
      </div>
    );
  }

  const singleSelected = (assignment && assignment.assignments && assignment.assignments.single) || group.options.single.abilityNames[0];
  const dualAssignments = (assignment && assignment.assignments && assignment.assignments.dual) || [];

  const dualAssignmentsRender = () => group.options.dual.assignments.map((_, i) => (
    <div key={i} className="feat-asi-assignment">
      <span className="feat-asi-assignment-label">Ability {i + 1}:</span>
      <select
        value={dualAssignments[i] || group.options.dual.abilityNames[0]}
        onChange={(e) => onAbilityChange(group.id, i, e.target.value)}
        className="bg-ability-select"
      >
        {group.options.dual.abilityNames.map((abilityName) => (
          <option key={abilityName} value={abilityName}>{abilityName}</option>
        ))}
      </select>
    </div>
  ));

  return (
    <div className="feat-asi-card">
      <div className="feat-asi-card-header">
        <span className="feat-asi-card-name">{group.featName}</span>
        <div className="feat-asi-mode-toggle">
          <label className="feat-asi-mode-option">
            <input
              type="radio"
              name={`mode-${group.id}`}
              checked={mode === 'single'}
              onChange={() => onModeChange(group.id, 'single')}
            />
            +{group.options.single.amount} to one ability
          </label>
          <label className="feat-asi-mode-option">
            <input
              type="radio"
              name={`mode-${group.id}`}
              checked={mode === 'dual'}
              onChange={() => onModeChange(group.id, 'dual')}
            />
            +{group.options.dual.amount} to {group.options.dual.count} abilities
          </label>
        </div>
      </div>
      <div className="feat-asi-assignments">
        {mode === 'single' && (
          <div className="feat-asi-assignment">
            <span className="feat-asi-assignment-label">Increase:</span>
            <select
              value={singleSelected}
              onChange={(e) => onAbilityChange(group.id, 0, e.target.value)}
              className="bg-ability-select"
            >
              {group.options.single.abilityNames.map((abilityName) => (
                <option key={abilityName} value={abilityName}>{abilityName}</option>
              ))}
            </select>
          </div>
        )}
        {mode === 'dual' && dualAssignmentsRender()}
      </div>
    </div>
  );
}

function MiscIncreaseWarning({ totalMiscPoints }) {
  if (totalMiscPoints <= 0) return null;
  return (
    <div className="step-description misc-warning">
      <i className="fa-solid fa-triangle-exclamation"></i>
      <span>Misc increases total {totalMiscPoints} point{totalMiscPoints > 1 ? 's' : ''}. These points are not counted against the point buy system and must be approved by your GM.</span>
    </div>
  );
}

// Class-priority advice badge (step 9): advisory chrome only.
function AdviceBadge({ tier }) {
  if (tier === 'maximize') {
    return (
      <div className="advice-badge advice-maximize">
        <i className="fa-solid fa-angles-up"></i> Maximize
      </div>
    );
  }
  if (tier === 'least-useful') {
    return (
      <div className="advice-badge advice-dump">
        <i className="fa-solid fa-angles-down"></i> Least useful
      </div>
    );
  }
  return null;
}

function AbilityScoreCard({
  ability,
  index,
  abilityData,
  backgroundIncrease,
  cost,
  featIncrease,
  racialIncrease,
  isBackgroundAbilityScore,
  totalScore,
  scoreCap,
  adviceTier,
  errors,
  onBaseScoreChange,
  onMiscIncreaseChange,
}) {
  const baseScoreError = errors[`ability_${index}_baseScore`];
  const miscIncreaseError = errors[`ability_${index}_miscIncrease`];
  const totalScoreError = errors[`ability_${index}_totalScore`];
  return (
    <div className={`ability-score-card ${isBackgroundAbilityScore ? 'bg-ability-score' : ''}`}>
      <AdviceBadge tier={adviceTier} />
      {isBackgroundAbilityScore && (
        <div className="bg-ability-badge">
          <i className="fa-solid fa-star"></i> Background: +{backgroundIncrease}
        </div>
      )}
      {racialIncrease > 0 && (
        <div className="racial-increase-badge">
          <i className="fa-solid fa-dragon"></i> Racial: +{racialIncrease}
        </div>
      )}
      {featIncrease > 0 && (
        <div className="feat-increase-badge">
          <i className="fa-solid fa-dumbbell"></i> Feat: +{featIncrease}
        </div>
      )}
      <h4>{ability}</h4>
      <div className="form-group ability-score-form-group">
        <label htmlFor={`base-score-${index}`}>Base Score (8-15)</label>
        <input
          id={`base-score-${index}`}
          type="number"
          min="8"
          max="15"
          value={abilityData.baseScore}
          onChange={(e) => onBaseScoreChange(index, e.target.value)}
          className={baseScoreError ? 'error' : ''}
        />
        <span className="point-cost">Cost: {cost}</span>
        {baseScoreError && <span className="error-message">{baseScoreError}</span>}
      </div>

      <div className="form-group ability-score-form-group">
        <label htmlFor={`misc-increase-${index}`}>Misc Increase</label>
        <input
          id={`misc-increase-${index}`}
          type="number"
          value={abilityData.miscIncrease}
          onChange={(e) => onMiscIncreaseChange(index, parseInt(e.target.value))}
          className={miscIncreaseError ? 'error' : ''}
        />
        {miscIncreaseError && <span className="error-message">{miscIncreaseError}</span>}
      </div>
      <div className={`total-score ${totalScoreError || totalScore > scoreCap ? 'error' : ''}`}>
        Total: <strong>{totalScore}</strong>
        {totalScore > scoreCap && <span className="error-message"> (max {scoreCap})</span>}
        {totalScoreError && !(totalScore > scoreCap) && <span className="error-message"> {totalScoreError}</span>}
      </div>
    </div>
  );
}

function WizardStepAbilities({
  stepNumber,
  formData,
  errors,
  onAbilityBaseScoreChange,
  onAbilityMiscIncreaseChange,
  onBackgroundIncreaseChange,
  backgroundAbilityChoices,
  backgroundAbilityAssignments,
  backgroundValidationWarnings,
  allFeats,
  featAbilityChoices,
  featAbilityAssignments,
  onFeatAbilityChoiceChange,
  onFeatAbilityModeChange,
  racesData,
}) {
  const { race } = formData;
  const raceList = withDefault(racesData, []);
  const choiceGroups = withDefault(featAbilityChoices, []);
  const featAssignments = withDefault(featAbilityAssignments, {});
  const bgAssignments = withDefault(backgroundAbilityAssignments, {});
  const bgValidationWarnings = withDefault(backgroundValidationWarnings, []);

  const fullRace = useMemo(() => {
    if (!race?.name) return null;
    return raceList.find(r => r.name === race.name) || null;
  }, [race?.name, raceList]);
  const [pointBuyCosts, setPointBuyCosts] = useState({});
  const [pointsAllowed, setPointsAllowed] = useState(27);
  const [abilityNames, setAbilityNames] = useState(['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']);
  const [nonChoiceFeatIncreases, setNonChoiceFeatIncreases] = useState({});
  const [localBackgroundAbilityChoices, setLocalBackgroundAbilityChoices] = useState([]);
  const [localBackgroundAbilityAssignments, setLocalBackgroundAbilityAssignments] = useState({});
  const [localBackgroundValidationWarnings, setLocalBackgroundValidationWarnings] = useState([]);

  const useProps = backgroundAbilityChoices !== undefined;

  const effectiveBackgroundAbilityChoices = useProps ? backgroundAbilityChoices : localBackgroundAbilityChoices;
  const effectiveBackgroundAbilityAssignments = useProps ? bgAssignments : localBackgroundAbilityAssignments;
  const effectiveBackgroundValidationWarnings = useProps ? bgValidationWarnings : localBackgroundValidationWarnings;

  const racialAbilityIncreases = useMemo(() => {
    if (formData.rules !== '5e' || !fullRace?.name) {
      return {};
    }
    const subraceName = race?.subrace?.name;
    const subrace = subraceName ? fullRace.subraces?.find(sr => sr.name === subraceName) : null;
    const raceBuffs = computeRaceBuffs(fullRace, { race: { name: fullRace.name, subrace: subrace || { name: subraceName } }, rules: formData.rules }, '5e');
    const increases = {};
    raceBuffs.abilityScoreIncreases.forEach(inc => {
      increases[inc.name] = (increases[inc.name] || 0) + inc.amount;
    });
    return increases;
  }, [fullRace, race?.subrace?.name, formData.rules]);

  // Ability advice (single source: src/config/abilityAdvice.js). Advisory
  // only — badges/summary/notes never auto-fill or block a choice.
  const className = formData.class?.name;
  const advice = useMemo(() => getAbilityAdvice(className), [className]);

  // 5e: how the chosen race's ASI interacts with the class priority.
  const raceAdviceNotes = useMemo(() => {
    if (!advice) return [];
    return Object.entries(racialAbilityIncreases)
      .map(([ability, amount]) => {
        const rank = advice.priority.indexOf(ability);
        if (rank === 0 || rank === 1) return `Your race's +${amount} ${ability} reinforces your priority.`;
        if (rank === advice.priority.length - 1) return `Your race's +${amount} ${ability} lands on your least useful score.`;
        return null;
      })
      .filter(Boolean);
  }, [advice, racialAbilityIncreases]);

  // 2024: races grant no ASI — backgrounds do (3-point pool across three
  // listed abilities: +2/+1 or +1/+1/+1). Recommend the +2 target: the
  // most useful of the three — ranked by the same helper that seeds the
  // default, so note and default can never disagree.
  const backgroundAdviceNote = useMemo(() => {
    if (!advice || formData.rules !== '2024' || effectiveBackgroundAbilityChoices.length === 0) return null;
    const ranked = rankByClassPriority(className, effectiveBackgroundAbilityChoices);
    const [best, second] = ranked;
    return `Background: put the +2 on ${best} (the most useful of your three background abilities) and +1 on ${second}; or add +1 to all three instead.`;
  }, [advice, className, formData.rules, effectiveBackgroundAbilityChoices]);

  useEffect(() => {
    const loadNames = async () => {
      const scores = await loadAbilityScores();
      setAbilityNames(scores.map(a => a.full_name));
    };
    loadNames();
  }, []);

  useEffect(() => {
    const computeNonChoiceFeats = () => {
      if (!allFeats || allFeats.length === 0 || !formData.feats || formData.feats.length === 0) {
        setNonChoiceFeatIncreases({});
        return;
      }

      const buffs = computeAllFeatBuffs(formData, allFeats);
      const nonChoice = buffs.abilityScoreIncreases.filter(inc => inc.name && inc.name !== 'any');

      const increases = {};
      nonChoice.forEach(inc => {
        const name = inc.name;
        increases[name] = (increases[name] || 0) + (inc.amount || 0);
      });
      setNonChoiceFeatIncreases(increases);
    };

    computeNonChoiceFeats();
  }, [formData, allFeats]);

  useEffect(() => {
    const loadBackgroundAbilities = async () => {
      if (useProps || formData.rules !== '2024' || !formData.background) {
        setLocalBackgroundAbilityChoices([]);
        setLocalBackgroundAbilityAssignments({});
        setLocalBackgroundValidationWarnings([]);
        return;
      }
      try {
        const bgData = await fetchBackgroundData(formData.background, '2024');
        if (bgData?.ability_scores) {
          const names = parseBackgroundAbilityScores(bgData.ability_scores);
          setLocalBackgroundAbilityChoices(names);
          const stored = localStorage.getItem(`_background_abilities_${formData.background}`);
          if (stored) {
            try {
              const parsed = JSON.parse(stored);
              setLocalBackgroundAbilityAssignments(parsed);
            } catch (_e) {
              setLocalBackgroundAbilityAssignments(defaultBackgroundAssignments(formData.class?.name, names));
            }
          } else {
            setLocalBackgroundAbilityAssignments(defaultBackgroundAssignments(formData.class?.name, names));
          }
        } else {
          setLocalBackgroundAbilityChoices([]);
          setLocalBackgroundAbilityAssignments({});
        }
      } catch (error) {
        console.error('Error loading background ability scores:', error);
        setLocalBackgroundAbilityChoices([]);
        setLocalBackgroundAbilityAssignments({});
      }
    };
    loadBackgroundAbilities();
  }, [formData]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (useProps || formData.rules !== '2024' || localBackgroundAbilityChoices.length === 0) {
      setLocalBackgroundValidationWarnings([]);
      return;
    }

    const warnings = [];
    const totalAssigned = Object.values(localBackgroundAbilityAssignments).reduce((sum, val) => sum + val, 0);

    if (totalAssigned < 3) {
      warnings.push(`You must assign at least 3 points to your background abilities (+2 and +1, or +1 to all three). Currently assigned: ${totalAssigned}.`);
    }

    if (totalAssigned > 3) {
      warnings.push(`You have assigned ${totalAssigned} points to background abilities. The maximum is 3 (+2 and +1, or +1 to all three).`);
    }

    const maxIncrease = Math.max(...Object.values(localBackgroundAbilityAssignments), 0);
    if (maxIncrease > 2) {
      warnings.push('No single ability can receive more than +2 from your background.');
    }

    setLocalBackgroundValidationWarnings(warnings);
  }, [localBackgroundAbilityAssignments, localBackgroundAbilityChoices, formData.rules]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const loadCosts = async () => {
      try {
        const version = formData.rules || '5e';
        const rules = await loadValidationRules(version);
        setPointBuyCosts(rules.point_buy?.costs || {});
        setPointsAllowed(rules.point_buy?.total_points ?? 27);
      } catch (error) {
        console.error('Error loading validation rules:', error);
      }
    };
    loadCosts();
  }, [formData.rules]);

  const totalPointsSpent = (formData.abilities || []).reduce((sum, ability) => {
    const baseScore = parseInt(ability.baseScore) || 8;
    return sum + (pointBuyCosts[baseScore] || 0);
  }, 0);

  const totalMiscPoints = (formData.abilities || []).reduce((sum, ability) => {
    return sum + (parseInt(ability.miscIncrease) || 0);
  }, 0);

  const pointsRemaining = pointsAllowed - totalPointsSpent;

  const [pointsFeedback, setPointsFeedback] = useState(null);

  const showPointsFeedback = (message) => {
    setPointsFeedback(message);
    setTimeout(() => setPointsFeedback(null), 3000);
  };

  const handleBaseScoreChange = (index, value) => {
    const parsedScore = parseInt(value);
    if (Number.isNaN(parsedScore)) {
      return;
    }
    if (parsedScore >= 8 && parsedScore <= 15) {
      const currentBaseScore = parseInt(formData.abilities?.[index]?.baseScore) || 8;
      const newPointsSpent = totalPointsSpent - (pointBuyCosts[currentBaseScore] || 0) + (pointBuyCosts[parsedScore] || 0);
      if (newPointsSpent > pointsAllowed) {
        const abilityName = abilityNames[index] || 'that ability';
        showPointsFeedback(`Not enough points: only ${Math.max(0, pointsRemaining)} point${pointsRemaining === 1 ? '' : 's'} remaining, but raising ${abilityName} to ${parsedScore} needs ${(pointBuyCosts[parsedScore] || 0) - (pointBuyCosts[currentBaseScore] || 0)} more.`);
        return;
      }
    }
    setPointsFeedback(null);
    onAbilityBaseScoreChange(index, value);
  };

  const isBackgroundAbility = (abilityName) => {
    return effectiveBackgroundAbilityChoices.includes(abilityName);
  };

  const getBackgroundIncrease = (abilityName) => {
    return effectiveBackgroundAbilityAssignments[abilityName] || 0;
  };

  const getFeatIncreaseForAbility = (abilityName) => {
    const nonChoice = nonChoiceFeatIncreases[abilityName] || 0;

    let choiceIncrease = 0;
    choiceGroups.forEach(group => {
      const saved = featAssignments[group.id];
      if (!saved) return;

      if (group.type === 'choice') {
        const mode = saved.mode || 'single';
        const assignments = saved.assignments;
        if (mode === 'single' && assignments.single === abilityName) {
          choiceIncrease += group.options.single.amount;
        } else if (mode === 'dual') {
          assignments.dual.forEach(a => {
            if (a === abilityName) {
              choiceIncrease += group.options.dual.amount;
            }
          });
        }
      } else if (group.type === 'fixed' && saved.assignment === abilityName) {
        choiceIncrease += group.amount;
      }
    });

    return nonChoice + choiceIncrease;
  };

  const handleBackgroundIncreaseChange = (abilityName, newIncrease) => {
    const parsedIncrease = Math.max(0, Math.min(2, parseInt(newIncrease) || 0));
    if (!useProps) {
      setLocalBackgroundAbilityAssignments(prev => {
        const newAssignments = { ...prev, [abilityName]: parsedIncrease };
        const backgroundKey = `_background_abilities_${formData.background}`;
        if (Object.keys(newAssignments).length > 0) {
          localStorage.setItem(backgroundKey, JSON.stringify(newAssignments));
        } else {
          localStorage.removeItem(backgroundKey);
        }
        return newAssignments;
      });
    }
    onBackgroundIncreaseChange?.(abilityName, parsedIncrease);
  };

  const handleFeatAbilityChange = (featName, slotIndex, abilityName) => {
    onFeatAbilityChoiceChange?.(featName, slotIndex, abilityName);
  };

  const handleFeatAbilityModeChange = (featName, mode) => {
    onFeatAbilityModeChange?.(featName, mode);
  };

  const hasFeatsWithChoices = choiceGroups.length > 0;

  const effectiveAbilityScoreCap = useMemo(() => {
    if (!allFeats || allFeats.length === 0 || !formData.feats || formData.feats.length === 0) {
      return 20;
    }

    const ruleset = formData.rules || '5e';
    let highestMaxValue = 20;

    formData.feats.forEach(featName => {
      const feat = typeof featName === 'object' ? featName.name : featName;
      const foundFeat = allFeats.find(f => f.name === feat);
      if (!foundFeat) return;

      if (ruleset === '2024' && foundFeat.ability_score_increase) {
        const maxVal = foundFeat.ability_score_increase.max_value;
        if (maxVal && maxVal > highestMaxValue) {
          highestMaxValue = maxVal;
        }
      } else if (ruleset === '5e' && foundFeat.description) {
        const desc = foundFeat.description.toLowerCase();
        const hasMax30 = desc.includes('maximum of 30') || desc.includes('maximum of 30.');
        if (hasMax30) {
          highestMaxValue = 30;
        }
      }
    });

    return highestMaxValue;
  }, [allFeats, formData.feats, formData.rules]);

  return (
    <div className="wizard-step wizard-step-abilities wizard-step-4">
      <h2>Step {stepNumber}: Ability Scores</h2>
      <div className="step-description">
        Use point buy: Each ability base score minimum is 8 and maximum is 15. You have <span className="points-remaining">{Math.max(0, pointsRemaining)} points</span> remaining to spend.
        (Total points allowed: {pointsAllowed})
      </div>
      {pointsFeedback && (
        <div className="step-description points-feedback">
          <i className="fa-solid fa-triangle-exclamation"></i>
          <span>{pointsFeedback}</span>
        </div>
      )}
      <div className="step-description">
        Total score (base + feat + background + racial + misc) cannot exceed {effectiveAbilityScoreCap} for any ability.
      </div>

      {advice && (
        <div className="step-description ability-advice-summary">
          <strong>Recommended for your {className}:</strong> maximize {advice.priority[0]} and {advice.priority[1]}; {advice.priority[advice.priority.length - 1]} is least useful.
          <div className="ability-advice-order">{advice.priority.join(' → ')}</div>
          <div className="ability-advice-reason">{advice.reason}</div>
        </div>
      )}
      {raceAdviceNotes.map((note) => (
        <div key={note} className="step-description ability-advice-note">
          <i className="fa-solid fa-circle-info"></i> {note}
        </div>
      ))}
      {backgroundAdviceNote && (
        <div className="step-description ability-advice-note">
          <i className="fa-solid fa-circle-info"></i> {backgroundAdviceNote}
        </div>
      )}

      <BackgroundAbilityPanel
        background={formData.background}
        choices={effectiveBackgroundAbilityChoices}
        getIncrease={getBackgroundIncrease}
        onIncreaseChange={handleBackgroundIncreaseChange}
        warnings={effectiveBackgroundValidationWarnings}
      />

      {hasFeatsWithChoices && (
        <div className="step-description bg-ability-choice">
          <strong>Feat Ability Score Increases:</strong>
          <div className="bg-ability-rule-text">
            Your selected feats grant ability score increases. Choose which ability score to increase.
          </div>
          <div className="feat-asi-cards">
            {choiceGroups.map((group) => (
              <FeatChoiceCard
                key={group.id}
                group={group}
                assignment={featAssignments[group.id]}
                onAbilityChange={handleFeatAbilityChange}
                onModeChange={handleFeatAbilityModeChange}
              />
            ))}
          </div>
        </div>
      )}

      <MiscIncreaseWarning totalMiscPoints={totalMiscPoints} />

      <div className="ability-scores-grid">
        {abilityNames.map((ability, index) => {
          const abilityData = formData.abilities?.[index] || { baseScore: '8', featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0 };
          const baseScore = parseInt(abilityData.baseScore) || 8;
          const backgroundIncrease = parseInt(abilityData.backgroundIncrease) || 0;
          const miscIncrease = parseInt(abilityData.miscIncrease) || 0;
          const featIncrease = getFeatIncreaseForAbility(ability);
          const racialIncrease = racialAbilityIncreases[ability] || 0;
          const isBackgroundAbilityScore = isBackgroundAbility(ability);
          const totalScore = baseScore + featIncrease + backgroundIncrease + miscIncrease + racialIncrease;
          const cost = pointBuyCosts[baseScore] || 0;

          return (
            <AbilityScoreCard
              key={ability}
              ability={ability}
              index={index}
              abilityData={abilityData}
              backgroundIncrease={backgroundIncrease}
              cost={cost}
              featIncrease={featIncrease}
              racialIncrease={racialIncrease}
              isBackgroundAbilityScore={isBackgroundAbilityScore}
              totalScore={totalScore}
              scoreCap={effectiveAbilityScoreCap}
              adviceTier={getAbilityTier(className, ability)}
              errors={errors}
              onBaseScoreChange={handleBaseScoreChange}
              onMiscIncreaseChange={onAbilityMiscIncreaseChange}
            />
          );
        })}
      </div>
    </div>
  );
}

export default WizardStepAbilities;
