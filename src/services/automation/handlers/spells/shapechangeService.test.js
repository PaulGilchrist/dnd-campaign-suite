// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * shapechangeService.test.js — application lane for shapechange (pair:
 * shapechangeHandler.test.js — the handler is a pure gate/payload-builder with
 * ZERO writes; THIS lane owns all application semantics).
 *
 * confirmShapechangeTransform: stat swap (merge, not replace), first-form THP
 * anchor, concentration stamp, pendingExpirations arm, targetEffects push
 * (incl polymorph-family cleanup). revertShapechange (+ private
 * revertShapechangeTempHp, tested through it): restore originals, drain
 * te/expiry, settle the THP buffer.
 *
 * Production callers (grep-verified): confirmShapechangeTransform ←
 * CharSheet.jsx, CreatureTargetPopups.jsx; revertShapechange ← CreatureCard.jsx
 * (badge removal), useInitiativeEffects.js (new-initiative seam),
 * clearExpirationEffects.js (expiry router).
 *
 * DURATION POLICY (owner law 2026-11-29, AGENTS.md): "Concentration, up to
 * 1 hour" arms a FINITE clock at 1 round = 6 seconds — expiryRounds: 600 +
 * until: 'rest' (canonical sweepClassForRounds derivation). The count matures
 * at round seams; the 'rest' marker drains EARLY at short/long-rest seams (an
 * initiative roll never claims an hour-scale clock). The seam matrix
 * (entryDrainsAtSweepSeam / sweepCombatScopedExpirations) is pinned in
 * expirationQueue.test.js + the drain-matrix lanes; here we pin ONLY the
 * contract that the SERVICE-ARMED entry is consumed correctly by the real
 * queue, plus the armed shape itself in exact bytes.
 *
 * ANTI-CLOBBER (polymorph #1937 recast-snapshot-clobber PROD BUG class):
 * isFormChange guards on creature.shapechangeOriginal presence — originals,
 * first-form THP, concentration and the expiry anchor survive every later
 * confirm, and a flagless recast on an already-transformed creature FOLDS
 * INTO the form-change path (the guard is state-derived, not flag-derived).
 * Pinned below; a regression to clobber fails loudly.
 *
 * abilities-ARRAY inspection (polymorph #prod-bug class): the service NEVER
 * reads playerStats.abilities — the DC chain is spellAbilities?.saveDc ||
 * 8 + proficiency, so the `.CON?.bonus` object-access bug class is ABSENT.
 * makePlayerStats keeps the prod-fidelity ARRAY shape (public/campaigns/
 * test-campaign/*.json) so the absence claim stays honest against real data.
 *
 * HONEST LOG (ruling run2#2529 — FIXED): revertShapechange logs "reverts to
 * their normal form" ONLY when the creature actually reverted (changed=true);
 * the never-shapechanged face emits NO reversion claim. Pinned in the
 * idempotent lane. (revertShapechangeTempHp still runs unconditionally but is
 * a zero-write no-op on that face — no buffer, no tracked currentHitPoints.)
 *
 * Turn-based only: no timers in this lane's source or tests.
 */

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
  getCurrentCombatRound: vi.fn(() => 5),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { get: vi.fn(), set: vi.fn(() => Promise.resolve()) },
}));

// ── Imports ────────────────────────────────────────────────────────

import { confirmShapechangeTransform, revertShapechange } from './shapechangeService.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeObject, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { processExpirationList } from '../../../rules/effects/expirationQueue.js';

// ── Helpers ────────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const casterName = 'Wizard1';
const targetName = 'Goblin';

const form = {
  name: 'Elephant',
  index: 'elephant',
  size: 'Large',
  hit_points: 59,
  armor_class: 12,
  speed: '40 ft.',
  challenge_rating: '4',
  type: 'beast',
};

// Prod-fidelity ARRAY abilities shape (see header: abilities-ARRAY inspection).
// Do not reshape to an object — the array is what makes the "no .CON?.bonus bug
// class" claim honest against real character JSON.
function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 12,
    proficiency: 5,
    abilities: [
      { name: 'Constitution', baseScore: 14, featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0, bonus: 2 },
      { name: 'Wisdom', baseScore: 18, featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0, bonus: 4 },
    ],
    ...overrides,
  };
}

const confirmArgs = (overrides = {}) => ({
  targetName,
  form,
  casterName,
  spell: { name: 'Shapechange' },
  playerStats: makePlayerStats(),
  campaignName,
  ...overrides,
});

let cs; // shared combat context, pinned by identity in the pins below

function defaultMocks() {
  vi.clearAllMocks();
  cs = {
    creatures: [
      { name: targetName, type: 'monster', currentHp: 5, maxHp: 7, ac: 15, speed: 30 },
      { name: casterName, type: 'player' },
    ],
  };
  getCombatContext.mockResolvedValue(cs);
  getRuntimeValue.mockImplementation((key, subKey) => {
    if (key === 'campaign' && subKey === 'targetEffects') return [];
    if (key === casterName && subKey === 'pendingExpirations') return [];
    return undefined;
  });
}

// ── confirmShapechangeTransform — first transform ────────────────

describe('shapechangeService.confirmShapechangeTransform — first transform', () => {
  beforeEach(defaultMocks);

  it('returns no_target and performs ZERO writes when the creature is missing', async () => {
    getCombatContext.mockResolvedValue({ creatures: [{ name: casterName, type: 'player' }] });
    expect(await confirmShapechangeTransform(confirmArgs({ targetName: 'MissingCreature' }))).toEqual({ ok: false, reason: 'no_target' });
    expect(storage.set).not.toHaveBeenCalled();
    expect(setRuntimeObject).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
  });

  it('swaps the stat block IN PLACE (merge, not replace), snapshots originals, anchors first-form THP, persists by identity, returns ok', async () => {
    cs.creatures[0].conditions = ['prone'];
    expect(await confirmShapechangeTransform(confirmArgs())).toEqual({ ok: true });

    const creature = cs.creatures[0];
    expect(creature.maxHp).toBe(59);
    expect(creature.ac).toBe(12);
    expect(creature.speed).toBe('40 ft.');
    expect(creature.currentHp).toBe(5); // merge semantics: current HP carries through
    expect(creature.conditions).toEqual(['prone']);
    expect(creature.shapechangeOriginal).toEqual({ maxHp: 7, ac: 15, speed: 30 });
    expect(creature.shapechangeSource).toBe(casterName);
    expect(creature.shapechangeForm).toEqual({
      name: 'Elephant', index: 'elephant', size: 'Large', hitPoints: 59,
      armorClass: 12, speed: '40 ft.', challengeRating: '4', type: 'beast',
    });
    expect(creature.formName).toBe('Elephant');
    // SP-103: the first-form THP buffer is anchored once, in one batched write
    // (RAW: THP equal to the Hit Points of the FIRST form — never re-granted).
    expect(setRuntimeObject).toHaveBeenCalledWith(targetName, { tempHp: 59, shapechangeTempHp: 59 }, campaignName);
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, campaignName);
  });

  it('incomplete form: missing hit_points defaults to 0, armor_class to 10, THP anchor rides the 0', async () => {
    const incompleteForm = { name: 'Wolf', speed: '40 ft.', challenge_rating: '1/8', type: 'beast' };
    await confirmShapechangeTransform(confirmArgs({ form: incompleteForm }));
    expect(cs.creatures[0].maxHp).toBe(0);
    expect(cs.creatures[0].ac).toBe(10);
    // Honest pin: the first-form THP anchor is the ( defaulted ) form HP, not the old HP.
    expect(setRuntimeObject).toHaveBeenCalledWith(targetName, { tempHp: 0, shapechangeTempHp: 0 }, campaignName);
  });

  it('cleans the polymorph family + the target\'s own shapechange te (scalar OR array-target row), keeps unrelated effects, pushes the new entry (replace, not stack)', async () => {
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [
        { target: targetName, effect: 'polymorph', source: 'OldCaster' },
        { target: targetName, effect: 'true_polymorph', source: 'OldCaster' },
        { target: targetName, effect: 'shapechange', source: 'OldCaster' },
        // Array-target row resolving to the target via first entry — must ALSO be cleaned.
        { target: [targetName, 'ally'], effect: 'polymorph', source: 'OldCaster' },
        { target: 'Orc', effect: 'shapechange', source: 'Other' },
      ];
      if (key === casterName && subKey === 'pendingExpirations') return [];
      return undefined;
    });
    await confirmShapechangeTransform(confirmArgs());
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign', 'targetEffects',
      [
        { target: 'Orc', effect: 'shapechange', source: 'Other' },
        { target: targetName, source: casterName, effect: 'shapechange', duration: 'concentration', formName: 'Elephant' },
      ],
      campaignName, true,
    );
  });

  it('SP-103: concentration DC = the cached spellAbilities.saveDc verbatim; a corrupt row (no saveDc) is refused loudly with ZERO stamp; spell name falls back to the literal "Shapechange"', async () => {
    // Corrupt row first (no cached saveDc): the builder caches saveDc for
    // EVERY spellcaster, so absence is corrupt-only — Class A (gated item 2):
    // the retired `|| 8 + (proficiency || 2)` tail (which fabricated 13 = 8+5)
    // is struck → loud refusal, ZERO stamp.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await confirmShapechangeTransform(confirmArgs({ spell: {} }));
      expect(addConcentration).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }

    // Fresh combat context: without it the second confirm would fold into the
    // form-change path (shapechangeOriginal now present) and skip the stamp.
    defaultMocks();
    await confirmShapechangeTransform(confirmArgs({ playerStats: makePlayerStats({ spellAbilities: { saveDc: 17 } }) }));
    expect(addConcentration).toHaveBeenCalledWith(cs, casterName, 'Shapechange', 17); // caster WIS DC, not CON math
  });

  it('skips concentration entirely when the caster is not in combat', async () => {
    getCombatContext.mockResolvedValue({ creatures: [{ name: targetName, type: 'monster', currentHp: 5, maxHp: 7, ac: 15, speed: 30 }] });
    await confirmShapechangeTransform(confirmArgs());
    expect(addConcentration).not.toHaveBeenCalled();
  });

  it('DURATION POLICY (owner-law 2026-11-29): arms the FINITE backstop — expiryRounds 600 + until:rest — replacing ONLY the target\'s own shapechange expiration; other targets/types untouched', async () => {
    // AGENTS.md Duration policy: authored durations store as a finite round
    // count converted at 1 round = 6 seconds PLUS the class DERIVED via the
    // canonical sweepClassForRounds (600 ⇒ 'rest': a short rest or long rest
    // drains it even before the count matures — a new initiative roll NEVER
    // does; lane D ladder flip — whichever seam hits first wins). The retired
    // Infinity sentinel and the pre-policy hours×600 laundering are both
    // gone; concentration stays concentration (the break machinery in
    // stampShapechangeConcentration is the real ender, MA-1215).
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [];
      if (key === casterName && subKey === 'pendingExpirations') return [
        { target: targetName, effects: [{ type: 'shapechange' }], expiryRounds: 10 },
        { target: 'Orc', effects: [{ type: 'polymorph' }], expiryRounds: 5 },
      ];
      return undefined;
    });
    await confirmShapechangeTransform(confirmArgs());
    expect(getCurrentCombatRound).toHaveBeenCalledWith(campaignName);
    const orc = { target: 'Orc', effects: [{ type: 'polymorph' }], expiryRounds: 5 };
    expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [
      orc,
      { target: targetName, effects: [{ type: 'shapechange' }], appliedRound: 5, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
    ], campaignName);
  });

  it('DURATION POLICY legs: the SERVICE-ARMED clock is SILENT through appliedRound+599 and matures exactly at appliedRound+600', async () => {
    // appliedRound 5 ⇒ maturity at round 605. Through 604 the queue MUST
    // retain the entry untouched and silent (no loud corrupt-entry warning).
    // The seam matrix (entryDrainsAtSweepSeam / sweepCombatScopedExpirations)
    // is pinned in expirationQueue.test.js + the drain-matrix lanes; this lane
    // pins ONLY the contract that the row the service arms is consumed
    // correctly by the real queue.
    await confirmShapechangeTransform(confirmArgs());
    const armed = vi.mocked(setRuntimeValue).mock.calls
      .filter(c => c[1] === 'pendingExpirations').pop()[2];
    expect(armed).toHaveLength(1);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const held = processExpirationList(armed, 604, casterName, campaignName, 'Nobody');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(held).toEqual({ processed: armed, expiredCount: 0, changed: false });

    // Maturity seam: the round clock drains the entry (anchor left unmatched
    // — expireOnCreatureName is null, so only the COUNT can expire it).
    expect(processExpirationList(armed, 605, casterName, campaignName, 'Nobody'))
      .toEqual({ processed: [], expiredCount: 1, changed: true });
  });

  it('logs the cast as ONE save_result with the exact full description (CR included)', async () => {
    await confirmShapechangeTransform(confirmArgs());
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: casterName,
      rollType: 'save-shapechange',
      targetName,
      saveDc: 0,
      saveType: 'WIS',
      success: false,
      description: 'Goblin uses Shapechange to transform into Elephant (CR 4) cast by Wizard1.',
    });
  });
});

// ── confirmShapechangeTransform — SP-103 form change ─────────────

describe('shapechangeService.confirmShapechangeTransform — SP-103 form change', () => {
  const secondForm = {
    name: 'Panther', index: 'panther', size: 'Medium', hit_points: 41,
    armor_class: 12, speed: '50 ft.', challenge_rating: '1/4', type: 'beast',
  };

  let tcs; // transformed combat context

  function transformedMocks() {
    defaultMocks();
    tcs = {
      creatures: [
        {
          name: targetName, type: 'monster', currentHp: 5, maxHp: 59, ac: 12, speed: '40 ft.',
          shapechangeOriginal: { maxHp: 7, ac: 15, speed: 30 },
          shapechangeSource: casterName,
          shapechangeForm: { name: 'Elephant' }, formName: 'Elephant',
          concentration: { spell: 'Shapechange', dc: 13 },
        },
        { name: casterName, type: 'player' },
      ],
    };
    getCombatContext.mockResolvedValue(tcs);
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [{ target: targetName, source: casterName, effect: 'shapechange', formName: 'Elephant' }];
      if (key === casterName && subKey === 'pendingExpirations') return [{ target: targetName, effects: [{ type: 'shapechange' }], appliedRound: 2, expiryRounds: 600, until: 'rest' }];
      return undefined;
    });
  }

  beforeEach(transformedMocks);

  it('ANTI-CLOBBER vs polymorph #1937: form change swaps stats ONLY — originals untouched, no THP/concentration/expiry re-grant', async () => {
    const result = await confirmShapechangeTransform(confirmArgs({ form: secondForm, formChange: true }));
    expect(result).toEqual({ ok: true });
    const creature = tcs.creatures[0];
    expect(creature.maxHp).toBe(41);
    expect(creature.ac).toBe(12);
    expect(creature.speed).toBe('50 ft.');
    expect(creature.formName).toBe('Panther');
    // The #1937 polymorph defect overwrote the snapshot with beast-form values on
    // recast; shapechange guards on shapechangeOriginal (animalShapes isFirstTransform
    // twin). If prod regresses to clobber, this pin fails.
    expect(creature.shapechangeOriginal).toEqual({ maxHp: 7, ac: 15, speed: 30 });
    // Nothing is re-granted on a form change: first-form THP, concentration and
    // the expiry clock all stay anchored to the original cast (RAW: THP never re-granted).
    expect(setRuntimeObject).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(vi.mocked(setRuntimeValue).mock.calls.filter(call => call[1] === 'pendingExpirations')).toHaveLength(0);
  });

  it('form-change side effects: logs ONE ability_use (no save_result) and replaces the shapechange te formName (not stack)', async () => {
    await confirmShapechangeTransform(confirmArgs({ form: secondForm, formChange: true }));
    const entries = vi.mocked(addEntry).mock.calls.map(c => c[1]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      type: 'ability_use',
      characterName: targetName,
      abilityName: 'Shapechange',
      description: 'Goblin shape-shifts into Panther (CR 1/4) using Shapechange. No spell slot expended.',
    });
    const effectsCall = vi.mocked(setRuntimeValue).mock.calls.find(call => call[0] === 'campaign' && call[1] === 'targetEffects');
    expect(effectsCall[2]).toEqual([{ target: targetName, source: casterName, effect: 'shapechange', duration: 'concentration', formName: 'Panther' }]);
  });

  it('refuses an unpaid form-change confirm when never transformed (not_shapechanged, zero writes)', async () => {
    defaultMocks();
    expect(await confirmShapechangeTransform(confirmArgs({ formChange: true }))).toEqual({ ok: false, reason: 'not_shapechanged' });
    expect(setRuntimeObject).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('a flagless recast on an already-transformed creature FOLDS INTO the form-change path (guard, not flag)', async () => {
    // isFormChange derives from state (shapechangeOriginal presence), not the formChange
    // flag: a flagless second confirm must never re-run first-transform side effects.
    // (The full form-change pin set lives in the flagged lanes above.)
    const result = await confirmShapechangeTransform(confirmArgs({ form: secondForm }));
    expect(result).toEqual({ ok: true });
    expect(tcs.creatures[0].maxHp).toBe(41);
    expect(tcs.creatures[0].shapechangeOriginal).toEqual({ maxHp: 7, ac: 15, speed: 30 });
    expect(setRuntimeObject).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
  });
});

// ── revertShapechange (+ private revertShapechangeTempHp) ─────────

describe('shapechangeService.revertShapechange', () => {
  let rcs; // revert combat summary

  beforeEach(() => {
    vi.clearAllMocks();
    rcs = {
      creatures: [{
        name: targetName, type: 'monster', currentHp: 5, maxHp: 59, ac: 12, speed: '40 ft.',
        shapechangeSource: casterName, shapechangeOriginal: { maxHp: 7, ac: 15, speed: 30 },
        shapechangeForm: { name: 'Elephant' }, formName: 'Elephant',
      }],
    };
    getCombatSummary.mockReturnValue(rcs);
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [{ target: targetName, source: casterName, effect: 'shapechange', formName: 'Elephant' }];
      if (key === targetName && subKey === 'shapechangeTempHp') return 59;
      if (key === targetName && subKey === 'tempHp') return 59;
      if (key === casterName && subKey === 'pendingExpirations') return [{ target: targetName, effects: [{ type: 'shapechange' }], expiryRounds: 600, until: 'rest' }];
      return undefined;
    });
  });

  it('full revert: restores originals, clears every shapechange field, persists by identity, logs exactly once', () => {
    expect(revertShapechange(targetName, campaignName)).toBe(true);
    const creature = rcs.creatures[0];
    expect(creature.maxHp).toBe(7);
    expect(creature.ac).toBe(15);
    expect(creature.speed).toBe(30);
    expect(creature.shapechangeSource).toBeUndefined();
    expect(creature.shapechangeOriginal).toBeUndefined();
    expect(creature.shapechangeForm).toBeUndefined();
    expect(creature.formName).toBeUndefined();
    expect(storage.set).toHaveBeenCalledWith('combatSummary', rcs, campaignName);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(rcs, campaignName);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: targetName,
      abilityName: 'Shapechange',
      description: 'Goblin reverts to their normal form.',
    });
  });

  it('removes the shapechange targetEffect (exact kept set, skipSync=true)', () => {
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [
        { target: targetName, source: casterName, effect: 'shapechange' },
        { target: 'Orc', source: casterName, effect: 'hex' },
      ];
      if (key === targetName && subKey === 'shapechangeTempHp') return 59;
      if (key === targetName && subKey === 'tempHp') return 59;
      if (key === casterName && subKey === 'pendingExpirations') return [];
      return undefined;
    });
    revertShapechange(targetName, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [{ target: 'Orc', source: casterName, effect: 'hex' }], campaignName, true);
  });

  it('handles array-target te filtering and removes it in full (kept [])', () => {
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [{ target: [targetName, 'ally'], source: casterName, effect: 'shapechange' }];
      return undefined;
    });
    revertShapechange(targetName, campaignName);
    expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
  });

  it('SP-103: clears the Shapechange concentration stamp it ends, leaves another spell\'s untouched', () => {
    rcs.creatures[0].concentration = { spell: 'Shapechange', dc: 17 };
    revertShapechange(targetName, campaignName);
    expect(rcs.creatures[0].concentration).toBeUndefined();

    // Leg 2: re-arm the creature (leg 1 stripped the shapechange fields), then
    // confirm a FOREIGN spell's stamp survives the revert.
    rcs.creatures[0].shapechangeSource = casterName;
    rcs.creatures[0].shapechangeOriginal = { maxHp: 7, ac: 15, speed: 30 };
    rcs.creatures[0].concentration = { spell: 'Bless', dc: 13 };
    revertShapechange(targetName, campaignName);
    expect(rcs.creatures[0].concentration).toEqual({ spell: 'Bless', dc: 13 });
  });

  it('revertShapechangeTempHp: settles the buffer — leftover = max(0, stored - shapechange buffer), buffer zeroed; clamps at 0, never negative', () => {
    // Leg 1: buffer 30 of stored 59 → leftover 29. Proves REAL subtraction —
    // the old 59/59 + clamp pair both ended at 0 and would pass a
    // write-zero-always implementation.
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'shapechangeTempHp') return 30;
      if (key === targetName && subKey === 'tempHp') return 59;
      return undefined;
    });
    revertShapechange(targetName, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 29, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'shapechangeTempHp', 0, campaignName);

    // Leg 2: buffer 70 exceeds stored 59 → clamped at 0. (The creature already
    // reverted in leg 1; the buffer leg runs unconditionally either way.)
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'shapechangeTempHp') return 70;
      if (key === targetName && subKey === 'tempHp') return 59;
      return undefined;
    });
    revertShapechange(targetName, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 0, campaignName);
  });

  it('revertShapechangeTempHp: non-positive buffer falls back to the player\'s current HP — and skips the write entirely when that is not a number', () => {
    // Leg 1: buffer 0 + numeric currentHitPoints → tempHp rides the current HP.
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'shapechangeTempHp') return 0;
      if (key === targetName && subKey === 'tempHp') return 10;
      if (key === targetName && subKey === 'currentHitPoints') return 3;
      return undefined;
    });
    revertShapechange(targetName, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'tempHp', 3, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(targetName, 'shapechangeTempHp', 0, campaignName);

    // Leg 2: currentHitPoints not a number → NEITHER leg writes (honest skip).
    setRuntimeValue.mockClear();
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'shapechangeTempHp') return 0;
      if (key === targetName && subKey === 'tempHp') return 10;
      if (key === targetName && subKey === 'currentHitPoints') return 'not a number';
      return undefined;
    });
    revertShapechange(targetName, campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('drains the caster\'s shapechange expiration when present (exact []) — and writes NOTHING when the caster holds no matching entry', () => {
    // Leg 1: beforeEach pendingExpirations holds the matching entry → drained.
    revertShapechange(targetName, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [], campaignName);

    // Leg 2: re-arm the creature (leg 1 stripped the fields), caster holds NO
    // matching entry → the length-guard blocks a blind pendingExpirations write.
    setRuntimeValue.mockClear();
    rcs.creatures[0].shapechangeSource = casterName;
    rcs.creatures[0].shapechangeOriginal = { maxHp: 7, ac: 15, speed: 30 };
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === casterName && subKey === 'pendingExpirations') return [];
      return undefined;
    });
    revertShapechange(targetName, campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('recovers the caster from targetEffects when the creature has no shapechangeSource (returns false honestly)', () => {
    // Previously vacuous: the mock kept shapechangeSource intact, so the ordinary
    // changed=true path ran and the recovery branch was never exercised. Now the
    // creature is source-less: revert reports FALSE (nothing on the creature changed)
    // but still removes the te and clears the recovered caster's expiration.
    getCombatSummary.mockReturnValue({ creatures: [{ name: targetName, currentHp: 5, maxHp: 59, ac: 12, speed: '40 ft.' }] });
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [{ target: targetName, source: casterName, effect: 'shapechange' }];
      if (key === casterName && subKey === 'pendingExpirations') return [{ target: targetName, effects: [{ type: 'shapechange' }], expiryRounds: 600, until: 'rest' }];
      return undefined;
    });
    expect(revertShapechange(targetName, campaignName)).toBe(false);
    expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [], campaignName);
    expect(storage.set).not.toHaveBeenCalled(); // changed=false → no cs persist
  });

  it('is idempotent AND honest: a never-transformed creature returns false with ZERO writes and NO reversion log', () => {
    getCombatSummary.mockReturnValue({ creatures: [{ name: targetName, type: 'monster', currentHp: 5, maxHp: 7, ac: 15, speed: 30 }] });
    getRuntimeValue.mockImplementation(() => undefined);
    expect(revertShapechange(targetName, campaignName)).toBe(false);
    expect(storage.set).not.toHaveBeenCalled();
    expect(setCombatSummaryCache).not.toHaveBeenCalled();
    expect(setRuntimeObject).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // Honest-copy law (ruling run2#2529): no reversion happened → no reversion claim.
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('empty shapechangeOriginal wipes NOTHING — all three restores are undefined-guarded (current stats kept)', () => {
    rcs.creatures[0].shapechangeOriginal = {};
    expect(revertShapechange(targetName, campaignName)).toBe(true);
    expect(rcs.creatures[0].maxHp).toBe(59); // snapshot had no maxHp → current kept, never undefined
    expect(rcs.creatures[0].ac).toBe(12);    // snapshot had no ac → current kept
    expect(rcs.creatures[0].speed).toBe('40 ft.'); // original.speed undefined → current kept
    expect(rcs.creatures[0].shapechangeSource).toBeUndefined();
  });
});
