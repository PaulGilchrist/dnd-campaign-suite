// @maintained-by-ai 2026-10-15: 2026-10-15 — deterministic unit tests for the holyAuraHandler
// public contract (handle popup, applyHolyAura writes/registrations, targets store,
// isHolyAuraActive). registerTargetEffect update/append semantics are covered directly
// in targetEffectDefinitions.test.js — here we only pin the handler's call shape.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
  KEY: 'pendingExpirations',
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockReturnValue(Promise.resolve()),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
  registerTargetEffect: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, getHolyAuraTargets, isHolyAuraActive, applyHolyAura } from './holyAuraHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as logService from '../../../ui/logService.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    spellAbilities: { saveDc: 15, modifier: 4 },
    proficiency: 4,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Holy Aura',
    automation: {
      type: 'holy_aura',
      ...automation,
    },
  };
}

function resetMocks() {
  runtimeState.getRuntimeValue.mockClear();
  runtimeState.setRuntimeValue.mockClear();
  expirations.addExpiration.mockClear();
  concentrationService.addConcentration.mockClear();
  combatData.getCombatSummary.mockClear();
  logService.addEntry.mockClear();
  registerTargetEffect.mockClear();
}

// ── Tests ──────────────────────────────────────────────────────

describe('holyAuraHandler.handle', () => {
  beforeEach(() => {
    resetMocks();
  });

  it('returns holy_aura_target_selection popup with creature list when combat context exists', async () => {
    combatData.getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'TestHero', type: 'Humanoid' },
        { name: 'Ally1', type: 'Humanoid' },
        { name: 'Ally2', type: 'Humanoid' },
      ],
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('holy_aura_target_selection');
    expect(result.payload.name).toBe('Holy Aura');
    expect(result.payload.creatureTargets).toEqual(['TestHero', 'Ally1', 'Ally2']);
    expect(result.payload.automation).toEqual({ type: 'holy_aura' });
  });

  it('returns popup with empty creature list when combat has no creatures', async () => {
    combatData.getCombatSummary.mockReturnValue({ creatures: [] });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('holy_aura_target_selection');
    expect(result.payload.creatureTargets).toEqual([]);
  });

  it('returns automation payload with empty object when action.automation is undefined', async () => {
    combatData.getCombatSummary.mockReturnValue({
      creatures: [{ name: 'TestHero', type: 'Humanoid' }],
    });

    const result = await handle({ name: 'Holy Aura' }, makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('holy_aura_target_selection');
    expect(result.payload.automation).toEqual({});
  });

  it('returns error popup when no combat context', async () => {
    combatData.getCombatSummary.mockReturnValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Holy Aura');
    expect(result.payload.description).toContain('No combat context found');
  });
});

describe('holyAuraHandler.applyHolyAura', () => {
  beforeEach(() => {
    resetMocks();
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  it('returns null when no target names provided', async () => {
    const ps = makePlayerStats();
    const action = makeAction();

    expect(await applyHolyAura(action, ps, campaignName, null, null)).toBeNull();
    expect(await applyHolyAura(action, ps, campaignName, null, [])).toBeNull();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(registerTargetEffect).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('applies buff to each target and returns success popup', async () => {
    const ps = makePlayerStats({ name: 'PaladinSteve' });
    const action = makeAction({ auraRange: 30 });
    const targets = ['PaladinSteve', 'Ally1', 'Ally2'];

    const result = await applyHolyAura(action, ps, campaignName, null, targets);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Holy Aura');
    expect(result.payload.description).toContain('PaladinSteve, Ally1, Ally2');
    expect(result.payload.targetCount).toBe(3);
    expect(result.payload.targetNames).toEqual(targets);

    // Buff shape written for each target.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'PaladinSteve',
      'activeBuffs',
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Holy Aura',
          effect: 'holy_aura',
          duration: 'Concentration, up to 1 minute',
          sourceCharacter: 'PaladinSteve',
          auraRange: 30,
        }),
      ]),
      campaignName,
    );
    for (const target of ['Ally1', 'Ally2']) {
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        target,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({
            name: 'Holy Aura',
            effect: 'holy_aura',
            duration: 'Concentration, up to 1 minute',
            sourceCharacter: 'PaladinSteve',
            auraRange: 30,
          }),
        ]),
        campaignName,
      );
    }
  });

  it('defaults auraRange to 30 when action.automation has no auraRange', async () => {
    const ps = makePlayerStats({ name: 'Cleric' });
    const action = makeAction();

    await applyHolyAura(action, ps, campaignName, null, ['Ally1']);

    const buffWrites = runtimeState.setRuntimeValue.mock.calls.filter(
      call => call[1] === 'activeBuffs',
    );
    expect(buffWrites).toHaveLength(1);
    expect(buffWrites[0]).toEqual([
      'Ally1',
      'activeBuffs',
      [expect.objectContaining({
        name: 'Holy Aura',
        effect: 'holy_aura',
        duration: 'Concentration, up to 1 minute',
        sourceCharacter: 'Cleric',
        auraRange: 30,
      })],
      campaignName,
    ]);
  });

  it('does not rewrite activeBuffs when the target already has the buff, but still registers the targetEffect', async () => {
    const ps = makePlayerStats({ name: 'Cleric' });
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeBuffs') return [{ name: 'Holy Aura', effect: 'holy_aura', sourceCharacter: 'Cleric' }];
      return null;
    });

    await applyHolyAura(makeAction(), ps, campaignName, null, ['Ally1']);

    const buffWrites = runtimeState.setRuntimeValue.mock.calls.filter(
      call => call[1] === 'activeBuffs',
    );
    expect(buffWrites).toHaveLength(0);
    expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally1', 'holy_aura', 'Cleric');
  });

  it('registers a holy_aura targetEffect for each target', async () => {
    const ps = makePlayerStats({ name: 'Paladin' });
    const targets = ['Paladin', 'Ally1'];

    await applyHolyAura(makeAction(), ps, campaignName, null, targets);

    expect(registerTargetEffect).toHaveBeenCalledTimes(2);
    expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Paladin', 'holy_aura', 'Paladin');
    expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally1', 'holy_aura', 'Paladin');
  });

  it('registers the SP-008-family 1-minute clock per target (rounds 10, combat backstop, NO caster anchor)', async () => {
    const ps = makePlayerStats({ name: 'Cleric' });
    const targets = ['Ally1', 'Ally2'];

    await applyHolyAura(makeAction(), ps, campaignName, null, targets);

    expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
    for (const targetName of targets) {
      // Exact-object pin: toHaveBeenCalledWith is EXACT, so the absent
      // expireOnCreatureName key is PROVEN absent (the retired SP-008 anchor
      // shape would fail this pin) — mirrors auraOfPurityHandler.test.js.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: 'Cleric',
        targetName,
        effects: expect.arrayContaining([
          expect.objectContaining({ type: 'remove_active_buff', buffName: 'Holy Aura' }),
        ]),
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    }
  });

  it('registers concentration for caster', async () => {
    const ps = makePlayerStats({ name: 'Cleric' });
    combatData.getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Cleric' }, { name: 'Ally1' }],
    });

    await applyHolyAura(makeAction(), ps, campaignName, null, ['Ally1']);

    expect(concentrationService.addConcentration).toHaveBeenCalledWith(
      expect.objectContaining({ creatures: expect.any(Array) }),
      'Cleric',
      'Holy Aura',
      15,
    );
  });

  it('stores targets in holyAuraTargets runtime key', async () => {
    const ps = makePlayerStats({ name: 'Cleric' });
    const targets = ['Ally1', 'Ally2'];

    await applyHolyAura(makeAction(), ps, campaignName, null, targets);

    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Cleric',
      'holyAuraTargets',
      targets,
      campaignName,
    );
  });

  it('logs to campaign for each target with full entry structure', async () => {
    const ps = makePlayerStats({ name: 'Cleric' });
    const targets = ['Ally1', 'Ally2'];

    await applyHolyAura(makeAction(), ps, campaignName, null, targets);

    expect(logService.addEntry).toHaveBeenCalledTimes(2);
    for (const targetName of targets) {
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'spell_effect',
          characterName: 'Cleric',
          spellName: 'Holy Aura',
          targetName,
          effects: ['Advantage on all saving throws', 'Other creatures have Disadvantage on attack rolls against them'],
          timestamp: expect.any(Number),
        }),
      );
    }
  });

  it('computes save DC from spellAbilities.saveDc, falling back to 8 + proficiency', async () => {
    await applyHolyAura(makeAction(), makePlayerStats({ name: 'Cleric', spellAbilities: { saveDc: 16 } }), campaignName, null, ['Ally1']);
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Cleric', 'holyAuraSaveDc', 16, campaignName);

    runtimeState.setRuntimeValue.mockClear();
    await applyHolyAura(makeAction(), makePlayerStats({ name: 'Cleric', spellAbilities: {}, proficiency: 5 }), campaignName, null, ['Ally1']);
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Cleric', 'holyAuraSaveDc', 13, campaignName);
  });
});

describe('holyAuraHandler.getHolyAuraTargets', () => {
  beforeEach(() => {
    resetMocks();
  });

  it('returns the stored targets array, read by player and campaign', () => {
    const targets = ['Enemy1', 'Enemy2'];
    runtimeState.getRuntimeValue.mockReturnValue(targets);

    expect(getHolyAuraTargets('TestHero', campaignName)).toBe(targets);
    expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(
      'TestHero',
      'holyAuraTargets',
      campaignName,
    );
  });

  it('returns an empty array for missing or non-array stored values', () => {
    for (const stored of [null, undefined, 'not-an-array', 42]) {
      runtimeState.getRuntimeValue.mockReturnValue(stored);
      expect(getHolyAuraTargets('TestHero', campaignName)).toEqual([]);
    }
  });
});

describe('holyAuraHandler.isHolyAuraActive', () => {
  beforeEach(() => {
    resetMocks();
  });

  it('returns true only when targetName is in the targets array', () => {
    runtimeState.getRuntimeValue.mockReturnValue(['Ally1', 'Ally2']);

    expect(isHolyAuraActive('Ally1', 'Cleric', campaignName)).toBe(true);
    expect(isHolyAuraActive('Target', 'Cleric', campaignName)).toBe(false);
    expect(isHolyAuraActive('', 'Cleric', campaignName)).toBe(false);
  });

  it('returns false when the targets store is empty or missing', () => {
    for (const stored of [[], null, undefined]) {
      runtimeState.getRuntimeValue.mockReturnValue(stored);
      expect(isHolyAuraActive('Target', 'Cleric', campaignName)).toBe(false);
    }
  });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal) and its clock entry rides on in the caster's store; a re-cast arms a
// SECOND hold and the older one fires first — stripping the fresh buff. The
// fix: drop the (buff, target) entry BEFORE arming (the foresight re-grant-
// hygiene shape). This lane arms its hold on EVERY cast (the buff stamp is the
// skip-if-exists face), so the drop rides the arm unconditionally — one live
// clock per (buff, target) at all times, never a stacked twin (the
// tricksterBlessingClock 6.6(2) doctrine). Ruling pins: re-grant after early
// consumption → exactly ONE live clock; foreign (other buff name) AND
// sibling-target clocks survive byte-identical; no lingering entry ⇒ zero-write
// no-op (idempotent).
describe('holyAuraHandler S73 clock-replace-on-stamp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical', async () => {
    // Early-consumed state: the buff row is GONE (manual removal), but the
    // first cast's clock still rides the caster's pendingExpirations — in the
    // SP-008-family shape this lane arms (rounds 10 + 'combat' backstop, NO
    // caster anchor; #1191/S174).
    const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: 1, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    const SIBLING_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: 2, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'pendingExpirations' && name === 'TestHero') return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
      return []; // fresh grant — the buff was consumed early
    });

    await applyHolyAura(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

    // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
    // target's live clock and the foreign buff-name clock survive
    // byte-identical in ONE kept-list write on the caster store.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestHero', 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], campaignName);
    // The fresh arm: exactly ONE addExpiration (the SP-008-family rounds:10
    // 'combat' backstop shape — NO caster anchor; #1191/S174).
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestHero',
      targetName: 'Ally1',
      effects: [expect.objectContaining({ type: 'remove_active_buff', buffName: 'Holy Aura' })],
      campaignName,
      rounds: 10,
      until: 'combat',
    });
  });

  it('buff ALIVE re-cast (per-cast arm lane): the live clock is re-armed via drop-then-arm — still exactly ONE clock, no buff rewrite, never a stacked twin', async () => {
    const LIVE_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: 1, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'pendingExpirations' && name === 'TestHero') return [LIVE_CLOCK];
      if (key === 'activeBuffs' && name === 'Ally1') return [{ name: 'Holy Aura', effect: 'holy_aura', sourceCharacter: 'TestHero' }];
      return [];
    });

    await applyHolyAura(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

    // The old clock is dropped (kept list empty) and the fresh one arms —
    // ONE clock survives the re-cast, armed fresh at this cast (the
    // SP-008-family rounds:10 'combat' shape, NO caster anchor).
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestHero', 'pendingExpirations', [], campaignName);
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    // The skip-if-exists buff face is untouched: no buff rewrite.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.any(Array), campaignName);
  });

  it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
    for (const stored of [[], null, undefined]) {
      vi.clearAllMocks();
      runtimeState.getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'pendingExpirations' && name === 'TestHero') return stored;
        return [];
      });

      await applyHolyAura(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        'TestHero', 'pendingExpirations', expect.any(Array), campaignName);
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    }
  });
});
