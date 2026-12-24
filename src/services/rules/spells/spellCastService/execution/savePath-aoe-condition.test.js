// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach } from 'vitest';

/* ------------------------------------------------------------------ */
/*  SUT + collaborator mocks (census vs savePath.js REAL imports)      */
/*  savePath.js imports: diceRoller, postCastRiderService,             */
/*  rangeValidation, damageUtils, ./damageCalculation (REAL leaf —     */
/*  computeEmpoweredEvocation is inert for passives-less casters,      */
/*  zero network), ../../maps/spellOverlayService (REAL leaf —         */
/*  getCombatContext is stubbed to an async null here (production      */
/*  export is async and savePath.js:180 awaits it), so                 */
/*  overlayTargetId(null) returns null — the typeof gate at            */
/*  spellOverlayService.js:11-14 — and no fetch ever fires; the        */
/*  overlay/fetch lanes are OWNED by savePath-aoe-damage.test.js).     */
/*  rangeValidation UNMOCKED (duplicate-logic over-mock removed per    */
/*  the savePath-aoe-damage/savePath-aoe-meta precedent: the old mock  */
/*  re-implemented rangeToFeet's regex — fullSpell.range precedence is */
/*  instead proven by the payload.range byte through the REAL leaf).   */
/*  useRuntimeState is mocked for transitive load-safety only          */
/*  (damageCalculation → setRuntimeValue, spellOverlayService/combat   */
/*  Data/rangeCheck → getRuntimeValue).                                */
/*  Collaborator behavior OWNED ELSEWHERE (cited, not re-grown):      */
/*  soulstitch 5-arg tuple + resolution order → savePath-aoe-damage    */
/*  T1 / savePath-aoe-overchannel / savePath-single-target:220;        */
/*  no-dice-at-cast-time → savePath-aoe-damage T1 + savePath-aoe-meta  */
/*  T1; aoeCondition-vs-saveAttackAoe gate routing +                   */
/*  metamagicHeighten/careful discriminant → savePath-aoe-meta;        */
/*  saveType fullSpell→spell rungs (shared :80 chain) + spell.dc       */
/*  TypeError → savePath-aoe-damage T6/T7. THIS FILE owns: the         */
/*  aoeCondition popup schema, the two-entry array-automation find,    */
/*  the grease-only includeCaster grant, the condition-arm innate +1   */
/*  rung, the 'CON' default saveType byte, and the conditionLabel      */
/*  join + raw fail-array pass-through (incl. junk entries).           */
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

/* ------------------------------------------------------------------ */
/*  DISK ROWS — verbatim payload-relevant bytes from                   */
/*  public/data/2024/spells.json (2024 Essentials), re-verified this   */
/*  pass (node census over BOTH rulesets): dc_type is UPPERCASE        */
/*  ('DEX'/'STR'); durations are TEXT bytes, never timestamps; every   */
/*  condition-fail entry on disk is an IDENTICAL {type:X,condition:X}  */
/*  mirror and NO row ships >1 fail entry — the multi-fail/asymmetric  */
/*  probes below are therefore documented synthetic, kill-only.        */
/*  Grease's grease_area_save half authors duration '1_minute'         */
/*  (UNDERSCORE — owner ruling 2026-11-29, pinned in                   */
/*  greaseAreaSaveHandler.handle.test.js Q7); the zone lane, not this  */
/*  popup, consumes that byte — the condition payload's duration is    */
/*  the top-level TEXT byte (SP-024). This suite calls handleSavePath  */
/*  DIRECTLY — index.js/modalSpells.js upstream name gates never       */
/*  intercept this span.                                               */
/* ------------------------------------------------------------------ */

const DISK_GREASE_2024 = {
  name: 'Grease',
  level: 1,
  school: 'Conjuration',
  range: '60 feet',
  duration: '1 minute',
  concentration: false,
  damage: null,
  dc: { dc_type: 'DEX', dc_success: 'none' },
  area_of_effect: { shape: 'square', size: '10-foot' },
  status_effects: ['Prone'],
  automation: [
    {
      type: 'save_only',
      saveType: 'DEX',
      effects: { fail: [{ type: 'prone', condition: 'prone' }] },
    },
    {
      type: 'grease_area_save',
      saveType: 'DEX',
      shape: 'square',
      size: '10-foot',
      conditionInflicted: 'Prone',
      duration: '1_minute',
    },
  ],
};

const DISK_ENTANGLE_2024 = {
  name: 'Entangle',
  level: 1,
  school: 'Conjuration',
  range: '90 feet',
  duration: 'Concentration, up to 1 minute',
  concentration: true,
  damage: null,
  dc: { dc_type: 'STR', dc_success: 'none' },
  area_of_effect: { shape: 'square', size: '20-foot' },
  status_effects: ['Restrained'],
  automation: {
    type: 'save_only',
    saveType: 'STR',
    effects: { fail: [{ type: 'restrained', condition: 'restrained' }] },
  },
};

/* Cast-row mirror (what execution/index.js threads beside fullSpell):
   deliberately range-mismatched vs fullSpell ('90 feet' against the
   disk's '60 feet') so payload.range === 60 proves the fullSpell.range
   || spell.range precedence (savePath.js:184) through the REAL
   rangeToFeet — no mock-call assertion needed. */
function makeCastSpell(overrides = {}) {
  return {
    name: DISK_GREASE_2024.name,
    level: 1,
    school: 'Conjuration',
    range: '90 feet',
    dc: { dc_type: 'DEX', dc_success: 'none' },
    ...overrides,
  };
}

/* Census: the condition arm reads NOTHING off playerStats — the attacker
   name lookup (savePath.js:181) is gated on a non-null combat context
   and the radiant-soul passive deref (:68) on hasDamage — the object
   rides the payload by reference. name + automation.passives kept in
   the savePath-aoe-damage census form. */
function makePlayerStats() {
  return { name: 'TestWizard', automation: { passives: [] } };
}

// Args census vs the handleAoE destructure (savePath.js:176-178) plus
// handleSavePath's mapName (:14) — rollAttack/rollDamage/formula/
// characters/getTargetInfo/overchannelFormula are single-target-only and
// were dropped: the AoE lane must never touch them (savePath-aoe-meta
// precedent).
function makeSavePathArgs(overrides = {}) {
  return {
    spell: makeCastSpell(),
    fullSpell: DISK_GREASE_2024,
    metaCtx: { targetName: 'Goblin' },
    playerStats: makePlayerStats(),
    campaignName: 'test-campaign',
    mapName: null,
    getRuntimeValue: vi.fn(),
    innateSorceryActive: false,
    effectiveDamageType: '',
    spellSaveDc: 17,
    overchannelActive: false,
    overchannelUseCount: 0,
    hasInvisible: false,
    ...overrides,
  };
}

/* ------------------------------------------------------------------ */
/*  Suite                                                              */
/* ------------------------------------------------------------------ */

describe('savePath.js — condition-only AoE save path → aoeCondition modal payload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ships the full aoeCondition popup for the live disk 2024 Grease row: exact schema with no damage/dcSuccess/clock keys, the effects-bearing half of the two-entry array automation, fullSpell.range precedence through the REAL rangeToFeet, SP-024 text duration, innate-sorcery +1 saveDc, and the grease-only includeCaster:true', async () => {
    const args = makeSavePathArgs({
      innateSorceryActive: true,
      hasInvisible: true,
    });

    const result = await handleSavePath(args);

    // Whole-popup strict pin: exact key set — no damage/dcSuccess keys
    // (those live only on the saveAttackAoe arm) and no clock/timestamp
    // keys (SP-024: expiry is the modal's job; it derives the clock from
    // the TEXT duration byte below).
    expect(result).toStrictEqual({
      automationPopup: {
        type: 'modal',
        modalName: 'aoeCondition',
        payload: {
          action: { name: 'Grease', automation: DISK_GREASE_2024.automation },
          playerStats: args.playerStats,
          campaignName: 'test-campaign',
          shape: 'square',
          range: 60, // fullSpell.range beats the mismatched cast-row '90 feet' — REAL rangeToFeet
          duration: '1 minute', // SP-024: top-level TEXT duration rides the payload
          saveType: 'DEX', // disk uppercase byte, first rung of the shared :80 chain
          saveDc: 18, // spellSaveDc 17 + innate-sorcery 1 (:107 — the condition-arm +1 cited by savePath-aoe-meta)
          // Two-entry array automation: the .find(a => a && a.effects) at
          // :192-193 picks the save_only half — the grease_area_save half
          // carries no effects (it owns the recurring zone lane, tested in
          // greaseAreaSaveHandler).
          effects: DISK_GREASE_2024.automation[0].effects.fail,
          conditionLabel: 'prone',
          activeOverlay: null, // null combat context → overlayTargetId(null) → null, no fetch
          metamagicCareful: false,
          metamagicHeighten: true, // hasInvisible ambush fold (:112)
          includeCaster: true, // grease-only grant (:91)
        },
      },
    });
  });

  it('keeps includeCaster:false and the untouched saveDc on a real disk 2024 non-grease condition row (Entangle) — the grease-only caster grant and the innate-sorcery +1 both stay off', async () => {
    const args = makeSavePathArgs({
      fullSpell: DISK_ENTANGLE_2024,
      spell: makeCastSpell({ name: 'Entangle' }),
    });

    const result = await handleSavePath(args);

    expect(result.automationPopup.modalName).toBe('aoeCondition');
    expect(result.automationPopup.payload.includeCaster).toBe(false); // :91 — only 'grease' (lowercased) earns true
    expect(result.automationPopup.payload.saveDc).toBe(17); // :107 innate-off rung on the condition arm
  });

  it('joins condition-or-type bytes into conditionLabel — condition preferred over type, type-only and condition-only entries both join, junk excluded from the label — while the raw fail array rides through verbatim with no pre-filtering', async () => {
    // Synthetic multi-fail probe (kills-only): the disk census (this pass,
    // both rulesets) shows NO row ships >1 fail entry and every disk fail
    // entry is an IDENTICAL {type:X,condition:X} mirror — the asymmetric
    // and junk entries below exist solely to discriminate the :90
    // `e.condition || e.type` fold and its filter(Boolean), and never
    // impersonate a real spell name. Condition keys are canonical
    // conditionUtils.js entries.
    const fail = [
      { type: 'blinded', condition: 'blinded' }, // disk mirror shape
      { condition: 'restrained' }, // type absent → condition rung
      { type: 'charmed', condition: 'frightened' }, // BOTH present → condition wins (kills a type||condition swap)
      { type: 'paralyzed' }, // condition absent → type rung
      { someOtherField: 'value' }, // neither → excluded from the label, survives in effects
    ];
    const args = makeSavePathArgs({
      fullSpell: {
        name: 'Multi Fail Probe',
        level: 1,
        school: 'Enchantment',
        range: '90 feet',
        duration: 'Instantaneous',
        damage: null,
        dc: { dc_type: 'CON', dc_success: 'none' },
        area_of_effect: { shape: 'cone', size: '15-foot' },
        automation: { type: 'save_only', saveType: 'CON', effects: { fail } },
      },
      spell: makeCastSpell({ name: 'Multi Fail Probe', dc: { dc_type: 'CON', dc_success: 'none' } }),
    });

    const result = await handleSavePath(args);

    expect(result.automationPopup.payload.conditionLabel).toBe('blinded, restrained, frightened, paralyzed');
    // No pre-filtering: the junk entry survives inside effects verbatim.
    expect(result.automationPopup.payload.effects).toStrictEqual(fail);
  });

  it("falls back to the uppercase 'CON' default saveType when neither fullSpell.dc nor the cast row carries dc_type (:106 — the condition arm's default byte, asymmetric with the damage arm's 'DEX'; the shared fullSpell→spell rungs of the :80 chain are pinned on the damage arm, savePath-aoe-damage T6)", async () => {
    const result = await handleSavePath(makeSavePathArgs({
      fullSpell: { ...DISK_GREASE_2024, dc: null },
      spell: makeCastSpell({ dc: {} }),
    }));

    expect(result.automationPopup.payload.saveType).toBe('CON');
  });

  /* S298 (owner ruling 2026-12-23, Class C family-extension of S296/S287):
     the Magical Ambush cast-seam signal rides metaCtx into the aoeCondition
     payload — the modal lane's per-creature fold (resolveNpcTarget + the
     player prompt payload) needs it, mirroring the S296 saveAttackAoe
     threading (savePath-aoe-damage T10) exactly. Both ruleset shapes pass
     through BY REFERENCE; HONEST ABSENCE — a caster without the
     magical_ambush passive ships NO key at all (the S287 metaCtx shape), so
     the strict-schema pin above (default metaCtx, no key) stays exact for
     every other condition-only row. */
  it('S298: the magicalAmbush signal rides the condition payload by reference (2024 invisible + 2014 hidden shapes) and stays HONESTLY ABSENT for a caster without the passive', async () => {
    // 2024 leg — the Invisible-condition signal (armed).
    const invisibleSignal = { mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] };
    const inv = await handleSavePath(makeSavePathArgs({
      metaCtx: { targetName: 'Goblin', magicalAmbush: invisibleSignal },
    }));
    expect(inv.automationPopup.modalName).toBe('aoeCondition');
    expect(inv.automationPopup.payload.magicalAmbush).toBe(invisibleSignal); // by reference — the modal folds the SAME object

    // 2014 leg — the per-observer hidden-state signal.
    const hiddenSignal = { mode: 'hidden', armed: false, hiddenFromAll: true, hiddenFrom: [] };
    const hid = await handleSavePath(makeSavePathArgs({
      metaCtx: { targetName: 'Goblin', magicalAmbush: hiddenSignal },
    }));
    expect(hid.automationPopup.payload.magicalAmbush).toBe(hiddenSignal);

    // Honest absence — no passive → no key (one canonical shape per concept;
    // the strict-schema pin above keeps the full key-set exact for every
    // other condition-only row).
    const absent = await handleSavePath(makeSavePathArgs());
    expect('magicalAmbush' in absent.automationPopup.payload).toBe(false);
  });
});