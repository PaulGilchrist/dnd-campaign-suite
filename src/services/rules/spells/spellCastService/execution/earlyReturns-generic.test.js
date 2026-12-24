// @maintained-by-ai 2026-12-11
/* ------------------------------------------------------------------ */
/*  GENERIC automation lane — the REAL-join suite                      */
/*                                                                     */
/*  Unit under test: executeSpellCast's early-chain generic arm        */
/*  (index.js:984-:990) + its post-cast merge (:1008), with the REAL   */
/*  triggerSpells.js gate / handleGenericAutomation running here —     */
/*  consumers who mock that seam elsewhere need this join (#1350       */
/*  sole-owner method).                                                */
/*                                                                     */
/*  Ownership map — do NOT duplicate here:                             */
/*   - triggerSpells.test.js — :455 gate truth table, :462 arity-5     */
/*     tuple + 4-key action envelope (direct lane, "direct owner")     */
/*   - index.generic-metaCtx.test.js — :680/:933 fold, env boundary,   */
/*     falsy-collapse, caller purity (mocked gate)                     */
/*   - earlyReturns-modal.test.js — per-arm (:391-:739) envelopes AND  */
/*     per-arm post-cast-block-once (expectNoPostCastOrPaths, all 8    */
/*     arms); arm payload precedence rides the shared merge            */
/*   - execution-post-cast-lanes.cla389.test.js — merged rider block   */
/*     BODY (exact tuples, ascending order) + :599 payload precedence  */
/*     (picker outranks surge / payload-less surrenders)               */
/*   - execution-post-cast.test.js — :771 tail rider census, sanctuary */
/*     census, save-lane-before-riders ascending order, tail surge     */
/*     identity                                                        */
/*                                                                     */
/*  This file keeps what ONLY the real join proves:                    */
/*   1. Disk census — every row of both rulesets routed exactly per    */
/*      its disk bytes (exact consumed/declined lists) AND zero        */
/*      post-cast bypass (#1470): surge + riderSaves once per cast.    */
/*   2. Consumed-cast :712 contract — popup verbatim + false-byte      */
/*      metaCtx fold + damage/save lane bypass (bypass census here is  */
/*      delegated BY index.generic-metaCtx.test.js:379).               */
/*   3. Consumed-null cast + caller-opts threading through the join.   */
/*   4. Gate-decline fall-through (Entangle reaches the save lane).    */
/*   5. The :680 metamagicHeighten stamp riding the real envelope.     */
/*                                                                     */
/*  Fixtures are REAL disk rows (#1455/57/58/68 fabricated-shape ban): */
/*  automation.effects is an object on every disk row — never an       */
/*  array — and resolveSpellDamageWithTypes runs REAL so lane routing  */
/*  matches production (#1468). No timers, no clocks.                  */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

/* ------------------------------------------------------------------ */
/*  Mocks — dependencies of execution/index.js, EXCEPT triggerSpells.js */
/*  and core/spellDamageUtils.js which run REAL (see header).          */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((_playerName, _key, _campaignName) => undefined),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
  checkCompelledDuelAttackExpiry: vi.fn(),
}));

vi.mock('../../../features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../rules/spells/postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(() => Promise.resolve()),
  triggerPostCastAllyHeals: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../../features/smiteOfProtectionService.js', () => ({
  triggerSmiteOfProtection: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../features/inspiringSmiteService.js', () => ({
  triggerInspiringSmite: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../features/primalCompanionSpellShareService.js', () => ({
  triggerPrimalCompanionSpellShare: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../features/wildMagicSurgeService.js', () => ({
  triggerWildMagicSurge: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../../rules/spells/postCastRiderService.js', () => ({
  triggerBewitchingMagic: vi.fn(() => Promise.resolve()),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve()),
  triggerSpellThief: vi.fn(() => Promise.resolve()),
  triggerSculptSpells: vi.fn(() => Promise.resolve()),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../../../automation/handlers/spells/sanctuaryHandler.js', () => ({
  endSanctuary: vi.fn(),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => null),
}));

vi.mock('../../../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../features/silenceService.js', () => ({
  getSilenceSource: vi.fn(() => null),
  isCreatureInSilenceZone: vi.fn(() => false),
}));

vi.mock('../../../features/friendsService.js', () => ({
  endFriendsOnHostileAction: vi.fn(),
  // full-disk census reaches the REAL handleFriends trigger (triggerSpells.js) —
  // mock surface must cover its production import or the cast throws at the seam.
  triggerFriends: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
}));

vi.mock('../../../features/confusionService.js', () => ({
  triggerConfusion: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  markFortifiedHealthUsedIfGranted: vi.fn(),
  resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
  hasHealingMaximizationForTarget: vi.fn(() => false),
  hasRerollHealingOnes: vi.fn(() => false),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 5, rolls: [5] })),
  rollExpressionMaximized: vi.fn(() => ({ total: 8, rolls: [8] })),
  applyHealingRerollOnes: vi.fn(() => ({ displayRolls: [5], originalRolls: [5] })),
}));

vi.mock('./helpers.js', () => ({
  refundSpellBreakerSlot: vi.fn(),
  applyHexEffects: vi.fn(),
  applyPowerWordHealToTarget: vi.fn(),
  applyPowerWordKillToTarget: vi.fn(),
  triggerArcaneWard: vi.fn(() => Promise.resolve()),
  triggerDispelMagic: vi.fn(() => Promise.resolve()),
  triggerExpertDivination: vi.fn(() => Promise.resolve(null)),
  applyRegenerateSpell: vi.fn(),
  executeMagicMissile: vi.fn(() => Promise.resolve()),
}));

vi.mock('./blockChecks.js', () => ({
  checkGlobeOfInvulnerability: vi.fn(() => Promise.resolve(null)),
  checkForcecageBlocked: vi.fn(() => Promise.resolve(null)),
  checkBlockedBySpellcastingBuff: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./modalSpells.js', () => ({
  handlePowerWordHeal: vi.fn(() => Promise.resolve({ handled: false })),
  handlePowerWordKill: vi.fn(() => Promise.resolve({ handled: false })),
  handleMassSuggestion: vi.fn(() => ({ handled: false })),
  handleCalmEmotions: vi.fn(() => ({ handled: false })),
  handleHypnoticPatternEarly: vi.fn(() => ({ handled: false })),
  handleConfusionEarly: vi.fn(() => ({ handled: false })),
  handleShapechange: vi.fn(() => ({ handled: false })),
  handleFear: vi.fn(() => ({ handled: false })),
  handleConjureVolley: vi.fn(() => ({ handled: false })),
  handleSilence: vi.fn(() => ({ handled: false })),
  handleSleep: vi.fn(() => ({ handled: false })),
  handleColorSpray: vi.fn(() => ({ handled: false })),
}));

vi.mock('./savePath.js', () => ({
  handleSavePath: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./noSavePath.js', () => ({
  handleNoSavePath: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./damageCalculation.js', () => ({
  computeRange: vi.fn(() => ({})),
  computeEmpoweredEvocation: vi.fn(() => ({ empEvocFormula: null })),
  computeBlessedStrikes: vi.fn((_, formula) => formula),
  computeRadiantSoul: vi.fn((_, __, ___, ____, formula) => formula),
  computeOverchannel: vi.fn(() => ({ overchannelFormula: null, overchannelActive: false, overchannelUseCount: 0 })),
}));

vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

/* ------------------------------------------------------------------ */
/*  SUT import after mocks                                             */
/* ------------------------------------------------------------------ */

import { executeSpellCast } from './index.js';

/* ------------------------------------------------------------------ */
/*  Mock references — only what THIS file asserts on                   */
/* ------------------------------------------------------------------ */

const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { executeHandler, checkCompelledDuelAttackExpiry } = await import('../../../../automation/index.js');
const { triggerWildMagicSurge } = await import('../../../features/wildMagicSurgeService.js');
const { triggerPostCastRiderSaves } = await import('../../../../rules/spells/postCastRiderService.js');
const { handleSavePath } = await import('./savePath.js');
const { handleNoSavePath } = await import('./noSavePath.js');
const { computeRange } = await import('./damageCalculation.js');

/* ------------------------------------------------------------------ */
/*  Test-data factories (REAL disk rows, cloned — disk JSON modules   */
/*  are shared and applyPsychicComponentReduction may mutate)          */
/* ------------------------------------------------------------------ */

function diskRow(name, dataset) {
  const row = dataset.find(s => s.name === name && s.automation && s.automation.type);
  if (!row) throw new Error(`disk row missing: ${name} (fabricated fixture guard)`);
  return cloneDeep(row);
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: {
      spellCastingAbility: 'Intelligence',
      toHit: 9,
      saveDc: 17,
      modifier: 5,
    },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
    ...overrides,
  };
}

const POPUP = Object.freeze({ type: 'popup', payload: { automation: true } });

function makeOpts(playerStats, extra = {}) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats,
    getTargetInfo: async () => ({ name: 'Goblin' }),
    campaignName: 'test-campaign',
    mapName: 'test-map',
    characters: [],
    ...extra,
  };
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('executeSpellCast — generic automation lane (real triggerSpells join: :710 consumption / :712 merge)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue([]);
    // clearAllMocks keeps implementations — re-arm the declined surge default so
    // a test that armed a surge popup cannot leak into later lanes.
    triggerWildMagicSurge.mockResolvedValue(null);
    // lookupFullSpell (index.js:170) fetches the disk dataset — serve the same
    // real JSON so no test ever hits the network and fullSpell stays disk-truth.
    globalThis.fetch = vi.fn(async (url) => ({
      ok: true,
      json: async () => (url.includes('/2024/') ? spells2024 : spells5e),
    }));
  });

  /* ---------------------------------------------------------------- */
  /*  Disk census — routing contract + zero-bypass in one sweep.      */
  /*  Counts pinned as of the 2026-12-22 disk state.                  */
  /* ---------------------------------------------------------------- */

  it('routes EVERY disk row of BOTH rulesets exactly per its disk bytes (exact consumed/declined lists) and NEVER bypasses the post-cast block — surge + riderSaves exactly once per cast (#1470 CLOSED, fix#121(a))', async () => {
    // Declines are the SERVICE_HANDLED-name rows (real triggerSpells.js set)
    // and the effects.fail rows. Exact list, not just counts, so a disk row
    // silently gaining/losing generic consumption fails loudly. History:
    // fix#132 (#1483/#1472) moved 'Regenerate' consumed->declined in BOTH
    // editions (the shield routes disk-byte casts past the :710 dispatch to
    // the live applyRegenerateSpell arm); 2024 'Grease' left this census on
    // 2026-11-19 (its disk row became the two-entry array [save_only,
    // grease_area_save] — the gate's `!row.automation.type` screen skips
    // array rows and the cast face rides the savePath condition-only lane);
    // WW1 (W-WALK owner sanction 2026-11-30) added 'Wind Walk' to consumed
    // in BOTH editions (sanctioned automation.type 'wind_walk' now on both
    // disk rows, HANDLER_MAP registers wind_walk); the 2026-12-03 owner
    // Data-Authority ruling deleted the 5e 'Commune' row's bogus
    // {type:'shield'} automation (book: lv5 ritual divination, no AC effect)
    // — 5e consumed 44->43, Commune now casts through the plain
    // no-automation face. The D1 data change (2026-12-20) then stripped the
    // {type:'hypnotic_pattern'} automation from the 'Symbol' row in BOTH
    // rulesets — Symbol left the consumed counts (5e 43->42, 2024 78->77)
    // WITHOUT joining the declined lists: a row with no automation.type is
    // counted in neither bucket (the :349 screen gates declinedNames on it).
    // Fixpass #1092's Class B data correction (landed 2026-12-22) ADDED the
    // {type:'death_ward'} automation block to the 2024 'Death Ward' row —
    // the row carried no automation before, so it counted in neither bucket
    // and cast through the plain no-automation face. With the block on disk
    // the screen routes it through the generic lane (death_ward is registered
    // in HANDLER_MAP, automation/index.js:331): 2024 consumed 77->78. #1092's
    // module-based sibling enumeration never reached this DATA-consuming pin —
    // fixpass #1120 completes its migration (no-legacy law: fixtures move
    // WITH the data change, never left as regression-protectors of the old
    // disk shape).
    // Fixpass #1129's S44 Class B data correction (landed 2026-12-22) then
    // ADDED the {type:'circle_of_power'} automation block to the 2024 'Circle
    // of Power' row (PHB'24 p.250, aura-of-purity mirror; the row carried no
    // automation before, so it counted in neither bucket) — circle_of_power
    // is registered in HANDLER_MAP (automation/index.js:513): 2024 consumed
    // 78->79. #1129's own census scan looked for pins READING that row, but
    // this census consumes EVERY row generically — a generic full-file census
    // is data-consuming by construction. #1133's out-of-fence sentinel run
    // caught the stale pin ("expected 79 to be 78"); fixpass #1135 migrates
    // it (no-legacy law: fixtures move WITH the data change).
    // Fixpass #1145's B4 sub-option-damage schema (landed 2026-12-22) then
    // ADDED the {type:'prismatic_spray'} automation block to the 5e
    // 'Prismatic Spray' row (the 2024 twin's proven shape — SP-092/#1046/
    // #1049 lane — with the 5e book formula '10d6'; the row's typeless
    // damage{damage_at_slot_level:{7:'10d6'}} face retired to null in the
    // same change, mirroring the 2024 twin) — the row carried no automation
    // before, so it counted in neither bucket and cast through the typeless
    // generic save lane. With the block on disk the screen routes it through
    // the generic lane (prismatic_spray is registered in HANDLER_MAP,
    // automation/index.js:586): 5e consumed 42->43. Same generic
    // full-file-census mechanics as #1129/#1135 — this census consumes EVERY
    // row generically, so the pin moves WITH the data change. 2024 consumed
    // stays 79 (the #1145 2024-side edits — the Bigby's-Hand→Arcane-Hand
    // rename, the 5d8 ladder completion, the Conjure-Celestial 6d12
    // correction — add NO automation block; the two fence-roster additions
    // are cast-lane consumption, invisible to this routing census).
    // Fixpass #1176's S59[a] Class B data completion (landed 2026-12-22)
    // then ADDED the 5e 'Circle of Power' ROW ITSELF (the 5e dataset carried
    // no such row — a genuine completeness gap; 2014 PHB p.221, Paladin-only,
    // multi-source verified) WITH the {type:'circle_of_power'} automation
    // block (type / duration / auraRange 30 — the 2024 twin's proven shape,
    // the 5e Holy-Aura mirror) — the row did not exist before, so it counted
    // in neither bucket. circle_of_power is registered in HANDLER_MAP
    // (automation/index.js:509): 5e consumed 43->44. Same generic
    // full-file-census mechanics as #1129/#1135/#1145 — this census consumes
    // EVERY row generically, so the pin moves WITH the data change. 2024
    // consumed stays 79 (the #1176 2024-side edit — the Resistance row's
    // damageTypes [] -> the book-true 11-type menu, PHB'24 p.312 — fills an
    // EXISTING automation.type 'damage_reduction' block; it adds NO new
    // automation row, so it is invisible to this routing census).
    // Fixpass #1179's S118 Class B data completion (landed 2026-12-22)
    // then ADDED the 5e 'Aura of Purity' ROW ITSELF (the 5e dataset carried
    // no such row — a genuine completeness gap; 2014 PHB p.216, Cleric+
    // Paladin, multi-source verified) WITH the {type:'aura_of_purity'}
    // automation block (the 2024 twin's proven shape — resistanceTypes
    // ['poison'] + the 7-condition saveAdvantageConditions list; the gate
    // lane's bare-disk forward + #1131's validate-first require BOTH faces,
    // so a prose-only row would cast INERT — the #1092 Death Ward shape) —
    // the row did not exist before, so it counted in neither bucket.
    // aura_of_purity is registered in HANDLER_MAP (automation/index.js:506):
    // 5e consumed 44->45. Same generic full-file-census mechanics as
    // #1129/#1135/#1145/#1176 — this census consumes EVERY row generically,
    // so the pin moves WITH the data change. 2024 consumed stays 79 (the
    // #1179 2024-side edit — the Imprisonment row's saveDc 'ability' ->
    // 'spell_save_dc', the book's general spell-save-DC rule — fills an
    // EXISTING automation.type 'imprisonment' block; it adds NO new
    // automation row, so it is invisible to this routing census).
    // Fixpass #1206's S126 data correction (landed 2026-12-23) then
    // REMOVED the {type:'protection_from_energy', damageTypes, target,
    // casting_time} faces from the 2024 'Stone Skin' row's automation —
    // leaving ONLY {duration:'Concentration, up to 1 hour'}, mirroring the
    // 5e 'Stoneskin' twin's duration-only typeless block (#1143's landed
    // shape; same spell, same handler — the confirm lane stamps the B/P/S
    // trio + the type as constants and reads the row for duration ONLY,
    // useCustomHandlers.js:377). The row LEFT the consumed counts
    // (2024 79->78) WITHOUT joining the declined lists: a row with no
    // automation.type is counted in neither bucket (the Symbol precedent
    // above). The removal IS the fix: the generic lane's type gate
    // (triggerSpells.js:515) now DECLINES the row, so the consumer-less
    // protectionFromEnergy_target_selection dead-end — #1143 follow-on F2's
    // live 2024 fall-through key — is unreachable from it. Same generic
    // full-file-census mechanics as #1129/#1135/#1145/#1176/#1179 — this
    // census consumes EVERY row generically, so the pin moves WITH the
    // data change.
    // Fixpass #1263 census (S228, built on #1257 §3's landed data work): #1257
    // REMOVED the 5e 'Sleep' row's dc+automation markers-only (2014 PHB p.276
    // — HP-pool model, NO save; the removed block was a verbatim copy of the
    // 2024 block), so the row no longer carries automation.type ⇒ counted in
    // NEITHER bucket (the Symbol precedent above; same mechanism as #1206's
    // Stone Skin). S247 FACE 2 (owner ruling 2026-12-23) IMPLEMENTED the HP-pool
    // model: the row is now consumed by the handleSleep modal arm (its 5e no-dc
    // HP-pool face) with zero generic dispatch (the violation check below covers
    // it) — the GM-adjudicated cast is RETIRED. The 2024 'Sleep' row keeps automation+effects.fail ⇒
    // stays in DECLINED_2024 (the generic gate's effects.fail guard declines
    // it; that lane rides the handleSleep modal).
    // #1264: the 5e Color Spray row's fabricated dc+automation were REMOVED (2014
    // book: no save — 6d10 HP pool; the block was a verbatim copy of the 2024 row),
    // so it LEFT the declined list — a row with no automation.type is counted in
    // NEITHER bucket (same mechanism as the #1263 Sleep census above). S292 WIRED
    // the HP-pool model: the row is now consumed by the handleColorSpray modal arm
    // (its 5e no-dc HP-pool face — producer bytes pinned by
    // modalSpells.colorSpray.test.js, hub reachability by earlyReturns-modal.test.js)
    // with zero generic dispatch (the violation check below covers it) — the cast
    // formerly ended at the noSavePath no-op (#946's GM-adjudicated honest state),
    // now RETIRED. In THIS lane the producer stays a declined mock, so the census
    // counts are unchanged (no automation.type ⇒ NEITHER bucket).
    const DECLINED_5E = ['Dominate Monster', 'Entangle', "Irresistible Dance", 'Regenerate', "Resilient Sphere"].sort();
    const DECLINED_2024 = ['Arms of Hadar', 'Color Spray', 'Entangle', "Otiluke's Resilient Sphere", "Otto's Irresistible Dance", 'Regenerate', 'Sleep'].sort();
    const EXPECTED = [
      { rules: undefined, rows: spells5e, consumed: 45, declined: DECLINED_5E },
      { rules: '2024', rows: spells2024, consumed: 78, declined: DECLINED_2024 },
    ];

    // Row-level anomalies collect into `violations` and fail once at the end
    // with the offending row names — a 175-row sweep must not fail blind on
    // the first hit.
    const violations = [];
    let castCount = 0;

    for (const { rules, rows, consumed: expectedConsumed, declined: expectedDeclined } of EXPECTED) {
      const playerStats = makePlayerStats(rules ? { rules } : {});
      let ruleConsumed = 0;
      const declinedNames = [];

      for (const row of rows) {
        vi.clearAllMocks(); // clears calls only — factory declined-defaults stay armed
        executeHandler.mockResolvedValue(POPUP);
        triggerWildMagicSurge.mockResolvedValue(null);
        getRuntimeValue.mockReturnValue([]);
        const spell = cloneDeep(row);

        try {
          await executeSpellCast(spell, { targetName: 'Goblin' }, makeOpts(playerStats));
        } catch (e) {
          violations.push(`${rules || '5e'}/${row.name}: threw ${e?.message}`);
          continue;
        }
        castCount++;

        // Routing classification: triggerSpells.js:459 passes
        // `automation: spell.automation` BY REFERENCE, and only the exact
        // :456-461 envelope { name, spell, automation, metaCtx } counts as
        // :710 consumption — real SERVICE-name handlers (dominate/flesh-to-
        // stone family) also dispatch through executeHandler but add their
        // own keys (spellSlotLevel etc). Identity, not call presence.
        const genericDispatches = executeHandler.mock.calls.filter(([a]) =>
          a && a.automation === spell.automation && a.name === row.name
          && Object.keys(a).join('|') === 'name|spell|automation|metaCtx');
        const label = `${rules || '5e'}/${row.name}`;

        if (row.automation && row.automation.type) {
          if (genericDispatches.length === 1) ruleConsumed++;
          else if (genericDispatches.length === 0) declinedNames.push(row.name);
          else violations.push(`${label}: ${genericDispatches.length} generic dispatches (expected 0 or 1)`);
        } else if (genericDispatches.length > 0) {
          violations.push(`${label}: dispatched with no automation.type on disk`);
        }

        // Zero-bypass (#1470): every exit lane (early chain :1008, no-damage
        // :1017, marked-target :1024, auto-miss :1048, save-path :1056, tail)
        // threads the post-cast rider block exactly once — the #1470 signature
        // is a zero-surge cast, and it names itself in `violations`. Only
        // blocked casts (slot unpaid) may skip the block; every guard is
        // declined-null in this lane, so zero skips are legal.
        if (triggerWildMagicSurge.mock.calls.length !== 1) {
          violations.push(`${label}: surge calls=${triggerWildMagicSurge.mock.calls.length}`);
        }
        if (triggerPostCastRiderSaves.mock.calls.length !== 1) {
          violations.push(`${label}: riderSaves calls=${triggerPostCastRiderSaves.mock.calls.length}`);
        }
      }

      expect(ruleConsumed, `${rules || '5e'} consumed census`).toBe(expectedConsumed);
      expect(declinedNames.sort(), `${rules || '5e'} declined list`).toEqual(expectedDeclined);
    }

    expect(violations).toEqual([]);
    // Every disk row cast, both rulesets — runtime count, not a retype.
    expect(castCount).toBe(spells5e.length + spells2024.length);
  });

  /* ---------------------------------------------------------------- */
  /*  Consumed-cast contract — the :712 face + lane bypass            */
  /* ---------------------------------------------------------------- */

  it('a consumed generic cast returns the handler popup verbatim at :712, carries the false-byte metaCtx fold through the real join, and bypasses every downstream damage/save lane', async () => {
    executeHandler.mockResolvedValue(POPUP);
    const spell = diskRow('Barkskin', spells5e);

    const result = await executeSpellCast(spell, { targetName: 'Goblin' }, makeOpts(makePlayerStats()));

    // :710 envelope contract: { automationPopup: <handlerResult verbatim> }.
    expect(result).toEqual({ automationPopup: POPUP });
    expect(result.automationPopup).toBe(POPUP);
    expect(executeHandler).toHaveBeenCalledTimes(1);
    // The :680/:933 fold ships the explicit false byte over the caller's
    // metaCtx (the true-byte ride is pinned below; the fold itself + caller
    // purity live in index.generic-metaCtx.test.js).
    expect(executeHandler.mock.calls[0][0].metaCtx).toEqual({ targetName: 'Goblin', metamagicHeighten: false });
    // Downstream damage/save lanes never run for a consumed cast. (The
    // post-cast block DOES run — fix#121(a) :1008 merge; censused per-row
    // above, block body owned by execution-post-cast-lanes.cla389.test.js.)
    expect(computeRange).not.toHaveBeenCalled();
    expect(handleSavePath).not.toHaveBeenCalled();
    expect(handleNoSavePath).not.toHaveBeenCalled();
    expect(checkCompelledDuelAttackExpiry).not.toHaveBeenCalled();
  });

  it('consumes the cast even when the handler returns null — resolves undefined, and the real-flow :462 arity-5 tuple threads the caller opts verbatim to executeHandler', async () => {
    executeHandler.mockResolvedValue(null);
    const playerStats = makePlayerStats({ rules: '2024' });
    const characters = [{ name: 'Goblin' }];
    const spell = diskRow('Arcane Vigor', spells2024);

    const result = await executeSpellCast(spell, { targetName: 'Goblin' }, makeOpts(playerStats, { characters }));

    // `r.result || undefined` — consumed, no popup, undefined resolution
    // (real triggerSpells collapses the null handler result to bare {handled:true}).
    expect(result).toBeUndefined();
    // Real :462 tuple: (action, playerStats, campaignName, mapName, characters).
    const call = executeHandler.mock.calls[0];
    expect(call).toHaveLength(5);
    expect(call[0].automation).toBe(spell.automation);
    expect(call[1]).toBe(playerStats);
    expect(call[2]).toBe('test-campaign');
    expect(call[3]).toBe('test-map');
    expect(call[4]).toBe(characters);
  });

  /* ---------------------------------------------------------------- */
  /*  Decline falls through — the contrast case                        */
  /* ---------------------------------------------------------------- */

  it('a REAL :455 gate decline is not a swallow — the Entangle (effects.fail) cast falls through to the save lane', async () => {
    // #1264 migration: the 5e Color Spray row's fabricated dc+automation were REMOVED
    // (2014 book: no save — 6d10 HP pool; the block was a verbatim copy of the 2024
    // row), so the 5e effects.fail decline pin moves to Entangle — the 5e row whose
    // book-true effects.fail shape (save_only/STR + restrained, dc STR) survives.
    // Same mechanism: gate decline → save-lane fall-through (Entangle carries dc).
    const spell = diskRow('Entangle', spells5e);

    await executeSpellCast(spell, { targetName: 'Goblin' }, makeOpts(makePlayerStats()));

    expect(executeHandler).not.toHaveBeenCalled(); // gate declined — no generic dispatch
    expect(handleSavePath).toHaveBeenCalledTimes(1); // the cast proceeds as if the gate were absent
  });

  /* ---------------------------------------------------------------- */
  /*  CLA-219 stamped metaCtx rides the REAL envelope                  */
  /* ---------------------------------------------------------------- */

  it('forwards the stamped metamagicHeighten + the S287 magicalAmbush signal (magical_ambush passive + Invisible condition — the 2024 leg) through the REAL :710 join into the handler envelope', async () => {
    executeHandler.mockResolvedValue(POPUP);
    getRuntimeValue.mockImplementation((who, key) =>
      (key === 'activeConditions' && who === 'TestWizard') ? ['invisible'] : []);
    // S287: the Invisible-condition discriminant is the 2024 leg (the 2014 leg
    // keys the hidden state — pinned in index.magicalAmbushTransport.test.js).
    const playerStats = makePlayerStats({
      rules: '2024',
      automation: { passives: [{ type: 'passive_rule', effect: 'magical_ambush' }] },
    });
    const spell = diskRow('Barkskin', spells5e);

    await executeSpellCast(spell, { targetName: 'Goblin' }, makeOpts(playerStats));

    const [action] = executeHandler.mock.calls[0];
    // Stamped at the chokepoint and carried by the real triggerSpells
    // envelope — a handler that loses the stamp would silently mis-heighten.
    // The S287 additive signal rides beside it (exact bytes). (The
    // discriminants + Command-lane echo live in index.magicalAmbushTransport.test.js;
    // caller purity in index.generic-metaCtx.test.js.)
    expect(action.metaCtx).toEqual({
      targetName: 'Goblin',
      metamagicHeighten: true,
      magicalAmbush: { mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] },
    });
  });
});