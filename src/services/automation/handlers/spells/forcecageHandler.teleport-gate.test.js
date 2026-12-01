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
import storage from '../../../ui/storage.js';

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
  it('no forcecage te anywhere: null, zero disk reads, zero saves (non-caged cast untouched)', async () => {
    seedEffects([]);
    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result).toBeNull();
    expect(dataLoader.loadSpells).not.toHaveBeenCalled();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
  });

  it('forcecage te on ANOTHER creature only: null, zero disk reads (gate is caster-scoped)', async () => {
    seedEffects([{ target: 'Goblin', effect: 'forcecage', source: 'Vex', dc: 17 }]);
    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result).toBeNull();
    expect(dataLoader.loadSpells).not.toHaveBeenCalled();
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
  it('success: save staged with the te.dc byte, cast proceeds (null), own te removed, foreign te untouched, zero concentration writes, attempt + escape rows', async () => {
    const foreignOnCaster = { target: 'Hero', effect: 'bane_penalty', source: 'Witch' };
    const foreignCage = { target: 'Goblin', effect: 'forcecage', source: 'Vex', dc: 17 };
    const ownCage = cage('Vex', 17);
    seedEffects([foreignOnCaster, foreignCage, ownCage]);
    mockTravelMode('teleport');
    resolveSave({ success: true });

    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result).toBeNull();

    // save staged against the CASTER with the stored dc byte, CHA, indefinite
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    const [cn, config] = savePrompt.createSaveListener.mock.calls[0];
    expect(cn).toBe(campaignName);
    expect(config).toMatchObject({ targetName: 'Hero', saveType: 'CHA', saveDc: 17, dcSuccess: 'none' });
    expect(config.sourceName).toBe('Forcecage (Vex)');
    // Escape-gate linkage (backlog 2026-12-01 run F): identifies THIS cage's
    // te row so the consumerless rescue lane can stamp a lapsed advisory on
    // it when a replayed page wins the escape with the chain dead.
    expect(config.gateEffect).toEqual({ effect: 'forcecage', target: 'Hero', source: 'Vex' });

    // te write: own cage gone, foreign rows byte-untouched
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
    const [tier, key, next] = runtimeState.setRuntimeValue.mock.calls[0];
    expect([tier, key]).toEqual(['campaign', 'targetEffects']);
    expect(next).toEqual([foreignOnCaster, foreignCage]);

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
    expect(storage.set).not.toHaveBeenCalled();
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
    expect(refused[0].description).toContain('spell slot expended');
    expect(refused[0].description).toContain('remains trapped');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('planar lane (Plane Shift, travel_mode planar) forces the same save at the te dc', async () => {
    seedEffects([cage('Vex', 15)]);
    mockTravelMode('planar');
    resolveSave({ success: true });
    const result = await gateForcecageTeleportAttempt(spell('Plane Shift'), caster, campaignName);
    expect(result).toBeNull();
    expect(savePrompt.createSaveListener.mock.calls[0][1].saveDc).toBe(15);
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

  it('two cages, WON then LOST: nullified and even the won cage STAYS (the creature never left)', async () => {
    seedEffects([cage('Vex', 15), cage('Morg', 18)]);
    mockTravelMode('teleport');
    savePrompt.createSaveListener
      .mockImplementationOnce(() => ({ promptId: 'p-a', promise: Promise.resolve({ success: true }) }))
      .mockImplementationOnce(() => ({ promptId: 'p-b', promise: Promise.resolve({ success: false }) }));

    const result = await gateForcecageTeleportAttempt(spell('Word of Recall'), caster, campaignName);
    expect(result?.automationPopup).toBeTruthy();
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(rowsByType('forcecage_teleport_escape')).toHaveLength(0);
    const refused = rowsByType('forcecage_teleport_refused');
    expect(refused).toHaveLength(1);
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

  it('all won: the defeated cage clock (source+target+forcecage-keyed) is cancelled on the caster store; foreign-target and foreign-effect entries byte-untouched', async () => {
    const own = cage('Vex', 17);
    const match = clockEntry('Hero', 'Vex');
    const foreignTarget = clockEntry('Goblin', 'Vex');
    const foreignEffect = foreignEffectEntry();
    seedStores({
      effects: [own],
      pending: { Vex: [match, foreignTarget, foreignEffect] },
    });
    mockTravelMode('teleport');
    resolveSave({ success: true });

    const result = await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);
    expect(result).toBeNull();

    // The te removal EVICTs the emptied bucket (drain-to-evict DELETE), then
    // ONE POST for the caster-store clock cancel (different stores — no
    // merged write possible, SF3 per-store idiom).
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

  it('re-cage after escape is NOT early-swept: post-escape the store holds no stale forcecage/Hero entry, so the fresh same-source arm is the only one present', async () => {
    seedStores({
      effects: [cage('Vex', 17)],
      pending: { Vex: [clockEntry('Hero', 'Vex'), clockEntry('Goblin', 'Vex')] },
    });
    mockTravelMode('teleport');
    resolveSave({ success: true });

    await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);

    const [, , kept] = runtimeState.setRuntimeValue.mock.calls.find(c => c[0] === 'Vex');
    // Simulate the immediate re-cage arm (addExpiration appends to the store
    // as-is): the new entry must be the ONLY forcecage clock for Hero.
    const fresh = clockEntry('Hero', 'Vex', { appliedRound: 9 });
    const finalStore = [...kept, fresh];
    const heroForcecageClocks = finalStore.filter(en => en.target === 'Hero'
      && en.effects.some(ef => ef.type === 'remove_target_effect' && ef.effectKey === 'forcecage'));
    expect(heroForcecageClocks).toEqual([fresh]);
  });

  it('non-array/absent caster store is inert: te write only, zero clock writes (pre-GT bytes)', async () => {
    seedStores({ effects: [cage('Vex', 17)], pending: { Vex: null } });
    mockTravelMode('teleport');
    resolveSave({ success: true });

    await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);

    // te drain-to-evict DELETEs; the absent caster store fabricates no clock write.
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

  it('the gate arms its listener with the resolveOnDismiss opt-in (the ONLY lane flagged for it)', async () => {
    seedEffects([cage('Vex', 17)]);
    mockTravelMode('teleport');
    resolveSave({ success: true });

    await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);

    expect(savePrompt.createSaveListener.mock.calls[0][1].resolveOnDismiss).toBe(true);
  });

  it('two cages, WON then DISMISSED: nullified — the won cage STAYS (zero te/clock writes, the creature never left)', async () => {
    const own = [cage('Vex', 15), cage('Morg', 18)];
    seedEffects(own);
    mockTravelMode('teleport');
    savePrompt.createSaveListener
      .mockImplementationOnce(() => ({ promptId: 'p-a', promise: Promise.resolve({ success: true }) }))
      .mockImplementationOnce(() => ({ promptId: 'p-b', promise: Promise.resolve({ dismissed: true }) }));

    const result = await gateForcecageTeleportAttempt(spell('Teleport'), caster, campaignName);
    expect(result?.automationPopup).toBeTruthy();
    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(rowsByType('forcecage_teleport_escape')).toHaveLength(0);
    const refused = rowsByType('forcecage_teleport_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toBe('dismissed the escape save');
    expect(refused[0].description).toContain('Morg');
  });

  it('dismissed is NOT a failed roll: no success byte is read, the save_lapsed/unresolved distinction holds', async () => {
    // A dismissed detail carries no `success` field at all — the lane branches
    // on `dismissed === true` BEFORE the success check, so the refused row is
    // the dismissal copy, never the save_failed copy.
    seedEffects([cage('Vex', 17)]);
    mockTravelMode('teleport');
    resolveSave({ dismissed: true });

    await gateForcecageTeleportAttempt(spell('Misty Step'), caster, campaignName);

    expect(rowsByType('forcecage_teleport_refused')[0].reason).not.toBe('save_failed');
    const attempt = rowsByType('forcecage_teleport_attempt');
    expect(attempt).toHaveLength(1);
  });
});

describe('travel_mode disk parity (JSON authority — migration legs parse from the row)', () => {  const EXPECTED = {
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
