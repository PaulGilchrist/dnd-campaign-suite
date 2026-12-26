// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// spellCastHandler .resourceCost lane (#1970) — owns the resource-cost accounting
// of spellCastHandler.js: handleChannelDivinity charge math +
// resolveChannelDivinityMaxCharges, FREE_CAST_ROUTES (evaluated in handle()),
// both counter handlers (handleUsesExpressionFreeCast,
// handleUsesRechargeFreeCast), and rechargeTextFor. SEPTET SEAM MAP lives in
// spellCastHandler.damage.test.js header (SEPTET HEAD — the law). This lane's
// canonical holds: exact decrement tables, persistence write values,
// block-at-zero payloads, and the rechargeTextFor prose canon.
//
// Production grounding: dispatch type is 'free_spell' (automation/index.js).
// Route[1] live rows: 'Level 1 Spell [Instance 1]' Burning Hands {uses:1,
// recharge:'long_rest'} and Shadow Magic {spell:['False Life','Invisibility'],
// uses:1, recharge:'long_rest', perSpellTracking} (test-campaign HexWarlock).
// Route[0] lives on builder-ENRICHED rows — automationInfoBuilder/spell.js
// synthesizes usesMax = evaluateAutoExpression(uses_expression) || 1 (plus uses
// + recharge); my route[0] fixtures are that enrich shape, honestly labeled.
// Channel Divinity live row: War God's Blessing (2024/classes.json) — the
// charge decrement (mine) fires before activateWarGodsBlessing (#1971)
// intercepts the popup. Pinned as charge-first-write, content delegated.
//
// Drift findings (locked AS-IS, pinned honestly below):
//   D1: handleUsesExpressionFreeCast's block text hardcodes 'Long Rest'
//     and never consults auto.recharge nor rechargeTextFor — a short_rest
//     expression feature that hits zero still says 'Long Rest'.
//   D2 (multiSpell lane's pin, not duplicated here): the multi exhausted
//     ternary is GONE — fixpass#587 substituted rechargeTextFor, so the
//     exhausted popup composes through the helper (short_rest surfaces its own
//     arm); prose canon remains HERE.
//   Q2 (FLIPPED — channel_divinity ||-chain family fix; terminal 2 RETIRED by
//     B5-13/fixpass#1259): resolveChannelDivinityMaxCharges resolves via the
//     level-matched find() idiom + the ?? chain (the saveAttackHandler
//     fixpass#14 shape). An authored channel_divinity: 0 (disk-shaped 2024
//     Cleric L1 / 2024 Paladin L1-2; 5e Cleric L1 authors class_specific 0) is
//     RESPECTED → refusal, zero writes; class_specific fires on TRUE absence of
//     channel_divinity. The terminal 2 was a fabrication (levels the book
//     grants none received a fake grant) — absent authorship now refuses loudly
//     (console.error + W13=A row, zero writes). Pinned below.
//   Q3 (FLIPPED — fixpass#600 head #17): on route[1] a multi-spell auto used
//     to interpolate spellName as an ARRAY into the html — JS join gave
//     'False Life,Invisibility' (comma, NO space). The resolution point now
//     normalizes the array to the spaced ' or ' label (the multi lane's own
//     spellLabel join) before interpolation. Pinned below.
//   Q1 (verified non-issue, no pin): getRuntimeValue(characterKey, propertyName)
//     (useRuntimeState.js) takes exactly TWO params — the campaignName
//     third argument at the 3-arg call sites is inert, so the 2-arg charge read
//     behaves identically. No arity assertions anywhere in this file.
//
// ── Lane closure / handoff ──
// • #1969 (popup.test.js) owns grantFreeCastPopup html/stamp and the CD
//   continue leg's WRITE/READ KEY ORDER — this lane pins the charge VALUES and
//   the counter popups' own-composition html (canonical HERE).
// • #1968 (multiSpell.test.js) owns the multi chooser/exhausted popups —
//   Shadow Magic below proves the route[1] intercept happens BEFORE the multi
//   gate and that NO chooser/freeCast stamp fires.
// • #1971 (specialCases.test.js) owns activateWarGodsBlessing content, the
//   perSpellTracking reset block + its log, and fetch URL selection — the War
//   God test below pins only that the charge write precedes their popup.
// • Counter-route MISS shapes not duplicated here: uses-without-recharge is
//   pinned by popup.test.js (bare grant + stamp table); recharge-without-uses
//   and uses_expression-without-usesMax by specialCases.test.js (fetch
//   fall-through proves both routes missed). This lane keeps only the
//   uses_expression-shaped misses unique to the route match arms.
// • Rest re-arm is a REST-EVENT seam (stored-null input → `?? uses` re-default,
//   simulated in the cycle test) — turn-based, no clocks, no timers here or in
//   production.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/rules/spells/postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: {
    set: vi.fn(),
  },
}));

import { handle } from './spellCastHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import storage from '../../../ui/storage.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    level: 10,
    ...overrides,
  };
}

// Dispatch reality (automation/index.js): automation.type is 'free_spell', not 'spell'.
function makeAction(name, automation = {}) {
  return {
    name,
    automation: {
      type: 'free_spell',
      ...automation,
    },
  };
}

// Known no-damage spells so any fall-through lands on the #1969 popup lane
// (known-spell short-circuit — fetch never runs on this lane).
const knownSpells = [
  { name: 'Fire Bolt', school: 'Evocation', damage: { damage_at_slot_level: { '1': '1d10' }, damage_type: 'Fire' } },
  { name: 'Misty Step', school: 'Conjuration' },
  { name: 'Light', school: 'Evocation' },
  { name: 'Invisibility', school: 'Illusion' },
  { name: 'Detect Thoughts', school: 'Divination' },
  { name: 'Burning Hands', school: 'Evocation' },
  { name: 'False Life', school: 'Necromancy' },
  { name: 'Shield of Faith', school: 'Abjuration' },
  { name: 'Sanctuary', school: 'Abjuration' },
];

const ps = () => makePlayerStats({ spellAbilities: { spells: knownSpells } });

function storedTable(map = {}) {
  runtimeState.getRuntimeValue.mockImplementation((who, key) =>
    (key in map ? map[key] : null));
}

const counterKeys = () =>
  runtimeState.setRuntimeValue.mock.calls.map(c => c[1]).filter(k => k.includes('freeCastCount'));

// Charge-write lane filter: the continue leg's second write is #1969's grant
// stamp — this lane pins the channelDivinityCharges VALUES, never the stamp.
const chargeWrites = () =>
  runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'channelDivinityCharges');

// NaN-GATE family PART 2(1) (fixpass⚠#360) shared inputs: the guard is
// Number.isFinite after Number() coercion — one string→NaN face ('abc', also
// covering {} and a literal NaN, which coerce identically) and one non-finite
// non-NaN face (Infinity). Both sail past a pre-fix `<= 0` gate.
const nonFiniteFaces = [
  ['a non-numeric string', 'abc'],
  ['an infinite number', Infinity],
];

describe('spellCastHandler.resourceCost - Channel Divinity charge math (handleChannelDivinity, #1970 canonical)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('counter/CD routes never look spells up'));
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('blocks at 0 and negative charges with the full strict automation_info payload — no decrement, no stamp, no roll, no fetch', async () => {
    const action = makeAction('Radiant Authority', { spell: 'Fire Bolt', resourceCost: 'channel_divinity' });

    for (const stored of [0, -1]) {
      runtimeState.setRuntimeValue.mockClear();
      storedTable({ 'channelDivinityCharges': stored });
      const result = await handle(action, ps(), campaignName, null);

      expect(result, `stored ${stored}`).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Radiant Authority',
          description: 'No Channel Divinity charges remaining.',
          automation: action.automation,
        },
      });
      expect(result.payload.automation).toBe(action.automation);
      // A stored 0 (falsy) NEVER re-defaults to max — the falsy-zero block is
      // the ?? -vs-|| discriminator for the charge lane. Nothing spent.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      // The block stops the cast BEFORE the damage lookup (#1966 lane).
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(globalThis.fetch).not.toHaveBeenCalled();
      // W13=A (owner ruling 2026-11-30): the block is table-visible — exactly one
      // refusal row (logFeatureRefusal → addEntry), nothing else logged.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'radiant_authority_refused',
        reason: 'no_channel_divinity_charges',
        characterName: 'TestWizard',
        abilityName: 'Radiant Authority',
        description: 'Radiant Authority refused: no Channel Divinity charges remaining. Nothing spent.',
      }));
      logService.addEntry.mockClear();
    }
  });

  it('continue leg value canon: the exact charge decrement write (3 → 2) is the FIRST write — stamp values + key order stay with #1969', async () => {
    storedTable({ 'channelDivinityCharges': 3 });
    const action = makeAction('Radiant Authority', { spell: 'Shield of Faith', resourceCost: 'channel_divinity' });

    const result = await handle(action, ps(), campaignName, null);

    expect(result.type).toBe('popup');
    // First write: the spent charge, exact value (3 → 2). The second write is
    // #1969's grant stamp — popup.test.js pins this leg's WRITE/READ KEY ORDER;
    // the VALUES are canonical here. No arity pin: getRuntimeValue takes exactly
    // (characterKey, propertyName) — a third argument is inert (Q1).
    expect(runtimeState.setRuntimeValue.mock.calls[0]).toEqual(
      ['TestWizard', 'channelDivinityCharges', 2, campaignName],
    );
    // No perSpellTracking reset (#1971) and no cast side effects on this lane.
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('resolveChannelDivinityMaxCharges: level-matched find() idiom + ?? chain — class_specific honored for TRUE absence (Q2 flipped; the terminal 2 retired by B5-13/fixpass#1259)', async () => {
    const action = makeAction('Radiant Authority', { spell: 'Shield of Faith', resourceCost: 'channel_divinity' });
    // stored null everywhere → the default IS the max, and the write is max - 1.
    runtimeState.getRuntimeValue.mockReturnValue(null);

    const cases = [
      { label: 'level-matched find() wins over array position (find(), not indexing)', ps: makePlayerStats({ level: 3, class: { class_levels: [{ level: 3, channel_divinity: 5 }, { level: 9, channel_divinity: 7 }, { level: 1, channel_divinity: 3 }] } }), expectWrite: 4 },
      { label: 'absent channel_divinity falls through to class_specific charges (?? retains the fallback for TRUE absence)', ps: makePlayerStats({ level: 2, class: { class_levels: [{ level: 1 }, { level: 2, class_specific: { channel_divinity_charges: 3 } }] } }), expectWrite: 2 },
    ];

    for (const c of cases) {
      runtimeState.setRuntimeValue.mockClear();
      await handle(action, c.ps, campaignName, null);
      expect(chargeWrites(), c.label).toEqual([
        ['TestWizard', 'channelDivinityCharges', c.expectWrite, campaignName],
      ]);
    }
  });

  // B5-13 falsifier (fixpass#1259): the retired terminal `?? 2` fabricated 2
  // charges on rows that author none (levels the book grants none — 5e Paladin
  // L1-2 — received a fake grant). Absent authorship must refuse loudly:
  // console.error + the W13=A exhaustion row + ZERO writes. Never a silent 2.
  it('refuses loudly with zero writes when the class row authors no channel-divinity charges — never a fabricated 2', async () => {
    const action = makeAction('Radiant Authority', { spell: 'Shield of Faith', resourceCost: 'channel_divinity' });
    runtimeState.getRuntimeValue.mockReturnValue(null);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Radiant Authority',
          description: 'No Channel Divinity charges remaining.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[spellCastHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:',
        'TestWizard',
        10,
      );
      // Zero-spend census: absent authorship → refusal halts before any write.
      expect(chargeWrites()).toEqual([]);
      // W13=A: the honest absence rides the standard exhaustion refusal row.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        reason: 'no_channel_divinity_charges',
      }));
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('resolveChannelDivinityMaxCharges: an AUTHORED channel_divinity: 0 is RESPECTED (?? not ||) — refuses with zero writes and never falls through to class_specific or the terminal 2 (disk-shaped 2024 Cleric L1 / 5e Cleric L1)', async () => {
    const action = makeAction('Radiant Authority', { spell: 'Shield of Faith', resourceCost: 'channel_divinity' });
    // Disk-shaped: the level entry authors channel_divinity: 0 AND carries a
    // nonzero class_specific. A `||` chain would fall through to 5 (or the
    // terminal 2); the `??` chain respects the authored 0 → max 0 → refusal.
    const ps = makePlayerStats({ level: 1, class: { class_levels: [{ level: 1, channel_divinity: 0, class_specific: { channel_divinity_charges: 5 } }] } });
    runtimeState.getRuntimeValue.mockReturnValue(null);

    const result = await handle(action, ps, campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Radiant Authority',
        description: 'No Channel Divinity charges remaining.',
        automation: action.automation,
      },
    });
    // Zero-spend census: authored 0 max → refusal halts before any write or roll.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    // W13=A (owner ruling 2026-11-30): exactly one table-visible refusal row.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'radiant_authority_refused',
      reason: 'no_channel_divinity_charges',
      characterName: 'TestWizard',
      abilityName: 'Radiant Authority',
      description: 'Radiant Authority refused: no Channel Divinity charges remaining. Nothing spent.',
    }));
  });

  it('War God\'s Blessing (prod live, 2024/classes.json): the charge decrement is the first write before the #1971 intercept — popup content stays theirs', async () => {
    // Verbatim prod automation row; stored charges null → the character authors
    // channel_divinity: 2 (2024 disk shape) → spend to 1.
    const action = {
      name: "War God's Blessing",
      automation: {
        type: 'free_spell',
        spell: ['Shield of Faith', 'Spiritual Weapon'],
        resourceCost: 'channel_divinity',
        noConcentration: true,
        duration: '1_minute',
        action: 'action',
        casting_time: '1 action',
        recharge: 'short_or_long_rest',
      },
    };

    const result = await handle(
      action,
      makePlayerStats({ spellAbilities: { spells: knownSpells }, class: { class_levels: [{ level: 10, channel_divinity: 2 }] } }),
      campaignName,
      null,
    );

    expect(runtimeState.setRuntimeValue.mock.calls[0]).toEqual(
      ['TestWizard', 'channelDivinityCharges', 1, campaignName],
    );
    // Identity of the returned popup: bare html = #1971's activation shape (NOT
    // the automation_info echo, NOT this lane's counters) — content unpinned.
    expect(result.payload.type).toBeUndefined();
    expect(result.payload.html).toBeDefined();
    // Neither the grant latch nor any counter is stamped — their interceptor
    // returns before the multi gate (#1968) and before the counter routes.
    const keys = runtimeState.setRuntimeValue.mock.calls.map(c => c[1]);
    expect(keys.filter(k => k.includes('freeCast'))).toEqual([]);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric charge bucket
  // coerces through Number(), and `NaN <= 0` is FALSE — pre-fix a corrupt
  // bucket sailed past the gate and the spend line wrote NaN−1 into
  // channelDivinityCharges. The guard refuses with the leg's own popup: loud
  // console.error, ZERO writes, NO W13=A refusal row (a corrupt store is NOT a
  // uses-exhausted row). Finiteness, not typeof.
  it.each(nonFiniteFaces)('refuses loudly with zero writes when stored channelDivinityCharges is %s — NaN would sail past `<= 0` into the spend', async (_label, charges) => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      storedTable({ 'channelDivinityCharges': charges });
      const action = makeAction('Radiant Authority', { spell: 'Fire Bolt', resourceCost: 'channel_divinity' });

      const result = await handle(action, ps(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Radiant Authority',
          description: 'No Channel Divinity charges remaining.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[spellCastHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
        'TestWizard',
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      // A corrupt store is NOT a uses-exhausted row: no W13=A refusal row.
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite coercion faces are untouched: a numeric-string charge bucket still spends exactly 1', async () => {
    // The guard checks FINITENESS, not typeof — '3' coerces finite and spends.
    storedTable({ 'channelDivinityCharges': '3' });
    const action = makeAction('Radiant Authority', { spell: 'Shield of Faith', resourceCost: 'channel_divinity' });

    await handle(action, ps(), campaignName, null);

    expect(chargeWrites()).toEqual([
      ['TestWizard', 'channelDivinityCharges', 2, campaignName],
    ]);
  });
});

describe('spellCastHandler.resourceCost - FREE_CAST_ROUTES match + order', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('counter routes never look spells up'));
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('route[0] beats route[1] when every counter field is present — count defaults from usesMax, not uses', async () => {
    // Both matches would pass route[1] (uses + recharge); FREE_CAST_ROUTES order
    // (find in handle()) picks route[0]. Discriminator is the VALUE:
    // usesMax 3 → 2 remaining; a route[1] mistake would default from uses 1 → 0.
    const action = makeAction('Fey Step', {
      spell: 'Misty Step',
      uses_expression: 'WIS modifier_min_1',
      usesMax: 3,
      uses: 1,
      recharge: 'short_rest',
    });

    const result = await handle(action, ps(), campaignName, null);

    expect(result.payload.html).toContain('(2 remaining)');
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Fey_Step_freeCastCount', 2, campaignName],
    ]);
  });

  it('uses_expression-shaped misses (prod D3 row + falsy usesMax): the counter key is NEVER touched — the grant lane receives the cast (#1969)', async () => {
    const misses = [
      // prod feats.json row verbatim — D3: uses_expression blocks route[1]
      // (its !uses_expression arm) even WITH uses+recharge present, and the
      // missing usesMax blocks route[0].
      { label: 'uses + uses_expression, no usesMax (prod Detect Thoughts feat row, D3)',
        action: makeAction('Detect Thoughts', { spell: 'Detect Thoughts', uses: 1, uses_expression: '1', recharge: 'long_rest', action: 'action' }) },
      // usesMax: 0 is falsy → route[0] match fails even with an expression.
      { label: 'usesMax 0 is falsy', action: makeAction('Gale Stride', { spell: 'Light', uses_expression: 'WIS modifier_min_1', usesMax: 0 }) },
    ];

    for (const c of misses) {
      runtimeState.setRuntimeValue.mockClear();
      const result = await handle(c.action, ps(), campaignName, null);
      expect(result.type, c.label).toBe('popup');
      expect(result.payload.html, c.label).not.toContain('remaining');
      expect(counterKeys(), c.label).toEqual([]);
    }
    // Other miss shapes are pinned stronger elsewhere and NOT duplicated here:
    // uses-without-recharge → popup.test.js (bare grant + stamp table);
    // recharge-without-uses / expression-without-usesMax → specialCases.test.js
    // (fetch fall-through proves both routes missed).
  });
});

describe('spellCastHandler.resourceCost - route[0] uses_expression counter (handleUsesExpressionFreeCast)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('route[0] never looks spells up'));
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('grant press: full own-composition html — (n remaining) + castLabels — exact single decrement write, zero side effects', async () => {
    // Builder-enrich shape (automationInfoBuilder/spell.js synthesizes usesMax +
    // uses from the WIS-expression row; CLA-229 pins live pools carry usesMax 3).
    // castLabels (noConcentration + duration) land flush after the counter text
    // in THIS route's template — placement canonical here.
    const action = makeAction('Fey Step', {
      spell: 'Misty Step',
      uses_expression: 'WIS modifier_min_1',
      usesMax: 3,
      uses: 3,
      recharge: 'long_rest',
      noConcentration: true,
      duration: '1_minute',
    });

    const result = await handle(action, ps(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        html: '<b>Fey Step</b><br/><br/><br/><b>Free cast of:</b> Misty Step (2 remaining). Does not require Concentration. Duration: 1 minute.<br/><br/><em>Open your spell sheet and cast Misty Step normally — no spell slot will be consumed.</em>',
      },
    });
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Fey_Step_freeCastCount', 2, campaignName],
    ]);
    // No campaign-log on the counter lane at source (the only log in this handler
    // family sits inside #1971's perSpellTracking block) — locked source reality.
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('D1 as-is: the route[0] block hardcodes Long Rest regardless of recharge — rechargeTextFor is never consulted', async () => {
    const action = makeAction('Fey Step', {
      spell: 'Misty Step', uses_expression: 'WIS modifier_min_1', usesMax: 3, recharge: 'short_rest',
    });
    storedTable({ '_Fey_Step_freeCastCount': 0 });

    let result = await handle(action, ps(), campaignName, null);
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Fey Step',
        description: 'No free casts remaining. Finish a Long Rest to regain them.',
        automation: action.automation,
      },
    });

    // short_or_long_rest: same Long-Rest prose on this route (the route ignores
    // recharge entirely) — the short arms belong to rechargeTextFor (route[1]).
    action.automation.recharge = 'short_or_long_rest';
    result = await handle(action, ps(), campaignName, null);
    expect(result.payload.description).toBe('No free casts remaining. Finish a Long Rest to regain them.');
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric free-cast counter
  // coerces through Number(), and `NaN <= 0` is FALSE — pre-fix a corrupt
  // counter sailed past the gate and the spend line wrote NaN−1 into it. The
  // guard refuses with the leg's own popup: loud console.error, ZERO writes.
  it.each(nonFiniteFaces)('refuses loudly with zero writes when the stored route[0] counter is %s — NaN would sail past `<= 0` into the spend', async (_label, count) => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      storedTable({ '_Fey_Step_freeCastCount': count });
      const action = makeAction('Fey Step', {
        spell: 'Misty Step',
        uses_expression: 'WIS modifier_min_1',
        usesMax: 3,
        uses: 3,
        recharge: 'long_rest',
      });

      const result = await handle(action, ps(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Fey Step',
          description: 'No free casts remaining. Finish a Long Rest to regain them.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[spellCastHandler] Refusing free cast — stored free-cast counter is not a finite number:',
        'TestWizard', '_Fey_Step_freeCastCount',
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite coercion faces are untouched: a numeric-string counter still spends exactly 1', async () => {
    storedTable({ '_Fey_Step_freeCastCount': '2' });
    const action = makeAction('Fey Step', {
      spell: 'Misty Step',
      uses_expression: 'WIS modifier_min_1',
      usesMax: 3,
      uses: 3,
      recharge: 'long_rest',
    });

    const result = await handle(action, ps(), campaignName, null);

    expect(result.payload.html).toContain('(1 remaining)');
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Fey_Step_freeCastCount', 1, campaignName],
    ]);
  });

  // fixpass#600 (Q3 regression, route[0] face): an ARRAY auto.spell on the
  // uses_expression route — prod shape: Star Map (2024/classes.json) ships
  // ['Guidance','Guiding Bolt'] + uses_expression; the builder enriches it
  // with usesMax (automationInfoBuilder/spell.js), routing it HERE. The label
  // must be the spaced ' or ' join. Mutant-discriminating: revert the
  // resolution point to raw interpolation → 'Guidance,Guiding Bolt' turns this
  // pin AND the flipped Shadow Magic pin RED.
  it('Q3 regression: route[0] array spell renders the spaced " or " label — no comma-glue (Star Map, builder-enriched)', async () => {
    const action = makeAction('Star Map', {
      spell: ['Guidance', 'Guiding Bolt'],
      uses_expression: 'WIS modifier_min_1',
      usesMax: 3,
      uses: 3,
      recharge: 'long_rest',
    });

    const result = await handle(action, ps(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        html: '<b>Star Map</b><br/><br/><br/><b>Free cast of:</b> Guidance or Guiding Bolt (2 remaining).<br/><br/><em>Open your spell sheet and cast Guidance or Guiding Bolt normally — no spell slot will be consumed.</em>',
      },
    });
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Star_Map_freeCastCount', 2, campaignName],
    ]);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

describe('spellCastHandler.resourceCost - route[1] uses+recharge counter + rechargeTextFor canon (handleUsesRechargeFreeCast)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('route[1] never looks spells up'));
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('prod live row (HexWarlock): route[1] composes its own full html + exact bracket-sanitized counter-key persistence', async () => {
    const action = makeAction('Level 1 Spell [Instance 1]', { spell: 'Burning Hands', uses: 1, recharge: 'long_rest' });

    const result = await handle(action, ps(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        html: '<b>Level 1 Spell [Instance 1]</b><br/><br/><br/><b>Free cast of:</b> Burning Hands (0 remaining).<br/><br/><em>Open your spell sheet and cast Burning Hands normally — no spell slot will be consumed.</em>',
      },
    });
    // Key derivation: action-name whitespace → underscore, brackets verbatim.
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Level_1_Spell_[Instance_1]_freeCastCount', 0, campaignName],
    ]);
  });

  it('prod live Shadow Magic: route[1] intercepts the multi array BEFORE the #1968 gate — Q3 spaced " or " label, counter stamp ONLY', async () => {
    // Verbatim campaign row (public/campaigns/test-campaign/HexWarlock.json).
    const action = makeAction('Shadow Magic', {
      spell: ['False Life', 'Invisibility'],
      uses: 1,
      recharge: 'long_rest',
      perSpellTracking: true,
    });

    const result = await handle(action, ps(), campaignName, null);

    // fixpass#600 (Q3 flipped): the resolution point normalizes the ARRAY to
    // the spaced ' or ' label (the multi lane's spellLabel join) before the
    // template literals interpolate it — never the raw toString comma-glue.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        html: '<b>Shadow Magic</b><br/><br/><br/><b>Free cast of:</b> False Life or Invisibility (0 remaining).<br/><br/><em>Open your spell sheet and cast False Life or Invisibility normally — no spell slot will be consumed.</em>',
      },
    });
    // The multi chooser and its stamps NEVER run (the counter route returns
    // before the multi gate, which is unreachable here): only the counter is spent.
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Shadow_Magic_freeCastCount', 0, campaignName],
    ]);
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('rechargeTextFor prose canon: strict block-text table — short arms swap prose, long_rest and unknown take the caller fallback', async () => {
    const arms = [
      { recharge: 'short_rest', text: 'No free casts remaining. Finish a Short Rest to regain them.' },
      { recharge: 'short_or_long_rest', text: 'No free casts remaining. Finish a Short or Long Rest to regain them.' },
      // long_rest matches no short arm — it lands on the caller's fallback too.
      { recharge: 'long_rest', text: 'No free casts remaining. Finish a Long Rest to regain them.' },
      // truthy unknown recharge still matches route[1] — fallback prose.
      { recharge: 'once_per_moon', text: 'No free casts remaining. Finish a Long Rest to regain them.' },
    ];

    for (const arm of arms) {
      runtimeState.setRuntimeValue.mockClear();
      storedTable({ '_Sacred_Charge_freeCastCount': 0 });
      const action = makeAction('Sacred Charge', { spell: 'Sanctuary', uses: 1, recharge: arm.recharge });

      const result = await handle(action, ps(), campaignName, null);

      expect(result, arm.recharge).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sacred Charge',
          description: arm.text,
          automation: action.automation,
        },
      });
      expect(runtimeState.setRuntimeValue, arm.recharge).not.toHaveBeenCalled();
    }
  });

  it('deplete → block → REST-rearm cycle across four presses: exact accumulated write table, rest-event seam not a clock', async () => {
    const action = makeAction('Sacred Charge', { spell: 'Sanctuary', uses: 2, recharge: 'short_rest' });

    // Press 1: nothing stored → default uses 2 → spend to 1 (persisted).
    let result = await handle(action, ps(), campaignName, null);
    expect(result.payload.html).toContain('(1 remaining)');

    // Press 2: the persisted 1 is the new default → spend to 0 (persisted).
    storedTable({ '_Sacred_Charge_freeCastCount': 1 });
    result = await handle(action, ps(), campaignName, null);
    expect(result.payload.html).toContain('(0 remaining)');

    // Press 3: exhausted — blocked with the short_rest prose, NOTHING written.
    storedTable({ '_Sacred_Charge_freeCastCount': 0 });
    result = await handle(action, ps(), campaignName, null);
    expect(result.payload.description).toBe('No free casts remaining. Finish a Short Rest to regain them.');

    // Press 4: SHORT REST seam nulls the counter (restRules re-arm resets keys to
    // null; handler re-defaults via ?? uses) → back to 1. No timer involved.
    storedTable({});
    result = await handle(action, ps(), campaignName, null);
    expect(result.payload.html).toContain('(1 remaining)');

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Sacred_Charge_freeCastCount', 1, campaignName],
      ['TestWizard', '_Sacred_Charge_freeCastCount', 0, campaignName],
      ['TestWizard', '_Sacred_Charge_freeCastCount', 1, campaignName],
    ]);
  });

  // NaN-GATE family PART 2(1) (fixpass⚠#360): same corrupt-counter leak as
  // route[0] — `NaN <= 0` is FALSE, the spend line would write NaN−1. The
  // short_rest prose discriminates this route's rechargeTextFor composition.
  it.each(nonFiniteFaces)('refuses loudly with zero writes when the stored route[1] counter is %s — NaN would sail past `<= 0` into the spend', async (_label, count) => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      storedTable({ '_Sacred_Charge_freeCastCount': count });
      const action = makeAction('Sacred Charge', { spell: 'Sanctuary', uses: 1, recharge: 'short_rest' });

      const result = await handle(action, ps(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sacred Charge',
          description: 'No free casts remaining. Finish a Short Rest to regain them.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[spellCastHandler] Refusing free cast — stored free-cast counter is not a finite number:',
        'TestWizard', '_Sacred_Charge_freeCastCount',
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});