// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 13:38:54
// spellCastHandler .specialCases lane (#1971) — owns the named-feature special-case
// intercepts + shared plumbing fall-throughs of spellCastHandler.js:
// activateWarGodsBlessing (L142-157), the perSpellTracking reset block inside
// handleChannelDivinity (L224-238), the FETCH branches of lookupSpellData
// (URL ternary L404 + reject/miss legs L407-409), and the addEntry .catch paths
// at L120 (majesty) / L150 (WGB) / L237 (reset). SEPTET SEAM MAP lives in
// spellCastHandler.damage.test.js header (SEPTET HEAD — the law); this header
// carries this lane's closure + drift notes.
//
// Production liveness (verified): sole prod caller is the automation dispatch
// table `free_spell: handleSpellCast` (src/services/automation/index.js:328);
// executeHandler passes action.automation verbatim (its array-entry selection
// picks an ENTRY of a feature's automation array, never an entry of auto.spell —
// the multi-spell arrays below reach handle intact). Prod rows per seam:
//   • WGB intercept — LIVE, unique fingerprint carrier: War God's Blessing
//     (2024/classes.json L3096): free_spell + ['Shield of Faith','Spiritual
//     Weapon'] + channel_divinity + noConcentration. Mirrored verbatim below.
//   • perSpellTracking reset (L224) — NO prod JSON caller today: the block
//     lives INSIDE handleChannelDivinity (needs resourceCost channel_divinity),
//     and no CD row carries perSpellTracking. Live, reachable code — pinned
//     below as a live-code contract on honestly-synthetic CD fixtures.
//   • Fetch URL legs — LIVE on the '2024' arm: Fey Magic verbatim
//     (2024/feats.json L1265: ['Misty Step'], no CD, no counters, length-1 →
//     lookup, Misty Step absent from the sheet); the rules '5e' arm's Favored
//     Enemy fixture WAS verbatim disk automation (classes.json: "Hunter's
//     Mark", uses_expression but NO usesMax → both FREE_CAST_ROUTES miss,
//     #1970 D3) — the 5e disk block was DELETED (2014 PHB Favored Enemy
//     grants no free casts; the 2024-retrofit row removed), so the fixture is
//     now a synthetic pin of the D3 fall-through contract.
//   • majesty reject leg — assigned HERE by the #1967 handoff ("specialCases
//     #1971 owns the addEntry .catch path … happy-path log pin only there");
//     fixture mirrors the prod Mantle of Majesty row (2024/classes.json L1970).
//
// Drift findings (locked AS-IS, flagged for consolidation):
//   D1: the "named-feature" intercept is STRUCTURAL, not name-gated (L143 tests
//       only noConcentration + Array + length>1 inside the CD branch): ANY row
//       with that fingerprint stamps '_War_Gods_Blessing_active' — pinned with a
//       foreign name. Prod-unique scan keeps it honest: only War God's Blessing
//       carries the fingerprint today.
//   D2 (partially FIXED — fixpass#604): the WGB popup's 'Channel Divinity
//       expended.' is no longer hardcoded — channelDivinityClaimFor gates it on
//       auto.resourceCost (only CD rows reach this face — the caller gates on
//       resourceCost and the spend has landed — so the claim renders here,
//       honestly). 'For 1 minute' IS still hardcoded — auto.duration is never
//       consulted (prod's duration:'1_minute' coincides). The stamp is a
//       CONSTANT key regardless of action name. Locked.
//   D3: the reset block overwrites unconditionally with NULL (not false / not
//       delete) — even over stored `true`. null/false/undefined are
//       truthy-equivalent for #1968's `!used` reads, but the written value is
//       null. Locked.
//   D4 (keys): action-name sanitizing replaces only \s — the colon survives
//       ('Channel Divinity: Charm' → '_Channel_Divinity:_Charm_…'). Locked.
//   Q1: lookupSpellData's find-miss returns UNDEFINED (L407), not the explicit
//       null (L409 sits after the catch) — both flow onward to the #1969 popup;
//       the JSON-success miss is SILENT (console.warn fires only on reject).
//       Locked.
//   Q2: the URL ternary default arm sends EVERY non-'2024' value to
//       '/data/spells.json' — '2024' is the only URL-switching value. Both arms
//       pinned below ('5e' stands for the whole default arm; an absent rules
//       field is not a prod PlayerStats shape and adds no branch).
//
// ── Lane closure / handoff ──
// • #1970 owns ALL charge VALUES/counters AND the block-at-zero seam: their
//   'blocks at 0 and negative charges' test pins the strict automation_info
//   payload + refusal row + zero writes, and the block sits BEFORE every
//   row-shape-dependent branch, so WGB-shaped rows add nothing here. My legs
//   filter setRuntimeValue to my own keys (or null-valued writes) and never
//   assert channelDivinityCharges values or first-write order.
// • #1968 owns the chooser/'Available free casts:' and non-tracking multi html;
//   #1969 owns grantFreeCastPopup/'Free cast of:' html + first-cast stamp and
//   the description-fallback composition of the grant popup — on my continue/
//   gate legs those strings appear ONLY as result-identity discriminators.
// • #1967 owns the majesty happy path (buff stamps, concentration call); only
//   the addEntry-reject console.error leg is mine per their header — the three
//   '[spellCast] Error:' catches are pinned here as ONE parameterized test (the
//   wildCompanion '[spellCastHandler:log-error]' tag is #1972's).
// • Known-spell SHORT-CIRCUIT (fetch NOT called) is .damage canonical — my
//   fixtures supply known spells silently instead of pinning fetch-absence.
// • Trim notes (vs 2026-10-17): block-at-zero test removed (redundant with
//   #1970's); rules-absent URL arm removed ('5e' pins the same ternary branch);
//   fetch-reject + fetch-miss-silent consolidated into one parameterized leg
//   test; the three addEntry-catch tests consolidated into one; the
//   description-fallback pin folded into the D1 foreign-name test. Stale line
//   refs re-verified against source.
// • Trim notes (2026-12-25, 11 → 9 tests): the two perSpellTracking reset legs
//   (array/string spell) consolidated into ONE parameterized test (same reset
//   block, arm-varying fixture + continue-lane discriminator — the string arm
//   now ALSO proves the null overwrite over stored true); the two lookup-URL
//   legs ('2024'/'5e') consolidated into ONE parameterized test (same fetch
//   path, arm-varying rules + URL, prod fixtures kept verbatim). Source/prod
//   line refs re-verified against today's tree.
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
import * as expirations from '../../../rules/effects/expirations.js';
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

// Known no-damage spells so any continue-leg lands on the #1969 grant popup
// (known-spell short-circuit — .damage canonical, exercised silently here).
const knownSpells = [
  { name: 'Shield of Faith', school: 'Abjuration' },
  { name: 'Spiritual Weapon', school: 'Evocation' },
  { name: 'Charm Person', school: 'Enchantment' },
  { name: 'Channelless Devotion', school: 'Abjuration' },
];

const ps = () => makePlayerStats({ spellAbilities: { spells: knownSpells } });

function storedTable(map = {}) {
  runtimeState.getRuntimeValue.mockImplementation((who, key) =>
    (key in map ? map[key] : null));
}

// Read-through table: the reset block's null writes DELETE the keys, so #1968's
// chooser re-read on the continue leg sees the reset (static tables would keep
// the stale `true` and fake the exhausted popup).
function liveTable(initial = {}) {
  const store = { ...initial };
  runtimeState.getRuntimeValue.mockImplementation((who, key) => (key in store ? store[key] : null));
  runtimeState.setRuntimeValue.mockImplementation(async (who, key, value) => {
    if (value === null) delete store[key]; else store[key] = value;
  });
}

// Fail-fast regression guard: on the intercept/reset legs nothing may fetch —
// an accidental route change hits this rejection instead of the network.
function noFetch() {
  globalThis.fetch = vi.fn().mockRejectedValue(new Error('intercept/reset legs never look spells up'));
}

// My lane's writes only: the charge decrement is #1970 canonical, the grant/
// chooser freeCast-true stamps are #1968/#1969 — my reset block writes NULL.
const nullWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(c => c[2] === null);

// Prod verbatim: public/data/2024/classes.json L3096 (the unique fingerprint
// carrier of the activateWarGodsBlessing intercept, D1).
function warGodsBlessing(overrides = {}) {
  return {
    name: "War God's Blessing",
    description: "You can expend a use of your Channel Divinity to cast Shield of Faith or Spiritual Weapon rather than expending a spell slot. When you cast either spell in this way, the spell doesn't require Concentration. Instead the spell lasts for 1 minute.",
    automation: {
      type: 'free_spell',
      spell: ['Shield of Faith', 'Spiritual Weapon'],
      resourceCost: 'channel_divinity',
      noConcentration: true,
      duration: '1_minute',
      action: 'action',
      casting_time: '1 action',
      recharge: 'short_or_long_rest',
      ...overrides,
    },
  };
}

describe('spellCastHandler.specialCases - activateWarGodsBlessing intercept (L142-157, #1971 canonical)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    noFetch();
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('prod War God\'s Blessing: activation stamp + full own-popup html + full own-log string — bare html, zero side effects', async () => {
    const action = warGodsBlessing();

    const result = await handle(action, ps(), campaignName, null);

    // Own composition (map: intercept content is mine) — exact full html, and
    // the payload is BARE html: never an automation_info echo, never #1968's
    // chooser, never #1969's grant (D2: 'For 1 minute' is hardcoded prose of
    // THIS function; 'Channel Divinity expended.' is data-gated via
    // channelDivinityClaimFor — #604 — rendering here because this row pays CD).
    expect(result).toEqual({
      type: 'popup',
      payload: {
        html: `<b>War God's Blessing</b><br/>${action.description}<br/><br/><b>Channel Divinity expended.</b><br/>For 1 minute, you can cast <b>Shield of Faith and Spiritual Weapon</b> without expending a spell slot. The spells do not require Concentration.<br/><br/><em>Open your spell sheet and cast them normally — no spell slot will be consumed.</em>`,
      },
    });

    // Full-contract activation stamp, exactly once. Charge VALUES and their
    // write-order stay #1970 — the key-set guard only proves nothing foreign
    // is written on this route.
    const keys = runtimeState.setRuntimeValue.mock.calls.map(c => c[1]);
    expect(keys.filter(k => k === '_War_Gods_Blessing_active')).toHaveLength(1);
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestWizard', '_War_Gods_Blessing_active', true, campaignName,
    );
    expect(keys.every(k => k === 'channelDivinityCharges' || k === '_War_Gods_Blessing_active')).toBe(true);
    // No buff/concentration/expiration/storage machinery on this intercept.
    expect(nullWrites()).toEqual([]);
    expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();

    // Own log, exact full string (L149 interpolation).
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestWizard',
      abilityName: "War God's Blessing",
      description: 'TestWizard activated War God\'s Blessing for 1 minute. Shield of Faith and Spiritual Weapon can be cast without expending a spell slot or requiring Concentration.',
    });
  });

  it('D1: the gate is the structural fingerprint, not the name — any CD+noConc+multi row stamps the CONSTANT _War_Gods_Blessing_active key (and a missing description renders an empty segment, L154 fallback)', async () => {
    // No description on purpose: the `action.description || ''` fallback must
    // render an empty segment, never 'undefined' (folded in from the old
    // standalone fallback test).
    const action = {
      name: 'Synthetic Benediction',
      automation: {
        type: 'free_spell',
        spell: ['Shield of Faith', 'Spiritual Weapon'],
        resourceCost: 'channel_divinity',
        noConcentration: true,
      },
    };

    const result = await handle(action, ps(), campaignName, null);

    // Foreign name interpolated; empty description segment (name → blank → blank).
    expect(result.payload.html).toContain('<b>Synthetic Benediction</b><br/><br/><br/><b>Channel Divinity expended.</b>');
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestWizard', '_War_Gods_Blessing_active', true, campaignName,
    );
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      abilityName: 'Synthetic Benediction',
    }));
  });

  it('gate-arm table (L143): each failed arm skips the intercept — no stamp, no own log, flow continues (discriminators only)', async () => {
    const arms = [
      {
        // Arm: noConcentration missing → falls to #1968's non-tracking grant.
        label: 'no noConcentration',
        action: {
          name: 'Channel Divinity: Charisma',
          automation: {
            type: 'free_spell',
            spell: ['Shield of Faith', 'Spiritual Weapon'],
            resourceCost: 'channel_divinity',
          },
        },
        discriminator: 'You can now cast', // #1968 non-tracking phrase
      },
      {
        // Arm: spell not an array → single-spell continue → #1969 grant.
        label: 'spell is a string',
        action: {
          name: 'Battle Focus',
          automation: {
            type: 'free_spell',
            spell: 'Shield of Faith',
            resourceCost: 'channel_divinity',
            noConcentration: true,
          },
        },
        discriminator: 'Free cast of:', // #1969 canonical phrase
      },
      {
        // Arm: length>1 fails on a single-entry array.
        label: 'single-entry array',
        action: {
          name: 'Battle Focus',
          automation: {
            type: 'free_spell',
            spell: ['Shield of Faith'],
            resourceCost: 'channel_divinity',
            noConcentration: true,
          },
        },
        discriminator: 'Free cast of:',
      },
    ];

    for (const arm of arms) {
      runtimeState.setRuntimeValue.mockClear();
      logService.addEntry.mockClear();
      const result = await handle(arm.action, ps(), campaignName, null);

      expect(result.type, arm.label).toBe('popup');
      expect(result.payload.html, arm.label).toContain(arm.discriminator);
      expect(result.payload.html, arm.label).not.toContain('do not require Concentration');
      expect(runtimeState.setRuntimeValue, arm.label).not.toHaveBeenCalledWith(
        'TestWizard', '_War_Gods_Blessing_active', true, campaignName,
      );
      // The intercept's own log never fires when its gate misses.
      expect(logService.addEntry, arm.label).not.toHaveBeenCalled();
    }
  });

  it('seam order (L220 before L224): WGB fingerprint + perSpellTracking → intercept returns BEFORE the reset — zero null writes, WGB prose logged', async () => {
    const action = warGodsBlessing({ perSpellTracking: true });

    const result = await handle(action, ps(), campaignName, null);

    expect(result.payload.html).toContain('do not require Concentration');
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestWizard', '_War_Gods_Blessing_active', true, campaignName,
    );
    // Reset block unreachable behind the intercept (D3 sentinel: null writes).
    expect(nullWrites()).toEqual([]);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry.mock.calls[0][1].description).toContain('activated War God\'s Blessing for 1 minute');
  });
});

describe('spellCastHandler.specialCases - perSpellTracking reset inside handleChannelDivinity (L224-238)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    noFetch();
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('reset legs (array vs string spell): nulls every used+freeKey in loop order over stored TRUE (D3), logs free-casts prose — the spell shape picks the continue lane (D4 colon key)', async () => {
    // SYNTHETIC (D-decl above): prod ships NO CD+perSpellTracking row — this
    // live, reachable block has no prod JSON caller today. Fingerprint:
    // channel_divinity + perSpellTracking (no uses/counters, no
    // noConcentration → no upstream intercept). Arm-varying: the spell shape
    // (2-spell array vs single string) — the block normalizes via
    // Array.isArray, and the continue lane differs (#1968 chooser vs #1969
    // grant).
    const legs = [
      {
        label: 'array spell → #1968 chooser',
        spell: ['Charm Person', 'Shield of Faith'],
        // Spent state from a previous press (#1968 consumed them, a fresh
        // channel must reopen them): stored true → unconditional null
        // overwrite, visible to the continue lane's re-read via the live table.
        initial: {
          '_Channel_Divinity:_Charm_Charm_Person_used': true,
          '_Channel_Divinity:_Charm_Charm_Person_freeCast': true,
          '_Channel_Divinity:_Charm_Shield_of_Faith_used': true,
          '_Channel_Divinity:_Charm_Shield_of_Faith_freeCast': true,
        },
        writes: [
          ['TestWizard', '_Channel_Divinity:_Charm_Charm_Person_used', null, campaignName],
          ['TestWizard', '_Channel_Divinity:_Charm_Charm_Person_freeCast', null, campaignName],
          ['TestWizard', '_Channel_Divinity:_Charm_Shield_of_Faith_used', null, campaignName],
          ['TestWizard', '_Channel_Divinity:_Charm_Shield_of_Faith_freeCast', null, campaignName],
        ],
        description: 'TestWizard activated Channel Divinity: Charm, gaining free casts of Charm Person or Shield of Faith. Channel Divinity charges: 1.',
        discriminator: 'Available free casts:', // #1968 chooser phrase
      },
      {
        label: 'string spell → #1969 grant',
        spell: 'Charm Person',
        initial: {
          '_Channel_Divinity:_Charm_Charm_Person_used': true,
          '_Channel_Divinity:_Charm_Charm_Person_freeCast': true,
        },
        writes: [
          ['TestWizard', '_Channel_Divinity:_Charm_Charm_Person_used', null, campaignName],
          ['TestWizard', '_Channel_Divinity:_Charm_Charm_Person_freeCast', null, campaignName],
        ],
        description: 'TestWizard activated Channel Divinity: Charm, gaining free casts of Charm Person. Channel Divinity charges: 1.',
        discriminator: 'Free cast of:', // #1969 canonical phrase
      },
    ];

    for (const leg of legs) {
      liveTable(leg.initial);
      runtimeState.setRuntimeValue.mockClear();
      logService.addEntry.mockClear();

      const result = await handle({
        name: 'Channel Divinity: Charm',
        automation: {
          type: 'free_spell',
          spell: leg.spell,
          resourceCost: 'channel_divinity',
          perSpellTracking: true,
        },
      }, ps(), campaignName, null);

      // My own writes, exact table in loop order, null sentinel (D3/D4 colon key).
      expect(nullWrites(), leg.label).toEqual(leg.writes);

      // Own log, exact full string (L236; charges interpolation rides #1970 math).
      expect(logService.addEntry, leg.label).toHaveBeenCalledTimes(1);
      expect(logService.addEntry, leg.label).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestWizard',
        abilityName: 'Channel Divinity: Charm',
        description: leg.description,
      });

      // Continue-leg identity: reset returns null → the spell shape picks the
      // lane (chooser re-read vs bare grant; their content/stamp, discriminator
      // phrase only).
      expect(result.type, leg.label).toBe('popup');
      expect(result.payload.html, leg.label).toContain(leg.discriminator);
    }
  });

  it('reset gate (L224): perSpellTracking falsy or spell absent → zero _used null writes and the block never logs', async () => {
    const gates = [
      {
        label: 'no perSpellTracking',
        action: {
          name: 'Channel Divinity: War Cry',
          automation: {
            type: 'free_spell',
            spell: ['Charm Person', 'Shield of Faith'],
            resourceCost: 'channel_divinity',
          },
        },
      },
      {
        label: 'perSpellTracking without a spell',
        action: {
          name: 'Channelless Devotion',
          automation: {
            type: 'free_spell',
            resourceCost: 'channel_divinity',
            perSpellTracking: true,
          },
        },
      },
    ];

    for (const gate of gates) {
      runtimeState.setRuntimeValue.mockClear();
      logService.addEntry.mockClear();
      const result = await handle(gate.action, ps(), campaignName, null);

      expect(result.type, gate.label).toBe('popup');
      expect(nullWrites(), gate.label).toEqual([]);
      expect(logService.addEntry, gate.label).not.toHaveBeenCalled();
    }
  });
});

describe('spellCastHandler.specialCases - lookupSpellData FETCH branches (URL selection + reject/miss, L400-410)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('lookup URL selection: rules "2024" fetches /data/2024/spells.json, every other rules value takes the default /data/spells.json — exactly one fetch per cast (prod fixtures pin both ternary arms)', async () => {
    // Q2: '2024' is the only URL-switching value — '5e' stands for the whole
    // default arm (an absent rules field hits the same branch, not a prod
    // PlayerStats shape). Both fixtures use EMPTY sheets so the fetch fires.
    const arms = [
      {
        // Verbatim feat automation (2024/feats.json L1265). Length-1 array, no
        // CD, no counters → both routes miss → lookup.
        label: "rules '2024' (prod Fey Magic)",
        rules: '2024',
        action: {
          name: 'Fey Magic',
          automation: {
            type: 'free_spell',
            spell: ['Misty Step'],
            perSpellTracking: true,
            recharge: 'long_rest',
            casting_time: '1 bonus action',
          },
        },
        url: '/data/2024/spells.json',
        found: [{ name: 'Misty Step', school: 'Conjuration' }],
      },
      {
        // Was verbatim 5e Favored Enemy automation (classes.json — the 2024
        // retrofit block was deleted; 2014 PHB grants no free casts), now a
        // synthetic pin of the #1970 D3 fall-through: uses_expression WITHOUT
        // usesMax misses both counter routes → lookup.
        label: "rules '5e' (prod Favored Enemy)",
        rules: '5e',
        action: {
          name: 'Favored Enemy',
          automation: {
            type: 'free_spell',
            spell: "Hunter's Mark",
            uses_expression: 'favored_enemy_min_1',
            recharge: 'long_rest',
            concentration: true,
            noConcentration: false,
            action: 'bonus_action',
            casting_time: '1 bonus action',
          },
        },
        url: '/data/spells.json',
        found: [{ name: "Hunter's Mark", school: 'Divination' }],
      },
    ];

    for (const arm of arms) {
      globalThis.fetch = vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue(arm.found),
      });

      const result = await handle(arm.action, makePlayerStats({ rules: arm.rules, spellAbilities: { spells: [] } }), campaignName, null);

      expect(globalThis.fetch, arm.label).toHaveBeenCalledTimes(1);
      expect(globalThis.fetch, arm.label).toHaveBeenCalledWith(arm.url);
      // Found spell has no damage → #1969 popup lane receives it (their content).
      expect(result.type, arm.label).toBe('popup');
    }
  });

  it('lookup failure legs: fetch reject warns with the exact tag; fetch ok but spell absent is SILENT (Q1) — both fall through to the #1969 grant popup, neither logs nor errors', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockReturnValue();
    const errorSpy = vi.spyOn(console, 'error').mockReturnValue();
    const networkError = new Error('Network error');

    const legs = [
      {
        label: 'fetch rejects',
        fetchImpl: vi.fn().mockRejectedValue(networkError),
        expectWarn: true,
      },
      {
        label: 'fetch resolves but spell absent',
        fetchImpl: vi.fn().mockResolvedValue({ json: vi.fn().mockResolvedValue([]) }),
        expectWarn: false,
      },
    ];

    for (const leg of legs) {
      warnSpy.mockClear();
      errorSpy.mockClear();
      logService.addEntry.mockClear();
      globalThis.fetch = leg.fetchImpl;

      // Favored Enemy (was verbatim disk automation — the 5e block is deleted;
      // 2014 PHB grants no free casts): uses_expression WITHOUT usesMax misses
      // both counter routes → lookup runs on the '5e' default URL.
      const result = await handle({
        name: 'Favored Enemy',
        automation: {
          type: 'free_spell',
          spell: "Hunter's Mark",
          uses_expression: 'favored_enemy_min_1',
          recharge: 'long_rest',
          casting_time: '1 bonus action',
        },
      }, makePlayerStats({ rules: '5e', spellAbilities: { spells: [] } }), campaignName, null);

      expect(result.type, leg.label).toBe('popup');
      expect(globalThis.fetch, leg.label).toHaveBeenCalledTimes(1);
      if (leg.expectWarn) {
        expect(warnSpy, leg.label).toHaveBeenCalledWith('[spellCastHandler] Spell not found in spell data:', networkError);
      } else {
        expect(warnSpy, leg.label).not.toHaveBeenCalled();
      }
      // Lookup failures never console.error (only the three addEntry catches do)
      // and never touch the campaign log.
      expect(errorSpy, leg.label).not.toHaveBeenCalled();
      expect(logService.addEntry, leg.label).not.toHaveBeenCalled();
    }
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });
});

describe('spellCastHandler.specialCases - addEntry .catch paths (L120/L150/L237, "[spellCast] Error:")', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedTable({});
    noFetch();
    logService.addEntry.mockRejectedValue(new Error('Log error'));
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('all three catch sites (majesty / WGB / reset): a rejecting log service console.errors "[spellCast] Error:" and NEVER breaks the cast — side-effect writes land, popup returns', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockReturnValue();
    const cases = [
      {
        // Prod row verbatim shape (2024/classes.json L1970) — the majesty gate
        // (name + free_spell + concentration, #1967) still owns the happy path.
        label: 'Mantle of Majesty',
        action: {
          name: 'Mantle of Majesty',
          automation: {
            type: 'free_spell',
            spell: 'Command',
            freeCasts: 'at_will_while_active',
            action: 'bonus_action',
            duration: '1_minute',
            concentration: true,
            casting_time: '1 bonus action',
          },
        },
        verify: () => {
          expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestWizard', 'activeBuffs', expect.any(Array), campaignName,
          );
        },
      },
      {
        label: "War God's Blessing — stamp lands BEFORE the log fails",
        action: warGodsBlessing(),
        verify: () => {
          expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'TestWizard', '_War_Gods_Blessing_active', true, campaignName,
          );
        },
      },
      {
        label: 'perSpellTracking reset — null writes unaffected',
        action: {
          name: 'Channel Divinity: Charm',
          automation: {
            type: 'free_spell',
            spell: ['Charm Person', 'Sleep'],
            resourceCost: 'channel_divinity',
            perSpellTracking: true,
          },
        },
        verify: () => {
          expect(nullWrites()).toHaveLength(4);
        },
      },
    ];

    for (const c of cases) {
      runtimeState.setRuntimeValue.mockClear();
      consoleErrorSpy.mockClear();
      const result = await handle(c.action, ps(), campaignName, null);

      expect(result.type, c.label).toBe('popup');
      expect(consoleErrorSpy, c.label).toHaveBeenCalledWith('[spellCast] Error:', expect.any(Error));
      c.verify();
    }
    consoleErrorSpy.mockRestore();
  });
});
