// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:10:16
// fearHandler.saveDc lane (#1910 of the fear pair) — SP-045 regression guard:
// Fear's cone saves must resolve the caster's spell save DC through the LIVE
// buildSaveDc chain (data automation saveDc 'spell_save_dc' -> spellAbilities
// .saveDc, else 8+spellMod+prof -> DC 17), never the silent DC-10 fallback.
// This file runs the REAL buildSaveDc (savePrompt.js partially mocked via
// importActual — only createSaveListener is faked). NEVER stub buildSaveDc here.
//
// Owned here (unique coverage):
//   • data declaration: saveDc 'spell_save_dc' in BOTH dual-ruleset spells.json files
//   • DC propagation from one live cast to every sink: createSaveListener,
//     storeSpellLastAttack, addConcentration, the fear_end_on_los te row
//     (asserted at writeTargetEffectsBucket — the writer's own contract lives
//     in combat/conditions/targetEffectsBucket.test.js), and the ability_use
//     log text
//   • source discrimination at the handler seam: an explicit
//     spellAbilities.saveDc (19) beats 8+mod+prof recomputation (17) —
//     makePlayerStats' 17 == 8+3+6 by coincidence, so only a discriminating
//     config proves the playerStats passthrough
//
// Owned elsewhere (NOT duplicated here):
//   • fearHandler.test.js (#1911): the rest of handle() with buildSaveDc
//     STUBBED — target selection, exact prompt shape, condition/te writes
//     (full row shape), backstop expiry, popups, immunity-gate consultation
//   • common/savePrompt.test.js: buildSaveDc arithmetic branches —
//     recomputation when saveDc is absent, numeric passthrough, no-saveDc ->
//     DC 10 + loud '[buildSaveDc]' console.error sentinel, null playerStats
//
// The real isConditionImmune2024 oracle runs unmocked: with no roster it
// returns false before any I/O (roster-miss short-circuit), so every test
// deterministically exercises the gate-false face.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', async () => {
  const actual = await vi.importActual('../../common/savePrompt.js');
  return {
    ...actual,
    createSaveListener: vi.fn(() => ({
      promptId: 'fear-prompt',
      promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
    })),
  };
});

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => []),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectsBucket.js', () => ({
  writeTargetEffectsBucket: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { set: vi.fn(() => Promise.resolve()) },
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './fearHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { createSaveListener } from '../../common/savePrompt.js';
import { storeSpellLastAttack } from '../../common/damageRollback.js';
import { addEntry } from '../../../ui/logService.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const casterName = 'DivinationWizard';

function makePlayerStats() {
  return {
    name: casterName,
    level: 20,
    // NB: 8 + modifier(3) + proficiency(6) == spellAbilities.saveDc(17) by
    // coincidence — the discrimination test below uses split values.
    proficiency: 6,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    spellAbilities: { saveDc: 17, modifier: 3 },
  };
}

function makeCombatContext() {
  return {
    creatures: [
      { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32 },
      { name: casterName },
    ],
    players: [{ name: casterName }],
    placedItems: [],
  };
}

function readFearAutomation(dataFile) {
  const spells = JSON.parse(readFileSync(resolve(process.cwd(), dataFile), 'utf8'));
  return spells.find((s) => s.name === 'Fear')?.automation;
}

// ── Tests ──────────────────────────────────────────────────────

describe('SP-045 Fear save DC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => { });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    'public/data/2024/spells.json',
    'public/data/spells.json',
  ])('automation in %s declares saveDc "spell_save_dc" for Fear', (dataFile) => {
    const automation = readFearAutomation(dataFile);
    expect(automation).toBeDefined();
    expect(automation.type).toBe('fear');
    expect(automation.saveDc).toBe('spell_save_dc');
  });

  it('propagates the resolved DC (17) to every sink: prompt, lastAttack, concentration, te row, ability_use log', async () => {
    getCombatContext.mockResolvedValue(makeCombatContext());
    const automation = readFearAutomation('public/data/2024/spells.json');

    await handle(
      { name: 'Fear', automation },
      makePlayerStats(),
      campaignName,
      null,
    );

    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      targetName: 'Thug 1',
      saveType: 'WIS',
      saveDc: 17,
    }));
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      saveDc: 17,
    }));
    expect(addConcentration).toHaveBeenCalledWith(expect.any(Object), casterName, 'Fear', 17);
    // The fear_end_on_los te row carries the resolved DC (the full row shape
    // is #1911's pin; this lane pins the VALUE).
    expect(writeTargetEffectsBucket).toHaveBeenCalledWith(
      [expect.objectContaining({ target: 'Thug 1', effect: 'fear_end_on_los', dc: 17 })],
      campaignName,
    );
    const abilityEntry = addEntry.mock.calls.find(c => c[1].type === 'ability_use');
    expect(abilityEntry[1].description).toContain('DC 17');
    // Live disk data must never hit the DC-10 fallback sentinel.
    expect(console.error.mock.calls.filter(c => String(c[0]).includes('[buildSaveDc]')).length).toBe(0);
  });

  it('source discrimination: an explicit spellAbilities.saveDc beats 8+mod+prof recomputation at the handler seam', async () => {
    getCombatContext.mockResolvedValue(makeCombatContext());
    const automation = readFearAutomation('public/data/2024/spells.json');

    // saveDc 19 present; 8+3+6 would be 17 — a mangled passthrough (e.g.
    // spellAbilities.saveDc dropped) lands 17 and fails here.
    const stats = { ...makePlayerStats(), spellAbilities: { saveDc: 19, modifier: 3 } };
    await handle({ name: 'Fear', automation }, stats, campaignName, null);

    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ saveDc: 19 }));
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({ saveDc: 19 }));
    expect(console.error.mock.calls.filter(c => String(c[0]).includes('[buildSaveDc]')).length).toBe(0);
  });
});
