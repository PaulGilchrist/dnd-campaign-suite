// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// spellCastHandler .multiSpell lane (#1968) — owns handleMultiSpellFreeCast
// (L336-387) of spellCastHandler.js: the perSpellTracking used/freeKey stamping +
// availableSpells list + "All spells… used" popup, and the non-tracking grant
// popup with '_<Action>_freeCast' spell-array stamp (the "Channel Divinity
// expended." claim it used to hardcode is DATA-GATED — #604, see D1).
// SEPTET SEAM MAP lives in spellCastHandler.damage.test.js header (SEPTET HEAD
// — the law); this header carries this lane's closure + drift notes.
//
// What "multiSpell" IS at source (verified — no mystique): the ONLY multi-spell
// machinery in this handler is the `spellNames.length > 1` gate at L527 feeding
// handleMultiSpellFreeCast. There is NO twin spell, NO quickened/2-cast, and NO
// multi_target(_spread) branch here — grep over the source finds none
// (the vestigial multi_target_spread flow — its multiTargetHandler and
// HANDLER_MAP key were deleted 2026-11-29 — never lived in this handler
// either). "Multi" = automation.spell ARRAY of free casts granted together by
// one feature activation.
//
// Production liveness (verified): sole registration is `free_spell: handleSpellCast`
// in HANDLER_MAP (src/services/automation/index.js:316); automationInfoBuilder/
// spell.js:26 passes perSpellTracking through verbatim (`!!`), synthesizes
// nothing. Prod multi free_spell automations (full scan of public/data/**.json):
//   • LIVE on this lane — Star Map (public/data/2024/classes.json):
//     spell ['Guidance','Guiding Bolt'], uses_expression 'WIS modifier_min_1'
//     but NO usesMax → FREE_CAST_ROUTES[0].match (L481) requires BOTH → route
//     missed → falls through to the non-tracking branch here. Pinned below.
//   • INTERCEPTED before this lane — War God's Blessing (same file):
//     noConcentration + multi + channel_divinity is caught by
//     activateWarGodsBlessing (L142-158, specialCases #1971) inside
//     handleChannelDivinity, so its popup is NOT this function's html.
//   • NO prod JSON caller for the perSpellTracking multi branch today: every
//     perSpellTracking feat in 2024/feats.json is a SINGLE-spell array
//     (length 1 → never multi), and campaign HexWarlock's Shadow Magic carries
//     uses+recharge → intercepted by FREE_CAST_ROUTES[1] (#1970). The branch
//     is live, reachable code (any perSpellTracking + ≥2 spells + no uses/
//     usesMax/noConcentration-CD) — pinned below as a live-code contract on
//     explicit synthetic fixtures, honestly labeled.
//
// Drift findings (D1 + D2 FIXED — see notes):
//   D1 (FIXED — fixpass#604, 2026-12-18): the non-tracking html hardcoded
//     "Channel Divinity expended." regardless of resourceCost — Star Map's
//     guidance grant claimed Channel Divinity it never spent. The claim is now
//     DATA-GATED (channelDivinityClaimFor): only a row whose auto.resourceCost
//     pays channel_divinity claims; the no-cost twin renders the neutral grant
//     copy. The flipped Star Map pin below IS the regression: restoring the
//     unconditional claim goes RED.
//   D2 (FIXED — fixpass #5, 2026-12-18): the "All spells… used" recharge text
//     WAS an inline ternary duplicating rechargeTextFor (#1970 canonical) minus
//     its 'short_rest' arm. The ternary is gone — the exhausted popup composes
//     through rechargeTextFor, so short_rest surfaces its own arm. The flipped
//     short_rest row below IS the regression: reverting to the inline ternary
//     goes RED.
//
// ── Lane closure / handoff ──
// • Delegation guard (own-composition): this function RETURNS popup payloads
//     only — it never rolls, never looks a spell up, never logs, never touches
//     concentration/buffs/storage. fetch/addEntry/addConcentration/storage.set
//     absence guards below are MINE (the multi gate at L527 short-circuits the
//     lookup/damage region L531-533); the rollExpression non-fire on the multi
//     route is .damage's final-test pin (verified: damage.test.js "every
//     earlier branch short-circuits…" multi case) — re-run there, absent here
//     by design.
// • #1969 owns grantFreeCastPopup html/labels (single-spell lane) and hands
//     the Q3 latch identity HERE ("identity of the stamp lives on the #1968
//     non-tracking multi lane" — the [] truthy latch is pinned below); my
//     "Available free casts:" html + the DATA-GATED "Channel Divinity
//     expended." claim fragment (#604 — channelDivinityClaimFor, CD-paying
//     rows only) are this function's own composition — result identity
//     discriminates: bare
//     payload.html = my chooser/non-tracking popups, payload.type
//     'automation_info' + automation echo = my exhausted/blocked popup.
// • #1970 owns charge math (channelDivinityCharges decrements, freeCastCount
//     counters, rechargeTextFor prose canon).
// • #1971 owns activateWarGodsBlessing and the perSpellTracking reset inside
//     handleChannelDivinity (the '_used' stamps nulled there are consumed by
//     my used-key reads — pinned as INPUT table here, not as writes).
// • Trim (2026-12-11, 9 → 6 tests): the used-drop and !stored re-stamp guards
//     consolidated into one two-leg state test; the exhausted payload and both
//     recharge ternary legs consolidated into one; the 3-spell "or"-join leg
//     dropped (count-agnostic Array.join — the 2-spell join is pinned by the
//     Star Map full-html); the Righteous Fervor CD-multi test REMOVED as
//     redundant (non-tracking branch + array stamp = the Star Map pin; CD-
//     continue→downstream-lane flow = popup.test.js "channel-divinity continue
//     leg"; WGB/reset intercepts = specialCases.test.js — it asserted strictly
//     less than the Star Map full pin).
// Trim (2026-12-25): dropped the redundant ['Guidance'] leg of the Q3 latch
//     test (any truthy array takes the same !storedSpells-false branch — only
//     [] discriminates) and the Star Map not.toContain pair (subsumed by the
//     full-html toEqual pin). Test count unchanged at 7; coverage unchanged.
// No game timers — turn-based handler; tests await directly, no setTimeout,
// no vi.waitFor needed.
// ──────────────────────────────────────────────────────────────────────────────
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
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import storage from '../../../ui/storage.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    level: 10,
    // Disk-shaped CD authorship (fixpass#1259): the retired terminal-2 no
    // longer fabricates a max — the fixture authors what disk data authors.
    class: { class_levels: [{ level: 10, channel_divinity: 2 }] },
    ...overrides,
  };
}

// Dispatch reality (index.js:316): automation.type is 'free_spell', not 'spell'.
function makeAction(automation = {}) {
  return {
    name: 'Mystic Selection',
    automation: {
      type: 'free_spell',
      ...automation,
    },
  };
}

// Star Map verbatim from public/data/2024/classes.json — the live prod fixture
// for the non-tracking multi route (uses_expression WITHOUT usesMax).
function starMapAction() {
  return {
    name: 'Star Map',
    automation: {
      type: 'free_spell',
      spell: ['Guidance', 'Guiding Bolt'],
      uses_expression: 'WIS modifier_min_1',
      casting_time: '1 action',
    },
  };
}

// Order-independent per-spell state: exact-key table instead of Once-chains.
function storedTable(map = {}) {
  runtimeState.getRuntimeValue.mockImplementation((who, key) =>
    (key in map ? map[key] : null));
}

describe('spellCastHandler.multiSpell - perSpellTracking branch (handleMultiSpellFreeCast canonical)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('multi gate never looks spells up'));
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('first use stamps every spell exact freeKey once and lists all spells available (full own-html pin)', async () => {
    const action = {
      ...makeAction({ spell: ['Fire Bolt', 'Light'], perSpellTracking: true }),
      description: 'Pick your spells.',
    };

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        html: '<b>Mystic Selection</b><br/>Pick your spells.<br/><br/><b>Available free casts:</b> Fire Bolt, Light<br/><br/><em>Open your spell sheet and cast one — no spell slot will be consumed.</em>',
      },
    });
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Mystic_Selection_Fire_Bolt_freeCast', true, campaignName],
      ['TestWizard', '_Mystic_Selection_Light_freeCast', true, campaignName],
    ]);
    // Own-composition delegation guard: this is a chooser popup — it never
    // rolls, fetches, logs, concentrates, or persists storage.
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('state guards: a used spell drops from the list; an already-stamped freeKey is never re-stamped but stays available (!used + !stored)', async () => {
    // '_used' keys are nulled by handleChannelDivinity (#1971) and set by the
    // spellPreparation consumption path; here they arrive as input state.
    const action = makeAction({ spell: ['Fire Bolt', 'Light'], perSpellTracking: true });

    // Leg 1: Fire Bolt used → excluded from the list; only Light stamps.
    storedTable({ '_Mystic_Selection_Fire_Bolt_used': true });
    let result = await handle(action, makePlayerStats(), campaignName, null);
    expect(result.payload.html).toContain('<b>Available free casts:</b> Light<');
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Mystic_Selection_Light_freeCast', true, campaignName],
    ]);

    // Leg 2: Fire Bolt already carries a freeCast stamp → stays available,
    // never re-stamped; only the fresh Light stamps.
    runtimeState.setRuntimeValue.mockClear();
    storedTable({ '_Mystic_Selection_Fire_Bolt_freeCast': true });
    result = await handle(action, makePlayerStats(), campaignName, null);
    expect(result.payload.html).toContain('<b>Available free casts:</b> Fire Bolt, Light<');
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Mystic_Selection_Light_freeCast', true, campaignName],
    ]);
  });

  it('all spells used — strict automation_info payload; rechargeTextFor prose: short_or_long_rest and short_rest arms swap in, absent/long_rest take the fallback (D2 FIXED)', async () => {
    storedTable({
      '_Mystic_Selection_Fire_Bolt_used': true,
      '_Mystic_Selection_Light_used': true,
    });
    const auto = { type: 'free_spell', spell: ['Fire Bolt', 'Light'], perSpellTracking: true };

    const result = await handle(makeAction(auto), makePlayerStats(), campaignName, null);
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Mystic Selection',
        description: 'All spells from this feature have been used. Finish a Long Rest to regain them.',
        automation: auto,
      },
    });
    expect(result.payload.html).toBeUndefined();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

    const shortOrLong = await handle(makeAction({ ...auto, recharge: 'short_or_long_rest' }), makePlayerStats(), campaignName, null);
    expect(shortOrLong.payload.description).toBe('All spells from this feature have been used. Finish a Short or Long Rest to regain them.');

    // D2 FIXED (fixpass #5): the inline ternary was replaced by
    // rechargeTextFor — short_rest now surfaces its own arm. This row is the
    // mutant-discriminating regression: reverting to the inline ternary goes RED.
    const shortRest = await handle(makeAction({ ...auto, recharge: 'short_rest' }), makePlayerStats(), campaignName, null);
    expect(shortRest.payload.description).toBe('All spells from this feature have been used. Finish a Short Rest to regain them.');
  });
});

describe('spellCastHandler.multiSpell - non-tracking branch (Star Map prod fixture)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('multi gate never looks spells up'));
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('Star Map: uses_expression WITHOUT usesMax misses FREE_CAST_ROUTES, stamps _Star_Map_freeCast with the spell array — NEUTRAL copy, NO CD claim (full own-html pin, D1 FIXED #604)', async () => {
    const result = await handle(starMapAction(), makePlayerStats(), campaignName, null);

    // My lane, not #1970's counter lane: no 'remaining' counter text and no
    // CD claim — both subsumed by the full-html pin below. D1 FIXED
    // (fixpass#604): Star Map pays NO resourceCost — the claim is data-gated,
    // so the popup renders the neutral grant copy. This pin IS the regression:
    // restoring the unconditional "Channel Divinity expended." goes RED.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        html: '<b>Star Map</b><br/><br/><br/>You can now cast <b>Guidance or Guiding Bolt</b> without expending a spell slot.<br/><br/><em>Open your spell sheet and cast Guidance or Guiding Bolt normally — no spell slot will be consumed.</em>',
      },
    });
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestWizard', '_Star_Map_freeCast', ['Guidance', 'Guiding Bolt'], campaignName],
    ]);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('stored freeCast [] is truthy — never re-stamped; popup still renders (Q3 latch, canonical home per #1969 handoff)', async () => {
    // [] is the ONLY discriminating leg: any truthy stored array takes the same
    // !storedSpells-false branch, so one non-empty variant adds no coverage.
    storedTable({ '_Star_Map_freeCast': [] });
    const result = await handle(starMapAction(), makePlayerStats(), campaignName, null);
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(result.payload.html).toContain('You can now cast <b>Guidance or Guiding Bolt</b>');
  });

  it('noConcentration + duration labels append to the multi-spell popup (castLabels, own html)', async () => {
    const action = {
      name: 'Faith Channel',
      automation: {
        type: 'free_spell',
        spell: ['Shield of Faith', 'Bless'],
        noConcentration: true,
        duration: '1_minute',
      },
    };

    const result = await handle(action, makePlayerStats(), campaignName, null);

    // No resourceCost on the fixture → neutral copy (the claim is data-gated, #604).
    expect(result.payload.html).toBe(
      '<b>Faith Channel</b><br/><br/><br/>You can now cast <b>Shield of Faith or Bless</b> without expending a spell slot. Does not require Concentration. Duration: 1 minute.<br/><br/><em>Open your spell sheet and cast Shield of Faith or Bless normally — no spell slot will be consumed.</em>',
    );
  });

  // fixpass#604 regression (mutant-discriminating twin of the Star Map leg):
  // a row that ACTUALLY pays Channel Divinity keeps the claim. SYNTHETIC —
  // prod's only CD multi row is War God's Blessing (noConcentration → the
  // activateWarGodsBlessing intercept); this row drops noConcentration so the
  // WGB gate misses, the charge spend (#1970 math) lands, and the continue
  // popup renders the claim because the state records the spend.
  it('CD-paying multi row: the "Channel Divinity expended." claim renders (full own-html pin, #604)', async () => {
    const action = {
      name: 'Divine Shelter',
      automation: {
        type: 'free_spell',
        spell: ['Shield of Faith', 'Bless'],
        resourceCost: 'channel_divinity',
      },
    };

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        html: '<b>Divine Shelter</b><br/><br/><br/><b>Channel Divinity expended.</b><br/>You can now cast <b>Shield of Faith or Bless</b> without expending a spell slot.<br/><br/><em>Open your spell sheet and cast Shield of Faith or Bless normally — no spell slot will be consumed.</em>',
      },
    });
    // My lane's stamp only — the charge-decrement VALUE is #1970 canonical.
    expect(runtimeState.setRuntimeValue.mock.calls.filter(c => c[1].includes('freeCast'))).toEqual([
      ['TestWizard', '_Divine_Shelter_freeCast', ['Shield of Faith', 'Bless'], campaignName],
    ]);
  });
});