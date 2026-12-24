// @maintained-by-ai 2026-10-15: 2026-10-14
// Lane: handleActionSpellDamageClick (spell-damage cast click) in
// useActionSpellMetamagic — the authority for the showCastPopup result
// handler (popup vs. CLA-389 modal routing) and the cast paths reached
// from a damage click: non-sorcerer immediate cast (known spell and
// unknown attack), sorcerer metamagic queue population, and the queued
// cast executed at confirm.
//
// Covered by sibling lanes here (NOT re-tested): AoE modal population and
// guards (aoeClick), confirm payment/metaCtx semantics (confirm), skip
// logging (skip), spell-attack-click dispatch and forcedMode (attackClick),
// no-pending no-ops and dispatch basics (useActionSpellMetamagic.test.js).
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
  const rules = await import('../../services/rules/spells/metamagicRules.js');
  return { prepareSpellCast: prepare.prepareSpellCast, executeSpellCast: cast.executeSpellCast, rules };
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
  beforeEach(async () => setPsionic(false, false));

  // ── Non-sorcerer: immediate cast ─────────────────────────────────────────

  it('casts immediately for a non-sorcerer, with a known spell or an unknown attack', async () => {
    const { prepareSpellCast, executeSpellCast } = await services();

    for (const spells of [[makeSpell()], []]) {
      prepareSpellCast.mockClear();
      executeSpellCast.mockClear();
      const { result } = await clickDamage({
        playerStats: makeNonSorcererStats({ spellAbilities: { spells } }),
      });

      expect(prepareSpellCast).toHaveBeenCalled();
      expect(executeSpellCast).toHaveBeenCalled();
      // Immediate cast never queues metamagic for non-sorcerers.
      expect(result.current.pendingActionMetamagic).toBeNull();
    }
  });

  // ── showCastPopup: popup vs. modal routing (CLA-389) ─────────────────────

  it('shows an automationPopup payload of type popup via setPopupHtml', async () => {
    const { executeSpellCast } = await services();
    executeSpellCast.mockResolvedValue({
      automationPopup: { type: 'popup', payload: '<div>Spell cast!</div>' },
    });
    const setPopupHtml = vi.fn();

    await clickDamage({
      setPopupHtml,
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    });

    expect(setPopupHtml).toHaveBeenCalledWith('<div>Spell cast!</div>');
  });

  it('routes a modal-type cast result into setModalState, never as a popup', async () => {
    // wildMagicSurge is a real key in the shared MODAL_STATE_KEYS map —
    // an unknown modalName is discarded with console.error by routeCastModal.
    const { executeSpellCast } = await services();
    const payload = { featureName: 'Wild Magic Surge', mode: 'roll' };
    executeSpellCast.mockResolvedValue({
      automationPopup: { type: 'modal', modalName: 'wildMagicSurge', payload },
    });
    const setPopupHtml = vi.fn();
    const setModalState = vi.fn();

    await clickDamage({
      setPopupHtml,
      setModalState,
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    });

    expect(setModalState).toHaveBeenCalledWith({ wildMagicSurgeModal: payload });
    expect(setPopupHtml).not.toHaveBeenCalled();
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
      // #1171 (S91 F2) pin flip — was `expect(pending.castingTime).toBe('1 Action')`,
      // satisfied ONLY by the retired `attack.castingTime || 'Action'` tail (the
      // makeAttack fixture's castingTime is a deletion falsifier: the value exists
      // on the attack row and provably no longer rides the pending). The field is
      // INERT (zero consumers) — the pending shape no longer carries castingTime.
      expect(pending).not.toHaveProperty('castingTime');
      expect(pending.isPsionic).toBe(c.isPsionic);
      expect(pending.psionicCost).toBe(c.cost);
    }
  });

  // ── Sorcerer: queued cast executed at confirm ─────────────────────────────

  it('executes the queued cast on confirm with target info, shows its popup, and clears pending', async () => {
    const { executeSpellCast } = await services();
    executeSpellCast.mockResolvedValue({
      automationPopup: { type: 'popup', payload: '<div>Cast result!</div>' },
    });
    const setPopupHtml = vi.fn();
    const buildCtx = vi.fn(async () => ({ targetName: 'Dragon D' }));

    const { result } = await clickDamage({
      setPopupHtml,
      buildCtx,
      playerStats: makePlayerStats({ spellAbilities: { spells: [makeSpell()] } }),
    });
    expect(result.current.pendingActionMetamagic).not.toBeNull();

    await act(async () => {
      result.current.handleActionMetamagicConfirm({ totalCost: 0, options: [] });
    });

    expect(executeSpellCast).toHaveBeenCalled();
    const ctx = executeSpellCast.mock.calls[0][2];
    expect(await ctx.getTargetInfo()).toEqual({ name: 'Dragon D' });
    expect(setPopupHtml).toHaveBeenCalledWith('<div>Cast result!</div>');
    expect(result.current.pendingActionMetamagic).toBeNull();
  });
});

// ── Book's category law (S243 / fixpass#1275) — castNoSpellAttack carries NO
// spell level. A no-spellbook feature attack is NOT a spell, so the retired
// `attack.spellLevel || 0` tail was laundering the row's honest level-absence
// into a fabricated cantrip level on EVERY production row (zero production
// producers stamp attack.spellLevel — the #1218 census re-verified at current
// bytes; the only stamper is the makeAttack fixture). These pins falsify that
// mutant: the lane consumes NO level from the row, and the level-keyed
// free-cast face REFUSES a non-spell (never consulted). S248 follow-on (#1275
// chronicle face): the lane's not-a-spell marker (`_isFeatureAttack`) rides
// BOTH pipeline envelope faces so the cast chronicle stamps the landed
// feature-use shape (ability_use) instead of the cantrip-labeled spell row —
// pinned below; the #1275 retirement itself stays intact. The 2024/spell
// metamagic controls (castKnownSpell / sorcery queue /
// castSpellAttackWithoutMetamagic) stay byte-identical — owned by the sibling
// lanes above + attackClick.test.js.
describe('useActionSpellMetamagic - castNoSpellAttack category law (no spell level)', () => {
  setupBeforeEach();

  it('a feature attack takes NO fabricated level: a stray row spellLevel is never consumed and the level-keyed free-cast face is never consulted', async () => {
    const { prepareSpellCast, executeSpellCast } = await services();
    const { isFreeCastAuthorized } = await import('../../services/rules/spells/spellPreparationService.js');
    prepareSpellCast.mockClear();
    executeSpellCast.mockClear();

    // A feature-attack row carrying a stray spellLevel (the makeAttack fixture
    // shape). Pre-fix the `|| 0` tail passed the stray 3 through untouched.
    const { result } = await clickDamage({
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    }, { spellLevel: 3 });

    // The level-keyed free-cast face REFUSES a non-spell — not consulted at all.
    expect(isFreeCastAuthorized).not.toHaveBeenCalled();
    // The pipeline carries the lane's own no-spell-level shape — never the row's face.
    expect(prepareSpellCast.mock.calls[0][0].level).toBe(0);
    expect(executeSpellCast.mock.calls[0][0].level).toBe(0);
    expect(prepareSpellCast.mock.calls[0][2].freeCastAuthorized).toBe(false);
    // Feature attacks never queue metamagic — the lane's eligibility is honest.
    expect(result.current.pendingActionMetamagic).toBeNull();
  });

  it('level-free control: a production-shape feature attack (no spellLevel) still proceeds at the lane no-level shape', async () => {
    const { prepareSpellCast, executeSpellCast } = await services();
    const { isFreeCastAuthorized } = await import('../../services/rules/spells/spellPreparationService.js');
    prepareSpellCast.mockClear();
    executeSpellCast.mockClear();

    // Production shape — attack rows never stamp spellLevel (zero producers).
    const { result } = await clickDamage({
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    }, { spellLevel: undefined });

    expect(isFreeCastAuthorized).not.toHaveBeenCalled();
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    expect(prepareSpellCast.mock.calls[0][0].level).toBe(0);
    expect(executeSpellCast.mock.calls[0][0].level).toBe(0);
    expect(prepareSpellCast.mock.calls[0][2].freeCastAuthorized).toBe(false);
    expect(result.current.pendingActionMetamagic).toBeNull();
  });

  it('S248: the not-a-spell marker (_isFeatureAttack) rides BOTH pipeline faces — the chronicle can tell a feature attack from a real cantrip, and the #1275 retirement stays intact', async () => {
    const { prepareSpellCast, executeSpellCast } = await services();
    prepareSpellCast.mockClear();
    executeSpellCast.mockClear();

    await clickDamage({
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    });

    // One canonical shape on both faces: the marker rides the lane's
    // no-spell-level envelope into prepare AND execute, so
    // logGenericSpellCast stamps the landed ability_use chronicle shape
    // (pinned at the hub in execution/attackLane-cast-row-count.test.js)
    // instead of the cantrip-labeled `spell` row.
    expect(prepareSpellCast.mock.calls[0][0]._isFeatureAttack).toBe(true);
    expect(executeSpellCast.mock.calls[0][0]._isFeatureAttack).toBe(true);
    // The #1275 retirement stays intact — the marker never launders a level.
    expect(prepareSpellCast.mock.calls[0][0].level).toBe(0);
    expect(executeSpellCast.mock.calls[0][0].level).toBe(0);
    expect(prepareSpellCast.mock.calls[0][0].baseLevel).toBe(0);
    expect(executeSpellCast.mock.calls[0][0].baseLevel).toBe(0);
  });
});

// ── S300 (owner ruling B, 2026-12-23 — the S286 fork): the DATA-DRIVEN
// magical label rides the feature-attack envelope. Antimagic Field suppresses
// "Spells and other magical effects" — MAGICAL ones only, and a feature attack
// is NOT a spell (category law S243/#1275), so the lane threads the feature
// row's `automation.magical` (JSON decides, code follows) onto BOTH pipeline
// faces as `_featureMagical`; the AMF block-check consult blocks ONLY when it
// is true (pinned at the hub in execution/execution-block-checks.test.js).
// HONEST ABSENCE: a row that carries no `automation.magical` threads
// `undefined` — never a fabricated verdict — and the consuming block-check
// validates it and refuses loudly rather than guessing.
describe('useActionSpellMetamagic - castNoSpellAttack S300 magical label thread (_featureMagical)', () => {
  setupBeforeEach();

  it.each([
    ['magical', { magical: true }, true],
    ['non-magical', { magical: false }, false],
  ])('a %s feature row threads _featureMagical=%s onto BOTH pipeline faces', async (_label, automation, expected) => {
    const { prepareSpellCast, executeSpellCast } = await services();
    prepareSpellCast.mockClear();
    executeSpellCast.mockClear();

    await clickDamage({
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    }, {
      name: 'Wrath of the Sea',
      spellLevel: undefined,
      automation: { type: 'wrath_of_the_sea', ...automation },
    });

    // The label rides BOTH faces (the `_isFeatureAttack` idiom) — read from
    // the row's automation.magical (data-driven: the JSON row decides).
    expect(prepareSpellCast.mock.calls[0][0]._isFeatureAttack).toBe(true);
    expect(prepareSpellCast.mock.calls[0][0]._featureMagical).toBe(expected);
    expect(executeSpellCast.mock.calls[0][0]._isFeatureAttack).toBe(true);
    expect(executeSpellCast.mock.calls[0][0]._featureMagical).toBe(expected);
  });

  it('honest absence: a feature row with NO automation.magical threads _featureMagical=undefined — never a fabricated verdict', async () => {
    const { prepareSpellCast, executeSpellCast } = await services();
    prepareSpellCast.mockClear();
    executeSpellCast.mockClear();

    await clickDamage({
      playerStats: makeNonSorcererStats({ spellAbilities: { spells: [] } }),
    }, {
      name: 'Wrath of the Sea',
      spellLevel: undefined,
      // No automation at all — the label's absence is honest (undefined).
    });

    expect(prepareSpellCast.mock.calls[0][0]._isFeatureAttack).toBe(true);
    expect(prepareSpellCast.mock.calls[0][0]._featureMagical).toBeUndefined();
    expect(executeSpellCast.mock.calls[0][0]._isFeatureAttack).toBe(true);
    expect(executeSpellCast.mock.calls[0][0]._featureMagical).toBeUndefined();
  });
});
