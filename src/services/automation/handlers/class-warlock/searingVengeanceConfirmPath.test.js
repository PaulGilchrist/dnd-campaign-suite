// @maintained-by-ai 2026-11-26
// SEARING VENGEANCE CONFIRM LANE (quad file 2/4). Canonical home of:
// - confirm-path guards: selectedTargets guard table (null/undefined/empty array),
//   no-combat-at-confirm popup (Handler.test.js covers the handle() twin only),
//   both with no-side-effect pins (no combat read, no roll, no runtime write).
// - CHA modifier resolution table ('2d8+5' canonical / '2d8-2' sign formatting /
//   '2d8+0' missing-abilities fallback) — the quad's rollExpression pins point here.
// - blinded dedupe + storedConditions coercion table (skip-if-present incl.
//   case-insensitive, append-preserving, null/non-array → ['blinded']).
// - multi-target fanout: ONE shared roll, quad-canonical full-args applyDamageToTarget
//   pins on each creature, the fan-out pinned as an ORDERED setRuntimeValue census
//   (uses 1→0 → healed-target pending clear at handler :191 → per-target blinded),
//   expiration counts, per-target roll logs, and full-string popup composition
//   including the '(r1, r2)' rollDisplay.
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
    it.each([
      { label: 'null', selectedTargets: null },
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
  it.each([
    ['a non-numeric string', 'abc'],
    ['an object', {}],
    ['a literal NaN', NaN],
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

    it('still applies Blinded in the strongest form to a non-immune target', async () => {
      isConditionImmune2024.mockResolvedValue(false);
      const roster = [{ name: 'Goblin' }];

      await runConfirm({ characters: roster });

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, roster, 'blinded');
      // the full condition face: write + until_end_of_current_turn expiration + log row
      expect(goblinConditionWrites()).toEqual([
        ['Goblin', 'activeConditions', ['blinded'], campaignName],
      ]);
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'condition',
        characterName: 'Goblin',
        condition: 'blinded',
        source: 'Searing Vengeance',
      }));
    });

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
        'TestWarlock unleashes Searing Vengeance! Ally regains 25 HP. 2 creatures take 10 radiant damage (5, 5); Blinded until end of the current turn: Orc. Immune to Blinded: Goblin.'
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'Searing Vengeance used on Ally — healed for 25 HP. 2 creatures take 10 radiant damage; Blinded until end of the current turn: Orc. Immune to Blinded: Goblin.',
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
        'TestWarlock unleashes Searing Vengeance! Ally regains 25 HP. 2 creatures take 10 radiant damage (5, 5); immune to Blinded: Goblin, Orc.'
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'Searing Vengeance used on Ally — healed for 25 HP. 2 creatures take 10 radiant damage; immune to Blinded: Goblin, Orc.',
      }));
      // the damage still resolves for BOTH targets; zero condition faces for both
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(2);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });
  });

  it('logs 0/0 hp_change when a selected creature is missing from the combat context', async () => {
    mockCombatCreatures([]);

    const result = await runConfirm();

    // full-shape pin: the ?? 0 fallbacks at handler :296-297 on a creature lookup miss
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
      expect(result.payload.description).toContain('0 radiant damage');
      // rolls: [] omits the parenthesised display entirely (handler :257)
      expect(result.payload.description).not.toContain('(');
    });

    it('uses default damageType when automation.damageType is not set', async () => {
      await runConfirm({ automation: { damageExpression: '2d8 + CHA modifier', usesMax: 1 } });

      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'roll',
          damageType: 'Radiant',
        })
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
    // clear (handler :191, pinned nowhere else in the quad) → per-target blinded
    // fanout, in exactly this sequence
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
      'TestWarlock unleashes Searing Vengeance! Ally regains 25 HP. 2 creatures take 10 radiant damage (5, 5) and are Blinded until end of the current turn.'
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
