// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Unit lane for handle()'s activation state machine: already-active guard,
// rest-use tracking + level-5 spell-slot consumption, aura-target reset,
// activeBuffs composition (exact flight-buff shape incl. the 5e-default
// '1_hour' window, existing-buff retention, null coercion, and dedupe on BOTH
// activation paths), addEntry-rejection resilience, the empty-combat-context
// guard, and the per-ruleset 2024 window (first-use + reactivation). Explicit
// rules:'5e' is untested on purpose: the rulesFactory.js:27 binary idiom makes
// it the same branch as rules-less stats. Frightful aura population via
// handle() lives in avengingAngelHandler.frightfulAura.test.js; pure readers
// isAuraTarget()/isActive() and damage cleanup have sibling suites.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  default: {
    guid: vi.fn(),
  },
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn().mockReturnValue([]),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn().mockReturnValue({
    promptId: 'test-prompt-id',
    promise: Promise.resolve({ success: false, roll: 12, total: 15 }),
  }),
  buildSaveDc: vi.fn().mockReturnValue(14),
}));

import { handle } from './avengingAngelHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestPaladin',
    level: 7,
    proficiency: 3,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Avenging Angel',
    automation: { type: 'avenging_angel', flySpeed: 60, hover: false, ...automation },
  };
}

// The exact flight-buff entry written for a rules-less (5e-default) caster —
// pins the '1_hour' window byte-for-byte wherever it is asserted.
const flightBuff5e = {
  name: 'Avenging Angel',
  effect: 'avenging_angel_flight',
  duration: '1_hour',
  flySpeed: 60,
  hover: false,
};

// A pre-existing angel buff (dedupe scenarios): the handler must write the
// list back UNCHANGED rather than appending a second flight entry.
const existingAngelBuff = { name: 'Avenging Angel', effect: 'avenging_angel_flight' };

// Runtime state for a not-yet-active angel; restUsed/slots select the
// activation path, activeBuffs seeds the buff list. Every other key reads null.
function mockActivationState({ restUsed = false, slots = null, activeBuffs = [] } = {}) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'avengingAngelActive') return false;
    if (key === 'avengingAngelRestUsed') return restUsed;
    if (key === 'spell_slots_level_5') return slots;
    if (key === 'activeBuffs') return activeBuffs;
    return null;
  });
}

describe('avengingAngelHandler.handle - activation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns an already-active popup and writes no state when the angel is up', async () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'avengingAngelActive' ? true : null));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Avenging Angel is already active.');
    expect(result.payload.automationType).toBe('avenging_angel');
    expect(result.payload.automation).toEqual(makeAction().automation);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('refuses reactivation when rest use is spent and no level 5 slots remain', async () => {
    mockActivationState({ restUsed: true, slots: 0 });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Avenging Angel cannot be used again until a long rest or level 5 spell slot becomes available.');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('first use sets the active + rest-used flags, resets aura targets, logs, and returns the info popup', async () => {
    mockActivationState();

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('activated');
    expect(result.payload.description).toContain('Fly Speed 60 feet');
    expect(result.payload.description).toContain('hover');
    expect(result.payload.description).toContain('Frightful Aura');
    expect(result.payload.automationType).toBe('avenging_angel');
    expect(result.payload.automation).toEqual(makeAction().automation);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelActive', true, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelRestUsed', true, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelAuraTargets', [], campaignName);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestPaladin',
      abilityName: 'Avenging Angel',
      description: 'Avenging Angel activated — Flight 60 ft (hover), Frightful Aura active for 1 hour.',
    }));
    // The activeBuffs write itself is pinned byte-exactly (shape + 5e-default
    // '1_hour' window) in the composition it.each below.
  });

  it('reactivates by expending a level 5 slot when rest use is spent, stamping the 2024 window', async () => {
    mockActivationState({ restUsed: true, slots: 2 });

    const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Avenging Angel activated by expending a level 5 spell slot!');
    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'spell_slots_level_5', 1, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelActive', true, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'TestPaladin',
      'activeBuffs',
      expect.arrayContaining([
        expect.objectContaining({ effect: 'avenging_angel_flight', duration: '10_minutes', flySpeed: 60, hover: false }),
      ]),
      campaignName,
    );
    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelAuraTargets', [], campaignName);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestPaladin',
      abilityName: 'Avenging Angel',
      description: 'TestPaladin reactivated Avenging Angel by expending a level 5 spell slot.',
    }));
  });

  it('reads custom flySpeed and hover from the automation instead of the defaults', async () => {
    mockActivationState();

    await handle(makeAction({ flySpeed: 50, hover: true }), makePlayerStats(), campaignName, null);

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'TestPaladin',
      'activeBuffs',
      expect.arrayContaining([
        expect.objectContaining({ effect: 'avenging_angel_flight', flySpeed: 50, hover: true }),
      ]),
      campaignName,
    );
  });

  it.each([
    ['alongside existing buffs', [{ name: 'Divine Shield', effect: 'divine_shield' }],
      [{ name: 'Divine Shield', effect: 'divine_shield' }, flightBuff5e]],
    ['when activeBuffs is null', null, [flightBuff5e]],
  ])('writes the flight buff byte-exactly %s', async (_label, storedBuffs, expectedBuffs) => {
    mockActivationState({ activeBuffs: storedBuffs });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'activeBuffs', expectedBuffs, campaignName);
  });

  it.each([
    ['first use', { restUsed: false, slots: null }],
    ['spell-slot reactivation', { restUsed: true, slots: 1 }],
  ])('keeps a single flight buff when one is already in activeBuffs (%s)', async (_label, path) => {
    mockActivationState({ ...path, activeBuffs: [existingAngelBuff] });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'activeBuffs', [existingAngelBuff], campaignName);
  });

  it.each([
    ['first use', { restUsed: false, slots: null }, 'activated'],
    ['spell-slot reactivation', { restUsed: true, slots: 1 }, 'expending a level 5 spell slot'],
  ])('still activates and returns a popup when addEntry rejects (%s)', async (_label, path, expectedText) => {
    mockActivationState(path);
    addEntry.mockRejectedValueOnce(new Error('disk error'));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain(expectedText);
    expect(setRuntimeValue).toHaveBeenCalledWith('TestPaladin', 'avengingAngelActive', true, campaignName);
  });

  // The null-context operand is implicitly exercised by every other test here
  // (getCombatContext left at its vi.fn() default, resolving to undefined).
  // This pins the distinct second operand of the guard: a context object
  // without creatures — dropping `!combatSummary.creatures` would crash it.
  it('completes activation when the combat context exists but has no creatures', async () => {
    mockActivationState();
    getCombatContext.mockResolvedValue({ creatures: undefined });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('activated');
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestPaladin',
      abilityName: 'Avenging Angel',
      description: 'Avenging Angel activated — Flight 60 ft (hover), Frightful Aura active for 1 hour.',
    }));
  });

  // G5 (owner ruling W1=A 2026-11-30): the window is PER RULESET. Rules-less
  // stats ride the 5e prose "For 1 hour" (pinned byte-exactly as flightBuff5e
  // in the composition suite); a 2024 caster rides "for 10 minutes" in both the
  // buff stamp and the log words. The reactivation path's 2024 stamp is pinned
  // in the slot-consumption test above.
  it('2024 caster stamps the flight buff with 10_minutes and logs 10 minutes', async () => {
    mockActivationState();

    await handle(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, null);

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'TestPaladin',
      'activeBuffs',
      expect.arrayContaining([
        expect.objectContaining({ effect: 'avenging_angel_flight', duration: '10_minutes' }),
      ]),
      campaignName,
    );
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestPaladin',
      abilityName: 'Avenging Angel',
      description: 'Avenging Angel activated — Flight 60 ft (hover), Frightful Aura active for 10 minutes.',
    }));
  });
});
