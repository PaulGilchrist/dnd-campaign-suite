// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:18:42
// #48/#909 value-vs-chip regression (B3-12 documented shape, owner-ordered
// build — LATENT: zero conditional_save_bonus rows on disk, so these fixtures
// are synthetic; none is fabricated against live data).
//
// The save_bonus token lane carries PER-TOKEN ability scope: a token's
// `abilities` field (producer-stamped in conditions/conditionEffectsInternal.js)
// is the scope; field-absent = unscoped = all saves by definition (the Warding
// Bond append shape). FACES PINNED (the adjudicated end state — the chip lane
// is deliberately UNCHANGED):
//   1. value lane per-token skip — a token whose abilities list excludes the
//      save's ability is skipped; an unscoped token (Warding Bond) folds into
//      ALL saves, closing the B3-12 zeroing defect (the flat
//      saveBonusAbilities union gate zeroed the WHOLE expression, so the
//      bond's +1 vanished from every non-listed cell while its chip still
//      rendered). Each cell folds ONLY the tokens scoped to it — no
//      flat-union sibling leak, for single- or multi-ability scopes.
//   2. chip lane stays ability-blind (ruling: unchanged) — a scoped token's
//      chip still renders on cells whose VALUE skips it; the unscoped bond's
//      chip agrees with its value on every cell (the alignment the item name
//      "value-chip-align" targets).
//   3. roll face — the sheet's own save roll (getSaveBonus → rollSavingThrow)
//      folds the bond on non-listed abilities too (the prompt lane
//      resolveWardingBondSaveBonus already folds unconditionally).
//
// Sibling lanes (do NOT re-add here): CharAbilities.saveBonus (tagged-token
// grammar, wisdom_modifier, #477/#614 chip gates, AUTO FAIL interaction),
// .conditionEffects (exhaustion, (Adv) suffixes), .missingCoverage (null
// saveBonusExpression), .roll-chip-labels (AUTO FAIL text, no-roll guard),
// .clickHandlers (save roll context matrix, base roll value).
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharAbilities from './CharAbilities';

// Stable roll mock (saveBonus sibling pattern) — direct assertions instead of
// per-render vi.mocked(...).mock.results[0] lookups.
const { rollSavingThrow } = vi.hoisted(() => ({ rollSavingThrow: vi.fn() }));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow,
    rollSkillCheck: vi.fn(),
  })),
}));

vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => ({ setPopupHtml: vi.fn() })),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadEquipment: vi.fn(() => Promise.resolve([])),
}));

const mockStore = new Map();
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => mockStore),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((key, prop) => mockStore.get(`${key}:${prop}`) ?? null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn((key, prop) => mockStore.get(`${key}:${prop}`) ?? null),
}));

const mockAllAbilityScores = [
  { full_name: 'Strength', description: 'STR desc' },
  { full_name: 'Dexterity', description: 'DEX desc' },
  { full_name: 'Constitution', description: 'CON desc' },
  { full_name: 'Intelligence', description: 'INT desc' },
  { full_name: 'Wisdom', description: 'WIS desc' },
  { full_name: 'Charisma', description: 'CHA desc' },
];

// Base saves (same fixture family as CharAbilities.saveBonus.test.jsx):
// STR +6, DEX +4, CON +3, INT +0, WIS +4, CHA +2.
const playerStats = {
  name: 'Test Fighter',
  level: 5,
  abilities: [
    { name: 'Strength', bonus: 4, save: 6, totalScore: 14, skills: [] },
    { name: 'Dexterity', bonus: 2, save: 4, totalScore: 12, skills: [] },
    { name: 'Constitution', bonus: 1, save: 3, totalScore: 11, skills: [] },
    { name: 'Intelligence', bonus: 0, save: 0, totalScore: 10, skills: [] },
    { name: 'Wisdom', bonus: 2, save: 4, totalScore: 14, skills: [] },
    { name: 'Charisma', bonus: 0, save: 2, totalScore: 10, skills: [] },
  ],
  skillProficiencies: ['Athletics', 'Arcana'],
  automation: { primalKnowledge: [], passives: [] },
  expertise: [],
};

const defaultProps = {
  allAbilityScores: mockAllAbilityScores,
  playerStats,
  campaignName: 'test-campaign',
  exhaustionPenalty: 0,
  conditionEffects: {},
  isRaging: false,
};

function getSaveCells(container) {
  return Array.from(container.querySelectorAll('.abilities > div:nth-child(4)'));
}

function getSaveTexts(container) {
  return getSaveCells(container).map((cell) => cell.textContent);
}

describe('CharAbilities save bonus per-token scope (#48/#909 value-vs-chip)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('skips a scoped token in the VALUE lane while the CHIP lane stays ability-blind; the unscoped bond folds into ALL saves', () => {
    // The B3-12 reproduction shape: a CON-scoped token + the unscoped bond.
    // Under the retired flat union gate (union=['CON']) the WHOLE expression
    // zeroed on the other five cells — the bond's +1 vanished while both
    // chips still rendered. Per-token skip: the scoped token folds ONLY into
    // CON; the bond (no abilities field) folds into every save. The chip lane
    // is ability-blind by ruling: both chips render on EVERY cell — the STR
    // cell's value (+7, bond only) carries the scoped token's chip too, while
    // the CON cell agrees value-vs-chip.
    const ce = {
      saveBonusExpression: [
        { source: 'Iron Constitution', expression: '2', abilities: ['CON'] },
        { source: 'Warding Bond', expression: '1' },
      ],
    };
    const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
    // STR 6+1, DEX 4+1, CON 3+2+1, INT 0+1, WIS 4+1, CHA 2+1.
    expect(getSaveTexts(container)).toEqual(['+7', '+5', '+6', '+1', '+5', '+3']);
    const chips = '+2 [Iron Constitution], +1 [Warding Bond]';
    expect(getSaveCells(container)[0].title).toBe(chips);
    expect(getSaveCells(container)[2].title).toBe(chips);
  });

  it('folds each token only into its own scope — no flat-union sibling leak, single- or multi-ability', () => {
    // The old flat union ['WIS','CON','STR','DEX'] let EVERY cell sum EVERY
    // token; per-token scope folds each token into its own list only. One
    // array pins all three scope shapes at once: a WIS-only token, a CON-only
    // token, and the multi-ability STR+DEX token (a first-element-only scope
    // check fails the DEX cell).
    const ce = {
      saveBonusExpression: [
        { source: 'WIS Token', expression: '2', abilities: ['WIS'] },
        { source: 'CON Token', expression: '3', abilities: ['CON'] },
        { source: 'Battle Trance', expression: '2', abilities: ['STR', 'DEX'] },
      ],
    };
    const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
    // STR 6+2, DEX 4+2, CON 3+3, INT 0, WIS 4+2, CHA 2.
    expect(getSaveTexts(container)).toEqual(['+8', '+6', '+6', '+0', '+6', '+2']);
  });

  it('folds the unscoped bond into the sheet save ROLL on a non-listed ability (follow-on (a) sheet face)', () => {
    // getSaveBonus feeds rollSavingThrow — the sheet's own STR save roll now
    // includes the bond's +1 even though the only scoped token is CON-only
    // (the retired union gate dropped it from the roll too). The context
    // shape belongs to .clickHandlers; only the folded value is pinned here.
    const ce = {
      saveBonusExpression: [
        { source: 'Iron Constitution', expression: '2', abilities: ['CON'] },
        { source: 'Warding Bond', expression: '1' },
      ],
    };
    const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
    fireEvent.click(getSaveCells(container)[0]);
    expect(rollSavingThrow).toHaveBeenCalledWith('Strength', 7, expect.any(Object));
  });
});