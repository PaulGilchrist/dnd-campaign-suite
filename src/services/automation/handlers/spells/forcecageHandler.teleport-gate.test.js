// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// W19=A (owner ruling 2026-11-30) — Forcecage teleport-attempt gate pins.
// Book: teleport/interplanar exit forces a CHA save (success exits + te gone,
// failure wastes the use + te stays); ethereal travel is blocked outright.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { gateForcecageTeleportAttempt } from './forcecageHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as dataLoader from '../../../ui/dataLoader.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as combatData from '../../../encounters/combatData.js';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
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

vi.mock('../../../ui/dataLoader.js', () => ({
  loadSpells: vi.fn(async () => []),
}));

const campaignName = 'TestCampaign';

const caster = { name: 'Hero', rules: '5e' };

function cage(source, dc, overrides = {}) {
  return { target: 'Hero', effect: 'forcecage', source, dc, saveAbility: 'CHA', duration: '1 hour', ...overrides };
}

function seedEffects(effects) {
  runtimeState.getRuntimeValue.mockImplementation((key, k) => {
    if (k === 'targetEffects') return effects;
    return null;
  });
}

function mockTravelMode(mode) {
  const names = ['Misty Step', 'Dimension Door', 'Teleport', 'Word of Recall', 'Plane Shift', 'Etherealness'];
  dataLoader.loadSpells.mockImplementation(async () => names.map(name => ({ name, travel_mode: mode })));
}

function resolveSave(detail) {
  savePrompt.createSaveListener.mockImplementation(() => ({
    promptId: 'p-1',
    promise: Promise.resolve(detail),
  }));
}

const spell = (name) => ({ name, level: 4 });

function rowsByType(automationType) {
  return logService.addEntry.mock.calls
    .map(c => c[1])
    .filter(row => row && row.automationType === automationType);
}

beforeEach(() => {
  vi.resetAllMocks();
  logService.addEntry.mockImplementation(() => Promise.resolve());
  dataLoader.loadSpells.mockImplementation(async () => []);
});

describe('gateForcecageTeleportAttempt — arming face', () => {
  it.each([
    ['no forcecage te anywhere (empty bucket)', []],
    ['forcecage te on ANOTHER creature only', [{ target: 'Goblin', effect: 'forcecage', source: 'Vex', dc: 17 }]],
  ])('caster not in a cage — %s: null, zero disk reads, zero saves (non-caged cast untouched)', async (_label, effects) => {
    seedEffects(effects);
    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result).toBeNull();
    expect(dataLoader.loadSpells).not.toHaveBeenCalled();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
  });

  it('caged caster casting a NON-travel spell (Bless, no travel_mode row): passes ungated', async () => {
    seedEffects([cage('Vex', 17)]);
    dataLoader.loadSpells.mockImplementation(async () => [{ name: 'Bless' }]);
    const result = await gateForcecageTeleportAttempt(spell('Bless'), caster, campaignName);
    expect(result).toBeNull();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('unknown travel_mode byte is LOUD and never gates (fix-the-JSON law, cast proceeds)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    seedEffects([cage('Vex', 17)]);
    mockTravelMode('sidereal');
    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result).toBeNull();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.some(c => String(c[0]).includes('Unknown travel_mode'))).toBe(true);
    errSpy.mockRestore();
  });

  it('cage te without a numeric dc byte: LOUD, that cage forces no save, cast proceeds', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    seedEffects([cage('Vex', undefined)]);
    mockTravelMode('teleport');
    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result).toBeNull();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.some(c => String(c[0]).includes('no numeric dc byte'))).toBe(true);
    errSpy.mockRestore();
  });
});

describe('gateForcecageTeleportAttempt — ethereal lane (no save)', () => {
  it('Etherealness (travel_mode ethereal) inside a cage: blocked outright, refusal row, zero saves, te intact', async () => {
    seedEffects([cage('Vex', 17)]);
    mockTravelMode('ethereal');
    const result = await gateForcecageTeleportAttempt(spell('Etherealness'), caster, campaignName);
    expect(result?.automationPopup?.payload?.description).toContain('Ethereal Plane');
    expect(result?.automationPopup?.payload?.description).toContain('spell slot expended');
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    const refused = rowsByType('forcecage_ethereal_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0].description).toContain('blocking ethereal travel');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

describe('gateForcecageTeleportAttempt — CHA-save lane', () => {
  it('success: save staged with the te.dc byte + resolveOnDismiss opt-in, cast proceeds (null), own te removed, foreign te untouched, zero concentration writes, attempt + escape rows', async () => {
    const foreignOnCaster = { target: 'Hero', effect: 'bane_penalty', source: 'Witch' };
    const foreignCage = { target: 'Goblin', effect: 'forcecage', source: 'Vex', dc: 17 };
    const ownCage = cage('Vex', 17);
    seedEffects([foreignOnCaster, foreignCage, ownCage]);
    mockTravelMode('teleport');
    resolveSave({ success: true });

    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result).toBeNull();

    // save staged against the CASTER with the stored dc byte, CHA, indefinite.
    // resolveOnDismiss (GT-d=B): this gate is the only listener lane armed for
    // the dismissal channel — without the opt-in savePrompt parks forever.
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    const [cn, config] = savePrompt.createSaveListener.mock.calls[0];
    expect(cn).toBe(campaignName);
    expect(config).toMatchObject({
      targetName: 'Hero',
      saveType: 'CHA',
      saveDc: 17,
      dcSuccess: 'none',
      resolveOnDismiss: true,
    });
    expect(config.sourceName).toBe('Forcecage (Vex)');
    // Escape-gate linkage (backlog 2026-12-01 run F): identifies THIS cage's
    // te row so the consumerless rescue lane can stamp a lapsed advisory on
    // it when a replayed page wins the escape with the chain dead.
    expect(config.gateEffect).toEqual({ effect: 'forcecage', target: 'Hero', source: 'Vex' });

    // te write: own cage gone, foreign rows byte-untouched. The bucket still
    // holds survivors → whole-bucket POST, never the drain-to-evict DELETE.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
    const [tier, key, next] = runtimeState.setRuntimeValue.mock.calls[0];
    expect([tier, key]).toEqual(['campaign', 'targetEffects']);
    expect(next).toEqual([foreignOnCaster, foreignCage]);
    expect(runtimeState.deleteRuntimeKey).not.toHaveBeenCalled();

    // campaign rows both ways: attempt + escape
    expect(rowsByType('forcecage_teleport_attempt')).toHaveLength(1);
    const escapes = rowsByType('forcecage_teleport_escape');
    expect(escapes).toHaveLength(1);
    expect(escapes[0].description).toContain('not wasted');
    expect(escapes[0].description).toContain('cage remains for any other trapped creature');

    // fix#51 law: the gate never touches concentration machinery — the only
    // store write of the whole success lane is the one targetEffects removal.
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    expect(combatData.getCombatSummary).not.toHaveBeenCalled();
  });

  it('failure: cast nullified with refusal row (slot-wasted copy), te intact, zero te writes', async () => {
    const ownCage = cage('Vex', 17);
    seedEffects([ownCage]);
    mockTravelMode('teleport');
    resolveSave({ success: false });

    const result = await gateForcecageTeleportAttempt(spell('Dimension Door'), caster, campaignName);
    expect(result?.automationPopup?.payload?.name).toBe('Forcecage');
    expect(result?.automationPopup?.payload?.description).toContain('wastes the use');

    const refused = rowsByType('forcecage_teleport_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toBe('save_failed');
    expect(refused[0].description).toContain('spell slot expended');
    expect(refused[0].description).toContain('remains trapped');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

describe('gateForcecageTeleportAttempt — multi-cage', () => {
  it('two cages, both saves won: one prompt per cage at its OWN dc, both own cages removed, cast proceeds', async () => {
    seedEffects([cage('Vex', 15), cage('Morg', 18)]);
    mockTravelMode('teleport');
    resolveSave({ success: true });

    const result = await gateForcecageTeleportAttempt(spell('Teleport'), caster, campaignName);
    expect(result).toBeNull();
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
    expect(savePrompt.createSaveListener.mock.calls[0][1].saveDc).toBe(15);
    expect(savePrompt.createSaveListener.mock.calls[1][1].saveDc).toBe(18);
    // Both cages beaten — the drain empties the te bucket → drain-to-evict
    // DELETEs the campaign key (never a `[]` POST).
    expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(rowsByType('forcecage_teleport_escape')).toHaveLength(2);
  });

  it('two cages, first save LOST: nullified immediately — second cage never faces the attempt, nothing removed', async () => {
    seedEffects([cage('Vex', 15), cage('Morg', 18)]);
    mockTravelMode('teleport');
    resolveSave({ success: false });

    const result = await gateForcecageTeleportAttempt(spell('Teleport'), caster, campaignName);
    expect(result?.automationPopup).toBeTruthy();
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    const refused = rowsByType('forcecage_teleport_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0].description).toContain('Vex');
  });

  it.each([
    ['LOST', { success: false }, 'save_failed'],
    ['DISMISSED', { dismissed: true }, 'dismissed the escape save'],
  ])('two cages, WON then %s: nullified — the won cage STAYS (zero writes, no escape row)', async (label, secondOutcome, expectedReason) => {
    seedEffects([cage('Vex', 15), cage('Morg', 18)]);
    mockTravelMode('teleport');
    savePrompt.createSaveListener
      .mockImplementationOnce(() => ({ promptId: 'p-a', promise: Promise.resolve({ success: true }) }))
      .mockImplementationOnce(() => ({ promptId: 'p-b', promise: Promise.resolve(secondOutcome) }));

    const result = await gateForcecageTeleportAttempt(spell('Teleport'), caster, campaignName);
    expect(result?.automationPopup).toBeTruthy();
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(rowsByType('forcecage_teleport_escape')).toHaveLength(0);
    const refused = rowsByType('forcecage_teleport_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toBe(expectedReason);
    expect(refused[0].description).toContain('Morg');
  });
});

// GT-a=A (lane GY, owner ruling 2026-11-30) — teleport-escape CLOCKS the
// escapee leaves behind. imprisonTarget arms a {600,'rest'} pendingExpirations
// entry ON THE CAGE CASTER'S STORE (addExpiration keys off attackerName); the
// all-won success branch must cancel exactly that cage's entry for the
// escaping creature (SF3 cancelStarryFormClock shape) so the stale no-op can
// never early-sweep a same-caster re-cage of the SAME target.
describe('gateForcecageTeleportAttempt — GT-a=A escape clock cancel', () => {
  const clockEntry = (target, source, overrides = {}) => ({
    target,
    effects: [{ type: 'remove_target_effect', effectKey: 'forcecage', target, source }],
    appliedRound: 2,
    expiryRounds: 600,
    expireOnCreatureName: null,
    until: 'rest',
    ...overrides,
  });
  const foreignEffectEntry = () => ({
    target: 'Hero',
    effects: [{ type: 'remove_active_buff', buffName: 'Something Else' }],
    appliedRound: 3,
    expiryRounds: 100,
    until: 'combat',
  });

  function seedStores({ effects, pending = {} }) {
    runtimeState.getRuntimeValue.mockImplementation((key, k) => {
      if (k === 'targetEffects') return effects;
      if (k === 'pendingExpirations') return pending[key] ?? null;
      return null;
    });
  }

  it('planar-lane all won: save staged at the te dc, the defeated cage clock (source+target+forcecage-keyed) is cancelled on the caster store; foreign-target and foreign-effect entries byte-untouched', async () => {
    const own = cage('Vex', 15);
    const match = clockEntry('Hero', 'Vex');
    const foreignTarget = clockEntry('Goblin', 'Vex');
    const foreignEffect = foreignEffectEntry();
    seedStores({
      effects: [own],
      pending: { Vex: [match, foreignTarget, foreignEffect] },
    });
    mockTravelMode('planar');
    resolveSave({ success: true });

    const result = await gateForcecageTeleportAttempt(spell('Plane Shift'), caster, campaignName);
    expect(result).toBeNull();

    // planar travel gates exactly like teleport, at the cage's OWN stored dc.
    expect(savePrompt.createSaveListener.mock.calls[0][1].saveDc).toBe(15);

    // The te removal EVICTs the emptied bucket (drain-to-evict DELETE), then
    // ONE POST for the caster-store clock cancel (different stores — no
    // merged write possible, SF3 per-store idiom). The exact kept list proves
    // the stale Hero/Vex forcecage clock is GONE — a same-caster re-cage of
    // Hero can never be early-swept by it.
    expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(runtimeState.setRuntimeValue.mock.calls[0]).toEqual([
      'Vex', 'pendingExpirations', [foreignTarget, foreignEffect], campaignName,
    ]);
  });

  it('foreign CASTER stores are never opened for a write: only the defeated cage sources are swept', async () => {
    seedStores({
      effects: [cage('Vex', 15), cage('Morg', 18)],
      pending: {
        Vex: [clockEntry('Hero', 'Vex')],
        Morg: [clockEntry('Hero', 'Morg')],
        Witch: [clockEntry('Hero', 'Witch')],
      },
    });
    mockTravelMode('planar');
    resolveSave({ success: true });

    await gateForcecageTeleportAttempt(spell('Plane Shift'), caster, campaignName);

    const clockWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations');
    expect(clockWrites.map(c => c[0]).sort()).toEqual(['Morg', 'Vex']);
    // Witch's entry — same effectKey+target, DIFFERENT cage source — is byte-
    // untouched: no write was ever issued for that store.
    expect(clockWrites.find(c => c[0] === 'Witch')).toBeUndefined();
  });

  it('non-array/absent caster store is inert: te write only, zero clock writes (pre-GT bytes)', async () => {
    seedStores({ effects: [cage('Vex', 17)], pending: { Vex: null } });
    mockTravelMode('teleport');
    resolveSave({ success: true });

    await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);

    // te drain-to-evict DELETEs; the absent caster store fabricates no clock
    // write (and the Array.isArray guard keeps a null store from crashing the
    // escape — a throw here would kill the whole cast lane).
    expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

// GT-d=B (lane GY, owner ruling 2026-11-30) — DISMISS the gate's CHA prompt
// = declined the adjudication = abandoned the attempt. The savePrompt.js
// resolveOnDismiss opt-in feeds { dismissed: true } into the parked frame;
// the lane treats it as the lost-save branch (refused row + popup, te/clocks
// intact, slot already spent upstream). No indefinite park for this lane.
describe('gateForcecageTeleportAttempt — GT-d=B dismissal branch', () => {
  it('dismissed save: refused row (reason "dismissed the escape save") + popup, te intact, ZERO writes, no escape row', async () => {
    seedEffects([cage('Vex', 17)]);
    mockTravelMode('teleport');
    resolveSave({ dismissed: true });

    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result?.automationPopup?.payload?.name).toBe('Forcecage');
    expect(result?.automationPopup?.payload?.description).toContain('dismissed');
    expect(result?.automationPopup?.payload?.description).toContain('spell slot expended');

    const refused = rowsByType('forcecage_teleport_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toBe('dismissed the escape save');
    expect(refused[0].description).toContain('remains trapped');
    expect(rowsByType('forcecage_teleport_escape')).toHaveLength(0);
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

describe('travel_mode disk parity (JSON authority — migration legs parse from the row)', () => {
  const EXPECTED = {
    'Misty Step': 'teleport',
    'Dimension Door': 'teleport',
    'Teleport': 'teleport',
    'Word of Recall': 'teleport',
    'Plane Shift': 'planar',
    'Gate': 'planar',
    'Etherealness': 'ethereal',
  };

  for (const file of ['public/data/spells.json', 'public/data/2024/spells.json']) {
    it(`${file}: tagged rows carry EXACTLY the sanctioned spell->mode map, no other row carries travel_mode`, () => {
      const spells = JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8'));
      const tagged = spells.filter(s => s.travel_mode !== undefined);
      expect(tagged.map(s => s.name).sort()).toEqual(Object.keys(EXPECTED).sort());
      for (const row of tagged) {
        expect(row.travel_mode).toBe(EXPECTED[row.name]);
      }
    });
  }
});