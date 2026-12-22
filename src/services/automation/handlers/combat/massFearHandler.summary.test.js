// @maintained-by-ai 2026-10-16
// Lane: popup/summary text composition (exact strings), buildSaveDc auto-object
// saveDc/saveAbility defaults, condition-label capitalization, and the exact
// defaulted single-target createSaveListener config for resolveMassFear.
// Sibling lanes: massFearHandler.test.js owns target selection
// (incl. range parsing and the caster-only 'No targets in range.' popup);
// massFearHandler.saveResults.test.js owns save-listener config + saveResults
// processing (full-string default target-log with 'Frightened', condition writes).
// Fully mocked, deterministic, turn-based.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { resolveMassFear } from './massFearHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as logService from '../../../ui/logService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 5,
    proficiency: 3,
    abilities: [
      { name: 'INT', modifier: 4 },
      { name: 'WIS', modifier: 2 },
    ],
    ...overrides,
  };
}

function makeCombatSummary(creatures) {
  return { creatures, players: [], placedItems: [] };
}

function resolve(option) {
  return resolveMassFear({
    campaignName,
    casterName: 'TestCaster',
    primaryTargetName: 'Goblin',
    option,
    playerStats: makePlayerStats(),
  });
}

function casterAnd(...creatures) {
  return makeCombatSummary([{ name: 'TestCaster', type: 'player' }, ...creatures]);
}

// ── Tests ──────────────────────────────────────────────────────

describe('massFearHandler.resolveMassFear - popup summary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(14);
    // Default: all saves fail
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: false }) };
    });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

  it('returns automation_info popup with affected summary and logs it as ability_use', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd({ name: 'Goblin', type: 'monster' }));

    const result = await resolve({ saveDc: 14, saveType: 'WIS', range: '20_ft' });

    expect(result.type).toBe('popup');
    expect(result.payload).toEqual({
      type: 'automation_info',
      name: 'Mass Fear',
      description: 'Mass Fear: 1 creature(s) affected — Goblin. 0 creature(s) saved.',
    });
    // Final summary log (per-target logs carry promptId; this exact-object
    // pin only matches the summary call).
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Mass Fear',
      description: 'Mass Fear: 1 creature(s) affected — Goblin. 0 creature(s) saved.',
    });
  });

  it('counts saved creatures in summary when some save', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd(
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
    ));
    rangeCheck.isWithinRange.mockResolvedValue(true);

    let callIndex = 0;
    const results = [false, true]; // Goblin fails, Orc saves
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      const idx = callIndex++;
      return {
        promptId: `prompt-${idx}`,
        promise: Promise.resolve({ success: results[idx] }),
      };
    });

    const result = await resolve({ saveDc: 14, saveType: 'WIS', range: '20_ft' });

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Mass Fear: 1 creature(s) affected — Goblin. 1 creature(s) saved.');
  });

  it('reports "No creatures affected" when all save', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd({ name: 'Goblin', type: 'monster' }));
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: true }) };
    });

    const result = await resolve({ saveDc: 14, saveType: 'WIS', range: '20_ft' });

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Mass Fear: No creatures affected. 1 creature(s) saved.');
  });
});

describe('massFearHandler.resolveMassFear - buildSaveDc auto object & condition label', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: true }) };
    });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

  it('passes option.saveAbility through when saveDc is "ability"', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd({ name: 'Goblin', type: 'monster' }));

    // Class A #1115 (S43) fixture migration (disk shape): the 2024 Mass Fear
    // option authors range '10_ft' — the retired `|| '10_ft'` tail is gone.
    await resolve({ saveDc: 'ability', saveAbility: 'CON', range: '10_ft' });

    expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(
      expect.objectContaining({ saveDc: 'ability', saveAbility: 'CON' }),
      expect.any(Object),
    );
  });

  it('defaults saveAbility to WIS when saveDc is "ability"', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd({ name: 'Goblin', type: 'monster' }));

    await resolve({ saveDc: 'ability', range: '10_ft' });

    expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(
      expect.objectContaining({ saveDc: 'ability', saveAbility: 'WIS' }),
      expect.any(Object),
    );
  });

  it('defaults saveDc to "ability" when omitted, keeping option.saveAbility', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd({ name: 'Goblin', type: 'monster' }));

    await resolve({ saveAbility: 'CON', range: '10_ft' });

    expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(
      expect.objectContaining({ saveDc: 'ability', saveAbility: 'CON' }),
      expect.any(Object),
    );
  });

  it('capitalizes custom condition label in target log description', async () => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd({ name: 'Goblin', type: 'monster' }));

    await resolve({ saveType: 'WIS', condition: 'charmed', range: '10_ft' });

    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Mass Fear',
      description: 'TestCaster uses Mass Fear! Goblin must make a WIS save (DC 13) or become Charmed.',
      promptId: 'mass-fear-prompt',
    });
  });
});

describe('massFearHandler.resolveMassFear - range refusal & single-target config', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
    savePrompt.createSaveListener.mockImplementation((_camp, _cfg) => {
      return { promptId: 'mass-fear-prompt', promise: Promise.resolve({ success: true }) };
    });
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    expirations.addExpiration.mockReturnValue(undefined);
  });

  // Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2): the
  // retired `option.range || '10_ft'` tail is DELETED — a blank/missing range
  // refuses LOUD with the refusal popup + refusal row (the 2024 Mass Fear
  // option authors '10_ft', so this face only ever fired on corrupt rows).
  it.each([
    { label: 'range is an empty string', option: { range: '' } },
    { label: 'range is missing', option: {} },
  ])('refuses with zero writes when the $label (Class A #1115 — the fabricated 10-ft radius is DELETED)', async ({ option }) => {
    damageUtils.getCombatContext.mockResolvedValue(casterAnd(
      { name: 'Goblin', type: 'monster' },
      { name: 'Orc', type: 'monster' },
    ));
    rangeCheck.isWithinRange.mockResolvedValue(true);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await resolve(option);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Mass Fear',
        description: "Mass Fear refused: the option's range could not be resolved. Nothing spent.",
      },
    });
    expect(errSpy).toHaveBeenCalledWith(
      '[massFearHandler] Option carries no range — refusing with zero writes (never fabricate):',
      option,
    );
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      automationType: 'mass_fear_refused',
      reason: 'range_missing',
    }));
    // Zero writes: no save prompts, no range gate, no condition writes.
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('sends exact defaulted config to a single primary target', async () => {
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Goblin', type: 'monster' },
    ]));

    // Class A #1115 (S43) fixture migration (disk shape): the 2024 Mass Fear
    // option authors range '10_ft' — the pin's subject is the DEFAULTED save
    // config, the range leg is incidental.
    await resolve({ range: '10_ft' });

    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin', saveType: 'WIS', saveDc: 13, dcSuccess: 'none', condition: 'frightened',
    });
  });
});
