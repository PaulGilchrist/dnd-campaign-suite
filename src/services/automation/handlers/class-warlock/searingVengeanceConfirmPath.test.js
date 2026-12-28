// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 22:24:51
// SEARING VENGEANCE CONFIRM LANE (quad file 2/4). Canonical home of:
// - confirm-path guards: selectedTargets guard table (undefined/empty array),
//   no-combat-at-confirm popup (Handler.test.js covers the handle() twin only),
//   both with no-side-effect pins (no combat read, no roll, no runtime write).
// - the no-fallback refusal census (charter Class A): corrupt stored-uses bucket,
//   row damageType / damageExpression / dice-base / usesMax data holes, unrollable
//   dice, canRoll-passing null roll, confirm exhaustion gate — one face per
//   distinct guard operand (the historically-flagged corruption kept); each pins
//   loud console.error (rules refusals excepted), the W13=A refusal row, the
//   popup, and ZERO writes.
// - #34(i) condition-immunity gate (no-save face): the handler's consultation of
//   isConditionImmune2024 on the THREADED roster, per-target gating in mixed
//   bursts, and the per-target accurate Blinded/immune summary tails
//   (charmImmunity.test.js owns the oracle's own faces).
// - CHA modifier resolution table ('2d8+5' canonical / '2d8-2' sign formatting /
//   '2d8+0' missing-abilities fallback) + the roll row's row-sourced formula byte.
// - blinded dedupe + storedConditions coercion table (skip-if-present incl.
//   case-insensitive, append-preserving, null/non-array → ['blinded']).
// - multi-target fanout: ONE shared roll, quad-canonical full-args applyDamageToTarget
//   pins on each creature, the fan-out pinned as an ORDERED setRuntimeValue census
//   (use spend → healed-target pending clear → per-target blinded), expiration
//   counts, per-target roll logs, and full-string popup composition including the
//   '(r1, r2)' rollDisplay.
// - log-failure resilience: every addEntry call is .catch-guarded.
// applyHealingToTarget is MOCKED here ({actualHeal:25} stub) by design — the real
// heal path is heal-lane canonical (searingVengeance.heal.test.js), don't absorb it.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../../dice/diceRoller.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, rollExpression: vi.fn() }
});

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(async () => {}),
}));

// Ruling #34(i) (owner DECIDED, SESSION 34 wave 2 — ledger #34(i) deferred lane) —
// the 2024 GENERAL condition-immunity oracle (isConditionImmune2024) mocked
// wholesale: this lane owns the handler's CONSULTATION of the immunity gate on the
// NO-SAVE face (the condition is applied on damage — the #1037 SAVE-lane
// auto-success shape does not fit), not the oracle's faces (charmImmunity.test.js
// owns those). importActual-spread keeps every other export real (the #990 /
// DURABLE-INFRA discipline); the false default keeps every pre-existing pin
// byte-identical (those pins thread no roster, so the real oracle would also
// resolve false — the mock makes the consultation explicit and deterministic).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

import { confirmSearingVengeance } from './searingVengeanceHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const campaignName = 'test-campaign';

const DEFAULT_PLAYER_STATS = {
  name: 'TestWarlock',
  level: 14,
  proficiency: 5, // honest producer PB (level 14 → floor(13/4)+2 = 5) — the eager level/PB gate (gated.md item 9) refuses a row without one
  hitPoints: { max: 70 },
  currentHitPoints: 50,
};

const DEFAULT_AUTOMATION = {
  damageExpression: '2d8 + CHA modifier',
  damageType: 'Radiant',
  usesMax: 1,
};

const DEFAULT_PAYLOAD = {
  name: 'Searing Vengeance',
  targetName: 'Ally',
  healAmount: 25,
  selectedTargets: ['Goblin'],
};

const GOBLIN = { name: 'Goblin', type: 'npc', currentHp: 10, maxHp: 20 };

function mockRuntimeValues(values) {
  useRuntimeState.getRuntimeValue.mockImplementation((_subject, key, _campaign) => {
    if (key === 'searingVengeanceUses') return values.searingVengeanceUses;
    if (key === 'activeConditions') return values.activeConditions;
    return null;
  });
}

function mockCombatCreatures(creatures) {
  damageUtils.getCombatContext.mockResolvedValue({ creatures });
}

function runConfirm({ automation = DEFAULT_AUTOMATION, playerStats = DEFAULT_PLAYER_STATS, characters = [], payload = {} } = {}) {
  return confirmSearingVengeance({
    automation,
    playerStats,
    campaignName,
    mapName: null,
    characters,
    payload: { ...DEFAULT_PAYLOAD, ...payload },
  });
}

function goblinConditionWrites() {
  return useRuntimeState.setRuntimeValue.mock.calls.filter(
    (call) => call[0] === 'Goblin' && call[1] === 'activeConditions'
  );
}

describe('confirmSearingVengeance - confirm path', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRuntimeValues({ searingVengeanceUses: 1, activeConditions: [] });
    mockCombatCreatures([GOBLIN]);
    // this lane's MOCKED heal contract — real path is heal-lane canonical
    applyHealing.applyHealingToTarget.mockReturnValue({ actualHeal: 25, oldHp: 0, newHp: 25, maxHp: 50 });
    diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [5, 5] });
    // re-install: the log-failure test's mockRejectedValue setImplementation
    // survives clearAllMocks — re-install keeps tests order-independent
    addEntry.mockResolvedValue(undefined);
    // same prophylaxis for the immunity oracle: the gate tests below set
    // mockResolvedValue(true)/mockImplementation, which survive clearAllMocks —
    // re-install the false default so every pre-existing pin stays deterministic.
    isConditionImmune2024.mockResolvedValue(false);
  });

  describe('early returns for invalid targets', () => {
    // null and undefined hit the same `!selectedTargets` falsy arm — one face
    // for the falsy arm + one for the length arm is full branch coverage.
    it.each([
      { label: 'undefined', selectedTargets: undefined },
      { label: 'an empty array', selectedTargets: [] },
    ])('returns popup when selectedTargets is $label', async ({ selectedTargets }) => {
      const result = await runConfirm({ payload: { selectedTargets } });

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Searing Vengeance',
          description: 'Searing Vengeance used — no creatures selected for damage.',
          automation: DEFAULT_AUTOMATION,
        },
      });
      // guard short-circuits before any side effects
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('combat context failures', () => {
    it('returns popup when no combat is active during confirm', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await runConfirm();

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Searing Vengeance',
          description: 'No combat active.',
          automation: DEFAULT_AUTOMATION,
        },
      });
      // nothing consumed, nothing touched
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    });
  });

  // ── Corrupt uses bucket at confirm (validate-first, NaN-GATE family face) ───
  // The confirm lane RE-READS the store and spends with no exhaustion gate of its
  // own — fixpass#18 landed the same validate-first guard here (#360): a corrupt
  // bucket would write NaN-1 (NaN) straight into the runtime store. Loud
  // console.error, the same refusal popup, ZERO writes, no refusal-log row (a
  // corrupt store is NOT a W13=A exhaustion row). Finite faces untouched.
  // (The handle() twin guard is pinned in searingVengeanceHandler.test.js.)
  // One face per distinct Number() coercion outcome: NaN ('abc', {} and a stored
  // NaN all coerce identically) and Infinity — the only value isFinite catches
  // that an isNaN-style check would miss.
  it.each([
    ['a non-numeric string', 'abc'],
    ['an infinite number', Infinity],
  ])('refuses loudly with zero writes when searingVengeanceUses is %s', async (_label, corrupt) => {
    mockRuntimeValues({ searingVengeanceUses: corrupt, activeConditions: [] });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await runConfirm();

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Searing Vengeance',
          description: 'Searing Vengeance has no uses remaining. Must finish a Long Rest to regain.',
          automation: DEFAULT_AUTOMATION,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[searingVengeance] Refusing uses spend — stored uses bucket is not a finite number:',
        'TestWarlock', 'searingVengeanceUses', corrupt,
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite coercion faces are untouched: a numeric-string bucket still decrements by exactly one, silently', async () => {
    // The guard checks FINITENESS, not typeof — '1' coerces finite and must ride
    // the historical path exactly (no over-refusal). The uses write is the FIRST
    // entry of the confirm lane's ordered write census.
    mockRuntimeValues({ searingVengeanceUses: '1', activeConditions: [] });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await runConfirm();

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'TestWarlock', 'searingVengeanceUses', 0, campaignName,
      );
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  describe('blinded condition dedupe and stored-conditions coercion', () => {
    it.each([
      { label: 'already-present blinded', stored: ['blinded'], expectedWrite: null },
      { label: 'case-insensitive Blinded match', stored: ['Blinded'], expectedWrite: null },
      { label: 'other stored conditions preserved on append', stored: ['restrained'], expectedWrite: ['restrained', 'blinded'] },
      { label: 'null stored conditions treated as empty array', stored: null, expectedWrite: ['blinded'] },
      { label: 'non-array stored conditions treated as empty array', stored: 'blinded', expectedWrite: ['blinded'] },
    ])('writes blinded exactly once for $label', async ({ stored, expectedWrite }) => {
      mockRuntimeValues({ searingVengeanceUses: 1, activeConditions: stored });

      await runConfirm();

      if (expectedWrite === null) {
        // should NOT write Goblin's conditions since blinded already exists
        expect(goblinConditionWrites()).toHaveLength(0);
      } else {
        expect(goblinConditionWrites()).toEqual([
          ['Goblin', 'activeConditions', expectedWrite, campaignName],
        ]);
      }
      // the until_end_of_current_turn expiration is registered unconditionally
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    });
  });

  // ── Condition-immunity gate (Ruling #34(i), owner DECIDED, SESSION 34 wave 2 —
  // ledger #34(i) deferred lane) ───
  // Searing Vengeance applies Blinded on DAMAGE with NO SAVE — the #1037 SAVE-lane
  // auto-success face does not fit a no-save face. The adjudicated shape: at the
  // condition-application seam, consult isConditionImmune2024 with the THREADED
  // `characters` roster (the computedCharacters, NEVER the writer-less runtime
  // 'characters' bucket — #1040's key finding); if the target is immune to Blinded,
  // SKIP the condition application (zero condition writes, no expiration, no
  // condition log row — and no save_result row either: there is no save). The
  // damage still resolves — all-or-nothing per #34(iv) applies to the CONDITION,
  // not the damage.
  describe('condition-immunity gate (ledger #34(i) — no-save face)', () => {
    it('skips every condition face for an immune target while the damage still resolves', async () => {
      isConditionImmune2024.mockResolvedValue(true);
      const roster = [{ name: 'Goblin', rules: '2024', immunities: ['blinded'] }];
      const cs = { creatures: [GOBLIN] };
      damageUtils.getCombatContext.mockResolvedValue(cs);

      const result = await runConfirm({ characters: roster });

      // the consultation rides the THREADED roster, keyed by target name
      expect(isConditionImmune2024).toHaveBeenCalledTimes(1);
      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, roster, 'blinded');
      // the damage still resolves — full-args pin unchanged by the gate
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        cs, 'Goblin', 10, ['Radiant'],
        { campaignName, characters: roster, ignoreResistance: false, attackerName: 'TestWarlock' }
      );
      // ZERO condition faces: no activeConditions write, no expiration, no
      // condition log row …
      expect(goblinConditionWrites()).toHaveLength(0);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      const loggedRows = addEntry.mock.calls.map(([, row]) => row);
      expect(loggedRows.some(row => row.type === 'condition')).toBe(false);
      // … and no save_result row either — there is no save to auto-succeed.
      expect(loggedRows.some(row => row.type === 'save_result')).toBe(false);
      // the damage faces still log (roll + hp_change)
      expect(loggedRows.some(row => row.type === 'roll')).toBe(true);
      expect(loggedRows.some(row => row.type === 'hp_change' && row.isHealing === false)).toBe(true);
      // the reaction still resolves: the use is spent at confirm, the popup lands
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('TestWarlock', 'searingVengeanceUses', 0, campaignName);
      expect(result.type).toBe('popup');
    });

    // The non-immune face (oracle false → full condition faces) is the DEFAULT
    // beforeEach path — pinned by the dedupe table, the fanout census and the
    // Handler.test.js condition-log quad pin; the consultation call shape is
    // pinned by the immune test above. No separate pin needed.

    it('gates per target in a mixed burst: the immune target skips, the other is still Blinded', async () => {
      // per-target independence inside the fan-out loop — only Goblin is immune
      isConditionImmune2024.mockImplementation(async (csCreature) => csCreature.name === 'Goblin');
      const orc = { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 30 };
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [GOBLIN, orc] });

      const result = await runConfirm({ payload: { selectedTargets: ['Goblin', 'Orc'] } });

      // one consultation per selected target, each against the threaded (empty-here) roster
      expect(isConditionImmune2024).toHaveBeenCalledTimes(2);
      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'blinded');
      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Orc' }, [], 'blinded');
      // damage still resolves for BOTH targets
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(2);
      // only Orc is Blinded: Goblin gets zero condition faces …
      expect(goblinConditionWrites()).toHaveLength(0);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Orc', 'activeConditions', ['blinded'], campaignName);
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
      expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Orc' }));
      // … and only Orc's condition row lands
      const conditionRows = addEntry.mock.calls.map(([, row]) => row).filter(row => row.type === 'condition');
      expect(conditionRows).toHaveLength(1);
      expect(conditionRows[0].characterName).toBe('Orc');
      // Per-target accurate summary (Class D copy honesty): the mixed burst's
      // Blinded clause names each target's outcome — the immunity-gated target
      // is never claimed Blinded, and the gated-in target is named.
      expect(result.payload.description).toBe(
        'TestWarlock unleashes Searing Vengeance! Ally regains 25 HP. 2 creatures take 10 Radiant damage (5, 5); Blinded until end of the current turn: Orc. Immune to Blinded: Goblin.'
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'Searing Vengeance used on Ally — healed for 25 HP. 2 creatures take 10 Radiant damage; Blinded until end of the current turn: Orc. Immune to Blinded: Goblin.',
      }));
    });

    it('an all-immune burst names every target as immune — the uniform Blinded tail is never claimed', async () => {
      // BOTH targets immune: the damage still resolves, but the summary must
      // never carry the uniform "and are Blinded" tail for this burst.
      isConditionImmune2024.mockResolvedValue(true);
      const orc = { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 30 };
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [GOBLIN, orc] });

      const result = await runConfirm({ payload: { selectedTargets: ['Goblin', 'Orc'] } });

      expect(result.payload.description).toBe(
        'TestWarlock unleashes Searing Vengeance! Ally regains 25 HP. 2 creatures take 10 Radiant damage (5, 5); immune to Blinded: Goblin, Orc.'
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'Searing Vengeance used on Ally — healed for 25 HP. 2 creatures take 10 Radiant damage; immune to Blinded: Goblin, Orc.',
      }));
      // the damage still resolves for BOTH targets; zero condition faces for both
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(2);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });
  });

  it('logs 0/0 hp_change when a selected creature is missing from the combat context', async () => {
    mockCombatCreatures([]);

    const result = await runConfirm();

    // full-shape pin: the ?? 0 fallbacks on a creature lookup miss
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'hp_change',
      characterName: 'TestWarlock',
      targetName: 'Goblin',
      delta: -10,
      currentHp: 0,
      maxHp: 0,
      isHealing: false,
    });
    // the flow does not abort on the miss — damage/blinded/popup still land
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(goblinConditionWrites()).toEqual([
      ['Goblin', 'activeConditions', ['blinded'], campaignName],
    ]);
    expect(result.type).toBe('popup');
  });

  describe('damage roll composition', () => {
    it('handles rollExpression returning zero damage with an empty rollDisplay', async () => {
      diceRoller.rollExpression.mockReturnValue({ total: 0, rolls: [] });

      const result = await runConfirm();

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('0 Radiant damage');
      // rolls: [] omits the parenthesised display entirely
      expect(result.payload.description).not.toContain('(');
    });

    // No-fallback law (charter Class A — the #1074 spell-face sibling, the
    // confirm-lane face; fixpass#1095): the retired
    // `automation.damageType || 'Radiant'` tail fabricated the burst's damage
    // type for a corrupt/missing automation row (the disk row — 2024/
    // classes.json, the ONLY ruleset that authors this feature — sources
    // damageType "Radiant", so the tail only ever fired on a corrupt row),
    // laundering it into the engine application, the roll row, and every copy
    // word. Validate-first refusal, ZERO writes — the guardianOfFaith
    // data-hole sibling shape (press-facing: console.error + refusal row +
    // popup). The old "uses default damageType" pin blessed the fabrication
    // and is flipped into this guard census.
    // Two distinct guard arms: the typeof arm (missing/null/42 all fail it
    // identically — one face) and the trim arm ('').
    it.each([
      { label: 'missing', automation: { damageExpression: '2d8 + CHA modifier', usesMax: 1 } },
      { label: 'an empty string', automation: { damageExpression: '2d8 + CHA modifier', damageType: '', usesMax: 1 } },
    ])('refuses loudly with zero writes when automation.damageType is $label (never fabricated Radiant)', async ({ automation }) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await runConfirm({ automation });

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's damage type could not be resolved. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[searingVengeance] Refusing confirm — automation row carries no damageType (never fabricate):',
          automation,
        );
        // W13=A refusal row (the guardianOfFaith data-hole sibling idiom) —
        // exactly one call, the refusal row itself.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'damage_type_missing',
          description: "Searing Vengeance refused: the automation row's damage type could not be resolved Nothing spent.",
        }));
        // ZERO writes: no use spend, no heal, no damage, no expiration — and
        // the guard sits before the combat read (fail fast).
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // Copy honesty (Class D — the #1090 interpolation shape): the burst's
    // damage type is ROW-SOURCED — the engine application, the roll row's
    // byte AND copy word, and both summary rows all state the automation
    // row's damageType, never an author-remembered "Radiant". A divergent
    // fixture row proves the copy follows the data (the disk row happens to
    // author 'Radiant'; a 'Fire' row must render 'Fire' everywhere).
    it('states the row-sourced damageType in the engine types, the roll row, and the summary copy', async () => {
      const result = await runConfirm({ automation: { damageExpression: '2d8 + CHA modifier', damageType: 'Fire', usesMax: 1 } });

      // the engine applies the row's type …
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        expect.anything(), 'Goblin', 10, ['Fire'],
        { campaignName, characters: [], ignoreResistance: false, attackerName: 'TestWarlock' }
      );
      // … the roll row carries the row's byte and word …
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'roll',
        targetName: 'Goblin',
        damageType: 'Fire',
        description: 'Searing Vengeance dealt 10 Fire damage to Goblin.',
      }));
      // … the ability_use summary and the popup state it too.
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'Searing Vengeance used on Ally — healed for 25 HP. 1 creatures take 10 Fire damage and are Blinded until end of the current turn.',
      }));
      expect(result.payload.description).toBe(
        'TestWarlock unleashes Searing Vengeance! Ally regains 25 HP. 1 creatures take 10 Fire damage (5, 5) and are Blinded until end of the current turn.'
      );
    });

    it.each([
      { label: 'resolves CHA modifier from abilities bonus (canonical PlayerStats shape)', abilities: [{ name: 'Charisma', bonus: 5 }], expectedExpression: '2d8+5' },
      { label: 'formats negative CHA modifier without a double sign', abilities: [{ name: 'Charisma', bonus: -2 }], expectedExpression: '2d8-2' },
      { label: 'resolves zero CHA modifier when abilities are missing', abilities: undefined, expectedExpression: '2d8+0' },
    ])('$label', async ({ abilities, expectedExpression }) => {
      await runConfirm({
        playerStats: abilities
          ? { ...DEFAULT_PLAYER_STATS, abilities }
          : DEFAULT_PLAYER_STATS,
      });

      expect(diceRoller.rollExpression).toHaveBeenCalledWith(expectedExpression);
      // the roll row's formula byte carries the ROW-AUTHORED expression
      // unchanged (never the resolved '2d8+5' composition) — disk-row control.
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'roll',
        targetName: 'Goblin',
        formula: '2d8 + CHA modifier',
      }));
    });
  });

  // ── Row data holes: the residual tail family (fixpass#1107, charter Class A) ───
  // The retired `automation.damageExpression || '2d8 + CHA modifier'` tail,
  // the `diceBase ... || '2d8'` strip tail, and the `automation.usesMax || 1`
  // cap tail each fabricated a game value for a corrupt/missing row (the disk
  // row — 2024/classes.json, the ONLY row that authors this feature — sources
  // all three: "2d8 + CHA modifier" decomposing to dice base "2d8", usesMax
  // 1). ONE validate-first guard (resolveConfirmRowFaces — the §45 hoist
  // precedent) for the family: loud console.error + refusal row + popup, ZERO
  // writes, BEFORE the combat read and the use spend — the landed damageType
  // data-hole sibling idiom. No pre-existing pin blessed any of the three
  // tails (every quad row authors all three faces), so nothing is flipped —
  // this census is new.
  describe('confirm row data holes (residual tail family)', () => {
    // Two distinct guard arms: the typeof arm (missing/null/42 all fail it
    // identically — one face) and the trim arm — the whitespace-only string is
    // the STRONGER trim face ('' would also pass an untrimmed `=== ''` check).
    it.each([
      { label: 'missing', automation: { damageType: 'Radiant', usesMax: 1 } },
      { label: 'a whitespace-only string', automation: { damageExpression: '   ', damageType: 'Radiant', usesMax: 1 } },
    ])('refuses loudly with zero writes when automation.damageExpression is $label (never fabricated "2d8 + CHA modifier")', async ({ automation }) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await runConfirm({ automation });

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's damage expression could not be resolved. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[searingVengeance] Refusing confirm — automation row data hole (damage_expression_missing, never fabricate):',
          automation,
        );
        // W13=A refusal row — exactly one call, the refusal row itself.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'damage_expression_missing',
          description: "Searing Vengeance refused: the automation row's damage expression could not be resolved Nothing spent.",
        }));
        // ZERO writes + fail fast: the guard sits before the combat read and spend.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // The leading-plus face is the stronger strip face: it exercises the regex's
    // optional-plus arm — a regression there yields ' +' as the dice base and a
    // DIFFERENT refusal reason (dice_base_unrollable), which this pin catches.
    it.each([
      { label: 'is a leading-plus CHA modifier', damageExpression: ' + CHA modifier' },
    ])('refuses loudly with zero writes when the damage expression $label (never fabricated "2d8")', async ({ damageExpression }) => {
      const automation = { damageExpression, damageType: 'Radiant', usesMax: 1 };
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await runConfirm({ automation });

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's damage expression carries no dice base. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[searingVengeance] Refusing confirm — automation row data hole (dice_base_unresolvable, never fabricate):',
          automation,
        );
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'dice_base_unresolvable',
          description: "Searing Vengeance refused: the automation row's damage expression carries no dice base Nothing spent.",
        }));
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // Mutation-unique faces per guard arm: missing (the primary fabricate face —
    // the retired `|| 1` tail granted a use from nothing), zero (the retired tail
    // GRANTED a use from a zero cap), and Infinity — the ONLY value that uniquely
    // pins the isFinite arm ('abc'/missing fail typeof-or-isFinite alike; a stored
    // NaN is over-determined by the >= 1 arm; Infinity would ride a typeof+range
    // -only guard into a fabricated spend).
    it.each([
      { label: 'missing', automation: { damageExpression: '2d8 + CHA modifier', damageType: 'Radiant' } },
      { label: 'zero (the retired tail GRANTED a use from a zero cap)', automation: { damageExpression: '2d8 + CHA modifier', damageType: 'Radiant', usesMax: 0 } },
      { label: 'an infinite number', automation: { damageExpression: '2d8 + CHA modifier', damageType: 'Radiant', usesMax: Infinity } },
    ])('refuses loudly with zero writes when automation.usesMax is $label (never fabricated a single use)', async ({ automation }) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await runConfirm({ automation });

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's uses cap could not be resolved. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[searingVengeance] Refusing confirm — automation row data hole (uses_cap_invalid, never fabricate):',
          automation,
        );
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'uses_cap_invalid',
          description: "Searing Vengeance refused: the automation row's uses cap could not be resolved Nothing spent.",
        }));
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // Healthy cap control (the disk row's authored values flow through
    // unchanged) — strengthened to a DISCRIMINATING cap: usesMax 3 with an
    // absent bucket must spend to 2, proving the row's cap rides the spend
    // (a fabricated `|| 1` default would write 0; the bucket=1 default path
    // cannot tell the two apart).
    it('the bucket-absent face rides the row-authored cap: usesMax 3 spends to 2 (never a fabricated single use)', async () => {
      // The bucket has never been written (null — the pre-first-spend truth).
      mockRuntimeValues({ searingVengeanceUses: null, activeConditions: [] });

      await runConfirm({ automation: { damageExpression: '2d8 + CHA modifier', damageType: 'Radiant', usesMax: 3 } });

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('TestWarlock', 'searingVengeanceUses', 2, campaignName);
    });
  });

  // ── fixpass#1111 faces [e]+[f]: the unrollable-dice + exhaustion censuses ───
  // Face [e]: the retired `damageResult?.total || 0` tail fabricated a
  // 0-damage roll + "dealt 0 Radiant damage" claims whenever rollExpression
  // returned NULL for an unrollable expression ("banana+5" passed the retired
  // non-empty dice-base check). TWO compose: (1) the engine's OWN
  // canRollExpression predicate in resolveConfirmRowFaces refuses junk at
  // confirm with a clear reason (the diceRoller mock is an importOriginal
  // spread — canRollExpression is REAL in this lane); (2) the roll rides
  // BEFORE the spend (resolveBurstSpendReadiness) and a residual null roll
  // refuses with NOTHING SPENT. Face [f]: the confirm lane's MISSING `<= 0`
  // spend gate — a stored bucket of 0 (genuine exhaustion landing between
  // modal-open and confirm: the shared runtime store is multi-writer) spent
  // to -1; the handle-lane exhaustion gate's twin.
  describe('confirm unrollable dice + exhaustion gates (fixpass#1111)', () => {
    // One face pins the arm: the CHA-suffixed junk base exercises the strip
    // pipeline AND the canRoll refusal in one input (a bare word hits the same
    // canRoll branch with less pipeline coverage).
    it.each([
      { label: 'junk dice', damageExpression: 'banana+5 + CHA modifier' },
    ])('refuses loudly with zero writes when the dice base is $label (never fabricated a 0-damage roll)', async ({ damageExpression }) => {
      const automation = { damageExpression, damageType: 'Radiant', usesMax: 1 };
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await runConfirm({ automation });

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's damage expression carries no rollable dice. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[searingVengeance] Refusing confirm — automation row data hole (dice_base_unrollable, never fabricate):',
          automation,
        );
        // W13=A refusal row — exactly one call, the refusal row itself.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'dice_base_unrollable',
          description: "Searing Vengeance refused: the automation row's damage expression carries no rollable dice Nothing spent.",
        }));
        // ZERO writes + fail fast: the guard sits before the combat read, the
        // spend, and the roll itself.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // The residual null-roll face: a dice base that canRoll-PASSES — 'junk
    // plus 2' rides the engine's plus-chain constant leg — whose
    // CHA-composed expression still rolls NULL refuses with NOTHING SPENT
    // (the retired `|| 0` tail fabricated the 0-damage roll + claim here).
    // The roll rides before the spend, so the refusal is honest: zero writes.
    it('refuses loudly with zero writes when the roll returns null for a canRoll-passing dice base', async () => {
      diceRoller.rollExpression.mockReturnValue(null);
      const automation = { damageExpression: 'junk plus 2 + CHA modifier', damageType: 'Radiant', usesMax: 1 };
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await runConfirm({ automation });

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's damage expression could not be rolled. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          "[searingVengeance] Refusing confirm — the automation row's damage expression could not be rolled (never fabricate):",
          automation,
        );
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'damage_roll_unrollable',
          description: "Searing Vengeance refused: the automation row's damage expression could not be rolled Nothing spent.",
        }));
        // The roll WAS attempted (the canRoll gate let the base through) —
        // but ZERO writes: the refusal sits before the spend, the heal, and
        // the damage.
        expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // The 0 face is the historically-flagged one (genuine exhaustion landing
    // between modal-open and confirm); a negative bucket hits the same
    // `<= 0` arm.
    it.each([
      ['a stored bucket of 0 (genuine exhaustion between modal-open and confirm)', 0],
    ])('refuses with the W13 exhaustion row and zero writes for %s (never spent to -1)', async (_label, corrupt) => {
      mockRuntimeValues({ searingVengeanceUses: corrupt, activeConditions: [] });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await runConfirm();

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: 'Searing Vengeance has no uses remaining. Must finish a Long Rest to regain.',
            automation: DEFAULT_AUTOMATION,
          },
        });
        // W13=A exhaustion row — the handle-lane gate's twin. NO console.error:
        // a legitimate rules refusal is NOT a data hole (the handle gate's
        // byte shape).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'no_uses_remaining',
          description: 'Searing Vengeance refused: no uses remaining (must finish a Long Rest to regain). Nothing spent.',
        }));
        expect(consoleErrorSpy).not.toHaveBeenCalled();
        // ZERO writes: no spend (the -1 fabrication is gone), no heal, no
        // damage, no expiration — and nothing rolled (the resolver gates the
        // exhaustion face BEFORE the roll).
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  it('handles multiple targets by applying damage to each', async () => {
    const orc = { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 30 };
    const cs = { creatures: [GOBLIN, orc] };
    damageUtils.getCombatContext.mockResolvedValue(cs);

    const result = await runConfirm({ payload: { selectedTargets: ['Goblin', 'Orc'] } });

    // damage rolled ONCE and shared across the burst
    expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);

    // full-args damage pin on each target (quad-canonical)
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(2);
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
      cs, 'Goblin', 10, ['Radiant'], { campaignName, characters: [], ignoreResistance: false, attackerName: 'TestWarlock' }
    );
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
      cs, 'Orc', 10, ['Radiant'], { campaignName, characters: [], ignoreResistance: false, attackerName: 'TestWarlock' }
    );

    // ordered full-write census: use consumption → healed-target pending-condition
    // clear (pinned nowhere else in the quad) → per-target blinded fanout, in
    // exactly this sequence
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWarlock', 'searingVengeanceUses', 0, campaignName],
      ['Ally', 'activeConditions', [], campaignName],
      ['Goblin', 'activeConditions', ['blinded'], campaignName],
      ['Orc', 'activeConditions', ['blinded'], campaignName],
    ]);
    // one blinded expiration per selected creature
    expect(expirations.addExpiration).toHaveBeenCalledTimes(2);

    // per-creature damage roll logs
    expect(addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({ type: 'roll', targetName: 'Goblin' })
    );
    expect(addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({ type: 'roll', targetName: 'Orc' })
    );

    // full-string popup composition incl. count + rollDisplay
    expect(result.payload.description).toBe(
      'TestWarlock unleashes Searing Vengeance! Ally regains 25 HP. 2 creatures take 10 Radiant damage (5, 5) and are Blinded until end of the current turn.'
    );
  });

  describe('error handling', () => {
    it('continues processing and returns result when addEntry rejects', async () => {
      addEntry.mockRejectedValue(new Error('log fails'));

      const result = await runConfirm();

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Searing Vengeance');
      // game-state side effects still land despite every log call rejecting
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin', 'activeConditions', ['blinded'], campaignName
      );
    });
  });
});
