// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:27:56
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/* ------------------------------------------------------------------ */
/*  SUT + collaborator mocks (census vs savePath.js REAL import graph) */
/*  savePath.js imports: diceRoller (NEVER rolled on the AoE lane —   */
/*  mocked as bare vi.fn so an accidental cast-time roll is caught by  */
/*  not.toHaveBeenCalled, not absorbed by a stubbed total),            */
/*  postCastRiderService.triggerSculptSpells + ./damageCalculation */
/*  (REAL leaf — its computeEmpoweredEvocation pulls                   */
/*  getEmpoweredEvocationFeatures/IntModifier from postCastRiderService */
/*  and setRuntimeValue from useRuntimeState, so those mock exports are */
/*  graph-required, not decoration),                                   */
/*  ../../../combat/rangeValidation (UNMOCKED: pure leaf — its only    */
/*  import rangeCheck was already loaded transitively via              */
/*  spellOverlayService → mapsService; the old mock re-implemented     */
/*  rangeToFeet's regex — duplicate-logic over-mock removed),          */
/*  damageUtils.getCombatContext (stubbed ASYNC — the production       */
/*  export is async and savePath.js:180 AWAITS it; every mock return   */
/*  below is a PROMISE (mockResolvedValue/async factory) so the awaited */
/*  contract is exercised — a sync shape here once masked the           */
/*  missing-await bug),                                                 */
/*  ../../maps/spellOverlayService (REAL leaf — overlay/fetch faces     */
/*  OWNED HERE per #1489 deferral; savePath-aoe-condition.test.js:12    */
/*  delegates overlay targeting to this file). fetch is stubbed global  */
/*  per test — the service's URL bytes and catch/!ok containment are    */
/*  asserted at this seam, never mocked out.                            */
/*  DEAD mocks removed (#1484/#1485 dead-module-mock instances #4/#5):  */
/*  logService, viciousMockeryService — verified line-by-line neither   */
/*  is in this span's import graph.                                     */
/*                                                                      */
/*  Owners cited (not re-grown):                                        */
/*  - innate-sorcery +1, dc_success VALUE map (numeric 0/0.5), ??       */
/*    explicit-null precedence, metamagicHeighten/metamagicCareful      */
/*    discrimination → savePath-aoe-meta;                               */
/*  - overchannel suffix/flags → savePath-aoe-overchannel;              */
/*  - CLA-120 INT fold → savePath-aoe-empowered-evocation;              */
/*  - condition-only popup AND the 2024 {shape,size-string} keys of     */
/*    :30 → savePath-aoe-condition (its keystone pins shape:'square'    */
/*    off a real 2024 disk row); this file pins the 5e {type,size-      */
/*    number} side via T1;                                              */
/*  - roll lane / soulstitch throw-catch → savePath-single-target;      */
/*  - radiantSoulChaMod SIGNED producer gate (Q13 — zero-floor removed) */
/*    → THIS file (payload bytes); pre-baked fold → damageCalculation;  */
/*    zone repeats → zone quad; magic missile → helpers-magicMissile;   */
/*  - rangeToFeet's own byte table (null/''/'Self' → null, '150 feet'   */
/*    → 150) → rangeValidation.test.js; this file pins only the         */
/*    savePath-owned fullSpell.range||spell.range chain (:184);         */
/*  - fetchSpellOverlays' failsafe table ([] on non-ok/reject/non-      */
/*    array, zero-fetch guard, log-once) →                               */
/*    services/maps/spellOverlayService.test.js T2/T3; this file pins   */
/*    the savePath seam: payload.activeOverlay bytes, the exact         */
/*    console.error diagnostic, and awaited-context-before-network.     */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../postCastRiderService.js', () => ({
  triggerSculptSpells: vi.fn(() => Promise.resolve()),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => null),
}));

const { handleSavePath } = await import('./savePath.js');
const { rollExpression, rollExpressionMaximized } = await import('../../../../dice/diceRoller.js');
const { getCombatContext } = await import('../../../combat/damageUtils.js');
const { triggerSculptSpells } = await import('../../postCastRiderService.js');

/* ------------------------------------------------------------------ */
/*  DISK ROW — verbatim keys the span reads, copied from               */
/*  public/data/spells.json (5e). Census notes: dc_type is UPPERCASE   */
/*  on disk BOTH rulesets; the 5e row carries area_of_effect           */
/*  {type:'sphere', size:20 NUMERIC} (the 2024 twin's {shape,          */
/*  size-STRING} keys ride the SAME :30 line — that face is pinned     */
/*  off real 2024 disk rows in savePath-aoe-condition, not re-grown).  */
/*  Fireball carries NO automation key on either disk, so the damage   */
/*  lane routes on the truthy-damage gate (:169/:194).                 */
/*  damage_at_character_level exists on disk only for SINGLE-target    */
/*  rows — the AoE rung at :165 is code-supported, disk-virgin, pinned */
/*  as such in T5 (not a fabricated disk shape).                       */
/*  This suite calls handleSavePath DIRECTLY — upstream name gates      */
/*  (index.js/modalSpells.js) never intercept this span.                */
/* ------------------------------------------------------------------ */

const DISK_FIREBALL_5E = {
  name: 'Fireball',
  level: 3,
  school: 'Evocation',
  range: '150 feet',
  duration: 'Instantaneous',
  concentration: false,
  damage: { damage_type: 'Fire', damage_at_slot_level: { 3: '8d6', 4: '9d6', 5: '10d6', 6: '11d6', 7: '12d6', 8: '13d6', 9: '14d6' } },
  dc: { dc_type: 'DEX', dc_success: 'half' },
  area_of_effect: { type: 'sphere', size: 20 },
};

/* The exact saveAttackAoe payload key-set (savePath.js:126-147).
   Note: NO duration key on the damage popup — duration TEXT rides only
   the condition-only popup (savePath.js:105). NO clock anywhere. */
const SAVE_ATTACK_AOE_KEYS = [
  'action', 'activeOverlay', 'campaignName', 'damage', 'damageType', 'dcSuccess',
  'empoweredEvocationIntMod', 'metamagicCareful', 'metamagicHeighten',
  'overchannelActive', 'overchannelSpellLevel', 'overchannelUseCount', 'playerStats',
  'radiantSoulChaMod', 'range', 'saveDc', 'saveType', 'shape',
];

function makePlayerStats() {
  // Span reads only playerStats.name (attacker lookup :181, radiant-soul
  // deref :70) and automation.passives (:68). Nothing else, so nothing else.
  return { name: 'TestWizard', automation: { passives: [] } };
}

function makeSavePathArgs(overrides = {}) {
  return {
    spell: DISK_FIREBALL_5E,
    fullSpell: DISK_FIREBALL_5E,
    metaCtx: {},
    playerStats: makePlayerStats(),
    campaignName: 'test-campaign',
    mapName: null,
    getRuntimeValue: vi.fn(() => undefined),
    innateSorceryActive: false,
    effectiveDamageType: 'Fire',
    spellSaveDc: 17,
    overchannelActive: false,
    overchannelUseCount: 0,
    hasInvisible: false,
    ...overrides,
  };
}

/* fetch sentinel: ok:false default so an UNEXPECTED fetch (from a
   non-overlay test) returns [] harmlessly — every non-overlay test then
   asserts fetchSpy was not called at all, so the sentinel can never
   mask a regression. Direct-path-mock-before-first-action (#1475/76). */
const fetchSpy = vi.fn();

/* ------------------------------------------------------------------ */
/*  KILL MATRIX (M-table)                                              */
/*  M1  shape normalize shape||type (:30)                → T1 (2024    */
/*      {shape,…} face → savePath-aoe-condition keystone)              */
/*  M2  slot-level exact hit (:51)                       → T5-r1       */
/*  M3  highestBelow fallback (:55)                      → T5-r2       */
/*  M4  firstKey fallback (:60)                          → T5-r3       */
/*  M5  spell.damage source rung (:165)                  → T5-r4       */
/*  M6  damage_at_character_level rung (:165)            → T5-r5       */
/*  M7  '0' truthy-string ladder survivor + hasDamage (:169) → T5-r6   */
/*  M8  payloadDamage '0' default (:171)                 → T5-r6       */
/*  M9  slotLevel = metaCtx?.slotLevel || spell.level (:185) → T1      */
/*  M10 saveType chain fullSpell→spell→'DEX' (:80/:138)  → T1,T7       */
/*  M11 dcSuccess ?? chain — undefined falls the rung (:84; explicit-  */
/*      null precedence owned by savePath-aoe-meta:381)  → T7          */
/*  M12 dc-less cast → #1494 loud-guard decline (:115 deref surface) → T8 */
/*  M13 rangeToFeet chain fullSpell.range||spell.range (:184) → T1,T6  */
/*  M14 attacker name→targetName lookup (:181)            → T3-r4      */
/*  M15 overlayTargetId prefix gate (:42-43)              → T3-r2/3    */
/*  M16 overlays.find(o=>o.id) + miss→null (:45)          → T2,T3-r1   */
/*  M17 fetch URL bytes incl. /spell-overlay?campaign=    → T2 (encode- */
/*      byte-exact face owned by spellOverlayService.test.js T2)       */
/*  M18 fetch reject containment: catch→[]+console.error  → T4         */
/*  M19 !response.ok early-return [] (console untouched)  → T4         */
/*  M20 metamagicCareful || false default (:142; truthy-passthrough +  */
/*      falsy-default faces owned by savePath-aoe-meta:397-413) → T1   */
/*  M21 soulstitch selection is single-target-only — never leaks into  */
/*      the AoE payload (:18-26/:34/:37)                → T1 (armed)   */
/*  M22 dice NOT rolled at cast time — modal rolls per target → T1     */
/*  M23 hardcoded action.automation:{} on damage popup (:127) → T1     */
/*  M24 radiantSoulChaMod SIGNED producer gate (:75-79) → T9           */
/* ------------------------------------------------------------------ */

describe('savePath.js — damageful AoE save path → saveAttackAoe payload + overlay/fetch seam', () => {
  let consoleSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getCombatContext.mockResolvedValue(null);
    triggerSculptSpells.mockImplementation(() => Promise.resolve());
    fetchSpy.mockImplementation(() => Promise.resolve({
      ok: false,
      json: () => Promise.resolve({ overlays: [] }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /* ---------------------------------------------------------------- */
  /*  T1 — keystone: REAL 5e disk Fireball → complete payload,          */
  /*  exact key-set, identity refs, zero dice rolled at cast time, and  */
  /*  a NON-EMPTY soulstitch selection armed so the exact key-set       */
  /*  doubles as the no-leak proof (CLA-321: the selection is consumed  */
  /*  by the single-target lane only — savePath-single-target owns its  */
  /*  roll context). Kills M1,M9,M10,M13,M20,M21,M22,M23 + envelope.    */
  /* ---------------------------------------------------------------- */
  it('ships the full saveAttackAoe payload for the REAL disk 5e Fireball: uppercase DEX byte, half-on-save dcSuccess, raw dice (never rolled here), exact key-set, identity refs — and discards an armed non-empty soulstitch selection', async () => {
    // Arm the chooser selection NON-EMPTY: the AoE lane must drop it —
    // the exact key-set below is the leak proof (M21).
    triggerSculptSpells.mockResolvedValue(['Choice A', 'Choice B']);
    const args = makeSavePathArgs();
    const playerStats = args.playerStats;

    const result = await handleSavePath(args);

    expect(result.automationPopup.type).toBe('modal');
    expect(result.automationPopup.modalName).toBe('saveAttackAoe');
    const payload = result.automationPopup.payload;

    // Exact key-set — no fabricated keys, no duration clock text
    // (duration rides only the condition popup), no soulstitch leak.
    expect(Object.keys(payload).sort()).toEqual(SAVE_ATTACK_AOE_KEYS);

    expect(payload).toStrictEqual({
      action: { name: 'Fireball', automation: {}, spell: DISK_FIREBALL_5E },
      playerStats,
      campaignName: 'test-campaign',
      shape: 'sphere', // 5e disk byte is {type:'sphere'} — normalized by :30
      range: 150, // REAL rangeToFeet('150 feet'), unmocked leaf
      damage: '8d6', // slotLevel fallback to spell.level=3 (:185)
      damageType: 'Fire',
      radiantSoulChaMod: 0, // no radiant_soul passive on disk caster
      empoweredEvocationIntMod: 0, // gate empty via mocked rider service
      saveType: 'DEX', // disk UPPERCASE passthrough (case-trail #1457)
      saveDc: 17,
      dcSuccess: 'half', // the half-damage-on-save key — exists on THIS popup, none on the condition popup (#1489)
      activeOverlay: null, // combat context is null → no overlay, no fetch
      metamagicCareful: false, // || false default byte (:142)
      metamagicHeighten: false, // fix#358 (#1464) flip: strict boolean — !! folds false||undefined to false (was undefined pre-fix, :143)
      overchannelActive: false,
      overchannelUseCount: 0,
      overchannelSpellLevel: 3,
    });

    // Identity — the modal edits the real objects, not copies.
    expect(payload.action.spell).toBe(DISK_FIREBALL_5E);
    expect(payload.playerStats).toBe(playerStats);
    // M23: damage popup bakes automation:{} (savePath.js:127) — unlike
    // the condition popup which passes fullSpell.automation through (:97).

    // M22: dice canon — savePath ships the RAW expression; the modal
    // rolls per target. Nothing rolls at cast resolution here.
    expect(rollExpression).not.toHaveBeenCalled();
    expect(rollExpressionMaximized).not.toHaveBeenCalled();

    // Collaborator tuples: getCombatContext keyed by campaign; soulstitch
    // fires first with the exact 5-arg tuple (#1480 ordered-tap form) and
    // its non-empty result touches nothing else on this lane.
    expect(getCombatContext.mock.calls).toEqual([['test-campaign']]);
    expect(triggerSculptSpells.mock.calls).toEqual([[DISK_FIREBALL_5E, {}, playerStats, 'test-campaign', null]]);
    expect(fetchSpy).not.toHaveBeenCalled(); // no overlay target → no network
  });

  /* ---------------------------------------------------------------- */
  /*  T2 — overlay-hit face (#1489 deferral: overlay + fetch faces      */
  /*  OWNED HERE, delegated by savePath-aoe-condition.test.js:12).      */
  /*  REAL spellOverlayService; fetch stubbed at the seam.              */
  /* ---------------------------------------------------------------- */

  it('overlay-hit: fetches /spell-overlay?campaign=<name> once, in order after the awaited getCombatContext Promise settles, and ships the matched overlay by reference', async () => {
    const args = makeSavePathArgs({
      fullSpell: { ...DISK_FIREBALL_5E, area_of_effect: { type: 'cone', size: 60 } },
    });
    const matched = { id: 'abc123', name: 'Test Overlay' };
    // PROMISE return mirrors production's async getCombatContext — the
    // awaited shape (savePath.js:180) must resolve the attacker row.
    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'TestWizard', targetName: 'overlay-abc123' }],
    });
    fetchSpy.mockImplementation(() => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ overlays: [{ id: 'zzz999', name: 'Other' }, matched] }),
    }));

    const result = await handleSavePath(args);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('/spell-overlay?campaign=test-campaign');
    expect(result.automationPopup.payload.activeOverlay).toBe(matched); // find-by-id, by reference
    // Combat-context stamp must resolve BEFORE the network tap (:180-182).
    expect(getCombatContext.mock.invocationCallOrder.at(-1)).toBeLessThan(fetchSpy.mock.invocationCallOrder.at(-1));
  });

  /* T3 — miss ladder: savePath's own attacker lookup (:181) + prefix    */
  /* gate + find-miss (resolveActiveOverlay :41-46 is savePath's COPY of */
  /* the service's getCurrentOverlayTarget — covered here, not there).   */
  it('overlay-miss ladder: unmatched id, plain target, null context, and attacker-not-in-creatures all ship activeOverlay:null (fetch fired only past the prefix gate)', async () => {
    const rows = [
      { label: 'id-not-in-fetch', ctx: { creatures: [{ name: 'TestWizard', targetName: 'overlay-missing' }] }, expectFetch: 1, expected: null },
      { label: 'plain-target', ctx: { creatures: [{ name: 'TestWizard', targetName: 'Goblin' }] }, expectFetch: 0, expected: null },
      { label: 'null-combat-context', ctx: null, expectFetch: 0, expected: null },
      { label: 'attacker-not-in-creatures', ctx: { creatures: [{ name: 'SomeoneElse', targetName: 'overlay-abc123' }] }, expectFetch: 0, expected: null },
    ];

    for (const row of rows) {
      getCombatContext.mockResolvedValue(row.ctx);
      fetchSpy.mockImplementation(() => Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ overlays: [{ id: 'abc123', name: 'Test Overlay' }] }),
      }));

      const result = await handleSavePath(makeSavePathArgs());

      expect(result.automationPopup.modalName, row.label).toBe('saveAttackAoe');
      expect(result.automationPopup.payload.activeOverlay, row.label).toEqual(row.expected);
      expect(fetchSpy.mock.calls.length, row.label).toBe(row.expectFetch);
      fetchSpy.mockClear();
    }
  });

  /* T4 — failure containment AT THIS SEAM: the cast survives a network */
  /* failure and ships activeOverlay:null; the exact console.error       */
  /* diagnostic is asserted nowhere else (service test T3 counts it).    */
  it('fetch-failure containment: rejection yields activeOverlay:null WITH the service console.error byte; ok:false yields null WITHOUT logging (distinct early-return)', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'TestWizard', targetName: 'overlay-abc123' }],
    });

    // Row 1: network rejection → spellOverlayService catch → [] + console.error once.
    // The cast SURVIVES the network failure (payload still ships) — the
    // failsafe table itself is owned by spellOverlayService.test.js T3.
    fetchSpy.mockImplementation(() => Promise.reject(new Error('Network down')));
    const rejected = await handleSavePath(makeSavePathArgs());
    expect(rejected.automationPopup.payload.activeOverlay).toBeNull();
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy.mock.calls[0][0]).toBe('[spellOverlayService] Failed to fetch spell overlays:');
    expect(consoleSpy.mock.calls[0][1]).toBeInstanceOf(Error);

    // Row 2: !response.ok → early-return [] BEFORE any catch → silence.
    consoleSpy.mockClear();
    fetchSpy.mockImplementation(() => Promise.resolve({ ok: false, json: () => Promise.resolve({ overlays: [] }) }));
    const notOk = await handleSavePath(makeSavePathArgs());
    expect(notOk.automationPopup.payload.activeOverlay).toBeNull();
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  /* ---------------------------------------------------------------- */
  /*  T5 — damage-expression ladder (resolveAoeDamageExpression +      */
  /*  source chain), payload.damage exact bytes only. dc_success       */
  /*  /hasDamage ROUTING is owned by savePath-aoe-meta (cited).        */
  /* ---------------------------------------------------------------- */

  it('resolves payload.damage through the full ladder — exact slot, highest-below, first-key, spell-source, disk-virgin character-level rung, and the "0" truthy survivor', async () => {
    const rows = [
      { label: 'exact slot 4 = disk upcast byte', fullSpell: DISK_FIREBALL_5E, metaCtx: { slotLevel: 4 }, expected: '9d6' },
      { label: 'highestBelow: gap at slot 4 picks 8d6', fullSpell: { ...DISK_FIREBALL_5E, damage: { damage_type: 'Fire', damage_at_slot_level: { 3: '8d6', 5: '12d6' } } }, metaCtx: { slotLevel: 4 }, expected: '8d6' },
      { label: 'firstKey when every level is above slot 3', fullSpell: { ...DISK_FIREBALL_5E, damage: { damage_type: 'Fire', damage_at_slot_level: { 5: '12d6' } } }, metaCtx: { slotLevel: 3 }, expected: '12d6' },
      { label: 'spell.damage source rung when fullSpell carries no ladder', fullSpell: { ...DISK_FIREBALL_5E, damage: { damage_type: 'Fire' } }, spell: { ...DISK_FIREBALL_5E, damage: { damage_at_slot_level: { 3: '6d6' } } }, expected: '6d6' },
      { label: 'character-level rung (code ladder, disk-virgin for AoE)', fullSpell: { ...DISK_FIREBALL_5E, damage: { damage_type: 'Fire', damage_at_character_level: { 1: '3d6', 5: '8d6' } } }, metaCtx: { slotLevel: 5 }, expected: '8d6' },
    ];

    for (const row of rows) {
      const result = await handleSavePath(makeSavePathArgs({
        fullSpell: row.fullSpell,
        spell: row.spell || DISK_FIREBALL_5E,
        metaCtx: row.metaCtx || {},
      }));
      expect(result.automationPopup.payload.damage, row.label).toBe(row.expected);
    }

    // M7/M8 — the string '0' is TRUTHY at the ladder (:51 returns it),
    // hasDamage flips false (:169), and with no fail-effects automation
    // it still ships saveAttackAoe carrying the literal '0' byte (modal
    // renders zero).
    const zero = await handleSavePath(makeSavePathArgs({
      fullSpell: { ...DISK_FIREBALL_5E, damage: { damage_type: 'Fire', damage_at_slot_level: { 3: '0' } } },
    }));
    expect(zero.automationPopup.modalName).toBe('saveAttackAoe');
    expect(zero.automationPopup.payload.damage).toBe('0');
  });

  /* ---------------------------------------------------------------- */
  /*  T6 — payload.range through the REAL rangeToFeet leaf (unmocked): */
  /*  the savePath-owned fullSpell.range||spell.range chain only — the  */
  /*  leaf's own byte table is unit-owned by rangeValidation.test.js.   */
  /* ---------------------------------------------------------------- */

  it('threads payload.range through the REAL rangeToFeet: fullSpell.range falls back to spell.range, and both-null collapses to null', async () => {
    const fallback = await handleSavePath(makeSavePathArgs({
      fullSpell: { ...DISK_FIREBALL_5E, range: null },
      spell: { ...DISK_FIREBALL_5E }, // range '150 feet' on the spell rung
    }));
    expect(fallback.automationPopup.payload.range).toBe(150);

    const bothNull = await handleSavePath(makeSavePathArgs({
      fullSpell: { ...DISK_FIREBALL_5E, range: null },
      spell: { ...DISK_FIREBALL_5E, range: null },
    }));
    expect(bothNull.automationPopup.payload.range).toBe(null);
  });

  /* ---------------------------------------------------------------- */
  /*  T7 — saveType rungs on THIS popup (fullSpell→spell→hardcoded     */
  /*  'DEX' default) + no case normalization. The dc_success VALUE map  */
  /*  and ?? explicit-null precedence are owned by savePath-aoe-meta —  */
  /*  not re-grown here.                                                */
  /* ---------------------------------------------------------------- */

  it('threads saveType through the fullSpell→spell→default chain: lowercase spell-rung passthrough with no case normalization, and the hardcoded uppercase DEX default with dcSuccess key-present-undefined', async () => {
    const spellRung = await handleSavePath(makeSavePathArgs({
      fullSpell: { ...DISK_FIREBALL_5E, dc: null },
      spell: { ...DISK_FIREBALL_5E, dc: { dc_type: 'con', dc_success: 'half' } },
    }));
    expect(spellRung.automationPopup.payload.saveType).toBe('con'); // no case normalization (:80) — case trail #1457
    expect(spellRung.automationPopup.payload.dcSuccess).toBe('half');

    const defaults = await handleSavePath(makeSavePathArgs({
      fullSpell: { ...DISK_FIREBALL_5E, dc: null },
      spell: { ...DISK_FIREBALL_5E, dc: {} },
    }));
    expect(defaults.automationPopup.payload.saveType).toBe('DEX'); // hardcoded uppercase fallback byte (#1476 disk-case gold; the condition arm's 'CON' twin → savePath-aoe-condition)
    expect(defaults.automationPopup.payload.dcSuccess).toBe(undefined); // implicit-undefined, key still present
    expect('dcSuccess' in defaults.automationPopup.payload).toBe(true);
  });

  /* ---------------------------------------------------------------- */
  /*  T8 — #1494 guard-first decline on the AoE arm (adjudication       */
  /*  2026-12-27 #22 — the handleSingleTargetSave twin guard shape, at  */
  /*  the AoE dispatch seam): a dc-less cast declines loudly (null),    */
  /*  never a raw TypeError. The fixture carries the spell's level so   */
  /*  the #1080 slot-level entry guard passes — THIS pin owns the dc    */
  /*  face (M12), which the slot-level guard does not cover.            */
  /* ---------------------------------------------------------------- */

  it('#1494 guard-first decline: a spell.dc-absent cast refuses loudly (null) — no TypeError, no popup, no combat-context/overlay work', async () => {
    const result = await handleSavePath(makeSavePathArgs({
      fullSpell: { ...DISK_FIREBALL_5E, dc: null },
      spell: { name: 'Fireball', level: 3 },
    }));
    expect(result).toBeNull(); // house decline shape: falsy → hub falls through to post-cast triggers
    expect(consoleSpy).toHaveBeenCalledTimes(1); // guard must be loud BEFORE refusing
    expect(consoleSpy.mock.calls[0][0]).toMatch(/no save dc on spell or fullSpell/);
    expect(consoleSpy.mock.calls[0][1]).toBe('Fireball');
    // Guard precedes every AoE side effect — no combat context, no overlay fetch.
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // #1080 Class A (B5-13 no-fallback law — slot-level family): the retired
  // two-face chains (handleAoE slotLevel / buildSingleTargetSaveContext
  // overchannelSpellLevel) fabricated `undefined` onto a corrupt row; the
  // handleSavePath entry guard now refuses a level-less spell row LOUDLY
  // (null — the #1494 seam shape) before any trigger/popup build. The old
  // `spell: {}` face crashed raw at the dc deref instead; the T8 pin above
  // now covers the level-carrying dc-less row with the same loud #1494
  // decline (no raw-crash face remains).
  it('#1080 slot-level guard: a level-less spell row refuses loudly (null) with zero trigger/popup writes', async () => {
    const result = await handleSavePath(makeSavePathArgs({
      fullSpell: { ...DISK_FIREBALL_5E, dc: null },
      spell: {},
    }));
    expect(result).toBeNull();
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(String(consoleSpy.mock.calls[0][0])).toContain('slot level is missing');
    expect(triggerSculptSpells).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  /* ---------------------------------------------------------------- */
  /*  T9 — Q13 signed-fold producer (resolveRadiantSoulChaMod :71-81): */
  /*  the armed radiant_soul passive's CHA mod ships SIGNED on the      */
  /*  payload — the zero-floor is REMOVED (owner ruling 2026-12-19: no  */
  /*  "minimum of 0" clause in the book). The modal consumer gates      */
  /*  NONZERO (SaveAttackAoeModal.jsx:637/:1826 twins) and folds ' - N' */
  /*  onto the stamped target's roll; a 0 scalar stays byte-inert.      */
  /*  Kills M24.                                                        */
  /* ---------------------------------------------------------------- */
  it('Q13 signed fold: the armed producer ships the SIGNED CHA mod — negative rides the payload (never clamps), zero/absent/latched/type-mismatch stay 0', async () => {
    const armed = (cha) => ({
      name: 'TestCelestial',
      abilities: cha === undefined ? [] : [{ name: 'Charisma', bonus: cha }],
      automation: { passives: [{ type: 'radiant_soul', hasAutomation: true, damageTypes: ['Fire', 'Radiant'] }] },
    });

    // Negative CHA rides SIGNED — pre-fix the Math.max(0,…) floor clamped this to 0 and
    // the modal's NONZERO gate stayed byte-inert (the adder was silently forfeited).
    const neg = await handleSavePath(makeSavePathArgs({ playerStats: armed(-2) }));
    expect(neg.automationPopup.payload.radiantSoulChaMod).toBe(-2);

    // Positive control — unchanged byte.
    const pos = await handleSavePath(makeSavePathArgs({ playerStats: armed(3) }));
    expect(pos.automationPopup.payload.radiantSoulChaMod).toBe(3);

    // Deny gates — every non-folding face still ships 0 (the modal stays byte-inert):
    // zero mod, absent Charisma ability, once-per-turn latch already burned, damage-type mismatch.
    const zero = await handleSavePath(makeSavePathArgs({ playerStats: armed(0) }));
    expect(zero.automationPopup.payload.radiantSoulChaMod).toBe(0);
    const absent = await handleSavePath(makeSavePathArgs({ playerStats: armed(undefined) }));
    expect(absent.automationPopup.payload.radiantSoulChaMod).toBe(0);
    const latched = await handleSavePath(makeSavePathArgs({
      playerStats: armed(-2),
      getRuntimeValue: vi.fn(() => true), // _radiantSoul_TestCelestial_oncePerTurn already burned
    }));
    expect(latched.automationPopup.payload.radiantSoulChaMod).toBe(0);
    const mismatch = await handleSavePath(makeSavePathArgs({
      playerStats: armed(-2),
      effectiveDamageType: 'Cold', // damageTypes [Fire, Radiant] — no Cold
    }));
    expect(mismatch.automationPopup.payload.radiantSoulChaMod).toBe(0);

    // Class A flip (modifier-laundering family): the absent-Charisma face (passive ARMED) is
    // CORRUPT — the producer now REFUSES LOUDLY (console.error naming the defect) while still
    // shipping 0 (the adder is forfeited and the modal's NONZERO carrier gate stays
    // byte-inert). The finite faces (neg/pos/zero) and the gate-false deny rows
    // (latched/mismatch) stay console-silent.
    expect(consoleSpy.mock.calls.some(c => String(c[0]).includes('Radiant Soul CHA adder refused'))).toBe(true);
  });

  /* ---------------------------------------------------------------- */
  /*  T10 — S296 (owner ruling 2026-12-23, Class C family-extension of  */
  /*  S287): the Magical Ambush cast-seam signal rides metaCtx into the  */
  /*  saveAttackAoe payload BY REFERENCE — the picker lane's per-        */
  /*  creature fold needs the SAME object. savePath never branches on    */
  /*  the signal's CONTENTS (the 2024 invisible vs 2014 hidden legs are */
  /*  one truthy-gated spread line — a single leg kills it), and         */
  /*  HONEST ABSENCE for a passive-less caster is already killed by T1's */
  /*  exact 18-key toStrictEqual (no magicalAmbush key there).          */
  /* ---------------------------------------------------------------- */
  it('S296: the magicalAmbush signal rides the saveAttackAoe payload by reference — the modal folds the SAME object (absent-key honesty is T1 key-set proof)', async () => {
    const invisibleSignal = { mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] };
    const result = await handleSavePath(makeSavePathArgs({ metaCtx: { magicalAmbush: invisibleSignal } }));
    expect(result.automationPopup.modalName).toBe('saveAttackAoe');
    expect(result.automationPopup.payload.magicalAmbush).toBe(invisibleSignal); // by reference — the modal folds the SAME object
  });
});