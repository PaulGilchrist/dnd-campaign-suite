// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:56:27
/**
 * Lane: the distinct effect TYPES dispatched by the EXPIRATION_HANDLERS table
 * in clearExpirationEffects.js that no other lane pins. Tested at the unit
 * seam (clearExpirationEffects called directly) so surrounding queue/rest
 * writes cannot mask a broken handler dispatch.
 *
 * Owned elsewhere — do not duplicate here:
 *   - charmed/dominated strip bytes + removed-row copy (incl. the
 *     dominated→charmed mapping) and the merged one-write strip law:
 *     clearExpirationEffects.condition-expiry-log.test.js; charmed strip
 *     preservation: clearExpirationEffects.producer-types.test.js
 *   - main queue types (condition, stunned, remove_active_buff, feign death,
 *     haste, bardic/maneuver flags, etc.): clearExpirationEffects.test.js
 *     (speed_zero is NOT pinned there — its 2026-12-25 audit trim delegated
 *     the end-to-end pin to producer-types.test.js, same clearConditionEverywhere
 *     path as the charmed/condition legs)
 *   - outgoing/incoming queue wiring + Infinity purge seam:
 *     clearAllExpirationEffects_additional.test.js
 *   - rest-scene cleanup (Otto, Flesh to Stone, Prismatic Spray, 8h preserve):
 *     clearAllExpirationEffects_rest_cleanup.test.js
 *   - aura_of_life_hp_protection_end:
 *     clearExpirationEffects.aura-of-life.test.js (SP-008, stronger merged-write pin)
 *   - hurl_through_hell_return / calm_emotions_end / fly_speed_equals_walk_speed /
 *     dragon_wings / frightful_presence_immunity_grant / weakening_breath_auto_success /
 *     aura_of_purity / holy_aura:
 *     their per-spell clearExpirationEffects.*.test.js files
 *   - Holy Nimbus damage: auraDamageService.test.js + expirations_applyAuraDamage.test.js
 *
 * Cited by: smiteOfProtectionHandler.test.js (remove_smite_of_protection expiry
 * side) and SilenceModal.test.jsx (clear_silence_zone zone consumption).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
  default: {
    getName: vi.fn((val) => String(val)),
  },
}));

vi.mock('../../ui/storage.js', () => ({
  default: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
  restoreSuppressedConditions: vi.fn(),
}));

vi.mock('../../combat/summons/summonedCreatureService.js', () => ({
  removeSummonedCreatures: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/polymorphService.js', () => ({
  revertPolymorph: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/animalShapesService.js', () => ({
  revertAnimalShapes: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/truePolymorphService.js', () => ({
  revertTruePolymorph: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/shapechangeService.js', () => ({
  revertShapechange: vi.fn(),
}));

import { clearExpirationEffects } from './clearExpirationEffects.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../hooks/runtime/useRuntimeState.js';
import utils from '../../ui/utils.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import storage from '../../ui/storage.js';
import { addEntry } from '../../ui/logService.js';
import { breakConcentration, cleanupConcentrationEffects } from '../../combat/concentration/concentrationService.js';
import { removeSummonedCreatures } from '../../combat/summons/summonedCreatureService.js';
import { revertPolymorph } from '../../automation/handlers/spells/polymorphService.js';
import { revertAnimalShapes } from '../../automation/handlers/spells/animalShapesService.js';
import { revertTruePolymorph } from '../../automation/handlers/spells/truePolymorphService.js';
import { revertShapechange } from '../../automation/handlers/spells/shapechangeService.js';

const CAMPAIGN = 'MyCampaign';

function resetMocks() {
  vi.clearAllMocks();
  localStorage.clear();
  window.dispatchEvent = vi.fn();
  utils.getName.mockImplementation((v) => String(v));
  // Baseline: empty runtime. Each test overrides exactly the reads it stages.
  getRuntimeValue.mockImplementation(() => null);
}

// Writes recorded for one (name, key) pair.
const writesTo = (name, key) =>
  setRuntimeValue.mock.calls.filter((c) => c[0] === name && c[1] === key);

// ---------------------------------------------------------------------------
// Shape-family types: each routes to its own revert service
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — shape-family types', () => {
  beforeEach(resetMocks);

  // Per-type isolation: every handler is called with identical arguments
  // (targetName, campaignName), so a single merged dispatch could not catch a
  // pairwise cross-wire (polymorph→revertAnimalShapes still satisfies
  // times(1)+calledWith). One type per run pins the mapping exactly.
  const shapeFamily = [
    { type: 'polymorph', revert: revertPolymorph },
    { type: 'animal_shapes', revert: revertAnimalShapes },
    { type: 'true_polymorph', revert: revertTruePolymorph },
    { type: 'shapechange', revert: revertShapechange },
  ];

  it.each(shapeFamily)('$type routes to its own revert service exactly once — every other revert stays untouched', ({ type, revert }) => {
    clearExpirationEffects([{ type }], 'Orc', 'Caster', CAMPAIGN);

    expect(revert).toHaveBeenCalledTimes(1);
    expect(revert).toHaveBeenCalledWith('Orc', CAMPAIGN);
    for (const other of shapeFamily) {
      if (other.revert !== revert) {
        expect(other.revert).not.toHaveBeenCalled();
      }
    }
  });
});

// ---------------------------------------------------------------------------
// break_concentration
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — break_concentration', () => {
  beforeEach(resetMocks);

  it('breaks the concentration, cleans up its effects, persists the summary and broadcasts', () => {
    const cs = { creatures: [{ name: 'Caster', concentration: { spell: 'Fireball' } }] };
    getCombatSummary.mockReturnValue(cs);
    breakConcentration.mockReturnValue('Fireball');

    clearExpirationEffects([{ type: 'break_concentration' }], 'Caster', 'Attacker', CAMPAIGN);

    expect(breakConcentration).toHaveBeenCalledWith(cs, 'Caster');
    expect(cleanupConcentrationEffects).toHaveBeenCalledWith('Caster', 'Fireball', CAMPAIGN);
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);
    expect(window.dispatchEvent).toHaveBeenCalledTimes(1);
    expect(window.dispatchEvent.mock.calls[0][0].type).toBe('combat-summary-updated');
  });

  it('does nothing when there is no combat summary', () => {
    getCombatSummary.mockReturnValue(null);

    clearExpirationEffects([{ type: 'break_concentration' }], 'Caster', 'Attacker', CAMPAIGN);

    expect(breakConcentration).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(window.dispatchEvent).not.toHaveBeenCalled();
  });

  it('persists nothing when the caster holds no concentration to break', () => {
    const cs = { creatures: [{ name: 'Caster', concentration: null }] };
    getCombatSummary.mockReturnValue(cs);
    breakConcentration.mockReturnValue(null);

    clearExpirationEffects([{ type: 'break_concentration' }], 'Caster', 'Attacker', CAMPAIGN);

    expect(breakConcentration).toHaveBeenCalledWith(cs, 'Caster');
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(window.dispatchEvent).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// clear_runtime_value
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — clear_runtime_value', () => {
  beforeEach(resetMocks);

  it('nulls the named key on effect.creatureName — not on the expiration target', () => {
    clearExpirationEffects(
      [{ type: 'clear_runtime_value', creatureName: 'Caster', key: 'myCustomFlag' }],
      'UnrelatedTarget', 'Attacker', CAMPAIGN,
    );

    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Caster', 'myCustomFlag', null, CAMPAIGN);
    expect(writesTo('UnrelatedTarget', 'myCustomFlag')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// remove_smite_of_protection (cited by smiteOfProtectionHandler.test.js)
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — remove_smite_of_protection', () => {
  beforeEach(resetMocks);

  it.each([
    { stored: 3, expected: 4, label: 'increments the existing coverRefresh count' },
    { stored: null, expected: 1, label: 'starts coverRefresh at 1 when none was recorded' },
  ])('$label', ({ stored, expected }) => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'coverRefresh') return stored;
      return null;
    });

    clearExpirationEffects([{ type: 'remove_smite_of_protection' }], 'Paladin', 'Attacker', CAMPAIGN);

    expect(setRuntimeValue).toHaveBeenCalledWith('Paladin', 'smiteOfProtectionActive', null, CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'coverRefresh', expected, CAMPAIGN);
  });
});

// ---------------------------------------------------------------------------
// clear_silence_zone (cited by SilenceModal.test.jsx zone consumption)
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — clear_silence_zone', () => {
  beforeEach(resetMocks);

  it('strips Deafened from this caster\'s silenced targets and removes only this caster\'s silenced targetEffects', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'silenced', source: 'Caster', target: 'Orc' },
        { effect: 'silenced', source: 'Caster', target: 'Human' },
        { effect: 'silenced', source: 'OtherCaster', target: 'Troll' },
        { effect: 'slow', source: 'Caster', target: 'Orc' },
      ];
      if (name === 'Orc' && key === 'activeConditions') return ['deafened', 'poisoned'];
      if (name === 'Human' && key === 'activeConditions') return ['deafened', 'fatigued'];
      if (name === 'Troll' && key === 'activeConditions') return ['deafened'];
      return null;
    });

    clearExpirationEffects(
      [{ type: 'clear_silence_zone', casterName: 'Caster' }],
      'Caster', 'Caster', CAMPAIGN,
    );

    expect(setRuntimeValue).toHaveBeenCalledWith('Orc', 'activeConditions', ['poisoned'], CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeConditions', ['fatigued'], CAMPAIGN);
    // Exact payload: another caster's silence and an unrelated slow survive.
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
      { effect: 'silenced', source: 'OtherCaster', target: 'Troll' },
      { effect: 'slow', source: 'Caster', target: 'Orc' },
    ], CAMPAIGN);
    // The foreign-zone Troll is never touched.
    expect(setRuntimeValue.mock.calls.filter((c) => c[0] === 'Troll')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// dispatcher contract: unknown types are LOUD-skipped (ASLAN-1, 2026-11-30)
// The skip behavior is unchanged (entry still counts/evicts, zero writes
// from the unknown leg); ONLY the silence is fixed — every unknown item
// emits exactly one tagged console.error naming the type and carrying the
// effect item + carrier identity so the producer is traceable.
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — unknown effect types (loud skip)', () => {
  let errorSpy;

  beforeEach(() => {
    resetMocks();
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('unknown type — exactly ONE console.error naming the type and carrying the full carrier identity (clock seam included), zero writes', () => {
    const clock = {
      target: 'Orc',
      effects: [{ type: 'not_a_registered_type' }],
      expireOnCreatureName: 'Goblin',
    };
    clearExpirationEffects(clock.effects, 'Orc', 'Caster', CAMPAIGN, clock);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [message, context] = errorSpy.mock.calls[0];
    expect(message).toContain('[clearExpirationEffects:no-handler]');
    expect(message).toContain('not_a_registered_type');
    // Traceability context: the whole effect item + carrier identity,
    // including the clock's expireOnCreatureName seam.
    expect(context).toMatchObject({
      type: 'not_a_registered_type',
      targetName: 'Orc',
      attackerName: 'Caster',
      campaignName: CAMPAIGN,
      expireOnCreatureName: 'Goblin',
      effect: clock.effects[0],
    });
    // Skip semantics unchanged: the unknown leg writes nothing.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeObject).not.toHaveBeenCalled();
    expect(revertPolymorph).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'bare-string', item: 'poisoned' },
    { label: 'null', item: null },
  ])('malformed $label effect item — reported loudly, never silently skipped, never throws', ({ item }) => {
    expect(() => clearExpirationEffects([item], 'Orc', 'Caster', CAMPAIGN)).not.toThrow();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [message, context] = errorSpy.mock.calls[0];
    expect(message).toContain('[clearExpirationEffects:no-handler]');
    expect(context.effect).toBe(item);
    expect(context.targetName).toBe('Orc');
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('prototype key as type ("constructor") — reported as unknown, never "fired"', () => {
    clearExpirationEffects([{ type: 'constructor' }], 'Orc', 'Caster', CAMPAIGN);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('constructor');
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('mixed entry — the known leg drains, each unknown leg reports exactly once', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'activeConditions' && name === 'Orc') return ['stunned', 'poisoned'];
      return null;
    });

    clearExpirationEffects(
      [
        { type: 'condition', condition: 'stunned' },
        { type: 'not_a_registered_type' },
        'poisoned',
      ],
      'Orc', 'Caster', CAMPAIGN,
    );

    expect(errorSpy).toHaveBeenCalledTimes(2);
    expect(errorSpy.mock.calls[0][0]).toContain('not_a_registered_type');
    expect(errorSpy.mock.calls[1][1].effect).toBe('poisoned');
    expect(setRuntimeObject).toHaveBeenCalledWith('Orc', { activeConditions: ['poisoned'] }, CAMPAIGN);
  });
});

// ---------------------------------------------------------------------------
// remove_summoned_creatures (SP-114)
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — SP-114 remove_summoned_creatures', () => {
  beforeEach(resetMocks);

  it('clears the matching caster concentration, persists the summary, removes summons and logs', () => {
    const cs = {
      creatures: [
        { name: 'Wizard', concentration: { spell: 'Summon Aberration', dc: 18 } },
        { name: 'Aberrant Spirit (Mind Flayer)', summonedBy: 'Wizard', summonSource: 'spell' },
      ],
    };
    getCombatSummary.mockReturnValue(cs);

    clearExpirationEffects(
      [{ type: 'remove_summoned_creatures', spell: 'Summon Aberration' }],
      'Wizard', 'Wizard', 'test-campaign',
    );

    expect(cs.creatures.find((c) => c.name === 'Wizard').concentration).toBeNull();
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, 'test-campaign');
    expect(removeSummonedCreatures).toHaveBeenCalledWith('Wizard', 'test-campaign');
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'summons',
      characterName: 'Wizard',
      summonName: 'Summon Aberration',
      description: 'Summon Aberration ends — summoned creatures disappear.',
    }));
  });

  it('leaves a different concentration spell on the caster intact but still removes summons', () => {
    const cs = {
      creatures: [{ name: 'Wizard', concentration: { spell: 'Slow', dc: 18 } }],
    };
    getCombatSummary.mockReturnValue(cs);

    clearExpirationEffects(
      [{ type: 'remove_summoned_creatures', spell: 'Summon Aberration' }],
      'Wizard', 'Wizard', 'test-campaign',
    );

    expect(cs.creatures[0].concentration.spell).toBe('Slow');
    expect(storage.set).not.toHaveBeenCalled();
    expect(removeSummonedCreatures).toHaveBeenCalledWith('Wizard', 'test-campaign');
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'summons',
      characterName: 'Wizard',
    }));
  });
});
