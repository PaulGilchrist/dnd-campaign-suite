// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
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
// Pins (2026-12-23 maintain pass — trimmed to this file's UNIQUE lane: the
// boundary itself + the full-fidelity press wiring; the resolver-level pins live
// at their owner):
//  1. Boundary falsifier — corrupt faces flow through UNMODIFIED (never a
//     fabricated 0/1): one row per retired tail + the distinct corrupt class it
//     launders (falsy record; empty/garbage/boolean spellLevel stamps;
//     empty/boolean overchannel stamps; failed lookup). Per-row mutant
//     rationale lives at the table.
//  2. Authored faces pass unchanged — stamped 0/3/4, overchannel 5, the
//     isCantrip flag, precedence (stamp > flag > lookup), spells.json data hits
//     (5e + 2024 legs) incl. the legitimate cantrip 0.
//  3. Full-fidelity press lane (render + click, NO resolver mock): the modal's
//     :3247 wiring carries the real resolveGatedSpellLevel — a corrupt stamped
//     level through an actual Counterspell press refuses loudly (the guard
//     payload IS the RAW corrupt face — a laundering resolver would report
//     NaN/fabricated 0 instead, so this also pins the wiring); an authored
//     cantrip press still auto-counters.
//
// Delegated — same execution path, stronger owner (NOT re-pinned here):
//  • The resolver refusing a corrupt level BEFORE any write (no roll, no spend,
//    no latch, one counterspell_refused row) + the guard's corrupt-level RAW
//    table: MonsterCardHelpers.gated-reaction.test.js (#1209/#1207 pins). Pin 3
//    below proves the REAL boundary feeds that guard end-to-end through the
//    actual modal press.
//  • Auto (≤3) / check (≥4) resolver arithmetic + the stamped-0 auto-counter:
//    the same sibling (#1207); the isCantrip→0→auto chain is pinned by pin 2 +
//    pin 3's control.
//  • Producer-lane level stamps feeding this boundary (AOE/save rows): the
//    #1214 siblings (useLoggedDiceRollDamage.aoe-overlay.test.js,
//    handleNpcSaveDamage.test.js — the latter cites this file by name) delegate
//    their resolver-face reads to pins 1-2 above — the overchannel pass-through
//    and spells.json lookup pins MUST stay green.
// Controls that stay byte-identical (run, never edited): #1209's helper pins +
// #1207's boundary pins (MonsterCardHelpers.gated-reaction.test.js) and #1203's
// s121 pins (MonsterCardModal.s121-spellcasting-mod.test.jsx).
//
// Trimmed 2026-12-26 (maintain pass): the falsifier table consolidated 15 → 7
// rows — the dropped faces share a kept row's exact execution path (one
// `!= null` pass-through return per leg) or kill no distinct mutant of the four
// retired tails; the per-face guard verdicts (NaN/'3'/-1) stay pinned at their
// owner (gated-reaction). Pins 2-3 unchanged (already minimal + unique: the
// only real-resolver press wiring in the suite).
import { render, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal, { resolveGatedSpellLevel } from './MonsterCardModal.jsx';
import { MONSTER_REACTION_USES_KEY } from './MonsterCardHelpers.js';
import { makeProps, defaultConditionEffects } from './MonsterCardModal.test-utils.js';
import monsters from '../../../public/data/monsters.json';

// ── Mocks (s121 harness shape; MonsterCardHelpers is REAL — the press lane runs
//    the real resolver + the real #1209 guard. Only the module graph's IO seams
//    are mocked; the lane under test never is) ───────────────────────────────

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

// ── Census constants (the press lane's shapes, verbatim) ────────────────────
const ABERRANT_CULTIST = monsters.find(m => m.index === 'aberrant-cultist');
const CULTIST = 'Aberrant Cultist 1';
const PC = 'DivinationWizard';

function pcSpellAttack(overrides = {}) {
  return { attackerName: PC, targetName: CULTIST, attackName: 'Fire Bolt', rollType: 'attack', damageSchool: 'Evocation', isCantrip: true, ...overrides };
}

function csWithPC(round = 1) {
  return { round, creatures: [{ name: PC, type: 'player' }, { name: CULTIST, type: 'npc' }] };
}

// Every test starts from empty spell lists — the resolver's lookup legs read
// these (pin 2's data-hit tests re-point them per test; the press lane
// short-circuits on the stamped level / isCantrip flag before any lookup).
beforeEach(() => {
  mocks.spells5e.current = [];
  mocks.spells2024.current = [];
});

// ── 1: the boundary falsifier — corrupt faces flow through UNMODIFIED ───────

describe('S186 resolveGatedSpellLevel — corrupt faces flow through UNMODIFIED (never a fabricated 0)', () => {
  // Falsifier: one row per RETIRED TAIL + each distinct laundering output. The
  // resolver is one `!= null` pass-through return per leg, so a face only earns
  // a row when it reddens a different mutant or covers a different leg — `true`
  // is the critical one (`Number(true) || 0` mints the guard-VALID 1 #1211
  // calls out). Trimmed 15 → 7 (2026-12-26): false/NaN/[] share the ''→0 output
  // + leg; 2.5/-1/Infinity are truthy (no retired tail launders them — the guard
  // owner pins their downstream refusal); the attackName-less lookup row is the
  // same path as an unknown name (find() on undefined misses identically).
  it.each([
    ['no record at all (the falsy-record face — `!lastAttack → 0` tail)', null, null],
    ['empty-string spellLevel stamp (→0 laundering)', { spellLevel: '' }, ''],
    ['garbage spellLevel stamp (→0 laundering)', { spellLevel: 'Fireball' }, 'Fireball'],
    ['boolean spellLevel stamp (Number() would mint the guard-VALID 1)', { spellLevel: true }, true],
    ['empty-string overchannelSpellLevel stamp (→0 laundering)', { overchannelSpellLevel: '' }, ''],
    ['boolean overchannelSpellLevel stamp (Number() would mint the guard-VALID 1)', { overchannelSpellLevel: true }, true],
    ['failed spells.json lookup (unknown/absent attackName — `spell?.level || 0` tail)', { attackName: 'Nowhere' }, undefined],
  ])('%s → passes through to the helper guard, never 0', async (_label, lastAttack, expected) => {
    const result = await resolveGatedSpellLevel(lastAttack);
    expect(result, _label).toStrictEqual(expected);
    // The falsifier: no retired tail may mint a fabricated 0 from a corrupt face.
    expect(result, _label).not.toBe(0);
  });
});

// ── 2: the authored faces pass through UNCHANGED ────────────────────────────

describe('S186 resolveGatedSpellLevel — AUTHORED faces pass through UNCHANGED', () => {
  it('stamped levels (0 = the legitimate cantrip, 3, 4), the overchannel stamp, and the isCantrip flag pass through', async () => {
    expect(await resolveGatedSpellLevel({ spellLevel: 0 })).toBe(0);
    expect(await resolveGatedSpellLevel({ spellLevel: 3 })).toBe(3);
    expect(await resolveGatedSpellLevel({ spellLevel: 4 })).toBe(4);
    expect(await resolveGatedSpellLevel({ overchannelSpellLevel: 5 })).toBe(5);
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

// ── 3: full-fidelity press lane — render + click, the REAL :3247 wiring ─────

describe('S186 full-fidelity press lane — render + click, the REAL wiring, no resolver mock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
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
