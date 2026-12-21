// @maintained-by-ai 2026-12-11
// ── index.test.js — canonical MECHANICS lane for automation/index.js executeHandler ──
// Line cites verified against index.js 2026-12-11. Feature lanes (index.mistyWanderer
// #1995, index.psychicTeleportation #1996, index.warpingImplosion #1998,
// index.webDispatch #1999) own their registration routes and explicitly shed generic
// mechanics to this file. Sole home here:
//   • null-shape early-outs (L680-682) — null, no-side-effect law.
//   • no-handler null seams — single-object table miss (L676 → L715-717) and array
//     no-actionable (L706-708).
//   • table-fallthrough dispatch — 5-arg forwarding + identity result pass-through
//     (L720-721); healing/self_healing key sharing (L305-306); SP-042 eyebite row
//     (L509) + its two-ruleset spells.json saveDc data pin.
//   • error-catch composition (L722-725) — exact console.error `[automation] Handler
//     ${type}/${effect} failed:` + inline automation_info popup; the automationInfoPopup
//     helper is asserted bypassed (composed inline, not via the helper).
//   • generic auto-array scan (L693-711) — actionable filter (registered type +
//     casting_time/action/trigger; passive_rule via PASSIVE_RULE_EFFECTS), first-
//     actionable ordering, CLA-192 replacesWarMagic prefer (L699).
//   • PASSIVE_RULE_EFFECTS table (L298-309) — savant school 5th-arg mapping,
//     persistent_rage / superior_defense / sculpt_spells_allies_auto_save
//     full-arg routes.
//   • spell_modifier (L337) and damage_reduction (L344-350) inline dispatchers.
// No timers; turn-based row-click dispatch only; test-campaign only.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { executeHandler } from './index.js';

// ── Module-level mocks (paths exactly as index.js imports them) ──────────────

vi.mock('./handlers/combat/saveOnlyHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'save_only' })),
}));
vi.mock('./handlers/healing/healingHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'shared_healing' })),
}));
vi.mock('./handlers/combat/autoRerollHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'auto_reroll' })),
}));
vi.mock('./handlers/class-wizard/SavantHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'savant' })),
}));
vi.mock('./handlers/combat/damageReductionHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'damage_reduction' })),
}));
vi.mock('./handlers/class-sorcerer/protectiveFieldHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'protective_field' })),
}));
vi.mock('./handlers/class-barbarian/persistentRageHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'persistent_rage' })),
}));
vi.mock('./handlers/superiorDefenseHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'superior_defense' })),
}));
vi.mock('./handlers/class-wizard/sculptSpellsHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'sculpt_spells_allies_auto_save' })),
}));
vi.mock('./handlers/class-fighter-rogue/warMagicCantripHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'war_magic_cantrip' })),
}));
vi.mock('./handlers/class-fighter-rogue/warMagicSpellHandler.js', () => ({
  handle: vi.fn(async () => ({ result: 'war_magic_spell' })),
}));
vi.mock('./handlers/spells/eyebiteHandler.js', () => ({
  handle: vi.fn(async () => ({ type: 'modal', modalName: 'eyebiteEffect', payload: { saveDc: 17 } })),
}));
// THEME 3 (owner ruling 2026-12-21 — Symbol build): the dispatch-row pin
// (SP-042 twin). Handler internals live in symbolHandler.test.js.
vi.mock('./handlers/spells/symbolHandler.js', () => ({
  handle: vi.fn(async () => ({ type: 'modal', modalName: 'symbolGlyph', payload: { saveDc: 17 } })),
}));
vi.mock('../shared/popupResponse.js', () => ({
  automationInfoPopup: vi.fn(() => ({
    type: 'popup',
    payload: { type: 'automation_info', name: 'SENTINEL', automationType: 'spell_modifier', description: 'popup pass-through' },
  })),
}));

import { handle as saveOnlyHandle } from './handlers/combat/saveOnlyHandler.js';
import { handle as healingHandle } from './handlers/healing/healingHandler.js';
import { handle as autoRerollHandle } from './handlers/combat/autoRerollHandler.js';
import { handle as savantHandle } from './handlers/class-wizard/SavantHandler.js';
import { handle as damageReductionHandle } from './handlers/combat/damageReductionHandler.js';
import { handle as protectiveFieldHandle } from './handlers/class-sorcerer/protectiveFieldHandler.js';
import { handle as persistentRageHandle } from './handlers/class-barbarian/persistentRageHandler.js';
import { handle as superiorDefenseHandle } from './handlers/superiorDefenseHandler.js';
import { handle as sculptSpellsHandle } from './handlers/class-wizard/sculptSpellsHandler.js';
import { handle as cantripHandle } from './handlers/class-fighter-rogue/warMagicCantripHandler.js';
import { handle as spellHandle } from './handlers/class-fighter-rogue/warMagicSpellHandler.js';
import { handle as eyebiteHandle } from './handlers/spells/eyebiteHandler.js';
import { handle as symbolHandle } from './handlers/spells/symbolHandler.js';
import { automationInfoPopup } from '../shared/popupResponse.js';

// ── Helpers ─────────────────────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'TestMap';

function makePlayerStats() {
  return { name: 'TestHero', level: 3, proficiencyBonus: 2 };
}

function makeAction(automation = {}) {
  return { name: 'Test Action', automation: { ...automation } };
}

const characters = [{ name: 'Companion', level: 3 }];

beforeEach(() => {
  vi.clearAllMocks();
});

// ── null-shape early-outs (L680-682) ──────────────────────────────────────────

describe('executeHandler — null-shape early-outs (L680-682)', () => {
  it.each([
    ['null action', null],
    ['undefined action', undefined],
    ['explicit automation: null', { automation: null }],
    ['name-only action (automation missing)', { name: 'No Automation' }],
  ])('returns null without touching any handler for %s', async (_label, action) => {
    expect(await executeHandler(action, makePlayerStats(), campaignName, mapName, characters)).toBeNull();
    expect(saveOnlyHandle).not.toHaveBeenCalled();
    expect(healingHandle).not.toHaveBeenCalled();
    expect(autoRerollHandle).not.toHaveBeenCalled();
    expect(savantHandle).not.toHaveBeenCalled();
    expect(eyebiteHandle).not.toHaveBeenCalled();
    expect(automationInfoPopup).not.toHaveBeenCalled();
  });
});

// ── no-handler null seams: single-object table miss + array no-actionable ─────

describe('executeHandler — no-handler null seams', () => {
  it.each([
    ['a bare automation {}', { name: 'Bare', automation: {} }],
    ['an automation.type absent from HANDLER_MAP', { name: 'Unknown', automation: { type: 'nonexistent_type' } }],
    ['an auto_effect with an unrecognized effect', { name: 'AutoEffect', automation: { type: 'auto_effect', effect: 'nonexistent_effect' } }],
    ['a passive_rule with an unrecognized effect', { name: 'Passive', automation: { type: 'passive_rule', effect: 'unknown_savant' } }],
  ])('single-object %s matches no route → null', async (_label, action) => {
    expect(await executeHandler(action, makePlayerStats(), campaignName, mapName)).toBeNull();
    expect(saveOnlyHandle).not.toHaveBeenCalled();
    expect(savantHandle).not.toHaveBeenCalled();
    expect(persistentRageHandle).not.toHaveBeenCalled();
    expect(superiorDefenseHandle).not.toHaveBeenCalled();
    expect(automationInfoPopup).not.toHaveBeenCalled();
  });

  it('arrays with no actionable entries (empty, all-null, unregistered) → null', async () => {
    expect(await executeHandler({ name: 'Empty', automation: [] }, makePlayerStats(), campaignName, mapName)).toBeNull();
    expect(await executeHandler({ name: 'Nulls', automation: [null, null] }, makePlayerStats(), campaignName, mapName)).toBeNull();
    expect(await executeHandler({ name: 'Dead Rows', automation: [{ type: 'unknown_type' }, { type: 'passive_rule', effect: 'unknown_savant' }, null] }, makePlayerStats(), campaignName, mapName)).toBeNull();
    expect(autoRerollHandle).not.toHaveBeenCalled();
    expect(savantHandle).not.toHaveBeenCalled();
  });
});

// ── table-lookup fallthrough: dispatch, 5-arg forwarding, pass-through ─────────

describe('executeHandler — table fallthrough dispatch (L676 → L720-721)', () => {
  it('forwards all five args to the resolved handler and passes its result through', async () => {
    const stats = makePlayerStats();
    const action = makeAction({ type: 'save_only', saveType: 'DEX' });
    const sentinel = { type: 'modal', modalName: 'savePrompt', payload: { saveType: 'DEX' } };
    saveOnlyHandle.mockResolvedValueOnce(sentinel);

    const result = await executeHandler(action, stats, campaignName, mapName, characters);

    expect(saveOnlyHandle).toHaveBeenCalledTimes(1);
    expect(saveOnlyHandle).toHaveBeenCalledWith(action, stats, campaignName, mapName, characters);
    expect(saveOnlyHandle.mock.calls[0][0]).toBe(action); // single-object path forwards the ORIGINAL action, not a copy
    expect(result).toBe(sentinel); // identity pass-through
  });

  it('healing and self_healing share the same registered handler function', async () => {
    const stats = makePlayerStats();
    expect(await executeHandler(makeAction({ type: 'healing' }), stats, campaignName, mapName)).toEqual({ result: 'shared_healing' });
    expect(await executeHandler(makeAction({ type: 'self_healing' }), stats, campaignName, mapName)).toEqual({ result: 'shared_healing' });
    expect(healingHandle).toHaveBeenCalledTimes(2);
    expect(healingHandle.mock.calls[1][0].automation.type).toBe('self_healing');
  });
});

// ── error-catch composition (L722-725) ─────────────────────────────────────────

describe('executeHandler — handler failure composes the automation_info popup (L722-725)', () => {
  let originalConsoleError;

  beforeEach(() => {
    originalConsoleError = console.error;
    console.error = vi.fn();
  });

  afterEach(() => {
    console.error = originalConsoleError;
  });

  it.each([
    [
      'an async rejection',
      { name: 'Cure Wounds', automation: { type: 'healing' } },
      'healing/undefined',
      () => {
        const err = new Error('boom');
        healingHandle.mockRejectedValueOnce(err);
        return err;
      },
    ],
    [
      'a sync throw through a passive_rule row',
      { name: 'Savant Guard', automation: { type: 'passive_rule', effect: 'abjuration_savant' } },
      'passive_rule/abjuration_savant',
      () => {
        const err = new Error('boom');
        savantHandle.mockImplementationOnce(() => {
          throw err;
        });
        return err;
      },
    ],
  ])('catches %s: exact console message, full popup string, helper bypassed', async (_label, action, logKey, fail) => {
    const err = fail();

    const result = await executeHandler(action, makePlayerStats(), campaignName, mapName, characters);

    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(`[automation] Handler ${logKey} failed:`, err);
    expect(result).toEqual({
      type: 'popup',
      payload: { type: 'automation_info', name: action.name, description: `Failed to execute ${action.name}` },
    });
    expect(automationInfoPopup).not.toHaveBeenCalled(); // composed inline, not via the popup helper
  });
});

// ── generic auto-array scan (L693-711) ─────────────────────────────────────────

describe('executeHandler — generic auto-array scan (L693-711)', () => {
  it('dispatches the first actionable entry — skipping nulls, unregistered types, registered rows without an action key, and later actionable rows', async () => {
    const action = {
      name: 'Scan',
      automation: [
        { type: 'unknown_type' },                        // unregistered → skipped
        null,                                             // null entry → skipped
        { type: 'healing' },                              // registered but no casting_time/action/trigger → not actionable
        { type: 'auto_reroll', action: 'action' },        // first actionable → wins
        { type: 'healing', action: 'action' },            // actionable but later → loses
      ],
    };

    expect(await executeHandler(action, makePlayerStats(), campaignName, mapName)).toEqual({ result: 'auto_reroll' });
    expect(autoRerollHandle).toHaveBeenCalledTimes(1);
    expect(healingHandle).not.toHaveBeenCalled();
  });

  it.each([
    ['unregistered passive_rule is skipped, next actionable dispatches', [{ type: 'passive_rule', effect: 'unknown_savant' }, { type: 'auto_reroll', action: 'action' }], { result: 'auto_reroll' }],
    ['registered passive_rule is actionable without casting_time', [{ type: 'passive_rule', effect: 'divination_savant' }], { result: 'savant' }],
  ])('array filter %s (L696)', async (_label, automation, expected) => {
    expect(await executeHandler({ name: 'Passive Scan', automation }, makePlayerStats(), campaignName, mapName)).toEqual(expected);
  });

  // CLA-192 regression: Eldritch Knight lv18 Improved War Magic declares
  // automation [war_magic_cantrip, war_magic_spell(replacesWarMagic)]. The spell
  // half must dispatch so the row offers level 1-2 spells; previously automation[0]
  // (the lv7 cantrip picker) always won.
  it('CLA-192: the replacesWarMagic half is preferred over the leading cantrip half', async () => {
    const cantrip = { type: 'war_magic_cantrip', spellList: 'wizard_cantrips', action: 'action', casting_time: '1 action' };
    const spell = { type: 'war_magic_spell', spellList: 'wizard_spells', maxSpellLevel: 2, action: 'action', casting_time: '1 action', replacesWarMagic: true };
    const action = { name: 'Improved War Magic', automation: [cantrip, spell] };

    const result = await executeHandler(action, makePlayerStats(), campaignName, mapName, characters);

    expect(result).toEqual({ result: 'war_magic_spell' });
    expect(spellHandle).toHaveBeenCalledTimes(1);
    expect(cantripHandle).not.toHaveBeenCalled();
    // the forwarded action spreads the ORIGINAL but swaps automation to the selected row
    expect(spellHandle.mock.calls[0][0].automation).toBe(spell);
    expect(spellHandle.mock.calls[0][4]).toBe(characters);
  });

  it('CLA-192: replacesWarMagic on a NON-actionable entry cannot win — cantrip half still dispatches', async () => {
    // the prefer at L699 queries `actionable`, never the raw array
    const action = {
      name: 'Improved War Magic',
      automation: [
        { type: 'war_magic_cantrip', spellList: 'wizard_cantrips', action: 'action', casting_time: '1 action' },
        { type: 'war_magic_spell', replacesWarMagic: true }, // no action/casting_time/trigger → filtered out
      ],
    };

    expect(await executeHandler(action, makePlayerStats(), campaignName, mapName)).toEqual({ result: 'war_magic_cantrip' });
    expect(spellHandle).not.toHaveBeenCalled();
  });
});

// ── passive_rule route mechanics (PASSIVE_RULE_EFFECTS L298-309) ───────────────

describe('executeHandler — passive_rule route (PASSIVE_RULE_EFFECTS L298-309)', () => {
  it.each([
    ['abjuration_savant', 'Abjuration'],
    ['divination_savant', 'Divination'],
    ['evocation_savant', 'Evocation'],
    ['illusion_savant', 'Illusion'],
  ])('routes %s to SavantHandler with school %s as the 5th arg (wrapper drops characters)', async (effect, school) => {
    const action = makeAction({ type: 'passive_rule', effect });
    const stats = makePlayerStats();

    const result = await executeHandler(action, stats, campaignName, mapName, characters);

    expect(savantHandle).toHaveBeenCalledTimes(1);
    expect(savantHandle).toHaveBeenCalledWith(action, stats, campaignName, mapName, school);
    expect(result).toEqual({ result: 'savant' });
  });

  it.each([
    ['persistent_rage', persistentRageHandle, 'persistent_rage'],
    ['superior_defense', superiorDefenseHandle, 'superior_defense'],
    // :1097 Sculpt Spells execution lane (owner ruling 2026-12-19 BATCH 5):
    // the 5e Evocation row's effect was previously UNREGISTERED here — the
    // disk-only-metadata face #780's trace named. Routing is now live.
    ['sculpt_spells_allies_auto_save', sculptSpellsHandle, 'sculpt_spells_allies_auto_save'],
  ])('routes passive_rule %s with all five args (characters intact)', async (effect, handlerMock, expected) => {
    const action = makeAction({ type: 'passive_rule', effect });
    const stats = makePlayerStats();

    const result = await executeHandler(action, stats, campaignName, mapName, characters);

    expect(handlerMock).toHaveBeenCalledWith(action, stats, campaignName, mapName, characters);
    expect(result).toEqual({ result: expected });
  });
});

// ── spell_modifier inline dispatcher (L337) ────────────────────────────────────

describe('executeHandler — spell_modifier dispatcher (L337)', () => {
  it('returns null for name === "Metamagic" WITHOUT invoking automationInfoPopup', async () => {
    const action = makeAction({ type: 'spell_modifier' });
    action.name = 'Metamagic';

    expect(await executeHandler(action, makePlayerStats(), campaignName, mapName)).toBeNull();
    expect(automationInfoPopup).not.toHaveBeenCalled();
  });

  it('any other name delegates to automationInfoPopup(action) and passes its return through', async () => {
    const action = makeAction({ type: 'spell_modifier' });
    action.name = 'Quickened Spell';

    const result = await executeHandler(action, makePlayerStats(), campaignName, mapName);

    expect(automationInfoPopup).toHaveBeenCalledTimes(1);
    expect(automationInfoPopup).toHaveBeenCalledWith(action);
    expect(result).toEqual({
      type: 'popup',
      payload: { type: 'automation_info', name: 'SENTINEL', automationType: 'spell_modifier', description: 'popup pass-through' },
    });
  });
});

// ── damage_reduction inline dispatcher (L344-350) ──────────────────────────────

describe('executeHandler — damage_reduction dispatcher (L344-350)', () => {
  it('cost.resource psionicEnergy steers to protectiveFieldHandler, not damageReductionHandler', async () => {
    const action = makeAction({ type: 'damage_reduction', cost: { resource: 'psionicEnergy' } });
    const stats = makePlayerStats();

    const result = await executeHandler(action, stats, campaignName, mapName, characters);

    expect(protectiveFieldHandle).toHaveBeenCalledWith(action, stats, campaignName, mapName); // the dispatcher arrow forwards 4 args
    expect(damageReductionHandle).not.toHaveBeenCalled();
    expect(result).toEqual({ result: 'protective_field' });
  });

  it.each([
    ['another resource', { resource: 'ki' }],
    ['empty cost object', {}],
    ['undefined cost', undefined],
  ])('cost %s falls through to damageReductionHandler', async (_label, cost) => {
    const action = makeAction({ type: 'damage_reduction', cost });

    const result = await executeHandler(action, makePlayerStats(), campaignName, mapName);

    expect(damageReductionHandle).toHaveBeenCalledTimes(1);
    expect(protectiveFieldHandle).not.toHaveBeenCalled();
    expect(result).toEqual({ result: 'damage_reduction' });
  });
});

// ── SP-042 Eyebite regression (sole home: dispatch row + saveDc data fix) ──────
// Reported: casting Eyebite produced no effect (handler never invoked, an info
// popup shown instead of the effect modal). Separately, the spell data was missing
// saveDc, so the WIS save DC fell back to the default 10. Handler internals live
// in handlers/spells/eyebiteHandler.test.js.

describe('SP-042 Eyebite row (L509)', () => {
  it('routes type:eyebite via the table fallthrough to its handler and returns the modal', async () => {
    const action = makeAction({ type: 'eyebite', saveType: 'WIS', saveDc: 'spell_save_dc', range: '60 ft', duration: '1_minute' });
    const stats = makePlayerStats();

    const result = await executeHandler(action, stats, campaignName, mapName);

    expect(eyebiteHandle).toHaveBeenCalledTimes(1);
    expect(eyebiteHandle).toHaveBeenCalledWith(action, stats, campaignName, mapName, undefined); // 4-arg caller: characters forwarded as undefined
    expect(result).toEqual({ type: 'modal', modalName: 'eyebiteEffect', payload: { saveDc: 17 } });
  });

  it.each([
    'public/data/spells.json',
    'public/data/2024/spells.json',
  ])('declares saveDc: spell_save_dc for Eyebite in %s', (dataFile) => {
    const spells = JSON.parse(readFileSync(resolve(process.cwd(), dataFile), 'utf8'));
    const automation = spells.find((s) => s.index === 'eyebite')?.automation;

    expect(automation).toBeDefined();
    expect(automation.saveType).toBe('WIS');
    expect(automation.saveDc).toBe('spell_save_dc');
  });
});

// ── THEME 3 Symbol dispatch row (owner ruling 2026-12-21; SP-042 twin) ────────
// The GZ leg synthesizes {type:'symbol'} (NEITHER disk row carries an
// automation block — public/** off-limits); the table routes it to
// symbolHandler, whose chooser modal is the cast's only face. Handler
// internals live in handlers/spells/symbolHandler.test.js.

describe('THEME 3 Symbol dispatch row', () => {
  it('routes type:symbol via the table fallthrough to its handler and returns the chooser modal', async () => {
    const action = makeAction({ type: 'symbol' });
    const stats = makePlayerStats();

    const result = await executeHandler(action, stats, campaignName, mapName);

    expect(symbolHandle).toHaveBeenCalledTimes(1);
    expect(symbolHandle).toHaveBeenCalledWith(action, stats, campaignName, mapName, undefined); // 4-arg caller: characters forwarded as undefined
    expect(result).toEqual({ type: 'modal', modalName: 'symbolGlyph', payload: { saveDc: 17 } });
  });

  it.each([
    'public/data/spells.json',
    'public/data/2024/spells.json',
  ])('carries NO automation block for Symbol in %s (the GZ leg synthesizes the token — the row stays untouched)', (dataFile) => {
    const spells = JSON.parse(readFileSync(resolve(process.cwd(), dataFile), 'utf8'));
    const row = spells.find((s) => s.index === 'symbol');

    expect(row).toBeDefined();
    expect(row.automation).toBeUndefined();
  });
});