// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
//
// SKIP AUTHORITY — metamagic gate lane.
// Owns the gate → pending (UNPAID) → skip contract for the gated spells below
// (simple-handlers.test.js cites this file as owner of Web/Revivify skip +
// general gate-lane skip semantics).
// Owned elsewhere — do not duplicate here:
//  - the 3 two-stage handlers (Enhance Ability / Protection from Energy /
//    Resistance) are EXCLUDED from the table below; their gate-armed unpaid-skip
//    zero-write dismissal is pinned by useSpellMetamagicFlow.gate-two-stage.test.js;
//  - skip WITHOUT pending (misfire guard, every handler incl. this table's 18 +
//    Animal Shapes): the handler-guards.test.js guard sweep;
//  - upcast-level REFUND bytes (CLA-086) on the PAID lane: unit pairs in
//    useConfirmableFlow.skip-paid-gate.test.js, gate-armed integration in
//    useSpellMetamagicFlow.cla086-upcast-slot.test.js;
//  - gate ARMING breadth (name → pending<Key> shape/targets/caps): the
//    gate.test.js registry breadth (+ spellGates.host-audit.test.js for the
//    Magic Missile producer probe). The per-row not-null check inside the sweep
//    below is a NON-VACUITY guard for the skip census, not arm-shape coverage.
//
// 2026-11-15 INVERSION (bug-revivify-chooser-skip-rollback-inflates-unspent-slot):
// the old 'refund'/'free' lanes (createSkipHandler logs + rolls back / credits the
// free-cast resource) ENshrined an UNPAID refund — every gate in this table arms its
// chooser via spellGates → makePending WITHOUT spending anything (the slot is paid at
// CONFIRM by createConfirmHandler → prepareSpellCast), so a skip refunded money that
// was never paid, drifting spell_slots_level_N above the class max (Revivify observed
// live 3→4 on a lv8 cleric) and logging a phantom cast row. Per the §11 unpaid-lane
// law, EVERY pay-at-confirm chooser skip in this table now clears pending with NO log
// and NO refund — the pay-at-confirm 'clear' semantics that already governed Magic
// Missile / Pass Without Trace / Barkskin / True Polymorph is now the whole lane.
// 2026-11-26 audit: the byte-empty write census was re-verified against
// useConfirmableFlow.createSkipHandler — unpaid pending (pending.slotConsumed
// unset) early-returns BEFORE addEntry/rollbackSpellSlot, and rollbackSpellSlot's
// only write channels are setRuntimeValue (slot ledger) and
// incrementFreeCastResource (free-cast), so these three spies are exhaustive.
//
// 2026-12-25 STRENGTHEN: the census also pins the CAST-NEVER-HAPPENED legs —
// onExecute / executeHandler / prepareSpellCast must stay untouched, so a
// skip miswired to a confirm-style handler fails even if the silent variant
// logs nothing. Verified un-polluted: gate arming calls none of the three.
//
// 2026-12-13 CONSOLIDATION + DISK AUTHORITY: the 18 per-spell rows shared ONE
// execution path (createSkipHandler's unpaid branch), so they aggregate into a
// single offenders-style sweep (the gate.test.js / handler-guards.test.js house
// pattern — per-row `it`s add count, not confidence; the aggregated failure
// message still names every offending spell). Spell bytes are now projected
// from the canonical public/data/spells.json rows: the hand-typed table had
// drifted from disk/RAW (True Polymorph level 7 vs 9, Magic Missile range
// 150 ft. vs 120 feet, Pass Without Trace / Barkskin casting times, Hold
// Monster / Prismatic Spray ranges). The no-pending face stays dropped from
// every row — handler-guards.test.js owns it.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { addEntry } from '../../services/ui/logService.js';
import { setRuntimeValue } from '../runtime/useRuntimeState.js';
import { incrementFreeCastResource, prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';
import { executeHandler } from '../../services/automation/index.js';
import spells5e from '../../../public/data/spells.json';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

// Goblin C is dead (currentHp 0) so the SP-100 Revivify dead-target gate arms pending.
vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin A' },
      { name: 'Goblin B' },
      { name: 'Goblin C', type: 'monster', currentHp: 0 },
    ],
  })),
  loadCombatSummary: vi.fn(() => Promise.resolve({ creatures: [] })),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/automation/index.js', () => ({
  applyAidEffect: vi.fn(),
  applyHeroesFeastEffect: vi.fn(),
  applyLesserRestorationEffect: vi.fn(),
  applyMageArmorEffect: vi.fn(),
  applyShieldOfFaithEffect: vi.fn(),
  applyProtectionFromEnergyHandler: vi.fn(),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyResistanceEffect: vi.fn(),
  executeHandler: vi.fn(() => Promise.resolve(null)),
  confirmGreaterRestoration: vi.fn(),
  applyHolyAuraEffect: vi.fn(() => Promise.resolve(null)),
  applyBaneEffect: vi.fn(),
  applyBlessEffect: vi.fn(),
  applyFaerieFire: vi.fn(() => Promise.resolve(null)),
  applyHaste: vi.fn(),
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
  applyBarkskinEffect: vi.fn(() => Promise.resolve(null)),
  applyInvisibility: vi.fn(),
  applyGreaterInvisibility: vi.fn(),
  applyFeignDeath: vi.fn(() => Promise.resolve(null)),
  applyLongstriderEffect: vi.fn(() => Promise.resolve(null)),
  applySpareTheDyingEffect: vi.fn(() => Promise.resolve(null)),
  applyPassWithoutTraceEffect: vi.fn(() => Promise.resolve(null)),
  applyBeaconOfHopeEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfLifeEffect: vi.fn(),
  applyAuraOfPurityEffect: vi.fn(),
  applyCircleOfPowerEffect: vi.fn(() => Promise.resolve(null)),
  applyCompulsionEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfVitalityEffect: vi.fn(() => Promise.resolve(null)),
  applyDeathWardEffect: vi.fn(() => Promise.resolve(null)),
  applyHeroism: vi.fn(() => Promise.resolve(null)),
  applyProtectionFromEvilAndGood: vi.fn(),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
  handleSanctuary: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/greaterRestorationService.js', () => ({
  confirmGreaterRestoration: vi.fn(),
}));

vi.mock('../../services/rules/features/removeCurseService.js', () => ({
  confirmRemoveCurse: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/regenerateService.js', () => ({
  confirmRegenerate: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/foresightService.js', () => ({
  triggerForesight: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/holdMonsterService.js', () => ({
  triggerHoldMonster: vi.fn(),
}));

vi.mock('../../services/rules/features/charmPersonService.js', () => ({
  triggerCharmPerson: vi.fn(),
}));

vi.mock('../../services/rules/features/charmMonsterService.js', () => ({
  triggerCharmMonster: vi.fn(),
}));

vi.mock('../../services/rules/features/banishmentService.js', () => ({
  triggerBanishment: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/faerieFireService.js', () => ({
  triggerFaerieFire: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/healService.js', () => ({
  triggerHeal: vi.fn(),
}));

vi.mock('../../services/rules/features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/revivifyService.js', () => ({
  triggerRevivify: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
  applyPolymorph: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
  applyAnimalShapes: vi.fn(() => Promise.resolve({ ok: false })),
}));

vi.mock('../../services/automation/handlers/spells/truePolymorphService.js', () => ({
  applyTruePolymorph: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

// Runtime slot mock: 3 available at every level → a skip refund is observable as
// setRuntimeValue(name, 'spell_slots_level_N', 4, campaign).
vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase()]),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

global.fetch = vi.fn((url) => {
  if (url && url.includes('combat-summary')) {
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ creatures: [] }),
    });
  }
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({}),
    text: () => Promise.resolve(''),
  });
});

Object.defineProperty(window, 'dispatchEvent', {
  value: vi.fn(),
  writable: true,
});

const CAMPAIGN = 'TestCampaign';
const CASTER = 'TestSorcerer';

function renderFlow() {
  const setPopupHtml = vi.fn();
  const onExecute = vi.fn();
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats: { name: CASTER, class: { name: 'Sorcerer' }, level: 5 },
      campaignName: CAMPAIGN,
      onExecute,
      setSecondaryTargetModal: null,
      characters: [],
      setPopupHtml,
    })
  );
  return { result, setPopupHtml, onExecute };
}

// ── Authority table ────────────────────────────────────────────────────────────
// Row identity only. The spell bytes are projected from the canonical disk rows
// (see diskSpell): the gate lane consumes {name, level, casting_time, range}
// plus Magic Missile's canonical damage row — deriveMagicMissileDarts THROWS
// without it (the disk rows are the dart-count authority) — so a hand-typed
// table could only drift. Hold Person / Charm Person / Animal Friendship /
// Animal Shapes are excluded: their gates filter creatures by type / ally
// membership and the mock summary carries only goblins (Animal Shapes' decline
// face is pinned separately below).
const skipCases = [
  { spell: 'Magic Missile', pending: 'pendingMagicMissile', handler: 'handleMagicMissileSkip' },
  { spell: 'Healing Word', pending: 'pendingHealingWord', handler: 'handleHealingWordSkip' },
  { spell: 'Cure Wounds', pending: 'pendingCureWounds', handler: 'handleCureWoundsSkip' },
  { spell: 'Web', pending: 'pendingWeb', handler: 'handleWebSkip' },
  { spell: 'Grease', pending: 'pendingGrease', handler: 'handleGreaseSkip' },
  { spell: 'Pass Without Trace', pending: 'pendingPassWithoutTrace', handler: 'handlePassWithoutTraceSkip' },
  { spell: 'Barkskin', pending: 'pendingBarkskin', handler: 'handleBarkskinSkip' },
  { spell: 'Revivify', pending: 'pendingRevivify', handler: 'handleRevivifySkip' },
  { spell: 'Stinking Cloud', pending: 'pendingStinkingCloud', handler: 'handleStinkingCloudSkip' },
  { spell: 'Polymorph', pending: 'pendingPolymorph', handler: 'handlePolymorphSkip' },
  { spell: 'Charm Monster', pending: 'pendingCharmMonster', handler: 'handleCharmMonsterSkip' },
  { spell: 'Confusion', pending: 'pendingConfusion', handler: 'handleConfusionSkip' },
  { spell: 'Greater Restoration', pending: 'pendingGreaterRestoration', handler: 'handleGreaterRestorationSkip' },
  { spell: 'Hold Monster', pending: 'pendingHoldMonster', handler: 'handleHoldMonsterSkip' },
  { spell: 'Globe of Invulnerability', pending: 'pendingGlobe', handler: 'handleGlobeSkip' },
  { spell: 'Prismatic Spray', pending: 'pendingPrismaticSpray', handler: 'handlePrismaticSpraySkip' },
  { spell: 'Forcecage', pending: 'pendingForcecage', handler: 'handleForcecageSkip' },
  { spell: 'True Polymorph', pending: 'pendingTruePolymorph', handler: 'handleTruePolymorphSkip' },
  { spell: 'Antimagic Field', pending: 'pendingAntimagicField', handler: 'handleAntimagicFieldSkip' },
];

// Canonical disk projection of the fields the gate lane consumes. A missing
// row is a hard drift witness — thrown per row and surfaced by the sweep's
// offenders list.
function diskSpell(name) {
  const row = spells5e.find(s => s.name === name);
  if (!row) throw new Error(`skip-table drift: ${name} no longer exists in public/data/spells.json`);
  return {
    name: row.name,
    level: row.level,
    casting_time: row.casting_time,
    range: row.range,
    ...(row.damage ? { damage: row.damage } : {}),
  };
}

describe('useSpellMetamagicFlow — skip lane authority', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // One fresh render per spell: arm its gate, dismiss the armed chooser, census
  // the writes. Aggregated offenders-style (house pattern) — a shared-factory
  // regression lists EVERY affected spell in one failure message, while a
  // per-spell wiring bug (a skip handler bound to the wrong pending type)
  // leaves that spell's pending armed and fails its row.
  it('every gated spell — armed unpaid skip clears pending with zero writes (no log, no refund, no dispatch, no pay)', async () => {
    const failures = [];
    for (const tc of skipCases) {
      try {
        vi.clearAllMocks();
        const { result, onExecute } = renderFlow();

        // Gate arms pending for the sorcerer — UNPAID (makePending spends
        // nothing). Non-vacuity: without this the skip census could pass on
        // never-armed pending (arm-shape coverage is gate.test.js's; the
        // no-pending face is handler-guards.test.js's).
        await act(async () => { await result.current.gateMetamagic(diskSpell(tc.spell)); });
        if (result.current[tc.pending] == null) {
          failures.push(`${tc.spell}: gate did not arm ${tc.pending} — skip census would be vacuous`);
          continue;
        }

        // Armed unpaid skip dismisses with a byte-empty write census — nothing
        // was paid, so nothing is refunded and no cast row is stamped.
        act(() => { result.current[tc.handler](); });
        if (result.current[tc.pending] != null) failures.push(`${tc.spell}: ${tc.handler} did not clear ${tc.pending}`);
        if (addEntry.mock.calls.length > 0) failures.push(`${tc.spell}: skip logged ${addEntry.mock.calls.length} entr(ies)`);
        if (setRuntimeValue.mock.calls.length > 0) failures.push(`${tc.spell}: skip wrote runtime state ${setRuntimeValue.mock.calls.length} time(s)`);
        if (incrementFreeCastResource.mock.calls.length > 0) failures.push(`${tc.spell}: skip credited the free-cast resource`);
        // Cast-never-happened legs: a miswired skip bound to a confirm-style
        // handler must not dispatch the cast or pay for it. (addEntry above
        // already catches the logging variant; these pin the silent variant.)
        if (onExecute.mock.calls.length > 0) failures.push(`${tc.spell}: skip dispatched the cast via onExecute`);
        if (executeHandler.mock.calls.length > 0) failures.push(`${tc.spell}: skip dispatched the cast via executeHandler`);
        if (prepareSpellCast.mock.calls.length > 0) failures.push(`${tc.spell}: skip paid for the cast (prepareSpellCast)`);
      } catch (e) {
        failures.push(`${tc.spell}: threw ${e?.message}`);
      }
    }
    expect(failures, `skip-lane failures:\n${failures.join('\n')}`).toEqual([]);
  });

  // gateAnimalShapes intersects the ALLY list with board creatures
  // (spellGates.js) — no monster-type resolution is involved. This file's ally
  // mock returns only the caster, who is not on the goblin-only board, so the
  // intersection is empty and the gate declines: an empty beast picker never
  // opens. The ARM face (ally on board → arms at the CR 4 cap) is
  // gate.test.js's; the un-armed skip no-op is handler-guards.test.js's.
  it('Animal Shapes never arms when no ally is on the board', async () => {
    const { result } = renderFlow();

    await act(async () => { await result.current.gateMetamagic(diskSpell('Animal Shapes')); });
    expect(result.current.pendingAnimalShapes).toBeNull();
  });
});
