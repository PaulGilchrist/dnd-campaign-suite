// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// CLA-404: Beast Spells (Druid lv18 passive) — lane: blockChecks.js BEAST-FORM
// BLOCKING face, module-direct through the PUBLIC seam checkBlockedBySpellcastingBuff
// (beastSpellsAllowsCast was demoted module-local, fix#300 — no direct-import rows).
// Disk identity (re-verified 2026-12-12): BOTH catalogs carry the row —
// public/data/classes.json and public/data/2024/classes.json, Druid
// class_levels[17].features[0] "Beast Spells", automation
// {type:'passive_rule', effect:'beast_spells'} (lv18 in both rulesets, not
// renamed). The gate never reads `rules`, so one byte-shape serves both.
//
// OWNERSHIP SPLIT: detector internals (COSTLY_OR_CONSUMED_MATERIAL_RE, registry
// rows, case-folding, false sides) = materialComponents.test.js (#1450) — NOT
// re-derived here; the detector runs REAL (unmocked) on this lane's caller path.
// No-blocking-buff face + Rage stance_refused bytes = blockChecks.test.js (B1/B2).
// Hub gate ORDER + downstream short-circuit = spellCastService.execute.test.js.
// This lane pins the blockChecks WIRING: which cast attempts the beast-form gate
// blocks, exact refusal message bytes, refusable-vs-passthrough, and the
// missing-material-text silent-allow.
//
// 4-QUADRANT TABLE (beastSpells passive × costly/consumed material):
//   holder × free/M-no-cost/null-spell  → null, no log        [tests 1]
//   holder × costly (text or registry)  → material refusal    [test 2]
//   non-holder × any (incl. costly)     → blanket form refusal [test 3]
//   passive matrix: absent/wrong-effect/wrong-type/missing automation all take
//   the blanket branch (test 3); unnamed buff → 'Shape-Shift' fallback.
// NO-CLOCK: blocking here is instantaneous — no timers, no game clock (#mandatory).
import { describe, it, expect, vi, beforeEach } from 'vitest';

/* ------------------------------------------------------------------ */
/*  Mocks — line-by-line vs blockChecks.js imports. Detector stays   */
/*  REAL (materialComponents; its deps setRuntimeValue/addEntry are  */
/*  the mocked modules above). blockChecks.js itself NEVER mocked.   */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({
  isForcecageBlocked: vi.fn(() => false),
  gateForcecageTeleportAttempt: vi.fn(async () => null),
}));

vi.mock('../../../../automation/handlers/spells/mazeHandler.js', () => ({
  isMazeBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/banishmentHandler.js', () => ({
  isBanishmentBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/imprisonmentHandler.js', () => ({
  isImprisonmentBlocked: vi.fn(() => false),
}));

// LANE WW2 (owner dispatch 2026-11-30): blockChecks' new wind-walk imports
// sealed (see blockChecks.test.js header note) — reverting stays false so the
// beast-spells quadrants byte-match pre-WW2.
vi.mock('../../../../automation/handlers/spells/windWalkService.js', () => ({
  isWindWalkReverting: vi.fn(() => false),
}));
vi.mock('../../../../automation/common/refusalLog.js', () => ({
  logFeatureRefusal: vi.fn(),
  featureSlug: vi.fn((name) => String(name || 'action')),
}));

vi.mock('../../../../combat/buffs/buffService.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

/* ------------------------------------------------------------------ */
/*  SUT imports                                                      */
/* ------------------------------------------------------------------ */

const { addEntry } = await import('../../../../ui/logService.js');
const { getActiveBuffs } = await import('../../../../combat/buffs/buffService.js');
const { checkBlockedBySpellcastingBuff } = await import('./blockChecks.js');

/* ------------------------------------------------------------------ */
/*  Fixtures — disk-faithful bytes (fabricated-shape ban): every      */
/*  spell below is a REAL row in its cited catalog.                   */
/* ------------------------------------------------------------------ */

const WILD_SHAPE_BUFF = { name: 'Wild Shape', effect: 'shape_shift', blocksSpellcasting: true };
const BEAST_SPELLS = [{ type: 'passive_rule', effect: 'beast_spells' }];

function druid(passives) {
  return { name: 'Wild_Sage_Druid', automation: { passives, reactions: [], specialActions: [] } };
}
const lv18Druid = () => druid(BEAST_SPELLS);
const noPassiveDruid = () => druid([]);

// Guidance — 2024 disk: V/S cantrip, material null. ALLOW-side fixture.
const GUIDANCE = { name: 'Guidance', level: 0, components: ['V', 'S'], material: null };
// Summon Beast — 2024 disk bytes, text-detector hit ('worth ... GP'); NOT a
// registry row → proves blockChecks forwards spell.material into the detector.
const SUMMON_BEAST = {
  name: 'Summon Beast',
  level: 2,
  components: ['V', 'S', 'M'],
  material: 'a feather, tuft of fur, and fish tail inside a gilded acorn worth 200+ GP',
};
// Acid Arrow — 5e disk bytes: real M component, NO cost text, NO registry row.
// Passthrough-quadrant fixture (silent-allow, sanctioned by the materialComponents
// CLA-404 comment: cost/consumption lives only in text).
const ACID_ARROW_5E = {
  name: 'Acid Arrow',
  level: 2,
  rules: '5e',
  components: ['V', 'S', 'M'],
  material: "Powdered rhubarb leaf and an adder's stomach.",
};

beforeEach(() => {
  vi.clearAllMocks();
  getActiveBuffs.mockReturnValue([WILD_SHAPE_BUFF]);
});

describe('checkBlockedBySpellcastingBuff — Beast Spells gate quadrants (CLA-404)', () => {
  it('passive-holder ALLOW face: free-component cantrips in both rulesets, real-M passthrough with no cost text, and the null-spell quirk all return silent null with zero log calls', async () => {
    // Ruleset-agnostic: the gate never reads `rules` — the 5e twin flows the same.
    const speakWithAnimals5e = { name: 'Speak with Animals', level: 1, rules: '5e', components: ['V', 'S'], material: null };
    expect(await checkBlockedBySpellcastingBuff(GUIDANCE, lv18Druid(), 'test-campaign')).toBeNull();
    expect(await checkBlockedBySpellcastingBuff(speakWithAnimals5e, lv18Druid(), 'test-campaign')).toBeNull();
    // Passthrough quadrant (documented silent-allow): a real M component that is
    // neither cost-texted nor a registry row must NOT be caught by "has M".
    expect(await checkBlockedBySpellcastingBuff(ACID_ARROW_5E, lv18Druid(), 'test-campaign')).toBeNull();
    // Quirk pin (silent-null): detector(false) on a null spell → the gate takes
    // the allow branch BEFORE any spell deref, so the call completes silently
    // (the detector's own null handling is pinned in materialComponents.test.js;
    // the gate-side consequence — no throw at spell.name — is owned here).
    expect(await checkBlockedBySpellcastingBuff(null, lv18Druid(), 'test-campaign')).toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('passive-holder DENY face (costly/consumed material): text-detector row pins the exact popup + full log-entry key set; name-only registry row pins the wiring that the FULL spell ref reaches the detector', async () => {
    // Text-detector row (Summon Beast disk bytes) — full observable shape.
    const result = await checkBlockedBySpellcastingBuff(SUMMON_BEAST, lv18Druid(), 'test-campaign');
    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Wild Shape',
          description: 'Summon Beast requires a Material component with a cost (or one the spell consumes) — Beast Spells does not allow it while Wild_Sage_Druid is in Beast form.',
        },
      },
    });
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe('test-campaign');
    const { timestamp, ...rest } = entry;
    expect(typeof timestamp).toBe('number');
    expect(rest).toStrictEqual({
      type: 'automation',
      automationType: 'shape_shift_refused',
      automationDetail: 'material_component',
      creatureName: 'Wild_Sage_Druid',
      characterName: 'Wild_Sage_Druid',
      name: 'Wild Shape',
      description: 'Summon Beast blocked — costly or consumed Material components are not allowed while in Beast form (Beast Spells exception).',
    });
    // Registry-fallback wiring row: a trimmed ref (name only, no material text)
    // still lands in the MATERIAL branch — proves the gate forwards the whole
    // spell object, so the detector's registry lookup (Raise Dead, owned by
    // materialComponents.test.js) can fire here. Byte templates above already
    // pinned; this row pins the branch only.
    const registryResult = await checkBlockedBySpellcastingBuff({ name: 'Raise Dead' }, lv18Druid(), 'test-campaign');
    expect(registryResult.automationPopup.payload.description).toBe(
      'Raise Dead requires a Material component with a cost (or one the spell consumes) — Beast Spells does not allow it while Wild_Sage_Druid is in Beast form.'
    );
    expect(addEntry).toHaveBeenCalledTimes(2);
    const registryEntry = addEntry.mock.calls[1][1];
    expect(registryEntry.automationType).toBe('shape_shift_refused');
    expect(registryEntry.automationDetail).toBe('material_component');
    expect(registryEntry.description).toBe('Raise Dead blocked — costly or consumed Material components are not allowed while in Beast form (Beast Spells exception).');
  });

  it('non-holder DENY face: absent/wrong-effect/wrong-type/missing automation passives all take the CLA-391 blanket refusal (even for costly spells, with no material detail), and an unnamed blocking buff falls back to the Shape-Shift name', async () => {
    // Passive matrix — wrong-effect kills effect-mutants of the some() filter,
    // wrong-type kills type-mutants despite the correct effect byte.
    const hunterLore = druid([{ type: 'passive_rule', effect: 'hunter_lore' }]);
    const wrongType = druid([{ type: 'class_feature', effect: 'beast_spells' }]);
    for (const stats of [noPassiveDruid(), hunterLore, wrongType]) {
      const result = await checkBlockedBySpellcastingBuff(GUIDANCE, stats, 'test-campaign');
      expect(result.automationPopup.payload.description).toBe(
        'Guidance cannot be cast while Wild_Sage_Druid is under Wild Shape — no Spellcasting is allowed.'
      );
      const entry = addEntry.mock.calls.at(-1)[1];
      expect(entry.automationDetail).toBeUndefined();
      expect(entry.automationType).toBe('shape_shift_refused');
      expect(entry.description).toBe('Guidance blocked — Wild_Sage_Druid cannot cast spells while under Wild Shape.');
    }
    // Golden non-throw guard: automation key absent entirely → blanket popup,
    // the optional-chained passive read must not throw.
    await expect(checkBlockedBySpellcastingBuff(GUIDANCE, { name: 'Wild_Sage_Druid' }, 'test-campaign')).resolves.toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Wild Shape',
          description: 'Guidance cannot be cast while Wild_Sage_Druid is under Wild Shape — no Spellcasting is allowed.',
        },
      },
    });
    // Costly spell WITHOUT the passive still gets the GENERIC refusal — the
    // material branch is holder-gated, not spell-gated.
    const costlyNonHolder = await checkBlockedBySpellcastingBuff(SUMMON_BEAST, noPassiveDruid(), 'test-campaign');
    expect(costlyNonHolder.automationPopup.payload.description).toBe(
      'Summon Beast cannot be cast while Wild_Sage_Druid is under Wild Shape — no Spellcasting is allowed.'
    );
    const costlyEntry = addEntry.mock.calls.at(-1)[1];
    expect(costlyEntry.automationDetail).toBeUndefined();
    // Unnamed blocking buff → 'Shape-Shift' fallback bytes.
    getActiveBuffs.mockReturnValue([{ effect: 'shape_shift', blocksSpellcasting: true }]);
    const result = await checkBlockedBySpellcastingBuff(GUIDANCE, noPassiveDruid(), 'test-campaign');
    expect(result.automationPopup.payload.name).toBe('Shape-Shift');
    expect(result.automationPopup.payload.description).toBe(
      'Guidance cannot be cast while Wild_Sage_Druid is under Shape-Shift — no Spellcasting is allowed.'
    );
  });
});