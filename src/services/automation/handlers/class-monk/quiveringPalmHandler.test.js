// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Main-lane contract for quiveringPalmHandler: handle() happy path (exact popup copy +
// targetEffects vibration-card write — the card shape pinned nowhere else in the
// cluster; the write runs through the REAL writeTargetEffectsBucket, deliberately
// unmocked per cluster convention — see release.test.js), the existingTarget modal
// path (stored vibration target beats current selection), the lastAttack precondition
// matrix (four refusal branches + three hit-acceptance branches of didLastAttackHit —
// including fixpass⚠#304's AC-unknown honest refusal and legal-AC-0 no-fallthrough
// acceptance; the saveResult:'success' arm is the happy-path fixture's), applyShockwave
// failed-save popup copy + vibration-clear write, half-damage-on-success math
// (owned here per saveDc.test.js header), and the applyRelease harmless-release
// popup (cleanup filter table → release.test.js).
// Seam map siblings: no-target + insufficient-resource refusals and cost/resource
// default writes → handle.test.js; cs:null ternary arm → nullContext.test.js; exact
// applyDamageToTarget args, diceDisplay and dice/rawDamage edges → shockwave.test.js;
// real DC-18 resolution → saveDc.test.js; addEntry rejection catches →
// catchCoverage.test.js, successCatch.test.js, errorPaths.test.js.
// Fully mocked with fixed roll fixtures — deterministic, stable rules contract.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyShockwave, applyRelease } from './quiveringPalmHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { rollExpression } from '../../../dice/diceRoller.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestMonk',
    level: 17,
    proficiencyBonus: 6,
    proficiency: 6,
    abilities: [
      { name: 'Strength', bonus: 2 },
      { name: 'Wisdom', bonus: 3 },
      { name: 'Dexterity', bonus: 2 },
    ],
    class: {
      class_levels: [{ level: 17, focus_points: 4 }],
    },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Quivering Palm',
    automation: {
      type: 'quivering_palm',
      casting_time: 'passive',
      cost: { amount: 3, resource: 'kiPoints' },
      trigger: 'action',
      damageExpression: '10d10',
      damageType: 'Necrotic',
      ...automation,
    },
  };
}

// Successful-preconditions router: no vibrations active, valid last Unarmed Strike hit,
// ki available. Anything else returns undefined (|| [] / ?? fallbacks engage upstream).
function okRuntime({ lastAttack } = {}) {
  return (_a, b, _c) => {
    if (_a === 'campaign' && b === 'quivering_palm') return null;
    if (_a === 'campaign' && b === 'lastAttack') return lastAttack ?? {
      attackerName: 'TestMonk',
      attackName: 'Unarmed Strike',
      saveResult: 'success',
    };
    if (b === 'kiPoints') return 5;
    return undefined;
  };
}

// ── Tests: handle() — first click, setting vibrations ─────────

describe('quiveringPalmHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Baseline (shockwave.test.js convention): live combat context with a selected
    // Goblin target — every handle() lane needs it; tests override only their seam.
    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'monster' }],
    });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
  });

  it('sets vibrations: success popup copy and targetEffects card are written', async () => {
    getRuntimeValue.mockImplementation(okRuntime());

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    // Canonical success popup copy for the whole cluster (siblings toContain this).
    expect(result.payload.description).toBe('Quivering Palm set on Goblin. Use the feature again to release the vibrations or trigger a shockwave.');
    // The vibration targetEffect card — shape owned here, asserted through the real
    // writeTargetEffectsBucket → mocked setRuntimeValue lane (cleanup filter shape is
    // pinned in release.test.js; card creation was unpinned until now).
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [{
      target: 'Goblin',
      source: 'Quivering Palm',
      option: 'Quivering Palm',
      effect: 'quivering_palm',
      value: null,
      duration: 'until_end',
      noOpportunityAttacks: false,
      saveType: null,
      condition: null,
    }], campaignName);
  });

  it('returns a modal when vibrations are already active, targeting the stored creature', async () => {
    getRuntimeValue.mockImplementation((_a, b, _c) => {
      if (_a === 'campaign' && b === 'quivering_palm') return 'Ogre';
      return undefined;
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('quiveringPalm');
    // Stored vibration target (Ogre) beats the currently-selected target (Goblin).
    expect(result.payload.targetName).toBe('Ogre');
    expect(result.payload.isRelease).toBe(false);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'TestMonk',
      description: 'Quivering Palm — Vibrations already active against Ogre. Use again to release or trigger shockwave.',
    }));
  });

  // didLastAttackHit refusal branches — each refusal must be inert (nothing written).
  // The AC-unknown row is the fixpass⚠#304 face: the retired `targetAc || 10`
  // fabrication ACCEPTED this record (15 >= fabricated 10); an unknown AC cannot
  // confirm a hit, so the gate refuses and nothing is fabricated.
  it.each([
    ['made by a different attacker', { attackerName: 'Goblin', attackName: 'Longsword' }, 'Last attack was not made by you'],
    ['not an Unarmed Strike', { attackerName: 'TestMonk', attackName: 'Longsword', total: 15, targetAc: 12 }, 'not an Unarmed Strike'],
    ['an Unarmed Strike that missed', { attackerName: 'TestMonk', attackName: 'Unarmed Strike', total: 8, targetAc: 15 }, 'did not hit'],
    ['an Unarmed Strike with no targetAc on record (AC unknown)', { attackerName: 'TestMonk', attackName: 'Unarmed Strike', total: 15 }, 'did not hit'],
  ])('refuses to set vibrations when the last attack was %s', async (_label, lastAttack, expectedPopup) => {
    getRuntimeValue.mockImplementation(okRuntime({ lastAttack }));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain(expectedPopup);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // didLastAttackHit acceptance branches beyond the happy path's saveResult:'success'
  // fixture: the explicit hit flag (beats AC math) and the total>=AC comparison.
  // The AC-0 row is the fixpass⚠#304 legal-0 face (PP48 law): the retired
  // `targetAc || 10` fell a LEGAL 0 through to 10 and REFUSED this hit (5 >= 10);
  // AC 0 is an authoritative AC and 5 >= 0 accepts.
  it.each([
    ['carries an explicit hit:true flag below the AC', { attackerName: 'TestMonk', attackName: 'Unarmed Strike', hit: true, total: 5, targetAc: 15 }],
    ['meets the AC on the attack total with no hit flag', { attackerName: 'TestMonk', attackName: 'Unarmed Strike', total: 15, targetAc: 15 }],
    ['meets a legal AC-0 target on the attack total with no hit flag', { attackerName: 'TestMonk', attackName: 'Unarmed Strike', total: 5, targetAc: 0 }],
  ])('sets vibrations when the last attack %s', async (_label, lastAttack) => {
    getRuntimeValue.mockImplementation(okRuntime({ lastAttack }));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('set on Goblin');
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'quivering_palm', 'Goblin', campaignName);
  });
});

// ── Tests: applyShockwave() ────────────────────────────────────

describe('quiveringPalmHandler.applyShockwave', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reports full damage on failed save and clears the vibration marker', async () => {
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue({
      promise: Promise.resolve({
        roll: 8,
        saveBonus: 2,
        total: 10,
        success: false,
      }),
    });
    rollExpression.mockReturnValue({ total: 55, rolls: [10, 10, 10, 10, 10, 5, 0, 0, 0, 0], modifier: 0 });

    const result = await applyShockwave(makeAction({
      damageExpression: '10d12',
      damageType: 'Force',
    }), makePlayerStats(), campaignName, 'Goblin');

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    // Popup copy lane: full-damage wording (exact applyDamageToTarget args and
    // rawDamage/finalDamage payload numbers are pinned in shockwave.test.js).
    expect(result.payload.description).toContain('CON save (DC 15)');
    expect(result.payload.description).toContain('<strong>Failure</strong>');
    expect(result.payload.description).toContain('Full damage');
    expect(result.payload.description).toContain('Force');
    expect(result.payload.success).toBe(false);
    // Failure pays FULL damage: finalDamage stays the rolled total — the
    // 'Full damage' wording label is independent of the number, so pin it.
    expect(result.payload.finalDamage).toBe(55);
    // Vibration marker must be cleared when the shockwave fires.
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'quivering_palm', null, campaignName);
  });

  it('returns half damage on successful save', async () => {
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue({
      promise: Promise.resolve({
        roll: 18,
        saveBonus: 2,
        total: 20,
        success: true,
      }),
    });
    // ODD total pins the Math.floor rounding: 55 → 27 (an even 50 → 25 would
    // also pass with a plain raw/2 or Math.round — floor is the contract).
    rollExpression.mockReturnValue({ total: 55, rolls: [6, 6, 6, 6, 6, 6, 6, 6, 6, 1], modifier: 0 });

    const result = await applyShockwave(makeAction({
      damageExpression: '10d12',
      damageType: 'Force',
    }), makePlayerStats(), campaignName, 'Goblin');

    // Half-on-save math owned here (saveDc.test.js header assigns it to this file).
    expect(result.payload.description).toContain('<strong>Success</strong>');
    expect(result.payload.description).toContain('Half damage');
    expect(result.payload.success).toBe(true);
    expect(result.payload.rawDamage).toBe(55);
    expect(result.payload.finalDamage).toBe(27);
  });
});

// ── Tests: applyRelease() ──────────────────────────────────────

describe('quiveringPalmHandler.applyRelease', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns a popup confirming harmless release', async () => {
    const result = await applyRelease(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    // Canonical release popup copy (release.test.js owns the cleanup filter table;
    // catchCoverage.test.js owns the L285 log catch).
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('Vibrations released harmlessly against Goblin.');
    expect(result.payload.isRelease).toBe(true);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'quivering_palm', null, campaignName);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      description: expect.stringContaining('released the vibrations harmlessly'),
    }));
  });
});
