// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Lane: MAIN per-type clear dispatch, pinned through the PUBLIC wrapper
 * clearAllExpirationEffects (rest/initiative seam): queue read → class
 * dispatch → exact store writes. Per-type sibling lanes call
 * clearExpirationEffects directly; this file proves those same handlers fire
 * when reached through the wrapper. No round/maturity arithmetic lives on
 * this entry. OWNER DURATION LAW (AGENTS.md, restated 2026-11-29): the seam
 * dispatches only entries whose `until` marker class drains at that seam (the
 * class matrix is pinned in clearAllExpirationEffects_additional.test.js and
 * the expirationQueue lane) — this harness seeds its fixtures with the
 * 'combat' marker (they model combat-duration clocks) so every seam call
 * reaches the per-type handlers; maturity math lives in expirationQueue.test.js
 * (arithmetic edges) + the expirations_expireStaleEffects.test.js wiring twin.
 *
 * 2026-12-25 audit trim: the wrapper's dispatch is TYPE-AGNOSTIC — one
 * wrapper proof pins routing for every registered type — so rows that only
 * re-proved an identical execution path were cut:
 *   - dragon_wings via-wrapper row: subsumed by the stronger direct-dispatch
 *     pin clearExpirationEffects.dragon-wings-expiry.test.js (#1292 — exact
 *     write budget + silent face + exact log bytes).
 *   - speed_zero row: the same clearConditionEverywhere →
 *     removeConditionWithExpiryLog path as the condition row below; the
 *     'speed_zero' registry key is pinned end-to-end (strip + union + log) by
 *     clearExpirationEffects.producer-types.test.js.
 *   - fly_speed_20_hover / ice_walk / speed_boost rows: EXPIRATION_HANDLERS
 *     entries with ZERO producers in src/ + public/data/ (dead code — reported
 *     to the owner for source removal). The removeBuffByEffect helper stays
 *     pinned via the endFlagAndClearBuff rows below.
 *   - large_form_end / remove_cosmic_omen rows: dead registry entries too
 *     (largeFormHandler.js / cosmicOmenHandler.js never arm a clock; both
 *     features end via the seam's buff sweep + the rest lanes).
 *
 * Owned elsewhere — do not duplicate here:
 *   - unknown-type no-op, shape-family, break_concentration,
 *     clear_runtime_value, remove_smite_of_protection, clear_silence_zone,
 *     remove_summoned_creatures: clearExpirationEffects_additional_types.test.js (#1287)
 *   - charmed/dominated strip bytes + the dominated→charmed mapping:
 *     clearExpirationEffects.condition-expiry-log.test.js (delegated from
 *     additional_types)
 *   - speed_zero / charmed producer-tuple wiring + union strip bytes:
 *     clearExpirationEffects.producer-types.test.js
 *   - outgoing/incoming queue wiring, multi-entry scan + Infinity purge seam,
 *     remove_heroism_buff, remove_target_effect FT-082 scoping, max-HP reverts,
 *     bait_and_switch_clear on a remote target: clearAllExpirationEffects_additional.test.js (#1285)
 *   - rest-scene cleanup (Flesh to Stone, Prismatic Spray, Otto's Irresistible
 *     Dance, Sanctuary badges, object transforms, coverRefresh, early returns,
 *     8h buff preserve): clearAllExpirationEffects_rest_cleanup.test.js (#1286)
 *   - aura_of_life_hp_protection_end merged-write
 *     leg (SP-008): clearExpirationEffects.aura-of-life.test.js (#1289)
 *   - Aura of Purity expiry cleanup leg (SP-008 family, #1189/S170):
 *     clearExpirationEffects.aura-of-purity.test.js
 *   - Holy Aura expiry cleanup leg (SP-008 family, #1196/S177):
 *     clearExpirationEffects.holy-aura.test.js
 *   - calm_emotions_end (SP-020 B5): clearExpirationEffects.calm-emotions-end.test.js (#1290)
 *   - fly_speed_equals_walk_speed buff strip + CLA-096/CLA-096-incapacitated
 *     logs (direct dispatch): clearExpirationEffects.draconic-flight-expiry.test.js (#1291)
 *   - dragon_wings flag + strip + expiry log (direct dispatch):
 *     clearExpirationEffects.dragon-wings-expiry.test.js (#1292)
 *   - frightful_presence_immunity_grant (MA-0048) / weakening_breath_auto_success
 *     (MA-0102): their per-spell clearExpirationEffects.*.test.js files (#1293 et al.)
 *
 * Cited by: clearExpirationEffects_additional_types.test.js header (main queue
 * types — condition, stunned, remove_active_buff, feign death, haste,
 * bardic/maneuver flags — owned here),
 * clearAllExpirationEffects_additional.test.js (queue-lane + "heroism and
 * target-effect scoping" describe headers), naturesSanctuaryHandler.test.js
 * header (remove_natures_sanctuary expiry effects owned here).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  deleteRuntimeKey: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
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
  getCurrentCombatRound: vi.fn(() => 5),
  getActiveCreatureName: vi.fn(() => 'Goblin'),
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { clearAllExpirationEffects } from './expirations.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeObject, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import utils from '../../ui/utils.js';

const KEY = 'pendingExpirations';

function resetMocks() {
  vi.clearAllMocks();
  // Explicit resets so a stateful setter staged by one test (feign death)
  // cannot leak into the next.
  getRuntimeValue.mockReset();
  setRuntimeValue.mockReset();
  setRuntimeObject.mockReset();
  getAllStoreKeys.mockReset();
  getAllStoreKeys.mockReturnValue([]);
  localStorage.clear();
}

function stubUtilsNameIdentity() {
  utils.getName.mockImplementation((v) => String(v));
}

// emptyRuntime baseline: Goblin owns the only queued list; every other read is
// inert. `staged` maps 'Name::key' to the values a handler must see. Fixtures
// model combat-duration clocks, so the harness stamps the 'combat' sweep
// class (2026-11-29 ladder) — an unmarked entry would (correctly) survive the
// seam and never reach the handlers this file pins.
function emptyRuntime(myList = [], staged = {}) {
  const dispatched = myList.map((e) => (e && e.until === undefined ? { ...e, until: 'combat' } : e));
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === KEY) return name === 'Goblin' ? dispatched : [];
    const composite = `${name}::${key}`;
    if (composite in staged) return staged[composite];
    if (key === 'activeConditions' || key.startsWith('_advantageOn_')) return [];
    return null;
  });
}

// Writes recorded for one (name, key) pair.
const writesTo = (name, key) =>
  setRuntimeValue.mock.calls.filter((c) => c[0] === name && c[1] === key);

// ---------------------------------------------------------------------------
// clearExpirationEffects — effect type handling (via clearAllExpirationEffects)
// ---------------------------------------------------------------------------
describe('clearExpirationEffects effect types (via clearAllExpirationEffects)', () => {
  beforeEach(() => {
    resetMocks();
    stubUtilsNameIdentity();
    emptyRuntime();
  });

  it('type condition — strips the named condition, other bytes untouched', () => {
    emptyRuntime(
      [{ target: 'Orc', effects: [{ type: 'condition', condition: 'stunned' }], appliedRound: 1 }],
      { 'Orc::activeConditions': ['frightened', 'stunned', 'blinded'] },
    );

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    // Merged one-write strip (§5 MA-0809 same-endpoint reorder law): the
    // strip rides ONE setRuntimeObject — no per-key activeConditions write
    // may accompany it (a stale per-key snapshot could reorder last).
    expect(setRuntimeObject).toHaveBeenCalledWith(
      'Orc',
      { activeConditions: ['frightened', 'blinded'] },
      'MyCampaign',
    );
    expect(writesTo('Orc', 'activeConditions')).toHaveLength(0);
  });

  it('type advantage_on_target — removes one target from the attacker store, preserving the others', () => {
    emptyRuntime(
      [{ target: 'Human', effects: [{ type: 'advantage_on_target' }], appliedRound: 1 }],
      { 'Goblin::_advantageOn_Human': ['Orc', 'Human', 'Elf'] },
    );

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'Goblin',
      '_advantageOn_Human',
      ['Orc', 'Elf'],
      'MyCampaign',
    );
  });

  it('type stunned — one entry, both branches: stunned condition removed AND speed_halved nulled', () => {
    emptyRuntime(
      [{
        target: 'Orc',
        effects: [
          { type: 'stunned', condition: 'stunned' },
          { type: 'stunned', condition: 'speed_halved' },
        ],
        appliedRound: 1,
      }],
      { 'Orc::activeConditions': ['stunned', 'poisoned'] },
    );

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    expect(setRuntimeValue).toHaveBeenCalledWith('Orc', 'activeConditions', ['poisoned'], 'MyCampaign');
    expect(setRuntimeValue).toHaveBeenCalledWith('Orc', 'stunned_speedHalved', null, 'MyCampaign');
  });

  describe('remove_active_buff effect type', () => {
    // The producer's byte-exact tuple (useCharActionsAttackHandlers.js:319
    // arms buffName 'Reckless Attack'); the cleanup-table leg strips ONLY
    // this holder's reckless_attack te — a foreign holder's row survives.
    it('removes the named buff, preserves sibling buffs, and strips the cleanup table te leg', () => {
      emptyRuntime(
        [{ target: 'Human', effects: [{ type: 'remove_active_buff', buffName: 'Reckless Attack' }], appliedRound: 1 }],
        {
          'Human::activeBuffs': [
            { name: 'Reckless Attack', effect: 'advantage_attacks_advantage_against', duration: 3 },
            { name: 'DivineSmite', effect: 'divine_smite', duration: 2 },
          ],
          'campaign::targetEffects': [
            { effect: 'reckless_attack', target: 'Human', source: 'Human', duration: 'until_start_of_next_turn' },
            { effect: 'reckless_attack', target: 'Orc', source: 'Orc', duration: 'until_start_of_next_turn' },
          ],
        },
      );

      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Human',
        'activeBuffs',
        [{ name: 'DivineSmite', effect: 'divine_smite', duration: 2 }],
        'MyCampaign',
      );
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [{ effect: 'reckless_attack', target: 'Orc', source: 'Orc', duration: 'until_start_of_next_turn' }],
        'MyCampaign',
      );
    });

    it('BUG CLA-198: clears innerRadianceActive when the Inner Radiance buff expires', () => {
      emptyRuntime(
        [{ target: 'Human', effects: [{ type: 'remove_active_buff', buffName: 'Inner Radiance' }], appliedRound: 1 }],
        {
          'Human::activeBuffs': [
            { name: 'Inner Radiance', effect: 'inner_radiance', duration: '1_minute' },
          ],
        },
      );

      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeBuffs', [], 'MyCampaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'innerRadianceActive', null, 'MyCampaign');
    });

    it('BUG CLA-402: clears awakenedMindTarget when the Awakened Mind buff expires', () => {
      emptyRuntime(
        [{ target: 'Human', effects: [{ type: 'remove_active_buff', buffName: 'Awakened Mind' }], appliedRound: 1 }],
        {
          'Human::activeBuffs': [
            { name: 'Awakened Mind', effect: 'telepathic_speech', duration: 'warlock_level_minutes' },
          ],
          'Human::awakenedMindTarget': 'Bandit 1',
        },
      );

      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeBuffs', [], 'MyCampaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'awakenedMindTarget', null, 'MyCampaign');
    });

    // PRESERVED-CITED-BY #1285 (designated owner when _additional folded its
    // dupes) — keep this test's name/intent; only its assertions were tightened.
    it('removes haste buff without adding lethargy conditions', () => {
      emptyRuntime(
        [{ target: 'Human', effects: [{ type: 'remove_active_buff', buffName: 'Haste' }], appliedRound: 1 }],
        {
          'Human::activeBuffs': [{ name: 'Haste', effect: 'haste', duration: 3 }],
          'Human::activeConditions': ['poisoned'],
          'Human::conditionEffects': { saveAdvantageCount: 1, saveAdvantageAbilities: ['DEX'] },
        },
      );

      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeBuffs', [], 'MyCampaign');
      // Haste's own save-advantage bookkeeping winds down...
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Human',
        'conditionEffects',
        { saveAdvantageCount: 0, saveAdvantageAbilities: [] },
        'MyCampaign',
      );
      // ...and NO lethargy-style condition write happens at all
      // (no speed_zero / incapacitated appended to the stored conditions).
      expect(writesTo('Human', 'activeConditions')).toHaveLength(0);
    });
  });

  describe('state-clearing effect types', () => {
    const stateClearingTests = [
      {
        type: 'peerless_athlete_end',
        stage: { activeBuffs: [{ name: 'PeerlessAthlete', effect: 'peerless_athlete', duration: 2 }] },
        checks: [
          { key: 'peerlessAthleteActive', value: false },
          { key: 'activeBuffs', value: [] },
        ],
      },
      {
        type: 'remove_bardic_inspiration',
        checks: [
          { key: 'bardicInspirationDie', value: null },
          { key: 'bardicInspirationGrantedBy', value: null },
          { key: 'bardicInspirationCombatOptions', value: null },
        ],
      },
      {
        type: 'inspiring_movement_no_oa',
        checks: [
          { key: 'inspiringMovementNoOA', value: null },
        ],
      },
      {
        type: 'inspiring_movement_granted',
        checks: [
          { key: 'inspiringMovementGranted', value: null },
        ],
      },
      {
        // remove_natures_sanctuary expiry is owned HERE (cited by
        // naturesSanctuaryHandler.test.js:9) — flag clears AND the log.
        type: 'remove_natures_sanctuary',
        checks: [
          { key: 'naturesSanctuaryActive', value: null },
          { key: 'naturesSanctuaryMoves', value: null },
          { key: 'naturesSanctuaryRange', value: null },
          { key: 'naturesSanctuaryResistance', value: null },
          { key: 'naturesSanctuaryCreatures', value: null },
        ],
        abilityName: "Nature's Sanctuary",
      },
      {
        type: 'maneuvering_step_granted',
        checks: [
          { key: 'maneuveringStepGranted', value: null },
          { key: 'maneuveringStepNoOA', value: null },
          { key: 'maneuveringStepNoOASource', value: null },
        ],
      },
      {
        type: 'remove_bulwark_of_force',
        checks: [
          { key: 'bulwarkOfForceActive', value: null },
          { key: 'bulwarkOfForceTargets', value: null },
        ],
      },
      {
        type: 'unbreakable_majesty',
        checks: [
          { key: 'unbreakableMajestyActive', value: null },
          { key: 'unbreakableMajestySaveDc', value: null },
        ],
      },
      {
        type: 'remove_regenerate_buff',
        checks: [
          { key: 'regenerateActive', value: null },
          { key: 'regenerateSource', value: null },
        ],
      },
    ];

    it.each(stateClearingTests)(
      'clears $type state',
      ({ type, stage = {}, checks, abilityName }) => {
        emptyRuntime(
          [{ target: 'Human', effects: [{ type }], appliedRound: 1 }],
          Object.fromEntries(Object.entries(stage).map(([k, v]) => [`Human::${k}`, v])),
        );

        clearAllExpirationEffects('Goblin', 'MyCampaign');

        for (const check of checks) {
          expect(setRuntimeValue).toHaveBeenCalledWith(
            'Human',
            check.key,
            check.value,
            'MyCampaign',
          );
        }
        if (abilityName) {
          expect(addEntry).toHaveBeenCalledWith('MyCampaign', expect.objectContaining({ abilityName }));
        }
      },
    );
  });

  describe('remove_feign_death_buff effect type', () => {
    it('removes the buff and exactly blinded+incapacitated+speed_zero, converging to the surviving bytes', () => {
      const myList = [
        // until:'combat' — class-marked so the seam dispatches it (2026-11-29
        // ladder); this test's own mock below does NOT stamp, so the entry
        // carries the marker explicitly.
        { target: 'Human', effects: [{ type: 'remove_feign_death_buff', buffName: 'FeignDeath' }], appliedRound: 1, until: 'combat' },
      ];
      // Stateful store: each sequential condition removal READS the previous
      // write, so the final bytes prove the cumulative behavior — a static
      // mock would let a handler that removed only ONE condition still pass.
      const store = {
        'Human::activeBuffs': [{ name: 'FeignDeath', duration: 3 }, { name: 'OtherBuff', duration: 2 }],
        'Human::activeConditions': ['blinded', 'incapacitated', 'speed_zero', 'poisoned'],
      };
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === KEY) return name === 'Goblin' ? myList : [];
        return store[`${name}::${key}`] ?? null;
      });
      setRuntimeValue.mockImplementation((name, key, value) => {
        store[`${name}::${key}`] = value;
      });

      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(store['Human::activeConditions']).toEqual(['poisoned']);
      expect(store['Human::activeBuffs']).toEqual([{ name: 'OtherBuff', duration: 2 }]);
    });
  });

  describe('avenging_angel_aura effect type', () => {
    it('removes target from aura targets list', () => {
      emptyRuntime(
        [{ target: 'Human', effects: [{ type: 'avenging_angel_aura' }], appliedRound: 1 }],
        { 'Goblin::avengingAngelAuraTargets': ['Human', 'Elf'] },
      );

      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'avengingAngelAuraTargets', ['Elf'], 'MyCampaign');
    });
  });
});