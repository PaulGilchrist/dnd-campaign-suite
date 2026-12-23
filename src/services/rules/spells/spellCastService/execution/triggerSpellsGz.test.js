// @maintained-by-ai 2026-12-10
// LANE GZ (GX4=C owner ruling 2026-11-30) — unit contract of the cast-lane
// trigger legs in ./triggerSpellsGz.js. The GZ disk rows carry NO automation
// block (public/** is off-limits), so each leg SYNTHESIZES its token in code
// (the handleLongstrider/handleHeroism idiom) and dispatches through
// executeHandler → HANDLER_MAP.
//
// Division of labor: hub-level chain placement (which leg sits on which
// chain, and that the generic damage/save paths never fire for these rows)
// is pinned end-to-end in ./execution.laneGz.test.js, which deliberately
// delegates the exact token/argument/result contract here. This file adds
// what the hub pins cannot see: the full action shape, characters-roster
// threading, the popup-wrapping result contract, disk-automation precedence,
// and the name-gate negatives. (Wind Walk is size-DEFERRED at this lane —
// no leg exists for it; its cast keeps today's log-only behavior.)
//
// LANE GZ family extension (ledger #4, DECIDED (a) 2026-12-21): the
// cast-time-burst fence leg (handleCastBurstFence) joins the family at the
// bottom of this file — pure consumption (no token, no dispatch), pinned
// below in its own describe.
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

// ── LANE GZ family extension (owner ruling 2026-12-21 — ORCHESTRATOR
// ADJUDICATION LEDGER #4, DECIDED (a)): unit contract of the cast-time-burst
// fence leg. PURE consumption — no token is synthesized and NOTHING is
// dispatched (no roster row carries an automation block and no downstream
// handler exists — the ledger-time census); the hub-level chain placement is
// pinned end-to-end in ./execution.laneGz.test.js.
const FENCE_ROSTER = [
  'Spike Growth', 'Cloud of Daggers', // (b) F7 family — zone rows, no engine subsystem
  'Branding Smite', 'Telepathic Bond', 'Meld into Stone', 'Dimension Door', // (c)-shaped — other clusters own the book-true resolution
  "Crusader's Mantle", 'Divine Favor', 'Fire Shield', 'Elemental Weapon', 'Forbiddance', 'Conjure Minor Elementals', // clean (c) — aura/ward/buff/rider
];

describe('lane GZ cast-burst fence leg (ledger #4 — pure consumption)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(FENCE_ROSTER)('"%s" is consumed — exact {handled:true}, zero dispatches', (name) => {
    expect(handleCastBurstFence({ name })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('case-insensitive name gate (the GZ toLowerCase convention)', () => {
    expect(handleCastBurstFence({ name: 'SPIKE GROWTH' })).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'dimension door' })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('nameless rows decline ({handled:false}, byte-identical generic path)', () => {
    expect(handleCastBurstFence({})).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: '' })).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the GZ token-leg rows are NOT fenced — their own legs own them (no shadowing)', () => {
    for (const name of ['Armor of Agathys', 'Guardian of Faith', 'Faithful Hound', 'True Seeing', 'Symbol']) {
      expect(handleCastBurstFence({ name })).toEqual({ handled: false });
    }
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the upstream-consumed rows are NOT fenced — Magic Missile (noSavePath entry gate) and Power Word Kill (early chain) keep their own consumers (the fence must never shadow them)', () => {
    for (const name of ['Magic Missile', 'Power Word Kill']) {
      expect(handleCastBurstFence({ name })).toEqual({ handled: false });
    }
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: a non-roster damage row declines — the leg fences the ROSTER, the noSavePath seam guard (F4) is the class backstop', () => {
    expect(handleCastBurstFence({ name: 'Fireball', damage: { damage_type: 'Fire', damage_at_slot_level: { '3': '8d6' } } })).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });
});

// ── LANE GZ DC-GATE SEAM EXTENSION (fixpass #1009 — Class C follow-on to
// ledger #4, ORCHESTRATOR-DECIDED): the dc-bearing zone rows that route a
// CAST-TIME SAVE through the hub dc gate (the #946 packet's asymmetry
// question). SPIRIT GUARDIANS (the 2024 twin) is the SOLE clean member — the
// book pins NO cast-time save (2024 PHB "whenever the Emanation enters a
// creature's space and whenever a creature enters the Emanation or ends its
// turn there... only once per turn" — web-verified) and SAC 19 is decisive
// (#946). The 5e twin carries NO dc, so the name-gated fence leaves its end
// state byte-identical. CLOUDKILL / MOONBEAM are deliberately NOT fenced
// (STOP+REPORT — the 2024 twins DIVERGE: Moonbeam 2024 pins a book-true
// cast-time save "When the Cylinder appears"; Cloudkill 2024 is ambiguous —
// see the roster comment in ./triggerSpellsGz.js); the leg declines them, so
// their casts keep their current routing pending owner adjudication.
describe('lane GZ dc-gate fence leg (fixpass #1009 — Spirit Guardians)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Spirit Guardians is consumed — exact {handled:true}, zero dispatches (pure consumption)', () => {
    expect(handleCastBurstFence({ name: 'Spirit Guardians' })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('case-insensitive name gate for the dc-gate member (the GZ toLowerCase convention)', () => {
    expect(handleCastBurstFence({ name: 'SPIRIT GUARDIANS' })).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'spirit guardians' })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the STOP+REPORT edition-divergent rows are NOT fenced — Cloudkill/Moonbeam decline (owner adjudication pending, the fence never over-consumes)', () => {
    expect(handleCastBurstFence({ name: 'Cloudkill' })).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: 'Moonbeam' })).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });
});

// ── LANE GZ EDITION-AWARE FENCE EXTENSION (fixpass #1011 — Class C follow-on
// to #1009's STOP+REPORT, ORCHESTRATOR-DECIDED): the EDITION-QUALIFIED roster
// entries — a cast is consumed ONLY on the editions whose book text pins NO
// cast-time save (see the roster comment in ./triggerSpellsGz.js for the
// verbatim book quotes + the left-and-recorded 2024 rows). Unit face: the
// leg's decision contract (which (name, edition) pairs consume); the hub-level
// chain placement (fenced cast → the dc gate never fires; the negative twin →
// handleSavePath still fires) is pinned in ./execution.laneGz.test.js. The
// discriminator is the caster's playerStats.rules read VALIDATE-FIRST: only an
// exact '5e'/'2024' fences; any other face refuses loudly, zero consumption
// (never fabricating a discriminator). The #1009 pin above's no-playerStats
// call shape exercises exactly that refusal face.
describe('lane GZ edition-aware fence extension (fixpass #1011)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const stats5e = { rules: '5e' };
  const stats2024 = { rules: '2024' };

  it.each([
    ['Cloudkill', '5e', stats5e],
    ['Moonbeam', '5e', stats5e],
    ["Evard's Black Tentacles", '5e', stats5e],
    ['Blade Barrier', '5e', stats5e],
    ['Flaming Sphere', '5e', stats5e],
    ['Flaming Sphere', '2024', stats2024],
    ['Hunger of Hadar', '2024', stats2024],
  ])('%s cast by a %s caster is consumed — exact {handled:true}, zero dispatches (pure consumption)', (name, rules, stats) => {
    expect(handleCastBurstFence({ name }, stats)).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it("NEGATIVE TWIN: the same names on the OTHER edition decline — the fence never over-consumes (Moonbeam 2024's book-true cast-time save keeps routing; Cloudkill/Evard's/Blade Barrier 2024 stay exactly as-is)", () => {
    expect(handleCastBurstFence({ name: 'Cloudkill' }, stats2024)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: 'Moonbeam' }, stats2024)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: "Evard's Black Tentacles" }, stats2024)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: 'Blade Barrier' }, stats2024)).toEqual({ handled: false });
    expect(handleCastBurstFence({ name: 'Hunger of Hadar' }, stats5e)).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('case-insensitive name gate for the edition-qualified entries (the GZ toLowerCase convention)', () => {
    expect(handleCastBurstFence({ name: 'CLOUDKILL' }, stats5e)).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'flaming sphere' }, stats2024)).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'HUNGER OF HADAR' }, stats2024)).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: no honest edition read → LOUD refusal, zero consumption (the fence never fabricates a discriminator — Class A; the F4 guard idiom)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(handleCastBurstFence({ name: 'Cloudkill' })).toEqual({ handled: false });
      expect(handleCastBurstFence({ name: 'Moonbeam' }, {})).toEqual({ handled: false });
      expect(handleCastBurstFence({ name: 'Cloudkill' }, { rules: 'nonsense' })).toEqual({ handled: false });
      expect(errorSpy).toHaveBeenCalledTimes(3);
      expect(errorSpy.mock.calls[0][0]).toContain('Cloudkill');
      expect(errorSpy.mock.calls[0][0]).toContain('refusing to fence');
      expect(executeHandler).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('the unqualified roster (#1004/#1009) stays edition-agnostic — consumed with or without any rules read', () => {
    expect(handleCastBurstFence({ name: 'Spike Growth' }, stats2024)).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'Spirit Guardians' })).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'Spirit Guardians' }, stats2024)).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });
});

// ── SMITE-RIDER ROSTER EXTENSION (fixpass #1014 — Class C family extension of
// ledger #4's adjudicated shape; #1010's REPORT-1 option (a)): the 2024 smite
// spells whose disk attack_type 'melee' is the ledger #1 RATIFIED
// delivery-attack tracking stamp (the STAMPS STAY — the fence silences the
// fabricated cast burst only). Book (SRD 5.2.1 / PHB 2024, web-verified):
// Divine Smite — "Bonus Action, which you take immediately after hitting a
// target with a Melee weapon or an Unarmed Strike ... The target takes an
// extra 2d8 Radiant damage from the attack" (p.265); Shining Smite — "Bonus
// Action, which you take immediately after hitting a creature with a Melee
// weapon or an Unarmed Strike ... The target hit by the strike takes an extra
// 2d6 Radiant damage from the attack" (p.316). NEITHER spell makes an attack
// roll — the damage rides the caster's SEPARATE weapon hit (GM-adjudicated
// per #1's documented convention; the rider lane is unmodeled) — yet the stamp
// passed the noSavePath F4 guard and fabricated a d20 + spellToHit vs AC +
// 2d8/2d6 at cast (#1010's trace). UNQUALIFIED entries (the #1004 shape, NOT
// #1011's edition-qualified map): NO 5e row carries either name (Divine Smite
// was a 2014 Paladin FEATURE, not a spell; Shining Smite is 2024-new — the
// 5e-side census is empty), so the edition-agnostic gate is safe without a
// discriminator read. Hub-level chain placement is pinned in
// ./execution.laneGz.test.js.
describe('lane GZ smite-rider fence extension (fixpass #1014)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['Divine Smite', 'Shining Smite'])('"%s" is consumed — exact {handled:true}, zero dispatches (pure consumption)', (name) => {
    expect(handleCastBurstFence({ name })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('case-insensitive name gate for the smite-rider entries (the GZ toLowerCase convention)', () => {
    expect(handleCastBurstFence({ name: 'DIVINE SMITE' })).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'shining smite' })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('UNQUALIFIED entries — consumed on ANY rules read, including NO playerStats at all and a corrupt face (no loud refusal: the edition discriminator is never needed; the #1011 qualified rows refuse on exactly those faces)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(handleCastBurstFence({ name: 'Divine Smite' })).toEqual({ handled: true });
      expect(handleCastBurstFence({ name: 'Shining Smite' }, {})).toEqual({ handled: true });
      expect(handleCastBurstFence({ name: 'Divine Smite' }, { rules: '5e' })).toEqual({ handled: true });
      expect(handleCastBurstFence({ name: 'Shining Smite' }, { rules: '2024' })).toEqual({ handled: true });
      expect(handleCastBurstFence({ name: 'Divine Smite' }, { rules: 'nonsense' })).toEqual({ handled: true });
      expect(errorSpy).not.toHaveBeenCalled();
      expect(executeHandler).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

// ── SUB-OPTION-DAMAGE SCHEMA ROSTER EXTENSION (fixpass #1145 — B4; Class C
// family extensions of ledger #4's adjudicated shape):
// - ARCANE HAND (2024, renamed from 'Bigby's Hand' per SRD 5.2.1 p.110): the
//   persistent-hand spell whose disk damage{Force}+dc{STR}+attack_type bytes
//   are OPTION-FACE artifacts (Clenched-Fist delivery / Forceful-Hand save),
//   never a cast resolution — BOOK pins no cast-time burst (the fist/crush are
//   Bonus-Action options on later turns). UNQUALIFIED: post-rename the name
//   exists ONLY on the 2024 row (the 5e row is 'Bigby's Hand' — different
//   name, and carries no damage/dc/attack_type bytes at all).
// - CONJURE CELESTIAL 2024: the pillar-of-light spell whose lights are
//   per-turn triggers (SRD 5.2.1: "only once per turn" — no cast-time save);
//   its dc{DEX,half}+damage+area bytes routed a bogus cast-time AoE DEX-save
//   burst (#1009 Spirit-Guardians-2024 twin class). EDITION-QUALIFIED
//   ['2024']: the 5e twin DIVERGES (a no-damage summon — the fence never
//   claims the 5e lane).
describe('lane GZ sub-option-damage schema fence extension (fixpass #1145)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Arcane Hand is consumed — exact {handled:true}, zero dispatches (pure consumption; UNQUALIFIED: the name is 2024-only post-rename)', () => {
    expect(handleCastBurstFence({ name: 'Arcane Hand' })).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'arcane hand' }, { rules: '5e' })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('case-insensitive name gate for the schema entries (the GZ toLowerCase convention)', () => {
    expect(handleCastBurstFence({ name: 'ARCANE HAND' })).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'CONJURE CELESTIAL' }, { rules: '2024' })).toEqual({ handled: true });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('Conjure Celestial is consumed ONLY by a 2024 caster — the 5e twin (a no-damage summon) is never claimed', () => {
    const stats5e = { rules: '5e' };
    const stats2024 = { rules: '2024' };
    expect(handleCastBurstFence({ name: 'Conjure Celestial' }, stats2024)).toEqual({ handled: true });
    expect(handleCastBurstFence({ name: 'Conjure Celestial' }, stats5e)).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: the 5e Bigby\'s Hand row (no damage/dc/attack_type bytes) needs NO fence — it declines the gate (byte-identical no-op generic path)', () => {
    expect(handleCastBurstFence({ name: "Bigby's Hand" })).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE: Conjure Celestial on a dishonest rules read refuses loudly, zero consumption (the #1011 qualified-row idiom)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(handleCastBurstFence({ name: 'Conjure Celestial' })).toEqual({ handled: false });
      expect(handleCastBurstFence({ name: 'Conjure Celestial' }, { rules: 'nonsense' })).toEqual({ handled: false });
      expect(errorSpy).toHaveBeenCalledTimes(2);
      expect(errorSpy.mock.calls[0][0]).toContain('Conjure Celestial');
      expect(errorSpy.mock.calls[0][0]).toContain('refusing to fence');
      expect(executeHandler).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
