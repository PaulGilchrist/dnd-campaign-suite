// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, isForcecageBlocked } from './forcecageHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as logService from '../../../ui/logService.js';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// setRuntimeObject/getAllStoreKeys are NOT used by the handler — they are
// export names the transitive graph needs: zoneDurationClock imports
// expirationQueue, which imports getAllStoreKeys and clearExpirationEffects
// (setRuntimeObject). The factory must provide every imported binding.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 13,
    proficiency: 5,
    // Book-true fixture: the builder caches spellAbilities.saveDc for EVERY
    // spellcaster (8 + CHA 4 + prof 5 = 17 — the same DC the 'ability' leg
    // resolves); the concentration stamp rides this cached value verbatim.
    spellAbilities: { saveDc: 17 },
    abilities: [{ name: 'Charisma', bonus: 4 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Forcecage',
    automation: { type: 'forcecage', saveDc: 'ability', saveAbility: 'CHA', concentration: true, ruleset: '2024', duration: 'Concentration, up to 1 hour', ...automation },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster' },
    { name: 'Orc', type: 'monster' },
    { name: 'TestCaster', gridX: 5, gridY: 10 },
  ],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

// One captured te-bucket store for every handle test: getRuntimeValue reads
// it and writeTargetEffectsBucket's setRuntimeValue writes it, so assertions
// observe the persisted bucket instead of call arguments.
let teStore;

function mockGetRuntimeValue(effects) {
  runtimeState.getRuntimeValue.mockImplementation((playerName, key) => {
    if (key === 'targetEffects') return effects;
    return null;
  });
}

function setupCombat(metaCtx, automationOverrides = {}) {
  damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
  savePrompt.buildSaveDc.mockReturnValue(17);
  combatData.getCombatSummary.mockReturnValue({ creatures: baseCombatContext.creatures });
  runtimeState.getRuntimeValue.mockImplementation((_scope, key) => (key === 'targetEffects' ? teStore : null));
  runtimeState.setRuntimeValue.mockImplementation((_scope, key, value) => {
    if (key === 'targetEffects') teStore = value;
  });
  const action = makeAction(automationOverrides);
  action.metaCtx = metaCtx;
  return action;
}

describe('forcecageHandler.handle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    teStore = [];
  });

  describe('combat context validation', () => {
    it.each([
      ['no combat context exists', null],
      ['combat context has no creatures', { creatures: [] }],
    ])('returns popup when %s', async (_label, ctx) => {
      damageUtils.getCombatContext.mockResolvedValue(ctx);
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No creatures in combat');
    });
  });

  describe('target selection validation', () => {
    it.each([
      ['metaCtx.creatures is missing', undefined],
      ['metaCtx.creatures is an empty array', { creatures: [] }],
    ])('logs an error and returns popup when %s (no fallback)', async (_label, metaCtx) => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = setupCombat(metaCtx);

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[forcecage] No creatures selected'),
      );
      expect(result.payload.description).toContain('No creatures selected');
      expect(teStore).toEqual([]);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('returns popup when selected creatures are not present in combat', async () => {
      const action = setupCombat({ creatures: ['Ghost'] });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('No creatures selected');
      expect(teStore).toEqual([]);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });
  });

  describe('activation', () => {
    it('2024 lane: traps each selected creature with the concentration te shape and registers concentration + the {600, rest} backstop clock', async () => {
      const action = setupCombat({ creatures: ['Goblin', 'Orc'] });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('Forcecage traps 2 creature(s): Goblin, Orc');
      expect(result.payload.description).toContain("can't leave by nonmagical means");
      expect(result.payload.description).toContain('CHA save (DC 17)');

      // Exact te shapes — the teleport gate reads the dc byte and the sweeps
      // match on effectKey/source/target, so the persisted rows are the contract.
      expect(teStore).toEqual([
        { target: 'Goblin', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true },
        { target: 'Orc', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true },
      ]);

      // Concentration registered at the cached spell-save DC (17 — the
      // book-true 8 + CHA 4 + prof 5 the builder caches).
      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        expect.anything(),
        'TestCaster',
        'Forcecage',
        17,
      );
      // G2 D3 (2024 leg): concentration KEPT + authored-hour backstop clock
      // {600,'rest'} (canonical parser on the disk row's 'Concentration, up to
      // 1 hour'). The clock is a backstop under concentration; first seam wins.
      expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'TestCaster', targetName: 'Goblin', effects: [{ type: 'remove_target_effect', effectKey: 'forcecage', target: 'Goblin', source: 'TestCaster' }], campaignName, rounds: 600, until: 'rest' });
      // One clock per trapped creature, in combat-context order (the loop arms
      // each target independently — no duplicate-Goblin arm, no missed Orc).
      expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
      expect(expirations.addExpiration.mock.calls.map(c => c[0].targetName)).toEqual(['Goblin', 'Orc']);

      // Condition log: one 'applied' Forcecaged row per trapped creature
      // (consolidated 2026-12-25 from the former standalone log test, now
      // asserting the per-target count the standalone could not see).
      const forcecagedRows = logService.addEntry.mock.calls.filter(c => c[1]?.condition === 'Forcecaged');
      expect(forcecagedRows).toHaveLength(2);
      expect(forcecagedRows.map(c => c[1].characterName)).toEqual(['Goblin', 'Orc']);
      expect(forcecagedRows[0][1]).toMatchObject({ type: 'condition', action: 'applied' });
    });

    it('5e lane: ZERO concentration writes — te duration reflects the authored "1 hour", the clock {600, rest} is the ender, and the log copy drops the false "Concentration" word', async () => {
      // forcecageService diskRow envelope for a 5e host: duration '1 hour',
      // concentration FALSE.
      const action = setupCombat({ creatures: ['Goblin'] }, { concentration: false, ruleset: '5e', duration: '1 hour' });

      await handle(action, makePlayerStats({ rules: '5e' }), campaignName, null);

      // No concentration registration anywhere on the 5e lane.
      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(teStore).toEqual([
        { target: 'Goblin', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: '1 hour' },
      ]);
      expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'TestCaster', targetName: 'Goblin', effects: [{ type: 'remove_target_effect', effectKey: 'forcecage', target: 'Goblin', source: 'TestCaster' }], campaignName, rounds: 600, until: 'rest' });
      const condLog = logService.addEntry.mock.calls.map(c => c[1]).find(e => e?.type === 'condition' && e?.condition === 'Forcecaged');
      expect(condLog.note).toContain('Dispel Magic. 1 hour.');
      expect(condLog.note).not.toContain('Concentration');
      // The handler's contract is the armed {600,'rest'} payload asserted above;
      // how the queue drains that class (survives newCombat, drains at both
      // rests, matures at appliedRound+600) is pinned in expirationQueue.test.js.
    });

    it('allows trapping the caster when selected', async () => {
      const action = setupCombat({ creatures: ['TestCaster'] });

      await handle(action, makePlayerStats(), campaignName, null);

      expect(teStore).toEqual([
        { target: 'TestCaster', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true },
      ]);
    });

    it('still traps when no combat summary exists, but registers no concentration', async () => {
      const action = setupCombat({ creatures: ['Goblin'] });
      combatData.getCombatSummary.mockReturnValue(null);

      await handle(action, makePlayerStats(), campaignName, null);

      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(teStore).toEqual([
        { target: 'Goblin', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true },
      ]);
    });
  });

  // B5-13 no-fallback wave (charter Class A, A7 barkskin template 2026-12-20):
  // the authored duration byte is VALIDATED, never fabricated. The forcecage
  // rows are EDITION-DIVERGENT (owner ruling D3=B-then-A 2026-11-29): 5e
  // '1 hour'/conc false vs 2024 'Concentration, up to 1 hour'/conc TRUE — the
  // former `auto.duration || '1 hour'` fallback laundered the 5e claim text
  // onto ANY corrupt row AND fabricated the {600,'rest'} clock downstream.
  // A9 wave-2 item #1 — the ONE genuine (a) instance of the family.
  describe('B5-13 no-fallback: authored duration is validated, never fabricated', () => {
    // One face per validator branch in getForcecageDuration: a non-string
    // (typeof check) and a whitespace-only string (trim check). null / '' /
    // 3600 ride the SAME two branches with only cosmetic JSON.stringify diffs
    // in the loud message — pruned 2026-12-25 as redundant instances.
    const corruptFaces = [
      ['missing', { duration: undefined }],
      ['whitespace-only', { duration: '   ' }],
    ];

    it.each(corruptFaces)(
      '2024 envelope with a %s duration: LOUD, the concentration claim survives its OWN byte (never laundered to no-concentration), NO clock, log never rides the 5e "1 hour" claim',
      async (_label, durationOverride) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const action = setupCombat({ creatures: ['Goblin'] }, durationOverride);

        const result = await handle(action, makePlayerStats({ rules: '2024' }), campaignName, null);

        // Exactly ONE loud error — the validator's; the unparseable branch stays quiet.
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[forcecage] Missing/invalid authored duration'));
        // STRONGEST edition-divergence form: the concentration claim rides its
        // OWN intact flag byte — a corrupt duration must NEVER erase it (the
        // 5e no-concentration laundering face) nor fabricate one.
        expect(concentrationService.addConcentration).toHaveBeenCalledWith(expect.anything(), 'TestCaster', 'Forcecage', 17);
        expect(teStore).toEqual([
          { target: 'Goblin', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true },
        ]);
        // STRONGEST no-arm form: zero expiry entries — the fabricated label must
        // not fabricate the {600,'rest'} clock, and the dead Infinity hold
        // (addExpiration's rounds ?? Infinity default) is never written either.
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // Honest absence in the log copy: no fabricated 5e claim, no "null." garbage.
        const condLog = logService.addEntry.mock.calls.map(c => c[1]).find(e => e?.type === 'condition' && e?.condition === 'Forcecaged');
        expect(condLog.note).not.toContain('1 hour');
        expect(condLog.note).not.toContain('null');
        // The cage still stands — the spell fired (the slot was paid upstream).
        expect(result.payload.description).toContain('Forcecage traps 1 creature(s): Goblin');
        errSpy.mockRestore();
      },
    );

    it.each(corruptFaces)(
      '5e envelope with a %s duration: LOUD, te duration rides honest null (never the fabricated "1 hour"), ZERO concentration, NO clock',
      async (_label, durationOverride) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const action = setupCombat({ creatures: ['Goblin'] }, { concentration: false, ruleset: '5e', ...durationOverride });

        await handle(action, makePlayerStats({ rules: '5e' }), campaignName, null);

        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[forcecage] Missing/invalid authored duration'));
        // STRONGEST no-fabrication form: the te carries null — the 5e face never
        // claims the fabricated '1 hour' label, and no concentration byte appears.
        expect(teStore).toEqual([
          { target: 'Goblin', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: null },
        ]);
        expect(concentrationService.addConcentration).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        const condLog = logService.addEntry.mock.calls.map(c => c[1]).find(e => e?.type === 'condition' && e?.condition === 'Forcecaged');
        expect(condLog.note).not.toContain('1 hour');
        expect(condLog.note).not.toContain('null');
        expect(condLog.note).not.toContain('Concentration');
        errSpy.mockRestore();
      },
    );

    it('present-but-unparseable duration: LOUD, NO expiry entry (dead-hold ruling — no dead Infinity hold), the authored text still rides the copy', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = setupCombat({ creatures: ['Goblin'] }, { duration: 'Custom duration' });

      await handle(action, makePlayerStats({ rules: '2024' }), campaignName, null);

      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[forcecage] Unparseable authored duration "Custom duration"'));
      // Dead-hold ruling (backlog :367 / barkskin A7 `if (expiry)` precedent):
      // the former `rounds: clock?.rounds` undefined wrote addExpiration's DEAD
      // never-maturing Infinity hold while the loud copy claimed "no clock
      // armed". STRONGEST no-arm form: zero expiry entries — the copy is true.
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // The cage still stands; the authored (unparseable) text is the row's OWN
      // byte — it rides the copy (never a fabrication; compare the missing face).
      expect(teStore).toEqual([
        { target: 'Goblin', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true },
      ]);
      const condLog = logService.addEntry.mock.calls.map(c => c[1]).find(e => e?.type === 'condition' && e?.condition === 'Forcecaged');
      expect(condLog.note).toContain('Dispel Magic. Custom duration.');
      errSpy.mockRestore();
    });
  });
});

describe('forcecageHandler.isForcecageBlocked', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const cage = (target, source) => ({ target, effect: 'forcecage', source });

  it.each([
    { label: 'returns false when no forcecage effects exist', effects: [], attacker: 'Goblin', target: 'Orc', blocked: false },
    { label: 'returns false when neither creature is trapped', effects: [cage('Goblin', 'Wizard')], attacker: 'Orc', target: 'TestCaster', blocked: false },
    // Exactly-one-trapped is role-symmetric in the code (a single `return true`
    // for either orientation) — one orientation pins it (pruned 2026-12-25).
    { label: 'returns true when exactly one creature is trapped', effects: [cage('Goblin', 'Wizard')], attacker: 'Goblin', target: 'Orc', blocked: true },
    { label: 'returns false when both creatures share the same cage', effects: [cage('Goblin', 'Wizard'), cage('Orc', 'Wizard')], attacker: 'Goblin', target: 'Orc', blocked: false },
    { label: 'returns true when creatures are trapped in different cages', effects: [cage('Goblin', 'Wizard'), cage('Orc', 'Sorcerer')], attacker: 'Goblin', target: 'Orc', blocked: true },
    // Missing-name guards are load-bearing ONLY against a trapped counterpart:
    // the trapped side must be the cage target, else `some(te.target === name)`
    // is false anyway and the test would pass with the guard deleted.
    { label: 'returns false when the attacker name is missing (guard beats a trapped target)', effects: [cage('Goblin', 'Wizard')], attacker: null, target: 'Goblin', blocked: false },
    { label: 'returns false when the target name is missing (guard beats a trapped attacker)', effects: [cage('Goblin', 'Wizard')], attacker: 'Goblin', target: undefined, blocked: false },
  ])('$label', ({ effects, attacker, target, blocked }) => {
    mockGetRuntimeValue(effects);
    expect(isForcecageBlocked(attacker, target, campaignName)).toBe(blocked);
  });
});

// History (owner rulings — do not re-add): isCreatureTrappedInForcecage and
// removeForcecageEffect were dead exports REMOVED 2026-11-30 (W7=A / Q6 /
// W17=A), as were handleEscape and the badge reroll seam (handleForcecage-
// Success) — Forcecage grants NO repeat save (W17=A). The te enders are the
// {600,'rest'} clock (both rulesets), 2024 concentration loss, the rest
// sweeps, and the manual GM badge-× — none route through removed functions.
// The teleport-attempt gate (gateForcecageTeleportAttempt, W19=A) has its own
// dedicated file: forcecageHandler.teleport-gate.test.js.