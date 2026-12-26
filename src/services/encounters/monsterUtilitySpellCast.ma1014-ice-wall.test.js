// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1014 origin lane: resolveUtilitySpellCastRow — adjudication behind the
// Ice Devil "Ice Wall" spell chip (spell_save_dc-only zone/utility row,
// Recharge 6). Pressing the chip: recharge spends at resolve via the REAL
// spendMonsterRecharge seam (MA-0633 spend-at-resolve byte-shape — this route
// has no picker; single merged map write, MA-0005 recipe) + the CLA-325
// advisory cast record carrying the RAW clauses (spell save DC 17,
// Intelligence, level 8 version, no components, §70 GM-enforced wall).
// Spent chip: shared .mc-recharge-refusal popup + ice_wall_refused log,
// ZERO extra write, ZERO cast record (§408/MA-0963 shape).
// Zero-RNG pin: no d6 rolls here — recovery rides the untouched
// turnStartEffects seam (recharge CANON #1132, cited never re-driven).
//
// utilitySpellCast family map (no base file — ticket-distinct lanes):
//   * ma1014-ice-wall (THIS, origin): recharge-gated spell_save_dc row
//   * ma1016-fog-cloud: uses-gated + no-DC innate legs (mc-prerequisite)
//   * MonsterCardModal.ma1014/-ma1016-spellcast.test.jsx: chip→seam press
//     transport (#1137/#1010) — cited, not re-driven here
//   * owners cited, never re-driven: monsterRecharge.test.js (#1132 d6
//     recovery/refusal builders), monsterAbilityUses.test.js (#1082),
//     te registry golden #1012, conditionEffects CANON #1000
//
// old→new map:
//   old 'spends recharge at resolve...'      → available-press test 'never used'
//   old 'recovered row re-spends...'         → REMOVED (2026-12-24 trim): the
//     gate recovered→available face is CANON in monsterRecharge.test.js's
//     truth table (:101) and the resolver path is identical to the never-used
//     face — a redundant re-drive of an owned behavior
//   old 'refuses with the shared popup...'   → double-press cycle (latch #949)
//   old 'non-utility action...'              → kept, strengthened with the
//     zero-store-reads guard pin (#1035); the sibling ma1016 copy of this
//     guard press was already removed per #1157 (its header now delegates the
//     guard press here as the stronger copy).
// B4-5 (2026-12-20): the proceeding press now ALSO stamps the campaign-level
// lastSpellCast cast-event record (#789 shape — the creature_within_5ft_casts_spell
// gate's second leg; monster utility casts were invisible to it pre-fix). The
// spend-write census pins below filter by key so the "single merged recharge
// write" (MA-0005) intent survives alongside the stamp; the refusal presses
// still write NOTHING (proceeding-face principle).
import { describe, it, expect, vi } from 'vitest';
import { resolveUtilitySpellCastRow } from './monsterUtilitySpellCast.js';
import { getCombatSummary } from './combatData.js';

// B4-5: the stamp's round source — the SYNC cached board (combatData.js
// getCombatSummary), controlled per test (the castEventSource.test.js idiom);
// the default null face is the documented cold-cache round-1 degrade.
vi.mock('./combatData.js', () => ({ getCombatSummary: vi.fn(() => null) }));

const MONSTER = 'Ice Devil 1';
const CAMPAIGN = 'test-campaign';

const ICE_WALL_ROW = {
  name: 'Ice Wall',
  description: 'The devil casts <strong>Wall of Ice</strong> (level 8 version), requiring no spell components and using Intelligence as the spellcasting ability (spell save DC 17).',
  spell_save_dc: 17,
  spellcasting_ability: 'Intelligence',
  recharge: '6',
};

const SPELL = { name: 'Wall of Ice', level: 6, concentration: true, duration: 'Up to 10 minutes' };

const SPENT_ENTRY = { 'Ice Wall': { recharged: false, threshold: 6 } };

function makeDeps() {
  const store = { [`${MONSTER}.monsterRecharge`]: null };
  return {
    store,
    deps: {
      addEntry: vi.fn(() => Promise.resolve()),
      getRuntimeValue: vi.fn((c, k) => store[`${c}.${k}`] ?? null),
      setRuntimeValue: vi.fn((c, k, v) => { store[`${c}.${k}`] = v; return Promise.resolve(); }),
    },
  };
}

function press(deps, setPopupHtml = vi.fn()) {
  return resolveUtilitySpellCastRow({
    action: ICE_WALL_ROW, spellName: 'Wall of Ice', spell: SPELL, castLevel: 8,
    monsterName: MONSTER, campaignName: CAMPAIGN, setPopupHtml, deps,
  });
}

// B4-5: the cast-event stamp writes — filtered by key so the spend-write
// census pins below keep their "single merged write" (MA-0005) intent.
const stampWrites = (deps) => deps.setRuntimeValue.mock.calls.filter(c => c[1] === 'lastSpellCast');

describe('MA-1014 Ice Wall chip — available press spends at resolve', () => {
  // Gate-available face (monsterRecharge.js:63): no stored entry — the chip
  // spends at resolve with a fresh charge. The recovered (recharged:true)
  // face is NOT re-driven here: the gate truth table is CANON in
  // monsterRecharge.test.js (:101 'recharged entry' → available) and the
  // resolver's execution path is identical to the never-used face; the
  // spent-face store read-back is pinned by the double-press cycle below.
  it('never used: one merged recharge write + spend log + advisory cast, no popup', async () => {
    const { store, deps } = makeDeps();
    const setPopupHtml = vi.fn();
    const res = await press(deps, setPopupHtml);

    expect(res).toEqual({ resolved: true, rechargeKey: 'Ice Wall' });
    expect(setPopupHtml).not.toHaveBeenCalled();
    // B4-5: the proceeding press writes TWO campaign-keyed records — the
    // single merged recharge spend (MA-0005 recipe: still EXACTLY ONE write
    // under that key) + the cast-event stamp (#789 lastSpellCast shape; the
    // cold board cache degrades the record round to 1).
    const rechargeWrites = deps.setRuntimeValue.mock.calls.filter(c => c[1] === 'monsterRecharge');
    expect(rechargeWrites).toEqual([[MONSTER, 'monsterRecharge', SPENT_ENTRY, CAMPAIGN]]);
    expect(store[`${MONSTER}.monsterRecharge`]).toEqual(SPENT_ENTRY);
    expect(stampWrites(deps)).toEqual([[
      'campaign',
      'lastSpellCast',
      { casterName: MONSTER, spellName: 'Wall of Ice', round: 1, timestamp: expect.any(Number) },
      CAMPAIGN,
    ]]);

    // Ordered log tuple, all campaign-keyed: recharge spend (recharge CANON
    // #1132 owns these bytes — light pin here) then the advisory cast.
    expect(deps.addEntry.mock.calls.map(c => c[0])).toEqual([CAMPAIGN, CAMPAIGN]);
    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    expect(logs.length).toBe(2);
    expect(logs[0]).toMatchObject({ type: 'ability_use', characterName: MONSTER, abilityName: 'Ice Wall' });
    expect(logs[0].description).toMatch(/uses Ice Wall — Recharge 6/);
    expect(logs[1]).toMatchObject({ type: 'ability_use', characterName: MONSTER, abilityName: 'Wall of Ice' });
    // CLA-325 advisory verbatim: DC/ability/level/no-components/concentration.
    // §-class banned from the rendered advisory (#656): the engine-absence
    // framing is dropped (the wall/zone absence is VERIFIED TRUE at current
    // bytes — #640 merits law) and the operational "GM places ... GM-enforced"
    // clauses stay pinned.
    expect(logs[1].description).not.toContain('§');
    expect(logs[1].description).toContain('GM places the wall and adjudicates area placement, positioning saves and duration');
    expect(logs[1].description).toBe(
      'Ice Devil 1 casts Wall of Ice via Spellcasting (spell save DC 17, Intelligence). '
      + 'Level 8 version. No spell components required. Concentration (Up to 10 minutes). '
      + 'GM places the wall and adjudicates area placement, positioning saves and duration. '
      + 'GM-enforced for monsters.'
    );
  });
});

describe('#1087 concentration note — honest absence when the row lacks a duration', () => {
  // Class D log honesty (owner adjudication 2026-12-22): the advisory log row
  // states ONLY the row's OWN duration. A concentration row WITHOUT a duration
  // omits the note ENTIRELY (honest absence — never the fabricated
  // "Concentration (up to 1 minute)"). The surrounding honest copy stays
  // byte-intact; the strongest form pins the FULL description plus both
  // banned-claim guards.
  it('concentration:true + duration absent → note omitted, zero fabricated duration, rest of the advisory unchanged', async () => {
    const { deps } = makeDeps();
    const setPopupHtml = vi.fn();
    const res = await resolveUtilitySpellCastRow({
      action: ICE_WALL_ROW, spellName: 'Wall of Ice',
      spell: { name: 'Wall of Ice', level: 6, concentration: true }, // NO duration on the row
      castLevel: 8,
      monsterName: MONSTER, campaignName: CAMPAIGN, setPopupHtml, deps,
    });

    expect(res).toEqual({ resolved: true, rechargeKey: 'Ice Wall' });
    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    expect(logs.length).toBe(2); // spend + advisory cast — nothing extra
    const cast = logs[1];
    expect(cast).toMatchObject({ type: 'ability_use', characterName: MONSTER, abilityName: 'Wall of Ice' });
    expect(cast.description).not.toContain('Concentration');
    expect(cast.description).not.toContain('up to 1 minute');
    expect(cast.description).toBe(
      'Ice Devil 1 casts Wall of Ice via Spellcasting (spell save DC 17, Intelligence). '
      + 'Level 8 version. No spell components required. '
      + 'GM places the wall and adjudicates area placement, positioning saves and duration. '
      + 'GM-enforced for monsters.'
    );
  });
});

describe('MA-1014 Ice Wall chip — spent press refuses, latch holds', () => {
  it('double press: first cast spends, the latch refuses the re-press with popup + ice_wall_refused log, zero extra write, zero cast record', async () => {
    const { store, deps } = makeDeps();
    const setPopupHtml = vi.fn();

    const first = await press(deps, setPopupHtml);
    expect(first).toEqual({ resolved: true, rechargeKey: 'Ice Wall' });
    // B4-5: spend + cast-event stamp — two writes on the proceeding press.
    expect(deps.setRuntimeValue).toHaveBeenCalledTimes(2);

    // Refusal seeded by the REAL spend bytes (latch #949), not hand-authored.
    const second = await press(deps, setPopupHtml);
    expect(second).toEqual({ resolved: false, reason: 'not-recharged' });
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml.mock.calls[0][0]).toContain('mc-recharge-refusal');
    expect(setPopupHtml.mock.calls[0][0]).toContain('Ice Wall');
    expect(setPopupHtml.mock.calls[0][0]).toContain('nothing spent');

    expect(deps.setRuntimeValue).toHaveBeenCalledTimes(2); // refusal writes nothing — the stamp stays at the first press's single write
    expect(stampWrites(deps)).toHaveLength(1);
    expect(store[`${MONSTER}.monsterRecharge`]).toEqual(SPENT_ENTRY);

    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    expect(logs.length).toBe(3); // spend + cast + refusal, no second cast
    expect(logs[2]).toMatchObject({
      type: 'automation',
      automationType: 'ice_wall_refused',
      characterName: MONSTER,
      abilityName: 'Ice Wall',
    });
    expect(logs[2].description).toContain('Zero spend, no save prompt.');
  });
});

describe('MA-1014 utility guard — non-utility rows never arm this route', () => {
  it('row with neither spell_save_dc nor spellcasting_ability resolves nothing, zero store reads/writes, zero log', async () => {
    const { deps } = makeDeps();
    const res = await resolveUtilitySpellCastRow({
      action: { name: 'Ice Spear', attack_bonus: 10 }, spellName: 'X',
      monsterName: MONSTER, campaignName: CAMPAIGN, setPopupHtml: vi.fn(), deps,
    });
    expect(res).toEqual({ resolved: false, reason: 'not-utility-row' });
    expect(deps.getRuntimeValue).not.toHaveBeenCalled(); // guard short-circuits before any gate read (#1035)
    expect(deps.setRuntimeValue).not.toHaveBeenCalled();
    expect(deps.addEntry).not.toHaveBeenCalled();
  });
});

describe('B4-5 cast-event stamp — round source (the #789 cached-board face)', () => {
  it('the stamp round comes from the SYNC cached board (round 3) — never the async fetcher', async () => {
    getCombatSummary.mockReturnValueOnce({ round: 3, creatures: [] });
    const { deps } = makeDeps();
    const res = await press(deps, vi.fn());

    expect(res).toEqual({ resolved: true, rechargeKey: 'Ice Wall' });
    expect(getCombatSummary).toHaveBeenCalledWith(CAMPAIGN);
    expect(stampWrites(deps)).toEqual([[
      'campaign',
      'lastSpellCast',
      { casterName: MONSTER, spellName: 'Wall of Ice', round: 3, timestamp: expect.any(Number) },
      CAMPAIGN,
    ]]);
  });
});
