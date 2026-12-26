// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Regression ledger for the miss→hit conversion lanes (CharSheet.handlers.js
// handleStrokeOfLuck + persistConvertedAttackHit.js): a miss converted to a hit
// deals damage AS A HIT (Done dispatches dice-roll-done {hit:true}), so the
// persisted roll records — campaign.lastAttack and the <attacker>.lastAttackRoll
// twin — must flip hit:true too, or every lastAttack.hit rider (Stunning
// Strike's gate first among them) wrongly denies the legitimate hit.
//
// Lane ownership (2026-12-24 assertion-surface pass): the spend-flag isolation
// (each conversion stamps its own flag, never the sibling's — including
// strokeOfLuckUsed) lives in CharSheet.featureRiders.test.jsx; the Boon latch
// BYTES in services/rules/features/boonOfCombatProwess.test.js; the Precision
// Attack standalone conversion (same persistConvertedAttackHit helper) in
// useAttackDamageResolution.missManeuver.test.js. This file owns: the record
// rewrite contract, the 2024/5e + Boon crit-side matrix, the guard refusals,
// the harmonized conversion copy, and the B6-7 mode-selected log face.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY,
} from '../../services/rules/features/boonOfCombatProwess.js';
import { handleStrokeOfLuck } from './CharSheet.handlers';

import {
  createMockStore,
  createMockPlayerStats,
} from './CharSheet.test-utils';

// ---------------------------------------------------------------------------
// Mocks — services (mirror CharSheet.featureRiders.test.jsx conventions; the
// handler module statically imports the damage/heal/maneuver graph, so the
// heavy siblings are fenced off even though this lane never calls them)
// ---------------------------------------------------------------------------

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn().mockResolvedValue({ creatures: [] }),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue({ creatures: [] }),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn().mockReturnValue({ damageApplied: true }),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
  executeEmpoweredReroll: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getManeuversForRules: vi.fn().mockResolvedValue([]),
  getSuperiorityDice: vi.fn().mockReturnValue(0),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    getProperty: vi.fn().mockResolvedValue(null),
    setProperty: vi.fn().mockResolvedValue(undefined),
  },
}));

const mockStore = createMockStore();

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((key, prop, _camp) => mockStore.get(`${key}:${prop}`) ?? null),
  setRuntimeValue: vi.fn((_key, _prop, _val, _camp) => mockStore.set(`${_key}:${_prop}`, _val)),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const campaignName = 'test-campaign';
const playerName = 'Disciplined_Monk';

const createPlayerStats = (overrides = {}) => createMockPlayerStats({ name: playerName, ...overrides });

// The roll-time shape attackPostProcessing.storeCampaignLastAttack stamps on a miss.
const missLastAttack = (overrides = {}) => ({
  attackerName: playerName,
  targetName: 'EvasiveFighter',
  d20: 6,
  d20Rolls: [6, 9],
  bonus: 11,
  total: 17,
  targetAc: 18,
  effectiveAc: 18,
  hit: false,
  isCrit: false,
  weaponType: 'melee',
  isAutoMiss: false,
  attackName: 'Quarterstaff',
  rollType: 'attack',
  damageFormula: '1d6+5',
  ...overrides,
});

const missLastAttackRoll = (overrides = {}) => ({
  attackName: 'Quarterstaff',
  attackerName: playerName,
  d20: 6,
  bonus: 11,
  targetName: 'EvasiveFighter',
  targetAc: 18,
  hit: false,
  isCrit: false,
  effectiveAc: 18,
  ...overrides,
});

const missAttackPopup = (overrides = {}) => ({
  name: 'Quarterstaff',
  rolls: [6, 9],
  bonus: 11,
  hit: false,
  targetName: 'EvasiveFighter',
  ...overrides,
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('miss→hit conversion persists the hit flag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it('FT-007: Boon conversion flips BOTH persisted records to hit:true with the marker, preserves the honest roll fields, and stamps the round latch', async () => {
    mockStore.set('campaign:lastAttack', missLastAttack());
    mockStore.set('Disciplined_Monk:lastAttackRoll', missLastAttackRoll());

    await handleStrokeOfLuck(createPlayerStats(), campaignName, missAttackPopup(), 'boonOfCombatProwess');

    for (const key of ['campaign:lastAttack', 'Disciplined_Monk:lastAttackRoll']) {
      const record = mockStore.get(key);
      expect(record.hit).toBe(true);
      expect(record.missConverted).toBe(true);
      expect(record.convertedBy).toBe('Boon of Combat Prowess');
    }
    // Honest-logging fields stay byte-unchanged (the d20 really was a 6 vs AC 18).
    const la = mockStore.get('campaign:lastAttack');
    expect(la.d20).toBe(6);
    expect(la.d20Rolls).toEqual([6, 9]);
    expect(la.total).toBe(17);
    expect(la.targetAc).toBe(18);
    expect(la.effectiveAc).toBe(18);
    expect(la.weaponType).toBe('melee');
    expect(la.damageFormula).toBe('1d6+5');
    // W11(a) single-shape pin: the canonical { round, activeCreature } record
    // the handler→markBoonOfCombatProwessUsed wiring stamps (the latch bytes
    // themselves are owned by boonOfCombatProwess.test.js).
    expect(mockStore.get(`${playerName}:${BOON_OF_COMBAT_PROWESS_USED_ROUND_KEY}`)).toEqual({ round: 1, activeCreature: playerName });
  });

  it('Stroke of Luck on a missed ATTACK roll (hit:false popup) rewrites both persisted records', async () => {
    mockStore.set('campaign:lastAttack', missLastAttack());
    mockStore.set('Disciplined_Monk:lastAttackRoll', missLastAttackRoll());

    await handleStrokeOfLuck(createPlayerStats(), campaignName, missAttackPopup(), 'strokeOfLuck');

    expect(mockStore.get('campaign:lastAttack').hit).toBe(true);
    expect(mockStore.get('campaign:lastAttack').convertedBy).toBe('Stroke of Luck');
    expect(mockStore.get('Disciplined_Monk:lastAttackRoll').hit).toBe(true);
  });

  // bug-stroke-of-luck-natural-20-no-crit-damage: the 2024 wording turns the
  // d20 FACE into a 20 → attack rolls crit. Only the 2024 Stroke attack face
  // stamps the crit side; the 5e twin ("turn the miss into a hit", non-crit by
  // its own canonical wording) and the Boon ("hit instead", never a 20) must
  // NOT — on either ruleset.
  it.each([
    {
      label: '2024 Stroke stamps the crit side on BOTH records',
      rules: '2024',
      featureKey: 'strokeOfLuck',
      convertedBy: 'Stroke of Luck',
      critSide: { convertedNat20: true, isCrit: true, isNatural20: true },
    },
    {
      label: '5e Stroke stays non-crit (no crit-side keys)',
      rules: '5e',
      featureKey: 'strokeOfLuck',
      convertedBy: 'Stroke of Luck',
      critSide: { isCrit: false, isNatural20: undefined, convertedNat20: undefined },
    },
    {
      label: '2024 Boon stays non-crit (hit instead, never a 20)',
      rules: '2024',
      featureKey: 'boonOfCombatProwess',
      convertedBy: 'Boon of Combat Prowess',
      critSide: { isCrit: false, isNatural20: undefined, convertedNat20: undefined },
    },
  ])('crit-side matrix — $label', async ({ rules, featureKey, convertedBy, critSide }) => {
    mockStore.set('campaign:lastAttack', missLastAttack());
    mockStore.set('Disciplined_Monk:lastAttackRoll', missLastAttackRoll());

    await handleStrokeOfLuck(createPlayerStats({ rules }), campaignName, missAttackPopup(), featureKey);

    for (const key of ['campaign:lastAttack', 'Disciplined_Monk:lastAttackRoll']) {
      const record = mockStore.get(key);
      expect(record.hit).toBe(true);
      expect(record.missConverted).toBe(true);
      expect(record.convertedBy).toBe(convertedBy);
      for (const [field, value] of Object.entries(critSide)) {
        expect(record[field]).toBe(value);
      }
    }
    // Honest-logging fields stay byte-unchanged (the die really was a 6).
    expect(mockStore.get('campaign:lastAttack').d20).toBe(6);
    expect(mockStore.get('campaign:lastAttack').bonus).toBe(11);
    expect(mockStore.get('campaign:lastAttack').total).toBe(17);
  });

  it('Stroke of Luck on a check/save D20 test (no hit:false popup) writes nothing to the last-attack records', async () => {
    mockStore.set('campaign:lastAttack', missLastAttack());
    mockStore.set('Disciplined_Monk:lastAttackRoll', missLastAttackRoll());

    await handleStrokeOfLuck(createPlayerStats(), campaignName, { name: 'Persuasion', rolls: [4], bonus: 5 }, 'strokeOfLuck');

    // Stale records from an earlier attack must not be laundered by a check conversion.
    expect(mockStore.get('campaign:lastAttack').hit).toBe(false);
    expect(mockStore.get('campaign:lastAttack').missConverted).toBeUndefined();
    expect(mockStore.get('Disciplined_Monk:lastAttackRoll').hit).toBe(false);
  });

  it.each([
    {
      label: 'a lastAttack belonging to a different attacker and an already-hit twin',
      campaign: missLastAttack({ attackerName: 'EvasiveFighter' }),
      roll: missLastAttackRoll({ hit: true }),
    },
    {
      label: 'an already-hit lastAttack belonging to the attacker (only hit===false records flip)',
      campaign: missLastAttack({ hit: true }),
      roll: null,
    },
  ])('refuses to rewrite $label', async ({ campaign, roll }) => {
    mockStore.set('campaign:lastAttack', campaign);
    if (roll) mockStore.set('Disciplined_Monk:lastAttackRoll', roll);

    await handleStrokeOfLuck(createPlayerStats(), campaignName, missAttackPopup(), 'boonOfCombatProwess');

    const la = mockStore.get('campaign:lastAttack');
    expect(la.hit).toBe(campaign.hit);
    expect(la.missConverted).toBeUndefined();
    expect(la.convertedBy).toBeUndefined();
    if (roll) {
      // The already-hit twin must be left byte-untouched (no marker added).
      expect(mockStore.get('Disciplined_Monk:lastAttackRoll').missConverted).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------------------
// QA 2026-11-06: harmonized miss→hit conversion copy — both conversion
// handlers end their ability_use description with ONE identical sentence
// (roll-detail prefixes may differ); the check/save face omits it.
// ---------------------------------------------------------------------------

describe('harmonized miss→hit conversion copy', () => {
  const SHARED_SENTENCE = 'Miss converted to Hit.';

  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it.each([
    {
      label: 'the Boon attack face ends with the shared conversion sentence',
      featureKey: 'boonOfCombatProwess',
      popup: missAttackPopup(),
      abilityName: 'Boon of Combat Prowess',
      expectArithmetic: 'd20 6 + 11 = 17',
      endsWith: SHARED_SENTENCE,
    },
    {
      label: 'the Stroke attack face ends with the identical shared sentence (its own roll-detail prefix intact)',
      featureKey: 'strokeOfLuck',
      popup: missAttackPopup(),
      abilityName: 'Stroke of Luck',
      expectArithmetic: 'd20 6 → 20 (total 17 → 31)',
      endsWith: SHARED_SENTENCE,
    },
    {
      label: 'the Stroke check face carries no conversion sentence',
      featureKey: 'strokeOfLuck',
      popup: { name: 'Persuasion', rolls: [4], bonus: 5 },
      abilityName: 'Stroke of Luck',
      expectArithmetic: '(total 9 → 25)',
      endsWith: '(total 9 → 25).',
    },
  ])('$label', async ({ featureKey, popup, abilityName, expectArithmetic, endsWith }) => {
    const { addEntry } = await import('../../services/ui/logService.js');

    await handleStrokeOfLuck(createPlayerStats(), campaignName, popup, featureKey);

    const entry = addEntry.mock.calls.at(-1)[1];
    expect(entry.abilityName).toBe(abilityName);
    expect(entry.description).toContain(expectArithmetic);
    // The endsWith pin is the harmonization contract: the check face's
    // exact tail excludes any appended conversion sentence.
    expect(entry.description.endsWith(endsWith)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// B6-7 (#827 template) — the mode-selected log face for the conversion lanes:
// the log's d20 is the MODE-SELECTED die (advantage → higher, disadvantage →
// lower), never rolls[0] (the producer stamps BOTH raw dice and rolls[0] can
// be the discarded one); a dice-less popup keeps the authoritative conversion
// but omits the arithmetic — never a fabricated "(0 + 11)" / "d20 0 → 20".
// ---------------------------------------------------------------------------

describe('B6-7 — mode-selected log face (Boon + Stroke)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it.each([
    {
      label: "advantage logs the HIGHER die when rolls[0] is the discarded lower die (Boon)",
      featureKey: 'boonOfCombatProwess',
      popup: missAttackPopup({ rolls: [3, 15], forcedMode: 'advantage' }),
      expectArithmetic: 'd20 15 + 11 = 26',
      rejectArithmetic: 'd20 3 + 11',
    },
    {
      label: "disadvantage logs the LOWER die when rolls[0] is the discarded higher die (Boon)",
      featureKey: 'boonOfCombatProwess',
      popup: missAttackPopup({ rolls: [15, 3], forcedMode: 'disadvantage' }),
      expectArithmetic: 'd20 3 + 11 = 14',
      rejectArithmetic: 'd20 15 + 11',
    },
    {
      label: "advantage logs the HIGHER die when rolls[0] is the discarded lower die (Stroke)",
      featureKey: 'strokeOfLuck',
      popup: missAttackPopup({ rolls: [3, 15], forcedMode: 'advantage' }),
      expectArithmetic: 'd20 15 → 20 (total 26 → 31)',
      rejectArithmetic: 'd20 3 → 20',
    },
    {
      label: "disadvantage logs the LOWER die when rolls[0] is the discarded higher die (Stroke)",
      featureKey: 'strokeOfLuck',
      popup: missAttackPopup({ rolls: [15, 3], forcedMode: 'disadvantage' }),
      expectArithmetic: 'd20 3 → 20 (total 14 → 31)',
      rejectArithmetic: 'd20 15 → 20',
    },
    {
      // The Lucky-reroll shape stamps a SINGLE die that IS the selected face in
      // any mode — a rerolled die under a disadvantage popup must log that die,
      // never a two-die min/max that would fabricate 0 for the absent second die.
      label: "a lucky-rerolled single die under a disadvantage popup logs the rerolled die (never a fabricated 0)",
      featureKey: 'boonOfCombatProwess',
      popup: missAttackPopup({ rolls: [14], forcedMode: 'disadvantage', luckyRerolled: true }),
      expectArithmetic: 'd20 14 + 11 = 25',
      rejectArithmetic: 'd20 0',
    },
  ])('$label', async ({ featureKey, popup, expectArithmetic, rejectArithmetic }) => {
    const { addEntry } = await import('../../services/ui/logService.js');

    await handleStrokeOfLuck(createPlayerStats(), campaignName, popup, featureKey);

    const entry = addEntry.mock.calls.at(-1)[1];
    expect(entry.description).toContain(expectArithmetic);
    expect(entry.description).not.toContain(rejectArithmetic);
  });

  it('a dice-less Boon popup keeps the authoritative conversion but omits the arithmetic — never a fabricated "(0 + 11)"', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mockStore.set('campaign:lastAttack', missLastAttack());

      await handleStrokeOfLuck(createPlayerStats(), campaignName, missAttackPopup({ rolls: [] }), 'boonOfCombatProwess');

      // The conversion itself still happened — the record rewrite + latch ride.
      expect(mockStore.get('campaign:lastAttack').hit).toBe(true);
      expect(mockStore.get('campaign:lastAttack').convertedBy).toBe('Boon of Combat Prowess');
      const entry = addEntry.mock.calls.at(-1)[1];
      expect(entry.description).toContain('Miss converted to Hit');
      expect(entry.description).not.toContain('d20');
      expect(entry.description).not.toContain('(0');
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
    } finally {
      consoleError.mockRestore();
    }
  });

  it('a dice-less Stroke popup omits the arithmetic clause (no fabricated "d20 0 → 20")', async () => {
    const { addEntry } = await import('../../services/ui/logService.js');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await handleStrokeOfLuck(createPlayerStats(), campaignName, { name: 'Persuasion', rolls: [], bonus: 5 }, 'strokeOfLuck');

      const entry = addEntry.mock.calls.at(-1)[1];
      expect(entry.description).toBe('Disciplined_Monk used Stroke of Luck on Persuasion.');
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no numeric d20/bonus'));
    } finally {
      consoleError.mockRestore();
    }
  });
});
