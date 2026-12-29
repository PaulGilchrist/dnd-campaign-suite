// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 00:36:32
// Deterministic contract suite for radianceOfDawnHandler: Channel Divinity charge
// gate (zero-spend census), full-shape modal payload, level-resolved damage,
// ruleset-dependent dcSuccess (5e 'half' vs 2024 'none' success damage),
// three-state results-HTML damage wording + row-derived save-ability label
// (fixpass#405), ordered NPC save/damage/log commit censuses, player save-prompt
// registry + SSE POST bodies, persistence, and popup HTML. Dice, damage application, storage, and
// network are mocked; the real pure helpers (buildSaveDc, computeDamageAfterSave,
// normalizeSaveType) stay live. Date.now and Math.random are frozen per test.
// Ownership — this lane pins ONLY this handler's wiring to shared seams: the
// charge-resolution fallback chain lives in healingPoolHandler's
// resolveChannelDivinityCharges tests, buildSaveDc arithmetic in savePrompt.test.js,
// and the refusal-row shape in refusalLog.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let _pendingSaveRegistry = {};

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../combat/auras/pendingSaveRegistry.js', () => ({
  registerPendingSavePrompt: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn(),
  getCombatSummary: vi.fn(),
}));

// computeDamageAfterSave + normalizeSaveType are pure — use the REAL ones;
// only the side-effecting applyDamageToTarget is mocked.
vi.mock('../../../rules/combat/applyDamage.js', async (importOriginal) => ({
  ...(await importOriginal()),
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  hasIgnoreResistance: vi.fn(),
}));

vi.mock('../../../rules/features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, confirmRadianceOfDawn } from './radianceOfDawnHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as pendingSaveRegistry from '../../../combat/auras/pendingSaveRegistry.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as invisibilityService from '../../../rules/features/invisibilityService.js';
import storage from '../../../ui/storage.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const FROZEN_NOW = 1700000000000;

// Default face is 5e (rules: '5e' — the rulesFactory default for a missing
// rules field); the 2024-face dcSuccess pin overrides to rules: '2024'.
function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCleric',
    level: 5,
    proficiency: 3,
    rules: '5e',
    abilities: [
      { name: 'Wisdom', bonus: 2 },
      { name: 'Constitution', bonus: 2 },
    ],
    // find()-compatible: a level-matched entry (the shared
    // resolveChannelDivinityCharges resolves via find(cl => cl.level === level),
    // which throws on sparse undefined holes). Effective max stays 2.
    class: { class_levels: [{ level: 5, channel_divinity: 2 }] },
    ...overrides,
  };
}

// Fixture mirrors the real 2024 classes.json Radiance row: type radiance_of_dawn,
// emanation_30ft + the row's OWN AUTHORED range '30_ft' (the ?30:10-family S3
// authoring — the disk text: "a 30-foot Emanation originating from yourself"),
// saveDc 'ability'/saveAbility 'WIS', "2d10 + cleric level" scaled up to 6d10
// here. The 5e row omits saveDc but authors saveAbility 'WIS' (#1242 —
// see the seam-parity test in the confirm suite).
function makeAction(automation = {}) {
  return {
    name: 'Radiance of the Dawn',
    automation: {
      type: 'radiance_of_dawn',
      saveDc: 'ability',
      saveAbility: 'WIS',
      saveType: 'CON',
      damage: '6d10 + cleric level',
      damageType: 'Radiant',
      shape: 'emanation_30ft',
      range: '30_ft',
      ...automation,
    },
  };
}

function makeCreature(name, type = 'npc', overrides = {}) {
  return {
    name,
    type,
    currentHp: 30,
    maxHp: 60,
    saveBonuses: { con: 0 },
    ...overrides,
  };
}

function seedSummary(creatures) {
  const summary = { creatures };
  combatData.loadCombatSummary.mockResolvedValue(summary);
  combatData.getCombatSummary.mockReturnValue(summary);
  return summary;
}

let dispatchSpy;

beforeEach(() => {
  vi.resetAllMocks();
  _pendingSaveRegistry = {};
  // Rejecting-mock survivors: resetAllMocks strips factory implementations,
  // so every default behavior is re-installed here.
  useRuntimeState.setRuntimeValue.mockResolvedValue();
  logService.addEntry.mockResolvedValue();
  combatData.loadCombatSummary.mockResolvedValue(null);
  combatData.getCombatSummary.mockReturnValue(null);
  pendingSaveRegistry.registerPendingSavePrompt.mockImplementation(
    (id, data) => { _pendingSaveRegistry[id] = data; },
  );
  applyDamage.applyDamageToTarget.mockImplementation(
    async (cs, name, dmg) => ({ finalDamage: dmg, newHp: 30 - dmg }),
  );
  automationService.hasIgnoreResistance.mockReturnValue(false);
  diceRoller.rollExpression.mockReturnValue({ total: 20, rolls: [10, 10], modifier: 0 });
  vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
  // Math.random raw roll = floor(v*20)+1: 0.01→1, 0.55→12, 0.99→20.
  vi.spyOn(Math, 'random').mockReturnValue(0.55);
  dispatchSpy = vi.spyOn(window, 'dispatchEvent');
  // SSE save-prompt POSTs go through fetch — stub it so no real network.
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true })));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ── handle() ───────────────────────────────────────────────────

describe('radianceOfDawnHandler.handle', () => {
  it('refuses with the exact no-charges popup and a zero-spend census when stored charges are 0', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(0);
    const action = makeAction();

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiance of the Dawn',
        description: 'No Channel Divinity charges remaining.',
        automation: action.automation,
      },
    });
    // Zero-spend census: no charge write, no combat read, no roll; ONE
    // radiance_of_the_dawn_refused row (W13=A table-visible refusal).
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(combatData.loadCombatSummary.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'radiance_of_the_dawn_refused',
      reason: 'no_channel_divinity_charges',
      characterName: 'TestCleric',
      abilityName: 'Radiance of the Dawn',
      description: 'Radiance of the Dawn refused: no Channel Divinity charges remaining. Nothing spent.',
    })]]);
    expect(diceRoller.rollExpression.mock.calls).toEqual([]);
  });

  it('opens the modal with the full payload shape and spends NOTHING (W10(a) spend-on-confirm)', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    const cs = seedSummary([makeCreature('TestCleric', 'player'), makeCreature('Goblin')]);
    const action = makeAction();
    const ps = makePlayerStats();

    const result = await handle(action, ps, campaignName, null);

    // W10(a) (artifact-678 rank 88 fleet audit): the picker-open leg is
    // zero-write — a cancelled pick (onSkip) wastes no charge. The decrement
    // is pinned in the confirmRadianceOfDawn suite below.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(result).toEqual({
      type: 'modal',
      modalName: 'radianceOfDawn',
      payload: {
        action,
        playerStats: ps,
        campaignName,
        // Self is excluded; the surviving creature object is passed through intact.
        creatureTargets: [cs.creatures[1]],
        saveDc: 13, // 8 + WIS 2 + prof 3 (real buildSaveDc)
        featureName: 'Radiance of the Dawn',
        saveType: 'CON',
        rangeFeet: 30, // the row's authored 30_ft (the retired ? 30 : 10 tail is dead)
        damageExpression: '6d10 + cleric level',
        damageType: 'Radiant',
      },
    });
  });

  it('defaults a missing saveType to CON and missing damage to an empty expression — the row\'s AUTHORED range gates the picker, never the retired 10ft tail', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    seedSummary([makeCreature('Goblin')]);
    // The missing-saveDc coercion face (`saveDc ?? 'ability'` → the authored
    // WIS face) is pinned once, across BOTH seams, by the seam-parity test in
    // the confirm suite; the DC arithmetic itself is owned by savePrompt.test.js.
    // The shape/range pair mirrors how a non-emanation row authors its gate:
    // the retired `? 30 : 10` tail gated this face at a fabricated 10; the
    // row's own authored 20_ft is the sole authority now.
    const result = await handle(
      makeAction({ saveType: undefined, damage: undefined, shape: 'burst_20ft', range: '20_ft' }),
      makePlayerStats(), campaignName, null,
    );

    expect(result.type).toBe('modal');
    expect(result.payload).toMatchObject({
      saveType: 'CON',
      damageExpression: '',
      rangeFeet: 20, // the row's authored range — never the fabricated 10
    });
  });

  // Class A #1098 (the #1098 automation-row Radiant family, handle-leg face):
  // a typeless automation row is corrupt-only (BOTH disk rows author
  // damageType "Radiant" — classes.json:2777 5e + 2024/classes.json:2859).
  // The retired `|| 'Radiant'` modal-payload default would have fabricated
  // the type into the picker; the guard refuses LOUDLY with the press-facing
  // idiom (console.error + refusal row + popup), ZERO fabricated writes
  // (no modal, no spend — the W10(a) open leg stays zero-write).
  it('refuses the modal open with a refusal row + popup when the row carries no damageType', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    seedSummary([makeCreature('Goblin')]);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const action = makeAction({ damageType: undefined });

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiance of the Dawn',
        description: "Radiance of the Dawn refused: the automation row's damage type could not be resolved. Nothing spent.",
        automation: action.automation,
      },
    });
    // Zero fabricated writes: no charge spend, no combat read, no roll.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(combatData.loadCombatSummary.mock.calls).toEqual([]);
    expect(diceRoller.rollExpression.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'radiance_of_the_dawn_refused',
      reason: 'damage_type_missing',
      characterName: 'TestCleric',
      abilityName: 'Radiance of the Dawn',
    })]]);
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(String(errSpy.mock.calls[0][0])).toContain('damageType');
    errSpy.mockRestore();
  });

  it('opens the modal with empty creatureTargets when no combat is active', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    // beforeEach default: loadCombatSummary resolves null (no active combat).

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.payload.creatureTargets).toEqual([]);
  });

  // NaN-GATE family PART 2(1) (fixpass⚠#360): the shared
  // resolveChannelDivinityCharges coerces the stored bucket through Number(),
  // and `NaN <= 0` is FALSE — pre-fix, a corrupt bucket sailed past the gate
  // and the spend line wrote NaN−1 into channelDivinityCharges. The guard
  // refuses with the leg's own popup: loud console.error, ZERO writes, NO
  // W13=A refusal row (a corrupt store is NOT a uses-exhausted row).
  // Two discriminating corrupt faces: 'abc' covers the Number()→NaN coercion
  // ('{}' and a literal NaN collapse into the identical predicate), Infinity
  // covers the isFinite-vs-`<= 0`-false distinction.
  it.each([
    ['a non-numeric string', 'abc'],
    ['an infinite number', Infinity],
  ])('refuses loudly with zero writes when stored charges are %s — a corrupt bucket would sail past `<= 0` into the spend', async (_label, charges) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(charges);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const action = makeAction();

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Radiance of the Dawn',
          description: 'No Channel Divinity charges remaining.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[radianceOfDawnHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
        'TestCleric',
      );
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(combatData.loadCombatSummary.mock.calls).toEqual([]);
      expect(logService.addEntry.mock.calls).toEqual([]);
      expect(diceRoller.rollExpression.mock.calls).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite coercion faces are untouched: a numeric-string charge bucket still passes the gate and opens the modal (zero writes — W10(a))', async () => {
    // The guard checks FINITENESS, not typeof — '2' coerces finite and rides
    // through the gate to the modal. The spend itself is confirm-side
    // (W10(a), artifact-678 rank 88): the picker-open leg never writes.
    useRuntimeState.getRuntimeValue.mockReturnValue('2');
    seedSummary([makeCreature('Goblin')]);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(result.type).toBe('modal');
  });
});

// ── range resolution (Class A B5-13 — the ?30:10 family S3 lane) ──

describe('radianceOfDawnHandler range resolution — the row is the sole author, never a fabricated 30/10', () => {
  // Mirrors saveAttackHandler.range.test.js: the REAL rangeToFeet runs (no
  // rangeValidation mock — the authored byte arriving as feet IS the
  // contract). The retired universal `emanation_30ft ? 30 : 10` tail is
  // dead: the row's authored range is the sole gate, and a rangeless or
  // corrupt row refuses loudly with zero writes.

  it('the row\'s authored range is the gate — an emanation_30ft shape carrying 15_ft gates at 15, never the shape name\'s 30', async () => {
    // Discriminating against the retired `? 30` branch: the shape token's
    // NAME implies 30, but the authored byte is the sole author. The real
    // disk rows (classes.json 5e + 2024/classes.json) author '30_ft' —
    // their faithful 30 is indistinguishable from a resurrected shape
    // branch, so this lane pins the discriminating face instead.
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    seedSummary([makeCreature('Goblin')]);

    const result = await handle(makeAction({ range: '15_ft' }), makePlayerStats(), campaignName, null);

    expect(result.modalName).toBe('radianceOfDawn');
    expect(result.payload.rangeFeet).toBe(15);
    // W10(a) picker-open leg: zero writes.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
  });

  it.each([
    ['the emanation_30ft shape with NO range — the retired ? 30 branch face', { shape: 'emanation_30ft' }],
    ['a non-emanation shape with NO range — the retired : 10 tail face', { shape: 'burst_20ft' }],
  ])('refuses loudly with zero writes and no refusal row: %s', async (_label, automation) => {
    // rangeToFeet resolves ONLY feet-parseable tokens — 'emanation_30ft'
    // itself is NOT one, so a rangeless row is corrupt-only. A resurrected
    // branch would silently fabricate 30/10 here instead of refusing.
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    seedSummary([makeCreature('Goblin')]);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const action = makeAction({ ...automation, range: undefined });

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiance of the Dawn',
        description: 'Radiance of the Dawn refused: its automation block carries no usable range. Nothing spent.',
        automation: action.automation,
      },
    });
    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining('[radianceOfDawnHandler] Refusing emanation range'),
      expect.anything(),
      expect.anything(),
    );
    // Zero writes; a corrupt row is NOT an in-game exhaustion face: no
    // refusal-log row (the NaN-GATE idiom), no charge spend.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([]);
  });

  it('an unparseable authored range refuses loudly — the authored leg validates (finite, > 0)', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    seedSummary([makeCreature('Goblin')]);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await handle(makeAction({ range: 'self' }), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('no usable range');
    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining('unparseable or non-positive'),
      'self',
    );
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([]);
  });
});

// ── confirmRadianceOfDawn() ────────────────────────────────────

describe('radianceOfDawnHandler.confirmRadianceOfDawn', () => {
  it('refuses with the exact roll-failure popup and a zero-spend census', async () => {
    diceRoller.rollExpression.mockReturnValue(undefined);
    seedSummary([makeCreature('Goblin')]);
    const action = makeAction();

    const result = await confirmRadianceOfDawn(action, makePlayerStats(), campaignName, ['Goblin']);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiance of the Dawn',
        description: 'Radiance of the Dawn: Failed to roll damage.',
        automation: action.automation,
      },
    });
    expect(combatData.getCombatSummary.mock.calls).toEqual([]);
    expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([]);
    expect(pendingSaveRegistry.registerPendingSavePrompt.mock.calls).toEqual([]);
    expect(fetch.mock.calls).toEqual([]);
    expect(storage.set.mock.calls).toEqual([]);
    expect(dispatchSpy.mock.calls).toEqual([]);
    // W10(a): the roll-failure refusal precedes the confirm-leg spend —
    // zero charge writes.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
  });

  it('refuses with the exact no-combat popup and commits nothing', async () => {
    combatData.getCombatSummary.mockReturnValue(null);
    const action = makeAction();

    const result = await confirmRadianceOfDawn(action, makePlayerStats(), campaignName, ['Goblin']);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiance of the Dawn',
        description: 'Radiance of the Dawn: No active combat.',
        automation: action.automation,
      },
    });
    expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([]);
    expect(storage.set.mock.calls).toEqual([]);
    expect(dispatchSpy.mock.calls).toEqual([]);
    // W10(a): a refusal before the spend leg writes no charge.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
  });

  // Class A #1098 (the #1098 automation-row Radiant family, confirm-leg
  // face): a typeless automation row is corrupt-only — the guard fires
  // BEFORE the roll AND BEFORE the charge spend: zero fabricated writes
  // (no roll, no charge decrement, no damage, no save prompts, no log rows
  // beyond the refusal row).
  it('refuses the confirm with a refusal row + popup when the row carries no damageType — no roll, no spend, no damage', async () => {
    seedSummary([makeCreature('Goblin')]);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const action = makeAction({ damageType: undefined });

    const result = await confirmRadianceOfDawn(action, makePlayerStats(), campaignName, ['Goblin']);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiance of the Dawn',
        description: "Radiance of the Dawn refused: the automation row's damage type could not be resolved. Nothing spent.",
        automation: action.automation,
      },
    });
    expect(diceRoller.rollExpression.mock.calls).toEqual([]);
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([]);
    expect(pendingSaveRegistry.registerPendingSavePrompt.mock.calls).toEqual([]);
    expect(fetch.mock.calls).toEqual([]);
    expect(storage.set.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'radiance_of_the_dawn_refused',
      reason: 'damage_type_missing',
      characterName: 'TestCleric',
      abilityName: 'Radiance of the Dawn',
    })]]);
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(String(errSpy.mock.calls[0][0])).toContain('damageType');
    errSpy.mockRestore();
  });

  it('refuses with the W13=A row, the charges popup, and ZERO spend when charges are 0 at confirm (drained during picker dwell)', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(0);
    seedSummary([makeCreature('Goblin')]);

    const result = await confirmRadianceOfDawn(makeAction(), makePlayerStats(), campaignName, ['Goblin']);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiance of the Dawn',
        description: 'No Channel Divinity charges remaining.',
        automation: expect.any(Object),
      },
    });
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'radiance_of_the_dawn_refused',
      reason: 'no_channel_divinity_charges',
      characterName: 'TestCleric',
    })]]);
  });

  it('refuses loudly with zero writes and no refusal row when stored charges are corrupt at confirm — NaN-GATE family face', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue('abc');
    Math.random.mockReturnValue(0.01);
    seedSummary([makeCreature('Goblin')]);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await confirmRadianceOfDawn(makeAction(), makePlayerStats(), campaignName, ['Goblin']);

      expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[radianceOfDawnHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
        'TestCleric',
      );
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([]);
      // A corrupt store is NOT a uses-exhausted W13=A row: no refusal row.
      expect(logService.addEntry.mock.calls).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('FT-046 slice-then-gate: a zero-target confirm spends NOTHING (empty selection never burns the charge)', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    seedSummary([makeCreature('Goblin')]);

    const result = await confirmRadianceOfDawn(makeAction(), makePlayerStats(), campaignName, []);

    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
    expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([]);
    expect(result.type).toBe('popup');
  });

  it('rolls the level-resolved expression ONCE, damages every failing NPC in order, and commits the full contract', async () => {
    // W10(a) spend-on-confirm from the STORED bucket (2 → 1, exactly once).
    // The resolver's class-default fallback chain is owned by
    // healingPoolHandler.test.js — this lane pins the handler's decrement only.
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    Math.random.mockReturnValue(0.01); // every NPC saves raw 1
    const cs = seedSummary([makeCreature('Goblin'), makeCreature('Orc')]);
    const action = makeAction();
    const ps = makePlayerStats();

    const result = await confirmRadianceOfDawn(action, ps, campaignName, ['Goblin', 'Orc']);

    // "cleric level" resolved to 5, whitespace stripped; rolled exactly once.
    expect(diceRoller.rollExpression.mock.calls).toEqual([['6d10+5']]);
    // W10(a): exactly ONE charge spend for the whole press, on the confirm
    // leg (the picker-open leg is zero-write).
    expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestCleric', 'channelDivinityCharges', 1, campaignName],
    ]);
    // Ordered per-target damage commits (real computeDamageAfterSave: a FAILED
    // save pays full raw damage regardless of the 5e 'half' token).
    expect(applyDamage.applyDamageToTarget.mock.calls.map(([, name, dmg]) => [name, dmg])).toEqual([
      ['Goblin', 20],
      ['Orc', 20],
    ]);
    // Invisibility ends once damage lands.
    expect(invisibilityService.endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestCleric', campaignName);
    // One full-shape save-damage log row per NPC, in target order.
    expect(logService.addEntry.mock.calls).toEqual([
      [campaignName, {
        type: 'roll',
        characterName: 'TestCleric',
        rollType: 'save-damage',
        name: 'Radiance of the Dawn',
        formula: '6d10 + cleric level',
        rolls: [10, 10],
        total: 20,
        modifier: 0,
        damageType: 'Radiant',
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 13,
        dcSuccess: 'half',
        saveResult: 'failure',
        saveRoll: 1,
        saveBonus: 0,
        saveRawRolls: [1],
        finalDamage: 20,
        note: 'combined_save_damage_roll',
        timestamp: FROZEN_NOW,
      }],
      [campaignName, expect.objectContaining({ targetName: 'Orc', rollType: 'save-damage' })],
    ]);
    // Persisted summary + one board notification.
    expect(storage.set.mock.calls).toEqual([['combatSummary', cs, campaignName]]);
    expect(dispatchSpy.mock.calls.map(([e]) => e.type)).toEqual(['combat-summary-updated']);

    // Full-shape popup: activation twin carries automationType (refusals do not).
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiance of the Dawn',
        automationType: 'radiance_of_dawn',
        automation: action.automation,
        results: [
          { targetName: 'Goblin', success: false, roll: 1, total: 1, saveBonus: 0, damage: 20, newHp: 10 },
          { targetName: 'Orc', success: false, roll: 1, total: 1, saveBonus: 0, damage: 20, newHp: 10 },
        ],
        description: [
          '<b>Radiance of the Dawn used!</b><br/><br/>',
          '<b>Save DC: 13</b> (CON)<br/><br/>',
          '<b>Rolls:</b> 6d10 + cleric level = 20 Radiant damage<br/><br/>',
          '<b>Goblin</b>: <span style="color: #f44336;">Failed</span> (1+0=1 vs DC 13) — full damage: 20<br/>',
          '<b>Orc</b>: <span style="color: #f44336;">Failed</span> (1+0=1 vs DC 13) — full damage: 20<br/>',
        ].join(''),
      },
    });
  });

  it('2024 face: applies zero damage on a successful NPC save (the 2024 disk row carries no half clause) and never breaks invisibility', async () => {
    Math.random.mockReturnValue(0.99); // raw 20 beats DC 13
    seedSummary([makeCreature('Goblin', 'npc', { saveBonuses: { con: 5 } })]);

    const result = await confirmRadianceOfDawn(makeAction(), makePlayerStats({ rules: '2024' }), campaignName, ['Goblin']);

    // 2024 disk row omits the half clause → dcSuccess 'none'; real
    // computeDamageAfterSave(raw, success, 'none') → 0.
    expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([
      [expect.any(Object), 'Goblin', 0, ['Radiant'], {
        campaignName, characters: expect.any(Array), ignoreResistance: false,
        attackerName: 'TestCleric', suppressHpLog: true,
      }],
    ]);
    expect(logService.addEntry.mock.calls[0][1]).toMatchObject({
      rollType: 'save-damage', dcSuccess: 'none', saveResult: 'success', finalDamage: 0,
    });
    expect(invisibilityService.endInvisibilityOnHostileAction.mock.calls).toEqual([]);
    expect(result.payload.results).toEqual([
      { targetName: 'Goblin', success: true, roll: 20, total: 25, saveBonus: 5, damage: 0, newHp: 30 },
    ]);
    expect(result.payload.description).toContain('(20+5=25 vs DC 13) — no damage: 0<br/>');
  });

  // fixpass#405 facet 2: the old binary `r.success ? 'no' : 'full'` mis-worded
  // every 5e SUCCESS save as "no damage: 10" while the target actually paid the
  // halved amount. The results HTML must word all three states from dcSuccess.
  it('5e face: a successful NPC save renders the half-clause wording with the halved amount (the 5e disk row: "half as much damage on a successful one")', async () => {
    Math.random.mockReturnValue(0.99); // raw 20 beats DC 13
    seedSummary([makeCreature('Goblin')]);

    const result = await confirmRadianceOfDawn(makeAction(), makePlayerStats(), campaignName, ['Goblin']);

    // Real computeDamageAfterSave: success + dcSuccess 'half' → floor(20/2) = 10.
    expect(applyDamage.applyDamageToTarget.mock.calls[0][2]).toBe(10);
    expect(result.payload.results).toEqual([
      { targetName: 'Goblin', success: true, roll: 20, total: 20, saveBonus: 0, damage: 10, newHp: 20 },
    ]);
    expect(result.payload.description).toEqual([
      '<b>Radiance of the Dawn used!</b><br/><br/>',
      '<b>Save DC: 13</b> (CON)<br/><br/>',
      '<b>Rolls:</b> 6d10 + cleric level = 20 Radiant damage<br/><br/>',
      '<b>Goblin</b>: <span style="color: #4caf50;">Passed</span> (20+0=20 vs DC 13) — half damage: 10<br/>',
    ].join(''));
  });

  // fixpass#405 facet 1: the DC label rendered the resolved saveType verbatim
  // (fleet `${saveType}` idiom), never a hardcoded '(CON)'. The CON row is the
  // full-contract test's unchanged pin above; this is the discriminating face.
  it('renders the results-DC save-ability label from the row saveType, not a hardcoded CON', async () => {
    Math.random.mockReturnValue(0.01); // raw 1 fails DC 13 → the full-damage leg
    seedSummary([makeCreature('Goblin')]);

    const result = await confirmRadianceOfDawn(makeAction({ saveType: 'WIS' }), makePlayerStats(), campaignName, ['Goblin']);

    expect(result.payload.description).toContain('<b>Save DC: 13</b> (WIS)<br/>');
  });

  it('passes the ignoreResistance verdict through to damage application', async () => {
    Math.random.mockReturnValue(0.01);
    seedSummary([makeCreature('Goblin')]);
    automationService.hasIgnoreResistance.mockReturnValue(true);
    const ps = makePlayerStats();

    await confirmRadianceOfDawn(makeAction(), ps, campaignName, ['Goblin']);

    expect(automationService.hasIgnoreResistance.mock.calls).toEqual([[ps, 'Radiant']]);
    expect(applyDamage.applyDamageToTarget.mock.calls[0][4]).toMatchObject({ ignoreResistance: true });
  });

  it('resolves "cleric level" in the damage expression, defaulting a missing level to 1', async () => {
    seedSummary([makeCreature('Goblin')]);

    await confirmRadianceOfDawn(makeAction({ damage: '2d10 + cleric level' }), makePlayerStats({ level: undefined }), campaignName, ['Goblin']);

    expect(diceRoller.rollExpression.mock.calls).toEqual([['2d10+1']]);
  });

  it('seam parity: a disk-shaped row lacking saveDc resolves the SAME ability DC on modal-announce and save-resolution (the 5e classes.json shape)', async () => {
    // The real 5e classes.json Radiance row carries NO saveDc but DOES author
    // saveAbility 'WIS' (#1242's book-verified authoring — the 2014 PHB
    // Channel Divinity rule sets the DC to the cleric's spell save DC). Both
    // seams must feed buildSaveDc the same coerced input: a missing saveDc
    // becomes the ability DC (WIS via the authored face) — never the error-
    // path/sentinel 10 on one seam while the other announces the ability DC.
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    seedSummary([makeCreature('Goblin')]);
    // Asymmetric scores make the DC discriminating: 13 (8 + WIS 2 + prof 3) is
    // only reachable via the coerced ability path reading the AUTHORED WIS —
    // the retired CON fallback would roll 9 (8 + CON −2 + prof 3) and the
    // B5-13 guard's sentinel is 10; both fail this pin.
    const stats = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 2 }, { name: 'Constitution', bonus: -2 }] });
    const action = makeAction({ saveDc: undefined });

    const modal = await handle(action, stats, campaignName, null);
    expect(modal.payload.saveDc).toBe(13);

    // Raw roll 9 + 0 = 9 < DC 13 → FAILED; a failed save pays FULL damage 20
    // (the 5e face's dcSuccess 'half' halves only a SUCCESS — "half as much
    // damage on a successful one"). The same roll under the retired CON-
    // fallback face (DC 9) would have SUCCEEDED (half 10) — the outcome itself
    // discriminates; the description string pins the confirm seam's DC to 13.
    Math.random.mockReturnValue(0.42); // floor(0.42*20)+1 = 9

    const result = await confirmRadianceOfDawn(action, stats, campaignName, ['Goblin']);

    expect(result.payload.results[0]).toMatchObject({ success: false, roll: 9, total: 9, saveBonus: 0, damage: 20, newHp: 10 });
    expect(result.payload.description).toContain('(9+0=9 vs DC 13)');
    expect(consoleSpy).not.toHaveBeenCalledWith(expect.stringContaining('no saveDc defined'));
  });

  it('registers the save prompt, POSTs the SSE body, and logs save-prompt rows per player target', async () => {
    const names = ['player-1', 'player-2'];
    seedSummary(names.map((n) => makeCreature(n, 'player')));

    const result = await confirmRadianceOfDawn(makeAction(), makePlayerStats(), campaignName, names);

    for (const [i, targetName] of names.entries()) {
      const promptId = `Radiance_of_the_Dawn_${targetName}_${FROZEN_NOW}`;
      // Registry holds the full deferred-damage context.
      expect(_pendingSaveRegistry[promptId]).toEqual({
        targetName,
        rawDamage: 20,
        saveDc: 13,
        saveType: 'CON',
        dcSuccess: 'half',
        damageType: 'Radiant',
        attackerName: 'TestCleric',
        name: 'Radiance of the Dawn',
        formula: '6d10 + cleric level',
        modifier: 0,
        rolls: [10, 10],
        campaignName,
        setPopupHtml: expect.any(Function),
      });
      // SSE POST carries the same contract under the target's runtime key.
      expect(fetch.mock.calls[i]).toEqual([
        `/api/campaigns/TestCampaign/savePrompt-${targetName}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            value: {
              promptId,
              targetName,
              saveType: 'CON',
              saveDc: 13,
              dcSuccess: 'half',
              damageFormula: '6d10 + cleric level',
              damageType: 'Radiant',
              sourceName: 'Radiance of the Dawn',
              rawDamage: 20,
            },
          }),
        },
      ]);
      expect(logService.addEntry.mock.calls[i]).toEqual([campaignName, expect.objectContaining({
        rollType: 'save-prompt',
        targetName,
        saveType: 'CON',
        saveDc: 13,
        timestamp: FROZEN_NOW,
      })]);
    }
    expect(logService.addEntry).toHaveBeenCalledTimes(names.length);
    // Players roll for themselves: no server-side damage, no invisibility break.
    expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([]);
    expect(invisibilityService.endInvisibilityOnHostileAction.mock.calls).toEqual([]);
    expect(result.payload.results).toEqual([]);
    expect(result.payload.description).toContain('<b>2 players rolling saves...</b>');
  });

  it('silently skips a target missing from the combat summary but still persists the board', async () => {
    const cs = seedSummary([makeCreature('Goblin')]);

    const result = await confirmRadianceOfDawn(makeAction(), makePlayerStats(), campaignName, ['UnknownCreature']);

    expect(result.payload.results).toEqual([]);
    expect(applyDamage.applyDamageToTarget.mock.calls).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([]);
    expect(pendingSaveRegistry.registerPendingSavePrompt.mock.calls).toEqual([]);
    expect(storage.set.mock.calls).toEqual([['combatSummary', cs, campaignName]]);
    expect(dispatchSpy.mock.calls.map(([e]) => e.type)).toEqual(['combat-summary-updated']);
  });
});
