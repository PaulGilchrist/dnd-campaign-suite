// S186 (fixpass #1211) — resolveGatedSpellLevel input-boundary honesty (Class A,
// the no-fallback standing law). The modal's Counterspell level resolver carried
// four `|| 0` tails UPSTREAM of the #1209 helper guard: a corrupt/missing level
// (garbage stamp, empty string, boolean, failed spells.json lookup, missing
// record) was laundered to 0 = cantrip HERE, and the guard downstream — which
// refuses `!Number.isInteger(spellLevel) || spellLevel < 0` — then received a
// healthy-looking 0 it could NOT distinguish from an authored cantrip → the
// fabricated level auto-countered (the #1174/#1209 laundering shape transposed
// onto the modal boundary).
//
// The fix retires the tails: the modal is the lane's INPUT BOUNDARY — authored
// values (stamped levels, the isCantrip engine flag, spells.json `level`) pass
// through UNCHANGED; corrupt values FLOW THROUGH to the helper's validate-first
// guard, which refuses them loudly (level_corrupt, zero writes — #1209's shape).
//
// Pins (queue line, strongest form):
//  1. Boundary falsifier — every corrupt face flows through UNMODIFIED (never a
//     fabricated 0/1): garbage/empty/bool/NaN/non-integer/negative/Infinity
//     stamps on spellLevel + overchannelSpellLevel, failed lookups (incl. the
//     save/AOE lanes' attackName-less rows), missing records.
//  2. Authored faces pass unchanged — stamped 0/3/4, overchannel 5, the
//     isCantrip flag, precedence (stamp > flag > lookup), spells.json data hits
//     (5e + 2024 legs) incl. the legitimate cantrip 0.
//  3. End-to-end lane falsifier — the REAL resolver with the REAL modal boundary
//     as deps.resolveSpellLevel (no fixture laundering between): a corrupt
//     stamp / corrupt overchannel / failed lookup refuses BEFORE any write —
//     no roll, no spend, no latch, one counterspell_refused row.
//  4. Controls — the authored cantrip 0 (flag + stamp + lookup) still AUTO-
//     counters (spend + latch + stamp + auto-countered row, no roll); an
//     authored 4th-level still checks (d20+mod vs DC 10+level — #1207).
//  5. Full-fidelity press lane (render + click, NO resolver mock): the modal's
//     :3228 wiring carries the real resolveGatedSpellLevel — a corrupt stamped
//     level through an actual Counterspell press refuses loudly; an authored
//     cantrip press still auto-counters.
//
// Controls that stay byte-identical (run, never edited): #1209's helper pins +
// #1207's boundary pins (MonsterCardHelpers.gated-reaction.test.js) and #1203's
// s121 pins (MonsterCardModal.s121-spellcasting-mod.test.jsx).
import { render, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal, { resolveGatedSpellLevel } from './MonsterCardModal.jsx';
import { resolveMonsterGatedReaction, MONSTER_REACTION_USES_KEY } from './MonsterCardHelpers.js';
import { makeProps, defaultConditionEffects } from './MonsterCardModal.test-utils.js';
import monsters from '../../../public/data/monsters.json';

// ── Mocks (s121 harness shape; MonsterCardHelpers is REAL — these pins run the
//    real resolver + the real #1209 guard. Only the module graph's IO seams are
//    mocked; the lane under test never is) ───────────────────────────────────

const mocks = vi.hoisted(() => ({
  spells5e: { current: [] },
  spells2024: { current: [] },
  combatContext: { current: null },
}));

vi.mock('../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 8, rolls: [3, 5], modifier: 2 })),
  rollExpressionDoubled: vi.fn(() => ({ total: 16, rolls: [3, 5], modifier: 2 })),
}));

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  // Ruleset-aware spell lists — findMonsterSpell's 5e-then-2024 legs are both
  // reachable (the modal's Spellcasting chips read the same loader).
  loadSpells: vi.fn(async (ruleset) => (ruleset === '2024' ? mocks.spells2024.current : mocks.spells5e.current)),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  return {
    default: vi.fn(() => ({
      get popupHtml() { return _popupHtml; },
      setPopupHtml: vi.fn((val) => { _popupHtml = val; }),
      rollAttack: vi.fn(),
      rollDamage: vi.fn(),
      rollAbilityCheck: vi.fn(),
      rollSavingThrow: vi.fn(),
      rollSkillCheck: vi.fn(),
      rollInitiative: vi.fn(),
      quickRollPlayerSave: vi.fn(),
    })),
    _getPopupHtml: () => _popupHtml,
  };
});

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ ...defaultConditionEffects })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((types) => (types || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn(({ creatures }, name) => (creatures || []).find(c => c.name === name) || null),
  getCombatContext: vi.fn(async () => mocks.combatContext.current),
}));

vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal', reason: '' })),
  getDistanceFeet: vi.fn(() => null),
  getNearestPlacedItem: vi.fn(() => null),
  rangeToFeet: vi.fn((r) => (typeof r === 'number' ? r : 30)),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMapData: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/shared/abilityLookup.js', () => ({
  getAbilitySaveModifier: vi.fn(() => 0),
}));

const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => { store[`${characterKey}.${propertyName}`] = value; return Promise.resolve(); }),
    getRuntimeValue: vi.fn((characterKey, propertyName) => store[`${characterKey}.${propertyName}`] ?? null),
    useRuntimeValue: vi.fn((characterKey, propertyName) => store[`${characterKey}.${propertyName}`] ?? null),
  };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: runtime.useRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getRuntimeValue: runtime.getRuntimeValue,
  setRuntimeObject: vi.fn(() => Promise.resolve()),
}));

// ── Re-import mocked modules ────────────────────────────────────────────────
import { addEntry } from '../../services/ui/logService.js';

// ── Census constants (the helper lane's shapes, verbatim) ───────────────────
const COUNTERSPELL_ACTION = monsters.find(m => m.index === 'aberrant-cultist').reactions[0];
const ABERRANT_CULTIST = monsters.find(m => m.index === 'aberrant-cultist');
const CULTIST = 'Aberrant Cultist 1';
const PC = 'DivinationWizard';

function pcSpellAttack(overrides = {}) {
  return { attackerName: PC, targetName: CULTIST, attackName: 'Fire Bolt', rollType: 'attack', damageSchool: 'Evocation', isCantrip: true, ...overrides };
}

function csWithPC(round = 1) {
  return { round, creatures: [{ name: PC, type: 'player' }, { name: CULTIST, type: 'npc' }] };
}

// ── 1: the boundary falsifier — corrupt faces flow through UNMODIFIED ───────

describe('S186 resolveGatedSpellLevel — corrupt faces flow through UNMODIFIED (never a fabricated 0)', () => {
  beforeEach(() => {
    mocks.spells5e.current = [];
    mocks.spells2024.current = [];
  });

  it.each([
    ['no record at all (null)', null, null],
    ['no record at all (undefined)', undefined, null],
    ['garbage spellLevel stamp', { spellLevel: 'Fireball' }, 'Fireball'],
    ['empty-string spellLevel stamp', { spellLevel: '' }, ''],
    ['boolean-true spellLevel stamp', { spellLevel: true }, true],
    ['boolean-false spellLevel stamp', { spellLevel: false }, false],
    ['NaN spellLevel stamp', { spellLevel: NaN }, NaN],
    ['array spellLevel stamp', { spellLevel: [] }, []],
    ['non-integer spellLevel stamp', { spellLevel: 2.5 }, 2.5],
    ['negative spellLevel stamp', { spellLevel: -1 }, -1],
    ['Infinity spellLevel stamp', { spellLevel: Infinity }, Infinity],
    ['garbage overchannelSpellLevel stamp', { overchannelSpellLevel: 'Fireball' }, 'Fireball'],
    ['boolean overchannelSpellLevel stamp', { overchannelSpellLevel: true }, true],
    ['empty-string overchannelSpellLevel stamp', { overchannelSpellLevel: '' }, ''],
    ['failed spells.json lookup (unknown attackName)', { attackName: 'Nowhere' }, undefined],
    ['missing attackName (save/AOE lanes stamp none)', { attackerName: PC, rollType: 'attack' }, undefined],
  ])('%s → passes through to the helper guard, never 0', async (_label, lastAttack, expected) => {
    const result = await resolveGatedSpellLevel(lastAttack);
    expect(result, _label).toStrictEqual(expected);
    // The falsifier: no retired tail may mint a fabricated 0 from a corrupt face.
    expect(result, _label).not.toBe(0);
  });
});

// ── 2: the authored faces pass through UNCHANGED ────────────────────────────

describe('S186 resolveGatedSpellLevel — AUTHORED faces pass through UNCHANGED', () => {
  beforeEach(() => {
    mocks.spells5e.current = [];
    mocks.spells2024.current = [];
  });

  it('stamped levels pass through (0 = the legitimate cantrip, 3, 4)', async () => {
    expect(await resolveGatedSpellLevel({ spellLevel: 0 })).toBe(0);
    expect(await resolveGatedSpellLevel({ spellLevel: 3 })).toBe(3);
    expect(await resolveGatedSpellLevel({ spellLevel: 4 })).toBe(4);
  });

  it('stamped overchannelSpellLevel passes through', async () => {
    expect(await resolveGatedSpellLevel({ overchannelSpellLevel: 5 })).toBe(5);
  });

  it('the isCantrip engine flag is the honest authored cantrip face (0)', async () => {
    expect(await resolveGatedSpellLevel({ isCantrip: true })).toBe(0);
  });

  it('precedence: spellLevel stamp > isCantrip flag > spells.json lookup', async () => {
    mocks.spells5e.current = [{ name: 'Fire Bolt', level: 0 }, { name: 'Fireball', level: 3 }];
    expect(await resolveGatedSpellLevel({ spellLevel: 4, isCantrip: true })).toBe(4);
    expect(await resolveGatedSpellLevel({ isCantrip: true, attackName: 'Fireball' })).toBe(0);
    expect(await resolveGatedSpellLevel({ spellLevel: 2, overchannelSpellLevel: 5 })).toBe(2);
  });

  it('spells.json data hits pass the authored level through (5e leg)', async () => {
    mocks.spells5e.current = [{ name: 'Fire Bolt', level: 0 }, { name: 'Fireball', level: 3 }];
    expect(await resolveGatedSpellLevel({ attackName: 'Fire Bolt' })).toBe(0);
    expect(await resolveGatedSpellLevel({ attackName: 'Fireball' })).toBe(3);
  });

  it('the 2024 ruleset leg resolves when the 5e list misses', async () => {
    mocks.spells2024.current = [{ name: 'Chill Touch', level: 0 }];
    expect(await resolveGatedSpellLevel({ attackName: 'Chill Touch' })).toBe(0);
  });
});

// ── 3+4: end-to-end — the REAL resolver with the REAL modal boundary ────────

describe('S186 end-to-end — the REAL resolver with the REAL modal boundary (no fixture laundering)', () => {
  beforeEach(() => {
    mocks.spells5e.current = [];
    mocks.spells2024.current = [];
  });

  function makeCounterDeps({ lastAttack, d20 = 10 } = {}) {
    const state = {};
    const logs = [];
    const campaignWrites = [];
    return {
      state,
      logs,
      campaignWrites,
      deps: {
        findLastAttack: vi.fn(async () => lastAttack),
        getCombatContext: vi.fn(async () => csWithPC(1)),
        getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? null),
        setRuntimeValue: vi.fn(async (key, prop, value) => {
          if (key === 'campaign' && prop === 'lastAttack') campaignWrites.push(value);
          state[`${key}.${prop}`] = value;
        }),
        addEntry: vi.fn(async (c, e) => { logs.push(e); }),
        rollD20: vi.fn(() => d20),
        spellAbilityMod: 4,
        // The modal's REAL boundary function — exactly what the press lane
        // wires at MonsterCardModal.jsx (:3228 deps.resolveSpellLevel).
        resolveSpellLevel: resolveGatedSpellLevel,
      },
    };
  }

  const press = (deps) => resolveMonsterGatedReaction({ action: COUNTERSPELL_ACTION, monsterName: CULTIST, campaignName: 'test-campaign', deps });

  it.each([
    ['garbage spellLevel stamp', pcSpellAttack({ spellLevel: 'Fireball', isCantrip: false }), 'Fireball'],
    ['corrupt overchannelSpellLevel stamp', pcSpellAttack({ overchannelSpellLevel: 'Fireball', isCantrip: false }), 'Fireball'],
    ['failed spells.json lookup', pcSpellAttack({ attackName: 'Nowhere', isCantrip: false }), undefined],
  ])('%s refuses BEFORE any write — no roll, no spend, no latch, counterspell_refused row', async (_label, lastAttack, launderedFace) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { state, logs, campaignWrites, deps } = makeCounterDeps({ lastAttack });
      const result = await press(deps);
      expect(result.ok, _label).toBe(false);
      expect(result.message, _label).toMatch(/level is unreadable/);
      expect(deps.rollD20, _label).not.toHaveBeenCalled();
      expect(deps.setRuntimeValue, _label).not.toHaveBeenCalled();
      expect(campaignWrites, _label).toEqual([]);
      expect(state[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`], _label).toBeUndefined();
      expect(state[`${CULTIST}._counterspell_usedRound`], _label).toBeUndefined();
      expect(logs, _label).toHaveLength(1);
      expect(logs[0], _label).toMatchObject({ type: 'automation', automationType: 'counterspell_refused', name: 'Counterspell', characterName: CULTIST });
      expect(logs[0].description, _label).toMatch(/level_corrupt/);
      // The guard's loud console.error — and its payload IS the corrupt face the
      // modal boundary passed through (never a fabricated 0).
      const guardCalls = errSpy.mock.calls.filter(([msg]) => String(msg).includes('corrupt spell level'));
      expect(guardCalls, _label).toHaveLength(1);
      expect(guardCalls[0][1], _label).toEqual({ spellLevel: launderedFace });
    } finally {
      errSpy.mockRestore();
    }
  });

  it('CONTROL — the authored cantrip 0 (isCantrip flag) still AUTO-counters: spend + latch + stamp + row, no roll', async () => {
    const { state, logs, campaignWrites, deps } = makeCounterDeps({ lastAttack: pcSpellAttack() });
    const result = await press(deps);
    expect(result.ok).toBe(true);
    expect(result.countered).toBe(true);
    expect(deps.rollD20).not.toHaveBeenCalled();
    expect(state[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ counterspell: 1 });
    expect(state[`${CULTIST}._counterspell_usedRound`]).toBe(1);
    expect(campaignWrites).toHaveLength(1);
    expect(campaignWrites[0]).toMatchObject({ counterspellResolved: true, counteredBy: CULTIST });
    const spend = logs.find(l => l.type === 'ability_use');
    expect(spend).toBeTruthy();
    expect(spend.abilityName).toBe('Counterspell');
    expect(spend.description).toMatch(/auto-countered/);
  });

  it('CONTROL — a stamped 0 (authored cantrip) auto-counters identically', async () => {
    const { state, deps } = makeCounterDeps({ lastAttack: pcSpellAttack({ isCantrip: false, spellLevel: 0 }) });
    const result = await press(deps);
    expect(result.ok).toBe(true);
    expect(deps.rollD20).not.toHaveBeenCalled();
    expect(state[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ counterspell: 1 });
  });

  it('CONTROL — an authored 4th-level still CHECKS (d20+mod vs DC 10+level — #1207 boundary)', async () => {
    const { deps } = makeCounterDeps({ lastAttack: pcSpellAttack({ isCantrip: false, spellLevel: 4 }), d20: 10 });
    const result = await press(deps);
    expect(deps.rollD20).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);
    expect(result.countered).toBe(true);
    // 10 + 4 (WIS) = 14 vs DC 14 → countered (the #1207 boundary, both pins intact).
    expect(result.message).toMatch(/vs DC 14 — countered/);
  });
});

// ── 5: full-fidelity press lane — render + click, the REAL :3228 wiring ─────

describe('S186 full-fidelity press lane — render + click, the REAL wiring, no resolver mock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    mocks.spells5e.current = [];
    mocks.spells2024.current = [];
    mocks.combatContext.current = csWithPC(1);
  });

  function linkByText(text) {
    return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.textContent.includes(text)) || null;
  }

  function renderCultistPress() {
    const props = makeProps(ABERRANT_CULTIST, {
      creatureName: CULTIST,
      creatures: [{ name: CULTIST, type: 'npc' }],
    });
    render(<MonsterCardModal {...props} />);
    const chip = linkByText('Counterspell');
    expect(chip).toBeTruthy();
    return chip;
  }

  it('FALSIFIER — a corrupt stamped level through an actual press reaches the helper refusal: no fabricated auto-counter', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      runtime.store['campaign.lastAttack'] = pcSpellAttack({ spellLevel: 'Fireball', isCantrip: false });
      const chip = renderCultistPress();
      await act(async () => { fireEvent.click(chip); });

      // Zero spend, zero latch — the fabricated auto-counter never happened.
      expect(runtime.store[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]).toBeUndefined();
      expect(runtime.store[`${CULTIST}._counterspell_usedRound`]).toBeUndefined();
      // Loud refusal: the helper guard's console.error + the counterspell_refused
      // audit row (the lane's refusal transport — audit-row-only at the modal).
      const guardCalls = errSpy.mock.calls.filter(([msg]) => String(msg).includes('corrupt spell level'));
      expect(guardCalls).toHaveLength(1);
      expect(guardCalls[0][1]).toEqual({ spellLevel: 'Fireball' });
      expect(addEntry).toHaveBeenCalledTimes(1);
      const entry = addEntry.mock.calls[0][1];
      expect(entry).toMatchObject({ type: 'automation', characterName: CULTIST, automationType: 'counterspell_refused', name: 'Counterspell' });
      expect(entry.description).toMatch(/level_corrupt/);
    } finally {
      errSpy.mockRestore();
    }
  });

  it('CONTROL — the authored cantrip press still auto-counters through the real wiring', async () => {
    runtime.store['campaign.lastAttack'] = pcSpellAttack();
    const chip = renderCultistPress();
    await act(async () => { fireEvent.click(chip); });

    expect(runtime.store[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ counterspell: 1 });
    expect(runtime.store[`${CULTIST}._counterspell_usedRound`]).toBe(1);
    const spend = addEntry.mock.calls.map(([, e]) => e).find(e => e.type === 'ability_use');
    expect(spend).toBeTruthy();
    expect(spend.description).toMatch(/auto-countered/);
    expect(runtime.store['campaign.lastAttack']).toMatchObject({ counterspellResolved: true });
  });
});