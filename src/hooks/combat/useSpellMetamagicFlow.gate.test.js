// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 12:20:18
// gateMetamagic registry BREADTH seam: every spell in the gateRegistry table must
// flip its pending<Key> with the right shape/targets when routed through the hook.
// Table rows share one execution path, so each table is asserted as ONE aggregated
// offenders-style test (the spellGates.host-audit.test.js house pattern) — per-row
// `it`s added count, not confidence.
// Deep per-gate behavior lives in the spellGates.* lanes (hex, bane, magicMissile,
// revivify, animalFriendship, spareTheDying, wardingBond, mageArmor); two-stage UI
// in gate-two-stage; Sorcerer payment/auto-level in gate-sorcerer; material gate in
// gate-material; confirm/skip execution in spellConfirm and complex-handlers lanes.
// Magic Missile dart derivation is owned by spellGates.magicMissile.test.js (real
// disk damage_at_slot_level rows + the 1–9 effective-slot ladder) and gate
// registration by spellGates.host-audit.test.js (dynamic producer probe).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { addEntry } from '../../services/ui/logService.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';
import { consumeMaterial } from '../../services/rules/spells/materialComponents.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { getMonsterData } from '../../services/npcs/monsterUtils.js';
import { getAllyList } from '../useAllySelection.js';
import { getRuntimeValue } from '../runtime/useRuntimeState.js';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      // Goblin A at 0 HP is DEAD (canonical monster 0-HP model) — the only
      // Revivify-valid target in this fixture.
      { name: 'Goblin A', type: 'monster', currentHp: 0 },
      { name: 'Goblin B' },
      { name: 'Goblin C' },
    ],
  })),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn(() => []),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestSorcerer',
    class: { name: 'Sorcerer' },
    level: 5,
    ...overrides,
  };
}

function makeSpell(overrides = {}) {
  return {
    name: 'Fireball',
    level: 3,
    casting_time: '1 Action',
    range: '150 ft.',
    ...overrides,
  };
}

// Render the hook, run gateMetamagic on one spell synchronously, and return
// the pendingKey entry it opened (or the whole hook API when key is omitted).
function gate(spellOverrides, pendingKey, playerOverrides = {}) {
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({ playerStats: makePlayerStats(playerOverrides), campaignName: 'TestCampaign', onExecute: vi.fn() })
  );
  act(() => {
    result.current.gateMetamagic(makeSpell(spellOverrides));
  });
  return pendingKey ? result.current[pendingKey] : result.current;
}

// ── Registry breadth: name → pending<Key> conversion ─────────────────────────
// Levels mirror public/data/spells.json (5e) and public/data/2024/spells.json.
// casterIncluded / casterExcluded pin the gate's getCsAndTargets mode.

const gateRegistry = [
  // includeCaster gates — RAW touch spells that may target the caster
  { name: 'Foresight', level: 9, pendingKey: 'pendingForesight', casterIncluded: true },
  { name: 'Sanctuary', level: 1, pendingKey: 'pendingSanctuary', casterIncluded: true },
  { name: 'Protection from Evil and Good', level: 1, pendingKey: 'pendingProtectionFromEvilAndGood', casterIncluded: true },
  { name: 'Enhance Ability', level: 2, pendingKey: 'pendingEnhanceAbility', casterIncluded: true },
  // excludeCaster gates — RAW target-another-creature spells
  { name: 'Charm Monster', level: 4, pendingKey: 'pendingCharmMonster', casterExcluded: true },
  { name: 'Banishment', level: 4, pendingKey: 'pendingBanishment', casterExcluded: true },
  { name: 'Hex', level: 1, pendingKey: 'pendingHex', casterExcluded: true, maxTargets: 1 },
  { name: 'Prismatic Spray', level: 7, pendingKey: 'pendingPrismaticSpray', casterExcluded: true },
  { name: 'Faerie Fire', level: 1, pendingKey: 'pendingFaerieFire', casterExcluded: true },
  // Revivify filters to DEAD targets — Goblin A (0 HP) qualifies (SP-100
  // picker depth in spellGates.revivify.test.js).
  { name: 'Revivify', level: 3, pendingKey: 'pendingRevivify', casterExcluded: true },
  // Generic gates — picker opens over every combatant
  { name: 'Protection from Poison', level: 2, pendingKey: 'pendingProtectionFromPoison' },
  { name: 'Stone Skin', level: 4, pendingKey: 'pendingStoneSkin' },
  { name: 'Polymorph', level: 4, pendingKey: 'pendingPolymorph', maxTargets: 1 },
  { name: 'True Polymorph', level: 9, pendingKey: 'pendingTruePolymorph' },
  { name: 'Lesser Restoration', level: 2, pendingKey: 'pendingLesserRestoration' },
  { name: 'Greater Restoration', level: 5, pendingKey: 'pendingGreaterRestoration' },
  { name: 'Remove Curse', level: 3, pendingKey: 'pendingRemoveCurse' },
  { name: 'Aid', level: 2, pendingKey: 'pendingAid', maxTargets: 3 },
  { name: 'Bane', level: 1, pendingKey: 'pendingBane', maxTargets: 3 },
  { name: 'Bless', level: 1, pendingKey: 'pendingBless', maxTargets: 3 },
  { name: 'Holy Aura', level: 8, pendingKey: 'pendingHolyAura' },
  { name: 'Slow', level: 3, pendingKey: 'pendingSlow' },
  { name: 'Haste', level: 3, pendingKey: 'pendingHaste' },
  { name: 'Barkskin', level: 2, pendingKey: 'pendingBarkskin' },
  { name: 'Invisibility', level: 2, pendingKey: 'pendingInvisibility' },
  { name: 'Greater Invisibility', level: 4, pendingKey: 'pendingGreaterInvisibility' },
  { name: 'Feign Death', level: 3, pendingKey: 'pendingFeignDeath' },
  { name: 'Heal', level: 6, pendingKey: 'pendingHeal' },
  { name: 'Longstrider', level: 1, pendingKey: 'pendingLongstrider' },
  { name: 'Pass Without Trace', level: 2, pendingKey: 'pendingPassWithoutTrace' },
  { name: 'Beacon of Hope', level: 3, pendingKey: 'pendingBeaconOfHope' },
  { name: 'Globe of Invulnerability', level: 6, pendingKey: 'pendingGlobe' },
  { name: 'Antimagic Field', level: 8, pendingKey: 'pendingAntimagicField' },
  { name: 'Forcecage', level: 7, pendingKey: 'pendingForcecage' },
  { name: 'Stinking Cloud', level: 3, pendingKey: 'pendingStinkingCloud' },
  { name: 'Confusion', level: 4, pendingKey: 'pendingConfusion' },
  { name: 'Web', level: 2, pendingKey: 'pendingWeb' },
  // S136 (owner "WIRE IT" 2026-11-19 dispatch wiring): the zone-writer gate —
  // the gateWeb twin (deep pin: useSpellMetamagicFlow.greaseStamp.test.js).
  { name: 'Grease', level: 1, pendingKey: 'pendingGrease' },
  { name: 'Regenerate', level: 7, pendingKey: 'pendingRegenerate' },
  { name: 'Healing Word', level: 1, pendingKey: 'pendingHealingWord' },
  { name: 'Cure Wounds', level: 1, pendingKey: 'pendingCureWounds' },
  { name: 'Aura of Purity', level: 4, pendingKey: 'pendingAuraOfPurity' },
  { name: 'Circle of Power', level: 5, pendingKey: 'pendingCircleOfPower' },
  { name: 'Compulsion', level: 4, pendingKey: 'pendingCompulsion' },
  { name: 'Aura of Vitality', level: 3, pendingKey: 'pendingAuraOfVitality' },
  { name: 'Death Ward', level: 4, pendingKey: 'pendingDeathWard' },
  { name: 'Heroism', level: 1, pendingKey: 'pendingHeroism' },
];

describe('useSpellMetamagicFlow — gateMetamagic registry breadth', () => {
  it('every gateRegistry spell opens its pending<Key> with name/level, target shape and cap', () => {
    const failures = [];
    for (const { name, level, pendingKey, maxTargets, casterIncluded, casterExcluded } of gateRegistry) {
      try {
        const pending = gate({ name, level }, pendingKey);
        const fail = (msg) => failures.push(`${pendingKey} (${name}): ${msg}`);
        if (!pending) {
          fail('gate did not arm its pending');
          continue;
        }
        if (pending.spellName !== name) fail(`spellName is ${JSON.stringify(pending.spellName)}`);
        if (pending.spellLevel !== level) fail(`spellLevel is ${JSON.stringify(pending.spellLevel)}`);
        if (maxTargets !== undefined && pending.maxTargets !== maxTargets) {
          fail(`maxTargets is ${JSON.stringify(pending.maxTargets)}, expected ${maxTargets}`);
        }
        if (casterIncluded && !pending.creatureTargets?.includes('TestSorcerer')) {
          fail('includeCaster gate missing the caster from creatureTargets');
        }
        if (casterExcluded) {
          if (pending.creatureTargets?.includes('TestSorcerer')) fail('excludeCaster gate listed the caster');
          if (!pending.creatureTargets?.includes('Goblin A')) fail('excludeCaster gate missing Goblin A from creatureTargets');
        }
      } catch (e) {
        failures.push(`${pendingKey} (${name}): threw ${e?.message}`);
      }
    }
    expect(failures, `registry breadth failures:\n${failures.join('\n')}`).toEqual([]);
  });
});

describe('useSpellMetamagicFlow — gate row-authorship (S202/#1232)', () => {
  it('holyAura stamps the ROW level — the gate authors no spellLevel face (#1110)', () => {
    // S202/#1232 census: the retired `spellLevel: 8` literal extras override in
    // gateHolyAura laundered ANY corrupt row to 8 (the slot-level fabrication
    // class — the faerieFire #1218 twin). The validated makePending base stamp
    // is the sole author: a corrupt row honestly stamps its own level. The
    // healthy lv8 face is pinned by the registry-breadth row above; this is
    // the corrupt-face complement. Mutant-discriminating: re-adding the literal
    // reddens this pin (pending.spellLevel would be 8, not the row's 5).
    const pending = gate({ name: 'Holy Aura', level: 5, range: 'Self' }, 'pendingHolyAura');
    expect(pending.spellLevel).toBe(5);
  });
});

describe('useSpellMetamagicFlow — empty board', () => {
  it('includeCaster gates still arm the caster alone with no creatures in combat', () => {
    const failures = [];
    for (const { name, level, pendingKey } of gateRegistry.filter(s => s.casterIncluded)) {
      getCombatSummary.mockReturnValueOnce({ creatures: [] });
      const pending = gate({ name, level }, pendingKey);
      if (pending?.creatureTargets?.join() !== 'TestSorcerer') {
        failures.push(`${pendingKey} (${name}): creatureTargets is ${JSON.stringify(pending?.creatureTargets)}`);
      }
    }
    expect(failures, `empty-board includeCaster failures:\n${failures.join('\n')}`).toEqual([]);
  });

  it('excludeCaster gates decline on an empty board and the cast falls through to the metamagic lane', () => {
    getCombatSummary.mockReturnValueOnce({ creatures: [] });
    const shape = gate({ name: 'Banishment', level: 4 });

    expect(shape.pendingBanishment).toBeNull();
    // A declined gate must not swallow the cast — the sorcerer metamagic queue opens.
    expect(shape.pendingMetamagic).not.toBeNull();
    expect(shape.pendingMetamagic.spellName).toBe('Banishment');
  });
});

// ── Monster-type-resolution gates (no spellGates.* lane for these) ──────────

describe('useSpellMetamagicFlow — monster-data-gated spells', () => {
  it('Hold Monster parses maxTargets from upcast_at_slot_level at the effective slot', () => {
    const pending = gate({
      name: 'Hold Monster',
      level: 5,
      upcastLevel: 6,
      upcast_at_slot_level: { '6': '2 targets' },
    }, 'pendingHoldMonster');

    expect(pending).not.toBeNull();
    expect(pending.creatureTargets).not.toContain('TestSorcerer');
    expect(pending.creatureTargets).toContain('Goblin A');
    expect(pending.maxTargets).toBe(2);
  });

  // Owner ruling 2026-12-18 (W17a — async-gate refusal drop, run2#2387): the
  // async humanoid gates' refusal face is now honest. The old un-awaited
  // Promise dropped a refused cast silently (picker closed, no fallthrough,
  // no refuse-log/popup); the fixed face refuses per the SP-080/SP-125 family:
  // popup + one <spell>_refused row + NOTHING spent + no fallthrough to the
  // paid lane. (The arm face is unchanged — the picker opens on a humanoid.)
  it('humanoid-only gates (Hold Person, Charm Person) arm on a humanoid board and refuse honestly on a non-humanoid board', async () => {
    const humanoidGates = [
      { name: 'Hold Person', level: 2, pendingKey: 'pendingHoldPerson', popupType: 'holdPerson', refusedType: 'hold_person_refused' },
      { name: 'Charm Person', level: 1, pendingKey: 'pendingCharmPerson', popupType: 'charmPerson', refusedType: 'charm_person_refused' },
    ];
    for (const { name, level, pendingKey, popupType, refusedType } of humanoidGates) {
      // Per-iteration clear (the beforeEach fires once per test): the refusal
      // census below asserts EXACTLY one row, and the two twins must not bleed
      // into each other's write counts. clearAllMocks preserves the mock
      // implementations (the file's beforeEach idiom).
      vi.clearAllMocks();
      getMonsterData.mockResolvedValue({ type: 'humanoid' });
      const opened = renderHook(() =>
        useSpellMetamagicFlow({ playerStats: makePlayerStats(), campaignName: 'TestCampaign', onExecute: vi.fn() })
      );
      await act(async () => {
        await opened.result.current.gateMetamagic(makeSpell({ name, level }));
      });
      expect(opened.result.current[pendingKey], `${name} must arm on a humanoid board`).not.toBeNull();

      getMonsterData.mockResolvedValue({ type: 'Ooze' });
      const setPopupHtml = vi.fn();
      const onExecute = vi.fn();
      const refused = renderHook(() =>
        useSpellMetamagicFlow({ playerStats: makePlayerStats(), campaignName: 'TestCampaign', onExecute, setPopupHtml })
      );
      await act(async () => {
        await refused.result.current.gateMetamagic(makeSpell({ name, level }));
      });
      expect(refused.result.current[pendingKey], `${name} must stay closed on a non-humanoid board`).toBeNull();
      expect(refused.result.current.pendingMetamagic, `${name} refusal must not fall through to the paid lane`).toBeNull();
      expect(prepareSpellCast, `${name} refusal spends no slot`).not.toHaveBeenCalled();
      expect(consumeMaterial, `${name} refusal spends no material`).not.toHaveBeenCalled();
      expect(onExecute, `${name} refusal never executes`).not.toHaveBeenCalled();
      expect(setPopupHtml, `${name} refusal popup names the blocker`).toHaveBeenCalledTimes(1);
      expect(setPopupHtml).toHaveBeenCalledWith({
        type: 'automation_info',
        name,
        automationType: popupType,
        description: `No Humanoid targets available for ${name}. The spell needs a Humanoid on the board. No spell slot was expended.`,
      });
      expect(addEntry, `${name} refusal writes exactly one audit row`).toHaveBeenCalledTimes(1);
      const [campaign, entry] = addEntry.mock.calls[0];
      expect(campaign).toBe('TestCampaign');
      expect(entry).toEqual({
        type: 'automation',
        automationType: refusedType,
        reason: 'no_humanoid',
        characterName: 'TestSorcerer',
        abilityName: name,
        spellName: name,
        description: `${name} refused: no Humanoid targets are available. Nothing spent.`,
        timestamp: expect.any(Number),
      });
    }
  });
});

// ── Class-restricted gate ─────────────────────────────────────────────────────

describe('useSpellMetamagicFlow — Sorcerer-only shapechange gate', () => {
  it('opens pendingShapechange for a Sorcerer (caster included), not for a Wizard', () => {
    const pending = gate({ name: 'Shapechange', level: 9 }, 'pendingShapechange');
    expect(pending).not.toBeNull();
    expect(pending.creatureTargets).toContain('TestSorcerer');

    const { result } = renderHook(() =>
      useSpellMetamagicFlow({ playerStats: { name: 'TestWizard', class: { name: 'Wizard' }, level: 5 }, campaignName: 'TestCampaign', onExecute: vi.fn() })
    );
    act(() => {
      result.current.gateMetamagic(makeSpell({ name: 'Shapechange', level: 9 }));
    });

    expect(result.current.pendingShapechange).toBeNull();
  });
});

describe('useSpellMetamagicFlow — shapechange chooser teardown (B3-4)', () => {
  // The chooser's confirm runner lives locally in CreatureTargetPopups.jsx and
  // its cancel was a no-op, so NOTHING cleared the armed pending — the modal
  // never tore down. The flow now exposes handleShapechangeSkip as the single
  // teardown seam; this pins the clear itself at the store (the host-side
  // wiring — both terminal seams routing through it — is pinned by
  // CharSpells.Popups.creatureSelection.test.jsx). The unarmed no-op face of
  // this bare cfClearPending handler is NOT re-pinned here: it is the same
  // shared mechanism handler-guards.test.js sweeps for the MagicMissile /
  // AnimalShapes / TruePolymorph bare-cfClearPending skips (zero side effects
  // with nothing armed), and an unarmed-shapechange assertion would be
  // null-by-default — it passes even if the handler did nothing at all.
  it('handleShapechangeSkip clears the armed pendingShapechange', async () => {
    const { result } = renderHook(() =>
      useSpellMetamagicFlow({ playerStats: makePlayerStats(), campaignName: 'TestCampaign', onExecute: vi.fn() })
    );
    await act(async () => {
      await result.current.gateMetamagic(makeSpell({ name: 'Shapechange', level: 9 }));
    });
    expect(result.current.pendingShapechange).not.toBeNull();

    act(() => {
      result.current.handleShapechangeSkip();
    });

    expect(result.current.pendingShapechange).toBeNull();
  });
});

describe('useSpellMetamagicFlow — Animal Shapes gate', () => {
  it('filters targets to selected allies with a CR 4 cap', () => {
    getAllyList.mockReturnValueOnce(['Goblin B']);
    const pending = gate({ name: 'Animal Shapes', level: 8 }, 'pendingAnimalShapes');

    expect(pending).not.toBeNull();
    expect(pending.maxCR).toBe(4);
    expect(pending.creatureTargets).toEqual(['Goblin B']);
  });
});

// ── Damage-type payloads ───────────────────────────────────────────────────────

describe('useSpellMetamagicFlow — damage-type payloads', () => {
  it('arms damageTypes from the spell automation', () => {
    const pending = gate({ name: 'Protection from Energy', level: 3, automation: { damageTypes: ['Psychic'] } }, 'pendingProtectionFromEnergy');
    expect(pending?.damageTypes).toEqual(['Psychic']);
  });

  // Class A #1131 (S46 — the #1125 gate-lane twin) + W13-A class-C alignment
  // (owner ruling 2026-12-29): the retired 5-type default list FABRICATED the
  // chooser menu onto a corrupt row. A row without a usable automation.damageTypes
  // REFUSES unpaid — no pending, loud console.error, honest refusal popup, NO
  // campaign-log row: every canonical chooser row authors the face (the disk
  // census at spellGates.js:770-786), so the refusal is a developer data-hole
  // guard — console-only per refusalLog.js:7-8; the 'damage_types_missing'
  // machine token retired with the row (the lane-68 range_missing shape).
  it('Class A #1131 + W13-A: a corrupt row (no automation damageTypes) REFUSES unpaid — no pending, NO row, loud console (data-hole → console-only)', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const api = gate({ name: 'Protection from Energy', level: 3, automation: null });
      expect(api.pendingProtectionFromEnergy).toBeFalsy();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[spellGates]'),
        expect.objectContaining({ name: 'Protection from Energy' }),
      );
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });
});

// B1-3 (owner ruling 2026-12-20 — resistance-ruleset-aware): the Resistance
// gate arms the RULESET-AWARE lane (the retired "Resistance carries all 11
// standard damage types" row encoded the 2024 mechanic for EVERY caster — the
// defect B1-3 fixes). The 2024 caster keeps the damage-type chooser (all 11
// types + effectMode 'damage_reduction'); the 5e/ruleset-ABSENT caster (the
// app-wide default, rules-helpers.js:8) gets NO chooser — effectMode
// 'save_bonus' (the 2014 d4-to-one-save effect, pinned end-to-end in
// useTwoStageHandlers.resistance.test.js + SavePromptModal.resistance.test.jsx).
// S116 (#1176 follow-on #1 — O-5 data-authority wiring): the 2024 chooser menu
// now READS the disk row's authored damageTypes (the 2024 Resistance row
// authors the book-true 11-type menu — PHB'24 p.312, #1176 S59[b]); the retired
// spellGates.js:832 hardcoded constant is GONE. Validate-first per B5-13 (the
// #1131 PfE twin) + W13-A class-C alignment (owner ruling 2026-12-29): a 2024
// row lacking the authored face REFUSES unpaid — no pending, NO row, loud
// console (data-hole → console-only; the 'damage_types_missing' token retired
// with the row). The 5e lane reads no menu (B1-3 — no chooser; the #56
// disk-token pin keeps its row trigger-free).
describe('useSpellMetamagicFlow — Resistance ruleset-aware gate (B1-3 + S116 disk-menu wiring)', () => {
  // B1-3 + S116 in ONE pin: the 2024 chooser arms effectMode 'damage_reduction'
  // AND the pending menu IS the row's own array — a menu that differs from the
  // retired spellGates.js:832 hardcoded 11-type constant (the disk row authors
  // the book-true 11 types, PHB'24 p.312; that content is data-owned, and the
  // 11-type pass-through is pinned by confirm-payloads.test.js). A custom
  // short menu discriminates the constant mutant AND proves exact pass-through.
  it('2024 caster: chooser arms damage_reduction carrying the ROW menu — the row is the author, never a constant', () => {
    const pending = gate(
      { name: 'Resistance', level: 0, automation: { damageTypes: ['Fire', 'Cold'] } },
      'pendingResistance',
      { rules: '2024' },
    );
    expect(pending?.effectMode).toBe('damage_reduction');
    expect(pending?.damageTypes).toEqual(['Fire', 'Cold']);
  });

  it('S116 B5-13 + W13-A: a 2024 row lacking the authored damageTypes face REFUSES unpaid — no pending, NO row, loud console (data-hole → console-only)', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const api = gate({ name: 'Resistance', level: 0 }, null, { rules: '2024' });
      expect(api.pendingResistance).toBeFalsy();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[spellGates]'),
        expect.objectContaining({ name: 'Resistance' }),
      );
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  // The rules-ABSENT caster is the app-wide default (rules-helpers.js:8
  // getRulesType — the #695/B5-7 precedent the `|| '5e'` tail encodes); an
  // explicit rules:'5e' caster is the SAME branch (`|| '5e'` resolves
  // identically) and its twin test added no confidence — removed in the
  // 2026-12-25 trim.
  it('5e caster (rules ABSENT — the app-wide default): no chooser, save_bonus mode', () => {
    const pending = gate({ name: 'Resistance', level: 0 }, 'pendingResistance');
    expect(pending?.effectMode).toBe('save_bonus');
    expect(pending).not.toHaveProperty('damageTypes');
  });
});

// ── Ungated fallthrough ────────────────────────────────────────────────────────

describe('useSpellMetamagicFlow — ungated spells fall through to metamagic', () => {
  it('Shield of Faith skips the gate map and opens pendingMetamagic', () => {
    // 2026-11-30 dead-lane removal (gate-picker host audit): Shield of Faith
    // has NO spellGates producer — its LIVE lane is the CharSheet popup
    // (handleShieldOfFaithTargetSelected → applyShieldOfFaith) plus the
    // automation registry's shield_of_faith dispatch. The producerless
    // pendingShieldOfFaith getter + SIMPLE_SPECS runner were removed; this
    // pin keeps them dead (a pending may only exist behind a real producer).
    const shape = gate({ name: 'Shield of Faith', level: 1 });

    expect(shape).not.toHaveProperty('pendingShieldOfFaith');
    expect(shape.pendingMetamagic).not.toBeNull();
    expect(shape.pendingMetamagic.spellName).toBe('Shield of Faith');
  });
});

// ── Aura of Life party gate (SP-008) — last block: pins persistent mocks ─────

describe('useSpellMetamagicFlow — Aura of Life party gate (SP-008)', () => {
  it('opens the picker with selected allies and no target cap', () => {
    getRuntimeValue.mockImplementation((name, key) => (key === 'selectedAllies' ? ['Goblin B', 'Goblin C'] : 3));
    const pending = gate({ name: 'Aura of Life', level: 4 }, 'pendingAuraOfLife');

    expect(pending).not.toBeNull();
    expect(pending.creatureTargets).toEqual(['Goblin B', 'Goblin C']);
    expect(pending).not.toHaveProperty('maxTargets');
  });

  // The unconfigured-allies lenient fallback (player-combatant filter +
  // caster unshift) is NOT re-pinned at the gate: it is one resolver branch
  // owned by auraOfLifeHandler.test.js ("falls back to player combatants when
  // no allies are configured"), and the gate's call-site argument threading is
  // proven by the allies test above (one call site, no conditional — a broken
  // cs.creatures pass fails the allies face too). Removed in the 2026-12-25
  // trim as a cross-lane duplicate.

  // Owner ruling 2026-12-18 (W17a — async-gate refusal drop, run2#2387): the
  // async Aura of Life gate's no-party face is now honest. The old un-awaited
  // Promise dropped a refused cast silently (picker closed, no fallthrough, no
  // refuse-log/popup); the fixed face refuses per the SP-080/SP-125 family:
  // popup + one aura_of_life_refused row + NOTHING spent + no fallthrough.
  it('refuses a no-party cast honestly: popup + one aura_of_life_refused row, no pending, no fallthrough', async () => {
    getCombatSummary.mockImplementation(() => ({
      creatures: [
        { name: 'Goblin A', type: 'monster', currentHp: 0 },
        { name: 'Goblin B' },
        { name: 'Goblin C' },
      ],
    }));
    getRuntimeValue.mockImplementation((name, key) => (key === 'selectedAllies' ? null : 3));
    const setPopupHtml = vi.fn();
    const onExecute = vi.fn();
    const { result } = renderHook(() =>
      useSpellMetamagicFlow({ playerStats: makePlayerStats(), campaignName: 'TestCampaign', onExecute, setPopupHtml })
    );
    await act(async () => {
      await result.current.gateMetamagic(makeSpell({ name: 'Aura of Life', level: 4 }));
    });

    expect(result.current.pendingAuraOfLife).toBeFalsy();
    expect(result.current.pendingMetamagic).toBeNull();
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(consumeMaterial).not.toHaveBeenCalled();
    expect(onExecute).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Aura of Life',
      automationType: 'auraOfLife',
      description: 'No party members available for Aura of Life. The spell needs party members on the board. No spell slot was expended.',
    });
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe('TestCampaign');
    expect(entry).toEqual({
      type: 'automation',
      automationType: 'aura_of_life_refused',
      reason: 'no_party',
      characterName: 'TestSorcerer',
      abilityName: 'Aura of Life',
      spellName: 'Aura of Life',
      description: 'Aura of Life refused: no party members are available. Nothing spent.',
      timestamp: expect.any(Number),
    });
  });
});