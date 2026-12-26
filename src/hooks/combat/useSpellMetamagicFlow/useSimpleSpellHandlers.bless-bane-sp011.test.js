// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SP-011 bless/bane twin-spec lane (#1340) — the HOOK-SIDE envelope-forwarding
// contract for the bless/bane confirm specs in useSimpleSpellHandlers.js
// SIMPLE_SPELL_SPECS (:435 bane, :443 bless). Each spec stamps the action with
// `level: p.metaCtx?.slotLevel || p.spellLevel` (the paid-slot stamp, CLA-086 /
// stampPaidSlotLevel seam) and `casting_time: p.castingTime` (#1156 disk-true
// passthrough); applySpell (:118) spreads bodyOf(pending) beside { name, spell }
// and calls the service positionally (action, playerStats, campaignName, null,
// targets). Pre-fix, an upcast Bless forwarded NO level, so the service
// defaulted it and stamped slotLevel:1 + logged lv1.
//
// Owned here (do NOT duplicate elsewhere):
//   1. bless lv3 upcast envelope — paid level wins; full action shape;
//      applySpell's positional call convention.
//   2. End-to-end consumption — the captured envelope fed UNMODIFIED to the
//      unmocked blessService.applyBlessEffect lands te slotLevel 3 on both
//      targets + spellLevel 3 on both chronicle rows.
//   3. Base-arm fallback — no paid stamp → pending.spellLevel (the production
//      shape: makePending arms NO metaCtx — spellGateHelpers.js:115-121;
//      stampPaidSlotLevel adds metaCtx.slotLevel only for an upcast,
//      useConfirmableFlow.js:20-24).
//   4. Bane twin byte-intact (#1348 twin table) — the exact full action.
//
// Owned elsewhere (removed from this lane in the 2026-12-24 trim — do NOT
// re-add here):
//   - service-side writes, exact log-row shapes, slotLevel precedence, the
//     honest-absence casting_time guard: services/rules/features/blessService.test.js
//     (incl. the 'Bonus Action' distinguishable-byte passthrough pin).
//   - the casting_time SOURCE falsifier (2024 'Action' vs 5e '1 action'):
//     unobservable in production — the sole pending producer makePending always
//     sets `castingTime: spell.casting_time` (spellGateHelpers.js:119), so the
//     two faces cannot diverge on any reachable pending; the envelope stamp
//     itself is pinned by test 1, the service passthrough by blessService.test.js.
//   - lastSpellCast cast-event stamp on the bless lane (B4-6b):
//     useSpellMetamagicFlow.simple-handlers.test.js (cached-board round 3 —
//     stronger than this file's cold-cache round-1 residual).
//   - dispatch-once + one cast row + skip legs for Bless/Bane: the same
//     simple-handlers.test.js SPELL_ROWS table.
//   - bane gate upcast ladder (extractMaxTargets): spellGates.bane.test.js.
//   - confirmTargets selection-only reporting:
//     useSimpleSpellHandlers.confirm-targets-sweep.test.js.
//   - 5e row shape/dialect audit (casting_time dialect, required keys):
//     services/rules/spells/spells5eSrdAudit.test.js. The retired data-drift
//     guards here pinned Bless/Bane higher_level PROSE — zero consumers in src
//     (the gate reads the structured upcast_at_slot_level field, which NEITHER
//     5e row carries), so they guarded nothing the code reads.
//
// Fixture note: gateBless hardcodes maxTargets: 3 (spellGates.js:420 — the
// hook never recomputes a cap), so the lv3 fixture's maxTargets: 5 is a
// DISTINGUISHABLE forwarding witness (proves p.maxTargets rides verbatim onto
// the envelope), not a claim about the live gate's output.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../public/data/spells.json';
import { getEffectDefinition } from '../../../services/combat/conditions/targetEffectDefinitions.js';

// Auto-mocks neutralize every heavy runner dependency imported by the hook
// (animalFriendship lane recipe). automation/index.js automock gives capture
// spies for applyBlessEffect/applyBaneEffect; its executeHandler stub also
// satisfies blessService's module-level import (never invoked on the apply path).
// deleteRuntimeKey must exist on the runtime mock: writeTargetEffectsBucket
// imports it (targetEffectsBucket.js:15) — the empty-bucket branch crashes the
// lane without it (blessService.test.js mock-comment precedent).
vi.mock('../../../services/automation/index.js');
vi.mock('../../../services/rules/features/faerieFireService.js');
vi.mock('../../../services/rules/features/healService.js');
vi.mock('../../../services/rules/features/foresightService.js');
vi.mock('../../../services/rules/features/holdMonsterService.js');
vi.mock('../../../services/rules/features/charmPersonService.js');
vi.mock('../../../services/rules/features/charmMonsterService.js');
vi.mock('../../../services/rules/features/banishmentService.js');
vi.mock('../../../services/rules/features/revivifyService.js');
vi.mock('../../../services/rules/features/healingWordService.js');
vi.mock('../../../services/automation/handlers/spells/polymorphService.js');
vi.mock('../../../services/rules/features/greaterRestorationService.js');
vi.mock('../../../services/rules/features/removeCurseService.js');
vi.mock('../../../services/rules/features/regenerateService.js');
vi.mock('../../../services/rules/spells/materialComponents.js');
vi.mock('../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../useConfirmableFlow.js', () => ({ rollbackSpellSlot: vi.fn() }));
vi.mock('../../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => []),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

import { useSimpleSpellHandlers } from './useSimpleSpellHandlers.js';
import { applyBlessEffect, applyBaneEffect, executeHandler } from '../../../services/automation/index.js';
import { applyBlessEffect as realApplyBlessEffect } from '../../../services/rules/features/blessService.js';
import { setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN_NAME = 'test-campaign';
const CASTER = 'Cleric';
const DISK_BLESS = spells5e.find(s => s.name === 'Bless');
const DISK_BANE = spells5e.find(s => s.name === 'Bane');
const BLESS_TE = getEffectDefinition('bless_bonus').effect;

function setupRunners() {
  const runs = {};
  const buildHandlers = useSimpleSpellHandlers; // pure factory — no React hooks inside
  buildHandlers({
    createConfirmHandler: (name, applyFn) => { runs[name] = applyFn; return vi.fn(); },
    createSkipHandler: () => vi.fn(),
    playerStats: { name: CASTER },
    campaignName: CAMPAIGN_NAME,
    setPopupHtml: vi.fn(),
    getPending: () => null,
    cfClearPending: vi.fn(),
    onExecute: vi.fn(),
  });
  return runs;
}

// Fixture mirrors what the specs actually read: spell, spellLevel, metaCtx,
// range, maxTargets, castingTime (paid-slot shape per stampPaidSlotLevel).
function makePending(spell, overrides = {}) {
  return {
    spellName: spell.name,
    spell: { ...spell },
    spellLevel: 1,
    range: spell.range,
    maxTargets: 3,
    castingTime: spell.casting_time,
    metaCtx: {},
    ...overrides,
  };
}

describe('SP-011 bless/bane twin specs (#1340) — hook-side envelope forwarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('bless lv3 upcast: paid slotLevel wins the envelope level; full action shape + positional call convention', async () => {
    const runs = setupRunners();
    // maxTargets 5 is a distinguishable witness — gateBless hardcodes 3, so a
    // cap-recomputing spec would drop it; verbatim forwarding keeps it.
    await runs.bless(makePending(DISK_BLESS, { metaCtx: { slotLevel: 3 }, maxTargets: 5 }), ['Goblin']);

    expect(applyBlessEffect).toHaveBeenCalledTimes(1);
    expect(executeHandler).not.toHaveBeenCalled();
    const action = applyBlessEffect.mock.calls[0][0];
    expect(action.level).toBe(3);
    expect(action.automation).toEqual({ type: 'bless', range: '30 feet', maxTargets: 5 });
    expect(action.spell).toEqual({ ...DISK_BLESS });
    // #1156: the envelope stamps casting_time from the pending's bare disk
    // passthrough (the bane spec's one-token shape).
    expect(action.casting_time).toBe(DISK_BLESS.casting_time);
    // applySpell's positional convention: (action, playerStats, campaignName, null, targets).
    expect(applyBlessEffect.mock.calls[0][1]).toEqual({ name: CASTER });
    expect(applyBlessEffect.mock.calls[0][2]).toBe(CAMPAIGN_NAME);
    expect(applyBlessEffect.mock.calls[0][3]).toBeNull();
    expect(applyBlessEffect.mock.calls[0][4]).toEqual(['Goblin']);
  });

  it('lv3 upcast end-to-end through REAL blessService: te rows slotLevel 3 + both logs spellLevel 3', async () => {
    // Consumption proof: the captured envelope is fed unmodified to the
    // unmocked blessService.applyBlessEffect — the same function
    // automation/index.js re-exports. The runner's lastSpellCast stamp fires
    // too but is NOT re-asserted here (owned by simple-handlers.test.js with
    // the stronger cached-board-round fixture); the te write is located by
    // KEY, never by call position.
    const runs = setupRunners();
    await runs.bless(makePending(DISK_BLESS, { metaCtx: { slotLevel: 3 }, maxTargets: 5 }), ['Goblin', 'Orc']);
    const action = applyBlessEffect.mock.calls[0][0];

    await realApplyBlessEffect(action, { name: CASTER }, CAMPAIGN_NAME, null, ['Goblin', 'Orc']);

    const teWrite = setRuntimeValue.mock.calls.find(c => c[1] === 'targetEffects');
    expect(teWrite).toBeDefined();
    expect(teWrite[2]).toEqual([
      { target: 'Goblin', effect: BLESS_TE, source: CASTER, slotLevel: 3, duration: 'concentration' },
      { target: 'Orc', effect: BLESS_TE, source: CASTER, slotLevel: 3, duration: 'concentration' },
    ]);
    // The forwarded level reaches the chronicle on BOTH rows (exact row shapes
    // are owned by blessService.test.js — only the SP-011 consumption claim here).
    expect(addEntry.mock.calls.map(c => c[1].spellLevel)).toEqual([3, 3]);
  });

  it('base arm (no paid stamp): falls back to pending.spellLevel — the makePending shape', async () => {
    const runs = setupRunners();
    // metaCtx undefined is the production base shape (makePending arms none;
    // stampPaidSlotLevel adds metaCtx.slotLevel only for an upcast). Level 2
    // (distinguishable from the disk row's 1) proves the fallback reads
    // pending.spellLevel — not a hardcoded 1, not spell.level.
    await runs.bless(makePending(DISK_BLESS, { metaCtx: undefined, spellLevel: 2 }), ['Goblin']);

    expect(applyBlessEffect).toHaveBeenCalledTimes(1);
    expect(applyBlessEffect.mock.calls[0][0].level).toBe(2);
  });

  it('bane twin byte-intact (#1348 table): exact full action incl. level + casting_time', async () => {
    const runs = setupRunners();
    await runs.bane(makePending(DISK_BANE, { metaCtx: { slotLevel: 2 }, maxTargets: 4 }), ['Goblin']);

    expect(applyBaneEffect).toHaveBeenCalledTimes(1);
    expect(applyBaneEffect.mock.calls[0][0]).toEqual({
      name: 'Bane',
      spell: { ...DISK_BANE },
      automation: { type: 'bane', range: '30 feet', maxTargets: 4 },
      level: 2,
      casting_time: '1 action',
    });
  });
});