// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1016 fog lane: resolveUtilitySpellCastRow — the uses/innate axis the
// recharge origin lacks. Ice Mephit "Fog Cloud" is the BY-NAME disk row
// (monsters.json verbatim: Charisma, NO spell_save_dc, NO recharge, MA-0633
// numeric uses:1 + maxUses:1). Press flow, real services through injected
// deps (#1137/#1091): fresh cast spends at resolve via spendMonsterAbilityUse
// (single merged campaign-keyed MA-0020 write) + the advisory cast record
// carrying the RAW clauses (Charisma, no-components) with the DISK-faithful
// duration (§ spells.json "Up to 1 hour" — ≥1 min is combat-scoped, so the
// §70 advisory "GM adjudicates duration" is the honest duration-kind leg,
// never a fabricated round countdown). Zero-RNG: no dice at resolve; the
// Frost Breath Recharge-6 decoy rides inert (gate null, untouched bytes) and
// the exhausted re-press refuses with the shared mc-prerequisite popup +
// fog_cloud_refused log, ZERO extra write, ZERO second cast (§57/§172).
// Rest-rearm of the 1/Day key stays the known §70 residual (GM clears dawn).
//
// utilitySpellCast family map (no base file — ticket-distinct lanes):
//   * ma1014-ice-wall (origin, #1157): recharge-gated spell_save_dc row
//   * ma1016-fog-cloud (THIS): uses/innate no-DC legs + §70 fog/invis advisories
//
// dup-map leg table (#1038) — legs owned elsewhere, cited NEVER re-driven:
//   recharge gate/refusal/d6 recovery            → ma1014 origin + monsterRecharge.test.js #1132
//   uses-gate truth-table, coercion, refusal
//     bytes (#829), double-spend guard          → monsterAbilityUses.test.js #1082 CANON
//   not-utility-row guard (zero-store-read #1035) → ma1014 (stronger copy; the
//     hand-seeded duplicate here was deleted per #1157 carried rec)
//   imp/Invisibility migrated OFF this lane
//     (disk row carries MA-0658 automation)     → MonsterAction.ma1016-fog-cloud-chip
//     'imp/Invisibility migrated OFF the utility lane…' + monsterSelfBuff
//   chip fingerprint, spent-class, transport
//     exact-if-fetch #1010, restored uses       → MonsterAction/MonsterCardModal.ma1016 siblings
//   fog uses-spend + advisory + exhausted latch   → THIS lane (own fog bytes #1154)
//
// old→new map:
//   old 'fresh row spends the MA-0020 use...'   → test 1 (strengthened: exact
//     merged write tuple, decoy-recharge survivor, store-key census, exact logs)
//   old 'imp twin (no uses)...'                  → test 4, re-driven honest with
//     the REAL Faerie Dragon disk row — the imp row migrated OFF this lane
//     (MA-0658 self-buff) and the old hand-authored no-automation imp row does
//     not exist on disk (transport fingerprint rejects it)
//   old 'second press refuses...' (hand seed)    → test 2 (latch seeded by the
//     REAL first spend bytes, #949)
//   old ':103-111 not-utility-row MA-1014 pin'  → DELETED per #1157 carried rec;
//     stronger zero-store-read version lives in origin ma1014
//   test 3 (mid-flight double-spend guard)       → fix#79/#1136 census lane,
//     added after the map was written — one test per resolver branch
// 2026-12-11 trim pass: 4 tests KEPT (accept arm / exhausted-gate arm /
//   mid-flight refusal arm / gate-null leg — each a distinct source branch);
//   test 1 gained the cast-log type pin; console-spy leak fixed with
//   afterEach restoreAllMocks (canon #1082 convention); stale map line fixed.
// B4-5 (2026-12-20): the proceeding press now ALSO stamps the campaign-level
// lastSpellCast cast-event record (#789 shape). The spend-write census pins
// below filter by key so their "no counter invented / no zone state" intents
// survive alongside the stamp; the mid-flight refusal arm (test 3) still
// writes NOTHING — the stamp rides after the usesRefused guard.
// 2026-12-25 trim pass: 4 tests KEPT — each pins a distinct resolver branch
//   (accept-with-uses / exhausted-gate arm / mid-flight refusal arm /
//   gate-null at-will + invisib advisory); sibling scan confirmed no overlap
//   (ma1014 = recharge lane + not-utility guard + round source;
//   monsterAbilityUses/at-will-sentinel = gate helper only). Strengthened:
//   test 2's zero-extra-write census now compares against the first press's
//   captured call count (byte-identical census, not a second constant), and
//   test 4's loose `?? null` uses-map read replaced with a strict store-key
//   census (the stamp is provably the ONLY key touched).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { resolveUtilitySpellCastRow } from './monsterUtilitySpellCast.js';

// B4-5: the stamp's round source — the SYNC cached board (combatData.js
// getCombatSummary); the default null face is the documented cold-cache
// round-1 degrade (the cached-board round face is pinned in ma1014).
vi.mock('./combatData.js', () => ({ getCombatSummary: vi.fn(() => null) }));

const CAMPAIGN = 'test-campaign';

afterEach(() => vi.restoreAllMocks());

// monsters.json verbatim BY NAME (#1086/#1094): Ice Mephit "Fog Cloud".
const MONSTER = 'Ice Mephit 1';
const FOG_ROW = {
  name: 'Fog Cloud',
  description: 'The mephit casts <strong>Fog Cloud</strong>, requiring no spell components and using Charisma as the spellcasting ability.',
  spellcasting_ability: 'Charisma',
  usage: '1/Day',
  uses: 1,
  maxUses: 1,
};
// spells.json verbatim: concentration, "Up to 1 hour" — honest disk duration.
const FOG_SPELL = { name: 'Fog Cloud', level: 1, concentration: true, duration: 'Up to 1 hour' };

// Loud decoy (#948): the mephit's REAL disk sibling "Frost Breath" recharge
// map, spent — must not block the no-recharge fog row and must survive inert.
const RECHARGE_DECOY = { 'Frost Breath': { recharged: false, threshold: 6 } };

function makeDeps({ initialUses = null, extraStore = {} } = {}) {
  const store = { [`${MONSTER}.monsterSpellUses`]: initialUses, ...extraStore };
  return {
    store,
    deps: {
      addEntry: vi.fn(() => Promise.resolve()),
      getRuntimeValue: vi.fn((c, k) => store[`${c}.${k}`] ?? null),
      setRuntimeValue: vi.fn((c, k, v) => { store[`${c}.${k}`] = v; return Promise.resolve(); }),
    },
  };
}

function pressMephit(deps, setPopupHtml = vi.fn()) {
  return resolveUtilitySpellCastRow({
    action: FOG_ROW, spellName: 'Fog Cloud', spell: FOG_SPELL,
    monsterName: MONSTER, campaignName: CAMPAIGN, setPopupHtml, deps,
  });
}

// B4-5: the cast-event stamp writes — filtered by key so the spend-write
// census pins below keep their "no counter invented" intent.
const stampWrites = (deps) => deps.setRuntimeValue.mock.calls.filter(c => c[1] === 'lastSpellCast');

describe('MA-1016 Fog Cloud fresh press — 1/Day spend at resolve, decoys inert, zero-RNG', () => {
  it('spends via one merged campaign-keyed monsterSpellUses write + ordered spend-then-advisory logs; recharge decoy untouched; no zone object fabricated', async () => {
    const { store, deps } = makeDeps({ extraStore: { [`${MONSTER}.monsterRecharge`]: RECHARGE_DECOY } });
    const setPopupHtml = vi.fn();

    const res = await pressMephit(deps, setPopupHtml);

    expect(res).toEqual({ resolved: true, rechargeKey: null }); // gate null: fog carries no recharge
    expect(setPopupHtml).not.toHaveBeenCalled();

    // B4-5: the proceeding press writes TWO campaign-keyed records — the
    // single merged 1/Day spend (MA-0005 recipe: still EXACTLY ONE write
    // under that key) + the cast-event stamp (#789 lastSpellCast shape; the
    // cold board cache degrades the record round to 1).
    const usesWrites = deps.setRuntimeValue.mock.calls.filter(c => c[1] === 'monsterSpellUses');
    expect(usesWrites).toEqual([[MONSTER, 'monsterSpellUses', { 'Fog Cloud': 1 }, CAMPAIGN]]);
    expect(store[`${MONSTER}.monsterSpellUses`]).toEqual({ 'Fog Cloud': 1 });
    // Decoy survivor + census (#948/#1057): recharge economy byte-unchanged,
    // and no fog-zone/duration state invented on the store (§70 = GM's job).
    // B4-5: the census gains ONLY the cast-event record (campaign-keyed).
    expect(store[`${MONSTER}.monsterRecharge`]).toEqual(RECHARGE_DECOY);
    expect(Object.keys(store).sort()).toEqual([`${MONSTER}.monsterRecharge`, `${MONSTER}.monsterSpellUses`, 'campaign.lastSpellCast']);
    expect(stampWrites(deps)).toEqual([[
      'campaign',
      'lastSpellCast',
      { casterName: MONSTER, spellName: 'Fog Cloud', round: 1, timestamp: expect.any(Number) },
      CAMPAIGN,
    ]]);

    // Ordered log tuple, campaign-keyed; consumed-pin honest (#1072/#1154).
    expect(deps.addEntry.mock.calls.map(c => c[0])).toEqual([CAMPAIGN, CAMPAIGN]);
    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    expect(logs[0]).toMatchObject({ type: 'ability_use', characterName: MONSTER, abilityName: 'Fog Cloud' });
    expect(logs[0].description).toBe('Ice Mephit 1 uses Fog Cloud — 1 use spent, 0 left today (resets at dawn, GM-enforced for monsters).');
    // Advisory verbatim: ability-no-DC parenthetical (#218 anti-"DC Unknown"),
    // disk duration — no save DC, no round countdown. §-class banned from the
    // rendered advisory (#656): the engine-absence framing is dropped (the
    // fog obscurement absence is VERIFIED TRUE at current bytes — #640 merits
    // law) and the operational "GM places ... GM-enforced" clauses stay pinned.
    expect(logs[1]).toMatchObject({ type: 'ability_use', characterName: MONSTER, abilityName: 'Fog Cloud' });
    expect(logs[1].description).not.toContain('§');
    expect(logs[1].description).toContain('GM places the fog cloud and adjudicates obscurement and duration');
    expect(logs[1].description).toBe(
      'Ice Mephit 1 casts Fog Cloud via Spellcasting (Charisma). No spell components required. '
      + 'Concentration (Up to 1 hour). GM places the fog cloud and adjudicates obscurement and '
      + 'duration. GM-enforced for monsters.'
    );
  });
});

describe('MA-1016 Fog Cloud exhausted — store-backed latch refuses the re-press (#949)', () => {
  it('double press: first spends, refusal seeded by REAL spend bytes pays popup + fog_cloud_refused log, zero extra write, zero second cast', async () => {
    const { store, deps } = makeDeps();
    const setPopupHtml = vi.fn();

    const first = await pressMephit(deps, setPopupHtml);
    expect(first).toEqual({ resolved: true, rechargeKey: null });
    // B4-5: spend + cast-event stamp — two writes on the proceeding press.
    expect(deps.setRuntimeValue).toHaveBeenCalledTimes(2);
    const writesAfterFirst = deps.setRuntimeValue.mock.calls.length;

    // Latch comes from the spend the real service just wrote, not a hand seed.
    const second = await pressMephit(deps, setPopupHtml);
    expect(second).toEqual({ resolved: false, reason: 'uses-exhausted' });
    expect(setPopupHtml).toHaveBeenCalledTimes(1); // popup from the refusal press only (fresh press paid none)
    expect(setPopupHtml.mock.calls[0][0]).toContain('mc-prerequisite-refusal');
    expect(setPopupHtml.mock.calls[0][0]).toContain('Fog Cloud');
    expect(setPopupHtml.mock.calls[0][0]).toContain('nothing spent'); // #829 shape, cited

    // Zero-write refusal census (#1026): the refusal press adds NOTHING —
    // byte-identical to the first press's two writes (spend + B4-5 stamp),
    // counter 1/1.
    expect(deps.setRuntimeValue.mock.calls.length).toBe(writesAfterFirst);
    expect(stampWrites(deps)).toHaveLength(1);
    expect(store[`${MONSTER}.monsterSpellUses`]).toEqual({ 'Fog Cloud': 1 });

    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    expect(logs.length).toBe(3); // spend + cast + refusal — no second cast record
    expect(logs[2]).toMatchObject({
      type: 'automation',
      automationType: 'fog_cloud_refused',
      characterName: MONSTER,
      abilityName: 'Fog Cloud',
    });
    expect(logs[2].description).toContain('has already used Fog Cloud today (1/Day)');
  });
});

describe('mid-flight double-spend guard (#1136-class fix#79 census — WORSE site: advisory cast log landed post-refuse)', () => {
  it('gate fresh on snapshot but store spent before the spend re-read: refuses uses-exhausted with reason-distinct popup exact bytes, advisory cast record NEVER lands, zero write', async () => {
    // Deterministic single-threaded race: the resolve-time gate read sees
    // fresh; the spendMonsterAbilityUse store re-read sees the preceding
    // click's write ({'Fog Cloud':1}) that landed between the two reads.
    const RACED_WRITE = { 'Fog Cloud': 1 };
    let usesReads = 0;
    const store = {};
    const deps = {
      addEntry: vi.fn(() => Promise.resolve()),
      getRuntimeValue: vi.fn((c, k) => {
        if (k === 'monsterRecharge') return null; // fog carries no recharge
        usesReads += 1;
        return usesReads === 1 ? {} : RACED_WRITE;
      }),
      setRuntimeValue: vi.fn((c, k, v) => { store[`${c}.${k}`] = v; return Promise.resolve(); }),
    };
    const setPopupHtml = vi.fn();
    const guard = vi.spyOn(console, 'error');

    const res = await pressMephit(deps, setPopupHtml);

    expect(res).toEqual({ resolved: false, reason: 'uses-exhausted' });
    expect(usesReads).toBe(2); // fresh gate read, then the refused spend's re-read
    expect(deps.setRuntimeValue).not.toHaveBeenCalled(); // zero burn (#1026)
    expect(guard).toHaveBeenCalledTimes(1); // guard stays loud (audit side already correct, fix#79)
    // Two-defect closure: (1) the refusal now ANSWERS in the UI — reason-
    // distinct 'Already Casting' (#1348), never the gate arm's 'Uses
    // Exhausted' headline, same mc-prerequisite-refusal family cls; and
    // (2) the cast-advisory log NEVER lands for a refused cast.
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith('<div class="mc-prerequisite-refusal"><h3>Already Casting</h3><p>Ice Mephit 1 is already casting Fog Cloud — a preceding click spent the 1/Day use. Fog Cloud refused: no second use spent, no cast resolved. Uses reset at dawn (GM-enforced for monsters).</p></div>');
    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    expect(logs).toHaveLength(1); // refusal audit log ONLY — no advisory cast record
    expect(logs[0]).toMatchObject({ type: 'automation', automationType: 'fog_cloud_refused', abilityName: 'Fog Cloud' });
    expect(logs.some(l => (l.description || '').includes('casts Fog Cloud'))).toBe(false);
  });
});

describe('MA-1016 at-will innate twin — no uses bytes means no gate, honest invisibility advisory', () => {
  // The honest no-uses twin is Faerie Dragon Adult's disk row (BY NAME): the
  // imp twin is cited-only — its real row carries MA-0658 self-buff
  // automation and never routes through this seam.
  const FAERIE = 'Faerie Dragon Adult 1';
  const FAERIE_ROW = {
    name: 'Superior Invisibility',
    description: 'The dragon casts <strong>Greater Invisibility</strong> on itself, requiring no spell components and using the same spellcasting ability as Spellcasting.',
    spellcasting_ability: 'Charisma',
  };
  const FAERIE_SPELL = { name: 'Greater Invisibility', level: 4, concentration: true, duration: 'Up to 1 minute' }; // spells.json verbatim

  it('resolves ungated with ZERO monsterSpellUses write and the invisibility advisory', async () => {
    const store = {};
    const deps = {
      addEntry: vi.fn(() => Promise.resolve()),
      getRuntimeValue: vi.fn((c, k) => store[`${c}.${k}`] ?? null),
      setRuntimeValue: vi.fn((c, k, v) => { store[`${c}.${k}`] = v; return Promise.resolve(); }),
    };
    const setPopupHtml = vi.fn();

    const res = await resolveUtilitySpellCastRow({
      action: FAERIE_ROW, spellName: 'Greater Invisibility', spell: FAERIE_SPELL,
      monsterName: FAERIE, campaignName: CAMPAIGN, setPopupHtml, deps,
    });

    expect(res).toEqual({ resolved: true, rechargeKey: null });
    expect(setPopupHtml).not.toHaveBeenCalled();
    // usesGate null (no uses/maxUses — gate-null leg cited to #1082): no
    // counter invented, no spend, at-will stays free. B4-5: the proceeding
    // at-will cast STILL stamps the cast-event record — the stamp is the
    // ONLY write on this ungated face (zero spend writes).
    const usesWrites = deps.setRuntimeValue.mock.calls.filter(c => c[1] === 'monsterSpellUses');
    expect(usesWrites).toHaveLength(0);
    expect(stampWrites(deps)).toEqual([[
      'campaign',
      'lastSpellCast',
      { casterName: FAERIE, spellName: 'Greater Invisibility', round: 1, timestamp: expect.any(Number) },
      CAMPAIGN,
    ]]);
    // Strict store census: the stamp is the ONLY key the ungated face ever
    // touches — no uses map, no zone/duration state invented on the store.
    expect(Object.keys(store).sort()).toEqual(['campaign.lastSpellCast']);

    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    expect(logs.length).toBe(1); // advisory cast only — no spend log
    // §-class banned from the rendered advisory (#656 stale-confession merits
    // fix, the #640 law — a documented divergence CANNOT sanctify a false
    // claim): the false "no monster-side consumer" claim is corrected — the
    // monster self-buff lane IS the invisibility consumer (te + clock + enders
    // dropped on attack/cast/Enlarge); this advisory cast arms no state. The
    // operational tail stays pinned.
    expect(logs[0].description).not.toContain('§');
    expect(logs[0].description).toContain('engine-consumed on the monster self-buff lane');
    expect(logs[0].description).toBe(
      'Faerie Dragon Adult 1 casts Greater Invisibility via Spellcasting (Charisma). '
      + 'No spell components required. Concentration (Up to 1 minute). Invisibility is '
      + 'engine-consumed on the monster self-buff lane (te + clock armed; enders dropped on '
      + 'attack/cast/Enlarge); this advisory cast arms no state — GM adjudicates the hidden '
      + 'state. GM-enforced for monsters.'
    );
  });
});
