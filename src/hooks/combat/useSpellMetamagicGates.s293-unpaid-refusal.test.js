// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:47:47
// S293 / SP-005 family completion — the DIRECT (non-chooser) cast lane's
// unpaid-refusal gate. The census's decisive finding: a spent race-grant
// free-cast latch falls the cast through to slot payment, and a slotless host
// (0 slots) previously COMMITTED the cast for free in this lane — the
// unlimited-free-cast hole. The shared SP-005 gate (resolveUnpaidConfirmRefusal,
// the confirm-seam sibling) now refuses the unpaid leveled cast HERE: no cast
// row, no material consumption, no onExecute, zero slot bytes (consumeBaseSlot's
// false branch spends nothing — the real zero-write producer is pinned at the
// hub). The PAID face stays byte-identical (no narrowing — a host with a slot
// pays and commits exactly as before, material leg included). The payment
// tests arm the consumed-material leg so the refusal-before-consumption
// ordering has teeth, and the exemption matrix pins ALL THREE SP-005 stamps
// (freeCastUsed / quickRitualUsed / _psionicUsed) at this call site — the
// family's only pin of the latter two (the chooser/immediate twins pin
// freeCastUsed on their own lanes; the hub leaves pin the refusal/paid faces).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

// The multi-target spread probe reads playerStats.automation.passives — the
// fixture host carries none; the null-return mock is the sp125 family pattern.
vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 0),
  getMaxSorceryPoints: vi.fn(() => 0),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('./spellGates.js', () => ({
  tryGateSpell: vi.fn(() => false),
}));

vi.mock('./useSpellMetamagicHelpers.js', () => ({
  getCreatureTargets: vi.fn(() => []),
}));

vi.mock('../../services/automation/common/targetResolver.js', () => ({
  resolveTarget: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

// The shared SP-005 helpers live in useConfirmableFlow — mock ONLY the audit-row
// writer's log transport (logService), keeping resolveUnpaidConfirmRefusal REAL
// (the test must exercise the shipped refusal semantics, not a stand-in).
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

import { gateMetamagic } from './useSpellMetamagicGates.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';
import { getConsumedMaterial, consumeMaterial } from '../../services/rules/spells/materialComponents.js';
import { addEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'RaceGrantHero';

// A slotless host: no spell slot table at all (the Barbarian-disk shape — the
// census's slotless-host face).
function makeSlotlessHost() {
  return {
    name: CASTER,
    class: { name: 'Barbarian' },
    level: 5,
    spellAbilities: {},
  };
}

// A plain leveled, no-gate spell row (tryGateSpell mocked false — the lane
// falls to handleNonSorcererCast → payAndCommitLeveledCast).
function makeLeveledSpell(overrides = {}) {
  return {
    name: 'Faerie Fire',
    level: 1,
    casting_time: '1 action',
    range: '60 feet',
    concentration: false,
    duration: '1 minute',
    ...overrides,
  };
}

async function gate(spell, { metaCtx = {} } = {}) {
  const onExecute = vi.fn();
  const setPopupHtml = vi.fn();
  await gateMetamagic(spell, metaCtx, {
    hasMaterial: () => true,
    setPopupHtml,
    isSorcerer: false,
    playerStats: makeSlotlessHost(),
    campaignName: CAMPAIGN,
    cfSetPending: vi.fn(),
    setSecondaryTargetModal: vi.fn(),
    characters: [],
    onExecute,
  });
  return { onExecute, setPopupHtml };
}

describe('S293 / SP-005 — direct-lane unpaid leveled cast refuses (the slotless-host hole)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('an honest slotConsumed:false from prepareSpellCast REFUSES — no cast, no material, popup + audit row', async () => {
    prepareSpellCast.mockImplementation(async (spell, passedCtx) => ({
      modifiedSpell: { ...spell },
      metaCtx: { ...passedCtx, slotConsumed: false },
      slotConsumed: false,
    }));
    // Arm the material leg (hasMaterial:true passes the material gate) so the
    // zero-consumption assertion below has teeth — the refusal must land
    // BEFORE any material write.
    getConsumedMaterial.mockReturnValue({ itemName: 'diamond dust' });

    const { onExecute, setPopupHtml } = await gate(makeLeveledSpell());

    // The cast never commits — the free-cast hole is closed.
    expect(onExecute).not.toHaveBeenCalled();
    // The refusal face: the shared SP-005 popup idiom.
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Faerie Fire',
      automationType: 'unpaid_cast_refused',
      description: 'No spell slot available at level 1 — Faerie Fire refused.',
    });
    // The shared `<spell>_refused` audit row (addUnpaidCastRefusalRow shape).
    const rows = addEntry.mock.calls.map(c => c[1]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'automation',
      characterName: CASTER,
      automationType: 'faerie_fire_refused',
      name: 'Faerie Fire',
    });
    expect(rows[0].description).toContain('No spell slot available at level 1');
    // The refusal precedes material consumption — the armed leg stays untouched.
    expect(consumeMaterial).not.toHaveBeenCalled();
  });

  it('NO NARROWING: the paid face (slotConsumed:true) commits byte-identically', async () => {
    prepareSpellCast.mockImplementation(async (spell, passedCtx) => ({
      modifiedSpell: { ...spell },
      metaCtx: { ...passedCtx, slotConsumed: true },
      slotConsumed: true,
    }));
    getConsumedMaterial.mockReturnValue({ itemName: 'diamond dust' });

    const { onExecute, setPopupHtml } = await gate(makeLeveledSpell());

    expect(onExecute).toHaveBeenCalledTimes(1);
    const [committedSpell, committedMetaCtx] = onExecute.mock.calls[0];
    expect(committedSpell.name).toBe('Faerie Fire');
    expect(committedMetaCtx.slotConsumed).toBe(true);
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    // The paid face consumes the armed material exactly once — no narrowing on
    // the material leg either.
    expect(consumeMaterial).toHaveBeenCalledWith(
      expect.objectContaining({ name: CASTER }), 'diamond dust', CAMPAIGN,
    );
  });

  it.each([
    ['freeCastUsed', { freeCastUsed: true }],
    ['quickRitualUsed', { quickRitualUsed: true }],
    ['_psionicUsed', { _psionicUsed: true }],
  ])('a %s-stamped cast stays exempt — commits despite the slotless face (the shared SP-005 contract)', async (_label, stamp) => {
    // The exemption face runs material-free — nothing to consume, nothing refused.
    getConsumedMaterial.mockReturnValue(null);
    prepareSpellCast.mockImplementation(async (spell, passedCtx) => ({
      modifiedSpell: { ...spell },
      metaCtx: { ...passedCtx, slotConsumed: false, ...stamp },
      slotConsumed: false,
    }));

    const { onExecute, setPopupHtml } = await gate(makeLeveledSpell());

    // An exempt cast is never refused by this gate: full commit, ZERO refusal
    // faces — the race-grant / quick-ritual / psionic casts themselves are not
    // the unpaid-leveled-cast hole this gate closes.
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});