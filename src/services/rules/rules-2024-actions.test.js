// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: rules-actions.js getActions2024 vs its 5e twin (same file, getActions5e) —
// the 2024-side PARITY of the shared boundary guard (#1435) and the player-first
// dedup law (#1435(b)). Pure merge/dedup/sort: zero dice, zero store, zero fs.
// Stubbed seams: classRules/classRules2024/raceRules feature providers — true
// collaborators with their own lanes (classRules2024.test.js, race-rules/).
//
// NOT re-pinned here (owned elsewhere, verified 2026-12-12):
//   - 5e guard bytes + console.error + short-circuit order: rules.helpers.test.js
//     ("getActions 5e guard table"); 5e null-per-channel: core/rules-error-handling.test.js.
//   - 2024 magic/utilize/craft folding + cross-source dedup/sort (actions and
//     specialActions channels, incl. absent-key optionality): core/rules-actions.test.js
//     ("2024: folds magic/utilize/craft ...").
//   - 2024 string normalization: core/rules-actions.test.js ("2024: normalizes string
//     actions ...") + rules.helpers.test.js ("getActions 2024 string channels").
//   - 5e merge/first-wins with property preservation (actions channel):
//     core/rules-actions.test.js ("5e: merges playerStats ...").
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../character/classRules.js', () => ({
  default: { getFeatures: vi.fn(), featureCategories: {} },
}));

vi.mock('../character/classRules2024.js', () => ({
  default: { getFeatures: vi.fn(), featureCategories: {} },
}));

vi.mock('../character/race-rules/index.js', () => ({
  rules5e: { getTraits: vi.fn() },
  rules2024: { getTraits: vi.fn() },
}));

import rules from './rules.js';
import classRules from '../character/classRules.js';
import classRules2024 from '../character/classRules2024.js';
import { rules5e as raceRules, rules2024 as raceRules2024 } from '../character/race-rules/index.js';

const emptyCats = () => ({
  actions: [],
  bonusActions: [],
  reactions: [],
  specialActions: [],
  characterAdvancement: [],
});

const stats = (overrides = {}) => ({
  name: 'TestCharacter',
  actions: [],
  bonusActions: [],
  reactions: [],
  specialActions: [],
  ...overrides,
});

describe('rules.getActions 2024 parity with the 5e twin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    classRules.getFeatures.mockReturnValue(emptyCats());
    classRules2024.getFeatures.mockReturnValue(emptyCats());
    raceRules.getTraits.mockReturnValue(emptyCats());
    raceRules2024.getTraits.mockReturnValue(emptyCats());
  });

  it.each`
    field
    ${'actions'}
    ${'bonusActions'}
    ${'reactions'}
    ${'specialActions'}
  `('boundary guard #1435: $field throws "Missing array: $field for TestCharacter" on null/undefined/truthy non-arrays in BOTH rulesets — identical bytes', ({ field }) => {
    // The 5e-only console.error bytes and guard short-circuit order are owned by
    // rules.helpers.test.js; this lane pins that 2024 throws the SAME message at
    // the same seam (the old 2024 ternary guard-hole passed garbage downstream).
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const bad of [null, undefined, 'not an array', {}]) {
        for (const ruleset of ['2024', '5e']) {
          const playerStats = stats({ rules: ruleset });
          playerStats[field] = bad;
          expect(() => rules.getActions(playerStats, {})).toThrow(
            `Missing array: ${field} for TestCharacter`,
          );
        }
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  it('2024: class features merge into bonusActions/reactions and characterAdvancement passes through — every channel sorted alphabetically', () => {
    // Complements core/rules-actions.test.js, which owns the 2024 merge proof for
    // the actions/specialActions channels (magic/utilize/craft folding); the
    // bonusActions/reactions/characterAdvancement channels are pinned here.
    classRules2024.getFeatures.mockReturnValue({
      ...emptyCats(),
      bonusActions: [{ name: 'Second Wind' }],
      reactions: [{ name: 'Reaction Strike' }],
      characterAdvancement: [{ name: 'Ability Score Improvement' }],
    });

    const [, bonusActions, reactions, , characterAdvancement] = rules.getActions(
      stats({
        rules: '2024',
        bonusActions: [{ name: 'Cunning Action' }],
        reactions: [{ name: 'Opportunity Attack' }],
      }),
      {},
    );

    expect(bonusActions).toEqual([{ name: 'Cunning Action' }, { name: 'Second Wind' }]);
    expect(reactions).toEqual([{ name: 'Opportunity Attack' }, { name: 'Reaction Strike' }]);
    expect(characterAdvancement).toEqual([{ name: 'Ability Score Improvement' }]);
  });

  it('#1435(b): same-name collision resolves to the PLAYER row with all properties kept — player-fed channels, BOTH rulesets', () => {
    classRules.getFeatures.mockReturnValue({
      ...emptyCats(),
      actions: [{ name: 'Attack', description: '5e feature attack' }],
      bonusActions: [{ name: 'Quickened', description: '5e feature quick' }],
      specialActions: [{ name: 'Rally', description: '5e feature rally' }],
    });
    classRules2024.getFeatures.mockReturnValue({
      ...emptyCats(),
      actions: [{ name: 'Attack', description: '2024 feature attack' }],
      bonusActions: [{ name: 'Quickened', description: '2024 feature quick' }],
      specialActions: [{ name: 'Rally', description: '2024 feature rally' }],
    });

    // Player rows are concatenated FIRST in every player-fed channel of both arms,
    // so uniqBy first-wins keeps the player-owned row. The pre-fix 2024 ordering
    // (features-first) made the FEATURE row win — captured winner was
    // {"name":"Rally","description":"2024 feature rally"}.
    const playerRows = (ruleset) => stats({
      rules: ruleset,
      actions: [{ name: 'Attack', description: 'player attack' }],
      bonusActions: [{ name: 'Quickened', description: 'player quick' }],
      specialActions: [{ name: 'Rally', description: 'player rally' }],
    });

    for (const ruleset of ['2024', '5e']) {
      const [actions, bonusActions, , specialActions] = rules.getActions(playerRows(ruleset), {});
      expect(actions).toEqual([{ name: 'Attack', description: 'player attack' }]);
      expect(bonusActions).toEqual([{ name: 'Quickened', description: 'player quick' }]);
      expect(specialActions).toEqual([{ name: 'Rally', description: 'player rally' }]);
    }
  });
});