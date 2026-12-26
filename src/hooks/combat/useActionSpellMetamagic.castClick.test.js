// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Lane: handleActionSpellDamageClick (spell-damage cast click) in
// useActionSpellMetamagic. Authority for: the damage-click dispatch
// (non-sorcerer immediate cast — known-spell sizing at the row's chosen slot
// level else the spell's printed level; the unknown attack's no-spell shape
// is pinned by the category-law test below — plus the Charter Class A
// validate-first refusal of a corrupt level-less row), the sorcerer
// metamagic queue population (psionic truth table), the queued cast's target
// threading at confirm, showCastPopup's sink routing for automationPopup-
// wrapped results, and the castNoSpellAttack envelope (no fabricated level;
// the S300 data-driven _featureMagical thread).
//
// Covered by sibling lanes here (NOT re-tested): top-level (unwrapped)
// castResult routing, unknown-modal discard and the setModalState-less
// fallback (modalRouting), confirm payment/metaCtx/pending-clearing and the
// queued lane's S304 payment seam (confirm), skip logging (skip),
// spell-attack-click dispatch, sizing, forcedMode/Lucky folds and the
// attack lane's queued-action twin (attackClick), AoE modal population and
// guards (aoeClick), no-pending no-ops and base API (useActionSpellMetamagic
// .test.js), the attack lane's unpaid refusal (s293-unpaid-refusal).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useActionSpellMetamagic } from './useActionSpellMetamagic.js';
import {
  makeHookProps,
  makeAttack,
  makeSpell,
  makeNonSorcererStats,
  makePlayerStats,
  setupBeforeEach,
} from './useActionSpellMetamagic.test-utils.js';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

// Faithful metaCtx carry — the REAL prepareSpellCast copies its input metaCtx
// (`metaCtx: { ...metaCtx }`, spellPreparationService.js:1633), so the S304
// seam's stamps ride into executeSpellCast's metaCtx exactly as in production.
// A dropping mock would hide the seam.
vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn((spell, metaCtx) => Promise.resolve({ modifiedSpell: { ...spell }, metaCtx: { ...metaCtx } })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
  executeSpellCast: vi.fn(() => Promise.resolve(null)),
}));

// ── Helpers ──────────────────────────────────────────────────────────────────

async function services() {
  const prepare = await import('../../services/rules/spells/spellPreparationService.js');
  const cast = await import('../../services/rules/spells/spellCastService.js');
  return { prepareSpellCast: prepare.prepareSpellCast, executeSpellCast: cast.executeSpellCast };
}

// Seeds the mocked psionic detectors so each test declares its own truth table
// (setupBeforeEach's clearAllMocks keeps mockReturnValue, so reset explicitly).
async function setPsionic(isPsionic, hasSorcery) {
  const { isPsionicSpell, hasPsionicSorcery } = await import('../../services/rules/spells/metamagicRules.js');
  isPsionicSpell.mockReturnValue(isPsionic);
  hasPsionicSorcery.mockReturnValue(hasSorcery);
}

// Renders the hook and clicks the spell-damage lane once.
async function clickDamage(propsOverrides = {}, attackOverrides = {}) {
  const props = makeHookProps(propsOverrides);
  const { result } = renderHook(() => useActionSpellMetamagic(props));
  const attack = makeAttack(attackOverrides);
  await act(async () => {
    await result.current.handleActionSpellDamageClick(attack);
  });
  return { props, result, attack };
}

describe('useActionSpellMetamagic - castClick (handleActionSpellDamageClick)', () => {
  setupBeforeEach();
  beforeEach(async () => {
    await setPsionic(false, false);
    // Deterministic default: a test that does not stage a cast result sees
    // null — never another test's leaked mockResolvedValue (clearAllMocks
    // keeps implementations across tests in a file).
    const { executeSpellCast } = await services();
    executeSpellCast.mockResolvedValue(null);
  });

  // ── Non-sorcerer: immediate cast (castKnownSpell) ─────────────────────────
  // Known-spell sizing (fixpass#348 family): the row's chosen slot level wins,
  // else the spell's PRINTED level — the production row shape (rows never
  // stamp spellLevel; the makeAttack fixture is the only stamper) sizes at
  // the spellbook entry's level. The UNKNOWN-attack face (no-spell shape,
  // level 0) is pinned more strongly by the category-law test below.

  it('casts immediately for a non-sorcerer at the row-first slot level, falling back to the spell printed level — and never queues', async () => {
    const { prepareSpellCast, executeSpellCast } = await services();
    const { isFreeCastAuthorized } = await import('../../services/rules/spells/spellPreparationService.js');

    for (const [spellLevel, expectedLevel] of [[5, 5], [undefined, 3]]) {
      prepareSpellCast.mockClear();
      executeSpellCast.mockClear();
      isFreeCastAuthorized.mockClear();
      const { result } = await clickDamage({
        playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell()] } }),
      }, { spellLevel });

      // The sized level rides BOTH pipeline faces and the level-keyed
      // free-cast gate (mastery/arcanum/ritual grants key on it).
      expect(prepareSpellCast.mock.calls[0][0].level, `spellLevel=${spellLevel}`).toBe(expectedLevel);
      expect(executeSpellCast.mock.calls[0][0].level, `spellLevel=${spellLevel}`).toBe(expectedLevel);
      expect(isFreeCastAuthorized, `spellLevel=${spellLevel}`).toHaveBeenCalledWith(
        'TestWizard', 'Fireball', expectedLevel,
        expect.objectContaining({ name: 'TestWizard' }), 'test-campaign',
      );
      // Immediate cast never queues metamagic for non-sorcerers.
      expect(result.current.pendingActionMetamagic).toBeNull();
    }
  });

  // ── Charter Class A (B5-13 no-fallback law): the validate-first guards ────
  // A corrupt row carrying NO slot level anywhere (attack.spellLevel and
  // spell.level both null) is refused loudly BEFORE any payment or cast —
  // zero writes, on both damage-lane faces.

  it('a corrupt row with NO slot level anywhere refuses loudly with zero writes — both damage-lane faces', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { prepareSpellCast, executeSpellCast } = await services();

    const corruptSpell = makeSpell({ level: undefined });
    const faces = [
      ['non-sorcerer immediate face (castKnownSpell)', makeNonSorcererStats({ spellAbilities: { spells: [corruptSpell] } })],
      ['sorcerer queue face (resolveSpellDamage)', makePlayerStats({ spellAbilities: { spells: [corruptSpell] } })],
    ];
    for (const [label, playerStats] of faces) {
      consoleSpy.mockClear();
      prepareSpellCast.mockClear();
      executeSpellCast.mockClear();
      const { result } = await clickDamage({ playerStats }, { spellLevel: undefined });

      expect(consoleSpy, label).toHaveBeenCalledWith(expect.stringContaining('slot level is missing'));
      expect(prepareSpellCast, label).not.toHaveBeenCalled();
      expect(executeSpellCast, label).not.toHaveBeenCalled();
      expect(result.current.pendingActionMetamagic, label).toBeNull();
    }
    consoleSpy.mockRestore();
  });

  // ── showCastPopup: automationPopup-wrapped result routing (CLA-389) ───────

  it.each([
    // wildMagicSurge is a real key in the shared MODAL_STATE_KEYS map — an
    // unknown modalName is discarded with console.error by routeCastModal.
    ['popup', { type: 'popup', payload: '<div>Spell cast!</div>' }, 'setPopupHtml', '<div>Spell cast!</div>'],
    ['modal', { type: 'modal', modalName: 'wildMagicSurge', payload: { featureName: 'Wild Magic Surge', mode: 'roll' } },
      'setModalState', { wildMagicSurgeModal: { featureName: 'Wild Magic Surge', mode: 'roll' } }],
  ])('routes an automationPopup-wrapped %s result into %s, never the other sink', async (_label, automationPopup, sink, expectedArg) => {
    const { executeSpellCast } = await services();
    executeSpellCast.mockResolvedValue({ automationPopup });
    const setPopupHtml = vi.fn();
    const setModalState = vi.fn();

    await clickDamage({
      setPopupHtml,
      setModalState,
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    });

    const sinks = { setPopupHtml, setModalState };
    expect(sinks[sink]).toHaveBeenCalledWith(expectedArg);
    const other = sink === 'setPopupHtml' ? setModalState : setPopupHtml;
    expect(other).not.toHaveBeenCalled();
  });

  // ── Target-info threading (buildCtx → getTargetInfo) ─────────────────────

  it('threads buildCtx targetName into executeSpellCast getTargetInfo, null when absent', async () => {
    const { executeSpellCast } = await services();

    for (const [targetName, expected] of [['Orc B', { name: 'Orc B' }], [undefined, null]]) {
      executeSpellCast.mockClear();
      const buildCtx = vi.fn(async () => (targetName ? { targetName } : {}));

      await clickDamage({
        playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
        buildCtx,
      });

      const ctx = executeSpellCast.mock.calls[0][2];
      expect(await ctx.getTargetInfo()).toEqual(expected);
    }
  });

  // ── Sorcerer: queue population from the damage click ──────────────────────

  it('queues pendingActionMetamagic for a sorcerer, flagging psionic only when spell and sorcery agree', async () => {
    // Truth table for isPsionicSpell × hasPsionicSorcery; psionicCost is the
    // spell level when both are true (CLA-271 popup flags the checkbox later).
    const cases = [
      { psionic: false, sorcery: false, isPsionic: false, cost: 0 },
      { psionic: true, sorcery: true, isPsionic: true, cost: 3 },
      { psionic: true, sorcery: false, isPsionic: false, cost: 0 },
      { psionic: false, sorcery: true, isPsionic: false, cost: 0 },
    ];

    for (const c of cases) {
      await setPsionic(c.psionic, c.sorcery);
      const { result } = await clickDamage({
        playerStats: makePlayerStats({ spellAbilities: { spells: [makeSpell()] } }),
      });

      const pending = result.current.pendingActionMetamagic;
      expect(pending, `psionic=${c.psionic} sorcery=${c.sorcery}`).not.toBeNull();
      expect(pending.spellName).toBe('Fireball');
      expect(pending.spellLevel).toBe(3);
      // #1171 (S91 F2) pin flip — the retired `attack.castingTime || 'Action'`
      // tail was a fabrication into an INERT field (zero consumers). The
      // makeAttack fixture's castingTime is a deletion falsifier: the value
      // exists on the attack row and provably no longer rides the pending.
      expect(pending).not.toHaveProperty('castingTime');
      expect(pending.isPsionic).toBe(c.isPsionic);
      expect(pending.psionicCost).toBe(c.cost);
    }
  });

  // ── Sorcerer: the queued cast's target threading at confirm ───────────────
  // (showCastPopup from the queued confirm is modalRouting's; pending-clearing
  // and payment are confirm's — this pin owns the queued action's OWN
  // getTargetInfo closure on the damage lane.)

  it('threads buildCtx targetName through the queued damage-lane cast at confirm — queue-only until then', async () => {
    const { executeSpellCast } = await services();
    const buildCtx = vi.fn(async () => ({ targetName: 'Dragon D' }));

    const { result } = await clickDamage({
      buildCtx,
      playerStats: makePlayerStats({ spellAbilities: { spells: [makeSpell()] } }),
    });
    expect(result.current.pendingActionMetamagic).not.toBeNull();
    expect(executeSpellCast).not.toHaveBeenCalled();

    await act(async () => {
      result.current.handleActionMetamagicConfirm({ totalCost: 0, options: [] });
    });

    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    const ctx = executeSpellCast.mock.calls[0][2];
    expect(await ctx.getTargetInfo()).toEqual({ name: 'Dragon D' });
  });
});

// ── Book's category law (S243 / fixpass#1275) — castNoSpellAttack carries NO
// spell level. A no-spellbook feature attack is NOT a spell: the retired
// `attack.spellLevel || 0` tail was laundering the row's honest level-absence
// into a fabricated cantrip level on EVERY production row (zero producers
// stamp attack.spellLevel — the only stamper is the makeAttack fixture). The
// pin below falsifies that mutant on both faces: a stray row level is never
// consumed, and the level-keyed free-cast face REFUSES a non-spell (never
// consulted). The not-a-spell marker (`_isFeatureAttack`) and the S300
// data-driven magical label (`_featureMagical`) ride the same envelope and
// are pinned in the S300 describe below.
describe('useActionSpellMetamagic - castNoSpellAttack category law (no spell level)', () => {
  setupBeforeEach();

  it('a feature attack takes NO fabricated level: a stray or absent row spellLevel is never consumed, the level-keyed free-cast face is never consulted, and BOTH pipeline faces carry the lane no-spell shape', async () => {
    const { prepareSpellCast, executeSpellCast } = await services();
    const { isFreeCastAuthorized } = await import('../../services/rules/spells/spellPreparationService.js');

    // The stray spellLevel (the makeAttack fixture shape) is the deletion
    // falsifier: pre-fix the `|| 0` tail passed the stray 3 through untouched.
    // The absent face is the production shape (rows never stamp spellLevel).
    for (const spellLevel of [3, undefined]) {
      prepareSpellCast.mockClear();
      executeSpellCast.mockClear();

      const { result } = await clickDamage({
        playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
      }, { spellLevel });

      const label = `spellLevel=${spellLevel}`;
      // The level-keyed free-cast face REFUSES a non-spell — not consulted.
      expect(isFreeCastAuthorized, label).not.toHaveBeenCalled();
      // The pipeline carries the lane's own no-spell shape on BOTH faces —
      // never a read of the row's level face.
      expect(prepareSpellCast.mock.calls[0][0].level, label).toBe(0);
      expect(executeSpellCast.mock.calls[0][0].level, label).toBe(0);
      expect(prepareSpellCast.mock.calls[0][0].baseLevel, label).toBe(0);
      expect(executeSpellCast.mock.calls[0][0].baseLevel, label).toBe(0);
      expect(prepareSpellCast.mock.calls[0][2].freeCastAuthorized, label).toBe(false);
      // Feature attacks never queue metamagic — the lane's eligibility is honest.
      expect(result.current.pendingActionMetamagic, label).toBeNull();
    }
  });
});

// ── S300 (owner ruling B, 2026-12-23 — the S286 fork): the DATA-DRIVEN
// magical label rides the feature-attack envelope. Antimagic Field suppresses
// "Spells and other magical effects" — MAGICAL ones only, and a feature attack
// is NOT a spell (category law S243/#1275), so the lane threads the feature
// row's `automation.magical` (JSON decides, code follows) onto BOTH pipeline
// faces as `_featureMagical`; the AMF block-check consult blocks ONLY when it
// is true (pinned at the hub in execution/execution-block-checks.test.js).
// HONEST ABSENCE (third case): a row that carries no `automation.magical`
// threads `undefined` — never a fabricated verdict — and the consuming
// block-check validates it and refuses loudly rather than guessing.
describe('useActionSpellMetamagic - castNoSpellAttack S300 magical label thread (_featureMagical)', () => {
  setupBeforeEach();

  it.each([
    ['magical', { magical: true }, true],
    ['non-magical', { magical: false }, false],
    // No automation at all — the label's absence is honest (undefined).
    ['absent automation', undefined, undefined],
  ])('feature row (%s): threads _featureMagical=%s onto BOTH pipeline faces', async (_label, automation, expected) => {
    const { prepareSpellCast, executeSpellCast } = await services();
    prepareSpellCast.mockClear();
    executeSpellCast.mockClear();

    await clickDamage({
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    }, {
      name: 'Wrath of the Sea',
      spellLevel: undefined,
      ...(automation ? { automation: { type: 'wrath_of_the_sea', ...automation } } : {}),
    });

    // The label rides BOTH faces (the `_isFeatureAttack` idiom) — read from
    // the row's automation.magical (data-driven: the JSON row decides).
    expect(prepareSpellCast.mock.calls[0][0]._isFeatureAttack).toBe(true);
    expect(prepareSpellCast.mock.calls[0][0]._featureMagical).toBe(expected);
    expect(executeSpellCast.mock.calls[0][0]._isFeatureAttack).toBe(true);
    expect(executeSpellCast.mock.calls[0][0]._featureMagical).toBe(expected);
  });
});