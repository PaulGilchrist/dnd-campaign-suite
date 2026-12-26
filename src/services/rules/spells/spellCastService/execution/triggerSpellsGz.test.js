// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE GZ (GX4=C owner ruling 2026-11-30) — unit contract of the cast-lane
// trigger legs in ./triggerSpellsGz.js. The GZ disk rows carry NO automation
// block (public/** is off-limits), so each token leg SYNTHESIZES its
// automation token in code (the handleLongstrider/handleHeroism idiom) and
// dispatches through executeHandler → HANDLER_MAP.
//
// Division of labor: hub-level chain placement (which leg sits on which
// chain, that the generic damage/save paths never fire for these rows, and
// that the hub honestly threads playerStats.rules) is pinned end-to-end in
// ./execution.laneGz.test.js, which deliberately delegates to THIS file:
// the exact token/argument/result contract, the full fence roster names,
// the edition-qualified (name, edition) decisions, and the loud
// no-fallback refusals. (Wind Walk is size-DEFERRED at this lane — no leg
// exists for it; its cast keeps today's log-only behavior.)
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

import {
  handleTrueSeeing,
  handleArmorOfAgathys,
  handleGuardianOfFaith,
  handleFaithfulHound,
  handleSymbol,
  handleCastBurstFence,
} from './triggerSpellsGz.js';
import { executeHandler } from '../../../../automation/index.js';

const CAMPAIGN_NAME = 'TestCampaign';
const playerStats = { name: 'Hero' };
const ROSTER = ['Hero'];
const stats5e = { rules: '5e' };
const stats2024 = { rules: '2024' };

// The downstream handlers consume action.name / action.spell / the roster,
// so the full call shape is the behavioral contract, not an implementation
// detail. True Seeing is the 4-arg no-damage lane (no roster); the others
// thread `characters` through to executeHandler.
const LEGS = [
  { leg: handleTrueSeeing, spell: { name: 'True Seeing', duration: '1 hour' }, token: 'true_seeing', roster: false },
  { leg: handleArmorOfAgathys, spell: { name: 'Armor of Agathys', duration: '1 hour' }, token: 'armor_of_agathys', roster: true },
  { leg: handleGuardianOfFaith, spell: { name: 'Guardian of Faith', duration: '8 hours' }, token: 'guardian_of_faith', roster: true },
  { leg: handleFaithfulHound, spell: { name: 'Faithful Hound', duration: '8 hours' }, token: 'faithful_hound', roster: true },
  // THEME 3 (owner ruling 2026-12-21 — Symbol build): BOTH rows carry NO
  // automation block — the token is synthesized (this file's standing law).
  { leg: handleSymbol, spell: { name: 'Symbol', level: 7, duration: 'Until dispelled' }, token: 'symbol', roster: true },
];

describe('lane GZ trigger legs (code-synthesized automation tokens)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    executeHandler.mockResolvedValue({ type: 'popup', payload: { type: 'automation_info' } });
  });

  for (const { leg, spell, token, roster } of LEGS) {
    it(`${spell.name} dispatches the synthesized {type:"${token}"} token and wraps the handler popup`, async () => {
      const r = await leg(spell, playerStats, CAMPAIGN_NAME, null, ...(roster ? [ROSTER] : []));

      expect(r).toEqual({ handled: true, result: { automationPopup: { type: 'popup', payload: { type: 'automation_info' } } } });
      expect(executeHandler).toHaveBeenCalledWith(
        { name: spell.name, spell, automation: { type: token } },
        playerStats, CAMPAIGN_NAME, null,
        ...(roster ? [ROSTER] : [])
      );
    });
  }

  it('the leg name gates are case-insensitive (the GZ toLowerCase convention)', async () => {
    await handleTrueSeeing({ name: 'TRUE SEEING' }, playerStats, CAMPAIGN_NAME, null);
    await handleFaithfulHound({ name: 'faithful hound' }, playerStats, CAMPAIGN_NAME, null, ROSTER);

    expect(executeHandler).toHaveBeenCalledTimes(2);
    expect(executeHandler.mock.calls.map(([action]) => action.automation.type)).toEqual(['true_seeing', 'faithful_hound']);
  });

  it('a disk automation byte wins over the synthesized token (spell.automation respected)', async () => {
    const spell = { name: 'Guardian of Faith', automation: { type: 'future_disk_lane' } };

    await handleGuardianOfFaith(spell, playerStats, CAMPAIGN_NAME, null, []);

    expect(executeHandler).toHaveBeenCalledWith(
      { name: 'Guardian of Faith', spell, automation: { type: 'future_disk_lane' } },
      playerStats, CAMPAIGN_NAME, null, []
    );
  });

  it('null handler results stay consumed-but-silent (no fabricated popup)', async () => {
    executeHandler.mockResolvedValue(null);

    const r = await handleArmorOfAgathys({ name: 'Armor of Agathys' }, playerStats, CAMPAIGN_NAME, null, []);

    expect(r).toEqual({ handled: true });
  });

  it('NEGATIVE gates: every other spell name declines all legs (byte-identical generic path)', async () => {
    const spell = { name: 'Fireball', damage: { damage_type: 'Fire', damage_at_slot_level: { '3': '8d6' } } };

    expect(await handleTrueSeeing(spell, playerStats, CAMPAIGN_NAME, null)).toEqual({ handled: false });
    expect(await handleArmorOfAgathys(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(await handleGuardianOfFaith(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(await handleFaithfulHound(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(await handleSymbol(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });
});

// ── THE CAST-BURST FENCE (owner ruling 2026-12-21 — ORCHESTRATOR
// ADJUDICATION LEDGER #4 DECIDED (a), + Class C follow-ons #1009 dc-gate
// seam, #1011 edition-qualified roster, #1014 smite-rider roster, #1145
// sub-option-damage schema): PURE consumption — no token is synthesized and
// NOTHING is dispatched (no roster row carries an automation block and no
// downstream handler exists — the ledger-time census). The per-name book
// provenance (verbatim quotes, the left-and-recorded rows) lives in the
// roster comments in ./triggerSpellsGz.js; hub-level chain placement is
// pinned in ./execution.laneGz.test.js.
//
// The UNQUALIFIED roster — edition-agnostic (the #1004 shape): every name
// below is a ZONE / AURA / WARD / RIDER / UTILITY row whose disk damage/dc
// bytes are a trigger payload or an artifact, never a cast burst.
const FENCE_ROSTER = [
  // #4 (b) — F7 family zone rows, no engine subsystem (movement/area ticks).
  'Spike Growth', 'Cloud of Daggers',
  // #4 (c)-shaped — book-true resolutions owned by OTHER clusters (rider/
  // utility/dual-clause/conditional-self-damage); the fence silences the
  // bogus burst only.
  'Branding Smite', 'Telepathic Bond', 'Meld into Stone', 'Dimension Door',
  // #4 clean (c) — aura/ward/buff/rider rows.
  "Crusader's Mantle", 'Divine Favor', 'Fire Shield', 'Elemental Weapon', 'Forbiddance', 'Conjure Minor Elementals',
  // #1009 — the SOLE clean dc-gate-seam member (2024 twin: the book pins NO
  // cast-time save — 2024 PHB "only once per turn", SAC 19 decisive; the 5e
  // twin carries no dc, so the fence is byte-identical there).
  'Spirit Guardians',
  // #1014 — smite riders. UNQUALIFIED is safe: NO 5e row carries either
  // name (Divine Smite was a 2014 Paladin FEATURE, Shining Smite is
  // 2024-new), so the edition-agnostic gate can never touch a 5e cast.
  'Divine Smite', 'Shining Smite',
  // #1145 — persistent-hand spell; post-rename the name exists ONLY on the
  // 2024 row (the 5e row is 'Bigby's Hand', carrying no damage/dc/attack_type
  // bytes at all — pinned as a decline below).
  'Arcane Hand',
];

describe('lane GZ cast-burst fence — unqualified roster (pure consumption)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(FENCE_ROSTER)('"%s" is consumed — exact {handled:true}, zero dispatches', (name) => {
    expect(handleCastBurstFence({ name })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('unqualified rows stay edition-agnostic — consumed on ANY rules read, including no playerStats and corrupt faces, with NO loud refusal (the #1011 qualified rows refuse on exactly those faces)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(handleCastBurstFence({ name: 'Spike Growth' })).toEqual({ handled: true });
      expect(handleCastBurstFence({ name: 'Spirit Guardians' }, stats2024)).toEqual({ handled: true });
      expect(handleCastBurstFence({ name: 'Divine Smite' }, { rules: 'nonsense' })).toEqual({ handled: true });
      expect(handleCastBurstFence({ name: 'Arcane Hand' }, stats5e)).toEqual({ handled: true });
      expect(errorSpy).not.toHaveBeenCalled();
      expect(executeHandler).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('declines: nameless rows and non-roster names ({handled:false}, byte-identical generic path)', () => {
    expect(handleCastBurstFence({})).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: '' })).toEqual({ handled: false });
    // A non-roster damage row is not the fence's — the noSavePath seam guard
    // (F4) is the class backstop for those.
    expect(handleCastBurstFence({ name: 'Fireball', damage: { damage_type: 'Fire', damage_at_slot_level: { '3': '8d6' } } })).toEqual({ handled: false });
    // The 5e 'Bigby's Hand' row (different name post-rename, no
    // damage/dc/attack_type bytes) needs NO fence.
    expect(handleCastBurstFence({ name: "Bigby's Hand" })).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the fence never shadows other consumers — the GZ token-leg rows and the upstream-consumed rows all decline', () => {
    // The GZ legs above own these (no shadowing):
    for (const name of ['Armor of Agathys', 'Guardian of Faith', 'Faithful Hound', 'True Seeing', 'Symbol']) {
      expect(handleCastBurstFence({ name })).toEqual({ handled: false });
    }
    // Upstream hub consumers own these (Magic Missile — the noSavePath entry
    // gate; Power Word Kill — the early chain):
    for (const name of ['Magic Missile', 'Power Word Kill']) {
      expect(handleCastBurstFence({ name })).toEqual({ handled: false });
    }
    expect(executeHandler).not.toHaveBeenCalled();
  });
});

describe('lane GZ cast-burst fence — name gate (the GZ toLowerCase convention)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('case-insensitive on BOTH rosters — unqualified and edition-qualified alike', () => {
    expect(handleCastBurstFence({ name: 'SPIKE GROWTH' })).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'divine smite' })).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'CLOUDKILL' }, stats5e)).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'flaming sphere' }, stats2024)).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });
});

// The EDITION-QUALIFIED roster — a cast is consumed ONLY on the editions
// whose book text pins NO cast-time save (the verbatim book quotes + the
// left-and-recorded 2024 rows are in the roster comment in
// ./triggerSpellsGz.js). The discriminator is the caster's playerStats.rules
// read VALIDATE-FIRST: only an exact '5e'/'2024' fences; any other face
// refuses loudly, zero consumption (never fabricating a discriminator —
// Class A no-fallback law; the F4 guard idiom).
describe('lane GZ cast-burst fence — edition-qualified roster (fixpass #1011 / #1145)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['Cloudkill', '5e', stats5e],
    ['Moonbeam', '5e', stats5e],
    ["Evard's Black Tentacles", '5e', stats5e],
    ['Blade Barrier', '5e', stats5e],
    ['Flaming Sphere', '5e', stats5e],
    ['Flaming Sphere', '2024', stats2024],
    ['Hunger of Hadar', '2024', stats2024],
    // #1145: the 2024 pillar-of-light's lights are per-turn triggers (SRD
    // 5.2.1 "only once per turn"); the 5e twin DIVERGES (a no-damage summon
    // — pinned as the negative twin below).
    ['Conjure Celestial', '2024', stats2024],
  ])('%s cast by a %s caster is consumed — exact {handled:true}, zero dispatches (pure consumption)', (name, rules, stats) => {
    expect(handleCastBurstFence({ name }, stats)).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE TWIN: the same names on the OTHER edition decline — the fence never over-consumes (Moonbeam 2024\'s book-true cast-time save keeps routing; Cloudkill/Evard\'s/Blade Barrier 2024 stay exactly as-is; Conjure Celestial 5e is a no-damage summon)', () => {
    expect(handleCastBurstFence({ name: 'Cloudkill' }, stats2024)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: 'Moonbeam' }, stats2024)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: "Evard's Black Tentacles" }, stats2024)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: 'Blade Barrier' }, stats2024)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: 'Hunger of Hadar' }, stats5e)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: 'Conjure Celestial' }, stats5e)).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: no honest edition read → LOUD refusal, zero consumption (the fence never fabricates a discriminator — Class A; the F4 guard idiom)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(handleCastBurstFence({ name: 'Cloudkill' })).toEqual({ handled: false }); // no playerStats at all
      expect(handleCastBurstFence({ name: 'Moonbeam' }, {})).toEqual({ handled: false }); // rules missing
      expect(handleCastBurstFence({ name: 'Conjure Celestial' }, { rules: 'nonsense' })).toEqual({ handled: false }); // corrupt face
      expect(errorSpy).toHaveBeenCalledTimes(3);
      expect(errorSpy.mock.calls[0][0]).toContain('Cloudkill');
      expect(errorSpy.mock.calls[0][0]).toContain('refusing to fence');
      expect(executeHandler).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});