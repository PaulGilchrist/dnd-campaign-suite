// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:48:23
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
  getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockReturnValue(Promise.resolve()),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
  registerTargetEffect: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, getHolyAuraTargets, isHolyAuraActive, applyHolyAura, armHolyAuraBlindedClock } from './holyAuraHandler.js';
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
    const action = makeAction({ auraRange: 60 });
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
          auraRange: 60,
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
            auraRange: 60,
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

  // S249 F1 (owner ruling 2026-12-23 — book-honest rider copy; #1273 F1: the
  // popup used to stamp the 2024 clause for BOTH editions). Each edition's
  // popup carries ITS OWN book text for the Fiend/Undead CON-save rider, and
  // never the other edition's clause.
  it.each([
    ['5e', 'blinded until the spell ends'],
    ['2024', 'Blinded until the end of their next turn'],
  ])('popup rider clause carries the %s book text (SRD 5.1 PHB 251 / SRD 5.2.1)', async (rules, clause) => {
    const ps = makePlayerStats({ name: 'Cleric', rules });

    const result = await applyHolyAura(makeAction(), ps, campaignName, null, ['Ally1']);

    expect(result.payload.description).toContain(clause);
    const otherClause = rules === '2024' ? 'blinded until the spell ends' : 'Blinded until the end of their next turn';
    expect(result.payload.description).not.toContain(otherClause);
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
    // S249 F1: the te stamp carries the caster's ruleset as rider-clock
    // provenance (5th arg extraProps) — the rulesFactory '5e' default is the
    // READER's (rulesFactory.js:27), the stamp records the raw byte.
    expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally1', 'holy_aura', 'Cleric', { rules: undefined });
  });

  // S249 F1 (owner ruling 2026-12-23): the te ruleset stamp is the rider
  // clock's ruleset channel — armHolyAuraBlindedClock branches 2014
  // "blinded until the spell ends" (duration-linked clock) vs 2024 "until the
  // end of its next turn" (rounds:2 MA-0073 idiom) on it. Each edition's raw
  // playerStats.rules byte must ride the stamp verbatim — including ABSENT
  // (the common production byte; the rulesFactory '5e' default is the
  // READER's, rulesFactory.js:27 — the stamp records the raw byte). One te
  // row per target proves the per-target registration loop.
  it.each([
    ['absent', undefined],
    ['5e', '5e'],
    ['2024', '2024'],
  ])('stamps the caster ruleset (%s) onto every te row verbatim', async (_label, rules) => {
    const ps = makePlayerStats({ name: 'Cleric', rules });

    await applyHolyAura(makeAction(), ps, campaignName, null, ['Ally1', 'Ally2']);

    expect(registerTargetEffect).toHaveBeenCalledTimes(2);
    expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally1', 'holy_aura', 'Cleric', { rules });
    expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, 'Ally2', 'holy_aura', 'Cleric', { rules });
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

  it('registers concentration for caster with the combat summary and spell save DC', async () => {
    const ps = makePlayerStats({ name: 'Cleric' });
    const summary = { creatures: [{ name: 'Cleric' }, { name: 'Ally1' }] };
    combatData.getCombatSummary.mockReturnValue(summary);

    await applyHolyAura(makeAction(), ps, campaignName, null, ['Ally1']);

    expect(concentrationService.addConcentration).toHaveBeenCalledWith(summary, 'Cleric', 'Holy Aura', 15);
  });

  it('skips the concentration stamp with a loud console.error on a null combat summary — no TypeError crash, zero concentration writes (#481 null-guard)', async () => {
    // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
    // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
    // pre-load). The guard skips the stamp; the per-target buff/te/clock + targets-key
    // legs still complete (POST-SPEND: loud refusal + skip the stamp, nothing fabricated).
    for (const summary of [null, undefined]) {
      combatData.getCombatSummary.mockReturnValue(summary);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await applyHolyAura(makeAction(), makePlayerStats({ name: 'Cleric' }), campaignName, null, ['Ally1']);

        expect(result.type, String(summary)).toBe('popup');
        expect(expirations.addExpiration, String(summary)).toHaveBeenCalled();
        expect(errorSpy, String(summary)).toHaveBeenCalledWith(
          '[holyAura] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
          'Cleric'
        );
        expect(concentrationService.addConcentration, String(summary)).not.toHaveBeenCalled();
      } finally {
        errorSpy.mockRestore();
      }
    }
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

  it('computes save DC from spellAbilities.saveDc; refuses a fabricated DC on a corrupt row (Class A, gated item 2)', async () => {
    await applyHolyAura(makeAction(), makePlayerStats({ name: 'Cleric', spellAbilities: { saveDc: 16 } }), campaignName, null, ['Ally1']);
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Cleric', 'holyAuraSaveDc', 16, campaignName);

    // Corrupt row: no cached saveDc — the builder caches saveDc for EVERY
    // spellcaster, so absence is corrupt-only → loud refusal BEFORE the
    // holyAuraSaveDc write (zero writes), never the fabricated 8+proficiency
    // (13) the retired rung baked (Class A, gated item 2).
    runtimeState.setRuntimeValue.mockClear();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(applyHolyAura(makeAction(), makePlayerStats({ name: 'Cleric', spellAbilities: {}, proficiency: 5 }), campaignName, null, ['Ally1']))
        .rejects.toThrow('spell save DC is required for holy aura');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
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
    // The fresh arm: exactly ONE addExpiration. The full SP-008-family shape
    // (rounds:10, 'combat' backstop — NO caster anchor; #1191/S174) is pinned
    // by the "registers the SP-008-family 1-minute clock per target" test
    // above; this test owns the drop-then-arm ORDER and the single-arm count.
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({
      attackerName: 'TestHero',
      targetName: 'Ally1',
      rounds: 10,
      until: 'combat',
    }));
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

// ─── S249 F1 duration-linked blinded clock (owner ruling 2026-12-23 —
// "all book written rules to be honestly implemented"; #1273 F1) ───
// The BOOK answers the mechanic: 2014 (SRD 5.1 / PHB 251) "The attacker must
// succeed on a constitution saving throw or be blinded until the spell ends."
// — the attacker's blinded condition is tied to the SPELL's duration, so the
// clock anchors to the spell's own remove_active_buff 'Holy Aura' entry
// (remaining = spellEnd − currentRound, sweep marker INHERITED so a new
// combat/rest drains rider + spell together) and the concentration-break seam
// flushes it with the caster's queue (clearPendingExpirations — the primary
// ender). 2024 (SRD 5.2.1) "Blinded condition until the end of its next turn"
// — the MA-0073 rounds:2 idiom, sub-minute ⇒ NO marker (S291 Color Spray
// bare-condition + finite-clock shape). No live spell clock ⇒ LOUD refusal +
// NO clock (no-clock law — never fabricate).
describe('holyAuraHandler.armHolyAuraBlindedClock', () => {
  const CASTER = 'Cleric';
  const BLINDED = 'Pit Fiend';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('2024: rounds:2 MA-0073 idiom — bare blinded condition, sub-minute ⇒ NO sweep marker, queue never read', () => {
    armHolyAuraBlindedClock({ casterName: CASTER, blindedName: BLINDED, rules: '2024', campaignName });

    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: CASTER,
      targetName: BLINDED,
      effects: [{ type: 'condition', condition: 'blinded' }],
      campaignName,
      rounds: 2,
      until: undefined, // sweepClassForRounds(2) — class 1 sub-minute, no marker
    });
    // The 2024 face is a fixed window — it never consults the spell clock.
    expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
    expect(combatData.getCurrentCombatRound).not.toHaveBeenCalled();
  });

  // The rules byte rides the te row from the cast stamp
  // (holyAuraDamageService.js:74 reads targetEffects[0].rules) — the ABSENT
  // byte is the common production face, and this branch only special-cases
  // '2024': both the explicit '5e' byte and the absent byte take the
  // duration-linked face (the rulesFactory.js:27 settled default is the
  // READER's — never a guess here).
  it.each([
    ['explicit 5e byte', '5e'],
    ['absent byte (reader default 5e)', undefined],
  ])('2014 (%s): the clock anchors to the spell\'s own entry — remaining rounds + INHERITED sweep marker', (_label, rules) => {
    // The SP-008-family clock applyHolyAura arms per target (rounds 10 +
    // 'combat' backstop): cast at round 3 ⇒ the spell ends at round 13; a
    // fiend hits at round 5 ⇒ remaining 8 — the rider matures at the SAME
    // round seam as the spell's own clock, and inherits 'combat' so a new
    // combat/rest drains BOTH together.
    const SPELL_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: 3, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    runtimeState.getRuntimeValue.mockReturnValue([SPELL_CLOCK]);
    combatData.getCurrentCombatRound.mockReturnValue(5);

    armHolyAuraBlindedClock({ casterName: CASTER, blindedName: BLINDED, rules, campaignName });

    expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(CASTER, 'pendingExpirations', campaignName);
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: CASTER,
      targetName: BLINDED,
      effects: [{ type: 'condition', condition: 'blinded' }],
      campaignName,
      rounds: 8,
      until: 'combat',
    });
  });

  it('2014: MAX end wins — a later cast generation anchors the rider (the spell ends when the LAST buff ends)', () => {
    // Two live generations (the S73 re-stamp can leave a sibling target's
    // older entry): ends 13 and 16 — the rider anchors to 16 (current 5 ⇒
    // remaining 11), never the stale earlier end.
    const OLD_GENERATION = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: 3, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    const NEW_GENERATION = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: 6, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    runtimeState.getRuntimeValue.mockReturnValue([OLD_GENERATION, NEW_GENERATION]);
    combatData.getCurrentCombatRound.mockReturnValue(5);

    armHolyAuraBlindedClock({ casterName: CASTER, blindedName: BLINDED, rules: '5e', campaignName });

    expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 11, until: 'combat' }));
  });

  it('2014: foreign-buff and corrupt entries are skipped — only a live remove_active_buff Holy Aura clock anchors', () => {
    const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
    const CORRUPT_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: null, expiryRounds: 10 }; // no finite anchor — skipped (expirationQueue resolveExpirationRound law)
    const SPELL_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: 3, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    runtimeState.getRuntimeValue.mockReturnValue([FOREIGN_CLOCK, CORRUPT_CLOCK, null, SPELL_CLOCK]);
    combatData.getCurrentCombatRound.mockReturnValue(5);

    armHolyAuraBlindedClock({ casterName: CASTER, blindedName: BLINDED, rules: '5e', campaignName });

    // The corrupt foreign entries never anchor: rounds 8 = the spell clock's
    // remaining (NOT 96 from the foreign Bless clock).
    expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 8, until: 'combat' }));
  });

  it('2014: no live spell clock ⇒ LOUD refusal + NO clock (no-clock law — manual-GM ender only)', () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue();

    for (const stored of [[], null, undefined]) {
      vi.clearAllMocks();
      runtimeState.getRuntimeValue.mockReturnValue(stored);

      armHolyAuraBlindedClock({ casterName: CASTER, blindedName: BLINDED, rules: '5e', campaignName });

      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        '[holyAura] blinded rider armed with NO clock — no live Holy Aura spell clock on the caster (manual-GM ender only; never fabricate):',
        { casterName: CASTER, blindedName: BLINDED },
      );
    }
    consoleError.mockRestore();
  });

  it('2014: spell clock at/past maturity this round ⇒ rounds clamped to 0 (fires at the next seam together with the spell)', () => {
    // End round 13, current round 14 — the spell's own clock is due NOW (its
    // turn seam hasn't drained it yet); the rider clamps to 0 and matures at
    // the same next seam (currentRound >= appliedRound + 0).
    const SPELL_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Holy Aura' }], appliedRound: 3, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    runtimeState.getRuntimeValue.mockReturnValue([SPELL_CLOCK]);
    combatData.getCurrentCombatRound.mockReturnValue(14);

    armHolyAuraBlindedClock({ casterName: CASTER, blindedName: BLINDED, rules: '5e', campaignName });

    expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 0, until: 'combat' }));
  });
});
