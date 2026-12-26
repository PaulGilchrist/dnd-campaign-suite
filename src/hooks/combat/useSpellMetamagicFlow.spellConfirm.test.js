// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
//
// CONFIRM-LANE AUTHORITY — the confirm twin of .skip.test.js. Owns the
// gate → pending → CONFIRM contract for the lanes with no chooser spec table:
//  - metamagic popup lane (useMetamagicHandler): confirm pays SP once at the
//    popup's totalCost, writes NO spell row of its own (one-row law,
//    improve attack-spell-double-cast-row 2026-12-03 — the commit's single
//    canonical `spell` row lands via executeSpellCast → logGenericSpellCast;
//    paid options/SP are disclosed by the dedicated metamagic_use row), maps
//    the selected options onto metaCtx flags (EXACT — nothing else leaks in),
//    pays the slot via prepareSpellCast, executes, clears pending.
//    handleSkip is the mirror: casts UNMODIFIED (no spend) and writes no row.
//  - multi-target lane (useMultiTargetHandler): confirm/skip both log the full
//    combat roster at RAW level; only metaCtx.multiTarget differs (confirm
//    {secondTarget} vs {}).
//  - Remove Curse lv3 chooser-confirm lifecycle: the stamped cast row carries
//    the CHOSEN target over the production { targetName } transport (SP-127
//    mis-stamp family). removeCurse is absent from simple-handlers' SPELL_ROWS;
//    confirm-payloads covers its dispatch + popup payload only.
//  - Magic Missile all-zero distribution: the SILENT zero-write dismiss face —
//    NOT the SP-005 refusal (that writes an automation row and keeps pending
//    armed; both refusal faces + the paid confirm with real slot bytes live in
//    useComplexSpellHandlers.magicMissile-unpaid.test.js).
//  - psionic gate→confirm integration: the gate stamps psionicCost from the RAW
//    spell level (queueSorceryMetamagic), confirm folds it into the logged
//    spCost, and a stamped psionicCost is IGNORED without activation.
// Owned elsewhere — do not duplicate here:
//  - popup payload shapes + MM lv1 confirm threading (dart distribution →
//    prepareSpellCast): useSpellMetamagicFlow/confirm-payloads.test.js
//  - MM paid confirm (real slot bytes, onExecute distribution, zero lane log):
//    useComplexSpellHandlers.magicMissile-unpaid.test.js (paid twin)
//  - metamagic-handler psionic unit matrix, incl. the spell-detail
//    usePsionicPayment opt-in forwarding: useSpellMetamagicFlow/metamagic-handler.psionic.test.js
//  - two-stage chains (Resistance, PfE, Enhance Ability): .gate-two-stage.test.js
//  - simple-spec confirm dispatch: .simple-handlers.test.js
//  - chooser skip lanes + refunds: .skip.test.js; no-pending guards for spec
//    keys: .handler-guards.test.js (metamagic/multi-target guards below are
//    NOT in its sweep).
// Levels/ranges are RAW, verified against public/data/spells.json +
// public/data/2024/spells.json (Word of Radiance is a 2024 cantrip-era name;
// option costs are the METAMAGIC_OPTIONS rows in metamagicRules.js).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { addEntry } from '../../services/ui/logService.js';
import { getMultiTargetSpreadForSpell } from '../../services/rules/spells/postCastRiderService.js';
import { isPsionicSpell, hasPsionicSorcery } from '../../services/rules/spells/metamagicRules.js';
import { confirmRemoveCurse } from '../../services/rules/features/removeCurseService.js';
import { spendSorceryPoints, logMetamagicUse } from './useMetamagic.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';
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

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin A' },
      { name: 'Goblin B' },
    ],
  })),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/features/removeCurseService.js', () => ({
  confirmRemoveCurse: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

// Passthrough prepareSpellCast so the confirm lane's metaCtx (metamagic flags,
// psionic payment, MM distribution) is assertable on onExecute.
vi.mock('../../services/rules/spells/spellPreparationService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  prepareSpellCast: vi.fn(async (spell, metaCtx) => ({
    modifiedSpell: spell,
    metaCtx: { ...metaCtx },
    slotConsumed: false,
    freeCastUsed: false,
  })),
  isFreeCastAuthorized: vi.fn(() => false),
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

function makeSpell(overrides = {}) {
  return {
    name: 'Fireball',
    level: 3,
    casting_time: '1 action',
    range: '150 ft.',
    ...overrides,
  };
}

function renderFlow() {
  const onExecute = vi.fn();
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats: { name: CASTER, class: { name: 'Sorcerer' }, level: 5 },
      campaignName: CAMPAIGN,
      onExecute,
    })
  );
  return { result, onExecute };
}

async function arm(result, spell) {
  await act(async () => {
    await result.current.gateMetamagic(spell);
  });
}

// ── Metamagic popup lane: confirm pays → logs → executes with flags → clears ──
// One row per popup-cast shape. confirmCost = the popup's totalCost (options
// only; CLA-271: psionic SP is prepareSpellCast's money, folded into the log,
// not spent here).
describe('useSpellMetamagicFlow — metamagic popup lane confirm authority', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const popupCases = [
    {
      // Zero-cost boundary: nothing spent, nothing logged — the slot is still
      // paid and the spell still executes.
      spell: 'Fireball', level: 3, range: '150 ft.',
      options: [], cost: 0, twinTarget: null, flags: {},
    },
    {
      // Full flag-mapper contract in one row: Empowered maps to NO metaCtx
      // flag (damage-reroll lives downstream), so the EXACT-flags assertion
      // also pins that flagless options leak nothing; Distant/Careful/Heightened
      // each map to their flag. Cost = 1+1+1+3 (METAMAGIC_OPTIONS rows).
      spell: 'Shatter', level: 2, range: '60 feet',
      options: ['Empowered Spell', 'Distant Spell', 'Careful Spell', 'Heightened Spell'],
      cost: 6, twinTarget: null,
      flags: { metamagicDistant: true, metamagicCareful: true, metamagicHeighten: true },
    },
    {
      // Twinned threads the popup's second target into metaCtx.metamagicTwinTarget;
      // cost = spell_level (Chromatic Orb lv1 ⇒ 1 SP).
      spell: 'Chromatic Orb', level: 1, range: '90 feet',
      options: ['Twinned Spell'], cost: 1, twinTarget: 'Goblin B',
      flags: { metamagicTwinTarget: 'Goblin B' },
    },
  ];

  for (const tc of popupCases) {
    it(`${tc.spell} lv${tc.level} + [${tc.options.join(', ') || 'none'}] (cost ${tc.cost}): pay once, log, execute with exact flags, clear`, async () => {
      const { result, onExecute } = renderFlow();
      const spell = makeSpell({ name: tc.spell, level: tc.level, range: tc.range });

      await arm(result, spell);
      expect(result.current.pendingMetamagic).not.toBeNull();

      await act(async () => {
        await result.current.handleConfirm({ totalCost: tc.cost, options: tc.options, twinTarget: tc.twinTarget });
      });

      if (tc.cost > 0) {
        expect(spendSorceryPoints).toHaveBeenCalledTimes(1);
        expect(spendSorceryPoints).toHaveBeenCalledWith(CASTER, tc.cost, CAMPAIGN, 10);
        expect(logMetamagicUse).toHaveBeenCalledWith(CAMPAIGN, CASTER, tc.spell, tc.options, tc.cost);
      } else {
        expect(spendSorceryPoints).not.toHaveBeenCalled();
        expect(logMetamagicUse).not.toHaveBeenCalled();
      }

      // One-row law (improve attack-spell-double-cast-row, 2026-12-03): the
      // chooser writes NO `type:'spell'` row of its own — the canonical cast
      // row lands via onExecute → executeSpellCast → logGenericSpellCast, and
      // paid options/SP are disclosed by logMetamagicUse alone.
      expect(addEntry).not.toHaveBeenCalled();

      // Slot paid once at the RAW level, then executed. (The confirm lane
      // forwards pending.spell.isUpcast verbatim — undefined, not false, for a
      // non-upcast spell — so isUpcast is deliberately not asserted here.)
      expect(prepareSpellCast).toHaveBeenCalledTimes(1);
      expect(prepareSpellCast).toHaveBeenCalledWith(
        expect.objectContaining({ name: tc.spell, level: tc.level }),
        expect.any(Object),
        expect.objectContaining({ playerName: CASTER, campaignName: CAMPAIGN, usePsionicPayment: false })
      );
      // EXACT metaCtx: the lane contributes nothing beyond the option-derived
      // flags — no stray psionicSpell, no flagless-option leakage, no
      // slotLevel for a non-upcast spell.
      expect(onExecute).toHaveBeenCalledTimes(1);
      expect(onExecute).toHaveBeenCalledWith(
        expect.objectContaining({ name: tc.spell }),
        tc.flags
      );
      expect(result.current.pendingMetamagic).toBeNull();
    });
  }

  it('handleSkip casts unmodified: no SP spend, still pays, writes no row, clears', async () => {
    const { result, onExecute } = renderFlow();
    const spell = makeSpell({ name: 'Fireball', level: 3 });

    await arm(result, spell);
    expect(result.current.pendingMetamagic).not.toBeNull();

    await act(async () => {
      await result.current.handleSkip();
    });

    expect(spendSorceryPoints).not.toHaveBeenCalled();
    // One-row law: skip writes no spell row of its own — the canonical cast
    // row lands via executeSpellCast → logGenericSpellCast downstream.
    expect(addEntry).not.toHaveBeenCalled();
    // Unmodified cast: empty metaCtx (no metamagic flags), isUpcast false.
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(prepareSpellCast).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Fireball' }),
      {},
      expect.objectContaining({ playerName: CASTER, campaignName: CAMPAIGN, isUpcast: false })
    );
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(expect.objectContaining({ name: 'Fireball', level: 3 }), {});
    expect(result.current.pendingMetamagic).toBeNull();
  });
});

// ── Multi-target lane: confirm/skip log the full roster at RAW level ─────────

describe('useSpellMetamagicFlow — multi-target lane confirm/skip authority', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // The roster row both handler faces stamp: the FULL combat roster, RAW level.
  const rosterRow = () => expect.objectContaining({
    type: 'spell',
    characterName: CASTER,
    targetName: 'Goblin A',
    targets: ['Goblin A', 'Goblin B'],
    spellName: 'Word of Radiance',
    spellLevel: 0,
    castingTime: 'Action',
    timestamp: expect.any(Number),
  });

  async function armWordOfRadiance(result) {
    const spell = makeSpell({ name: 'Word of Radiance', level: 0, range: 'Self', casting_time: 'Action' });
    getMultiTargetSpreadForSpell.mockReturnValueOnce({ range: '20 ft' });
    await arm(result, spell);
    return spell;
  }

  it('confirm with secondTarget: logs the roster, threads metaCtx.multiTarget, executes, clears', async () => {
    const { result, onExecute } = renderFlow();

    const spell = await armWordOfRadiance(result);
    expect(result.current.pendingMultiTarget).not.toBeNull();

    await act(async () => {
      await result.current.handleMultiTargetConfirm({ secondTarget: 'Goblin B' });
    });

    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(spell, { multiTarget: 'Goblin B' });
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, rosterRow());
    expect(result.current.pendingMultiTarget).toBeNull();
  });

  it('confirm without secondTarget: metaCtx carries NO multiTarget key', async () => {
    const { result, onExecute } = renderFlow();

    const spell = await armWordOfRadiance(result);
    expect(result.current.pendingMultiTarget).not.toBeNull();

    await act(async () => {
      await result.current.handleMultiTargetConfirm({});
    });

    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(spell, expect.any(Object));
    // The falsy-secondTarget branch must not invent the key (exact-equality
    // matchers would also pass for { multiTarget: undefined }).
    expect(onExecute.mock.calls[0][1]).not.toHaveProperty('multiTarget');
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, rosterRow());
    expect(result.current.pendingMultiTarget).toBeNull();
  });

  it('skip: logs the roster (skip owns its own log face), executes with empty metaCtx, clears', async () => {
    const { result, onExecute } = renderFlow();

    const spell = await armWordOfRadiance(result);
    expect(result.current.pendingMultiTarget).not.toBeNull();

    await act(async () => {
      await result.current.handleMultiTargetSkip();
    });

    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(spell, {});
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, rosterRow());
    expect(result.current.pendingMultiTarget).toBeNull();
  });

  // Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S193/#1218
  // census): the arm-site belt. handleMultiTargetGate validate-firsts spell.level
  // and refuses BEFORE the modal/arm (the retired `spell.level || 0` arm tail
  // launders a corrupt row into a level-0 pending). The corrupt shape below is
  // one no production arm site can build (the sole entry threads disk-cloned
  // spellbook rows — all 735 disk rows author a level).
  it('corrupt row (no level) refuses the multi-target lane LOUDLY at the gate — no pending, no row', async () => {
    const { result } = renderFlow();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      getMultiTargetSpreadForSpell.mockReturnValueOnce({ range: '20 ft' });
      await arm(result, { name: 'Word of Radiance', casting_time: 'Action', range: 'Self' });

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('refusing the multi-target lane'));
      expect(result.current.pendingMultiTarget).toBeNull();
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });
});

// ── Remove Curse lv3: chooser-confirm lifecycle (absent from simple-handlers) ──

describe('useSpellMetamagicFlow — Remove Curse confirm lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lv3 confirm pays the slot once, dispatches Remove Curse, stamps one lv3 cast row with the chosen target, clears', async () => {
    const { result } = renderFlow();

    await arm(result, makeSpell({ name: 'Remove Curse', level: 3, range: 'Touch' }));
    expect(result.current.pendingRemoveCurse).not.toBeNull();

    await act(async () => {
      // Production transport (TargetSpellPopups handleRemoveCurseConfirm and
      // CharActions pick:'object'): the picker dispatches { targetName }.
      await result.current.handleRemoveCurseConfirm({ targetName: 'Goblin A' });
    });

    expect(confirmRemoveCurse).toHaveBeenCalledTimes(1);
    // The confirm seam is where the gated chooser pays (gates arm UNPAID).
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    // One cast row, stamped with the CHOSEN creature — SP-127 mis-stamp family:
    // targets must be the selection, never the whole candidate roster.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      spellName: 'Remove Curse',
      spellLevel: 3,
      targetName: 'Goblin A',
      targets: ['Goblin A'],
    }));
    expect(result.current.pendingRemoveCurse).toBeNull();
  });
});

// ── Magic Missile all-zero distribution: silent dismiss face ──────────────────
// The lv1 PAID confirm baseline (slot pay + distribution threading + zero lane
// log) lives in confirm-payloads.test.js (full-hook threading) and
// useComplexSpellHandlers.magicMissile-unpaid.test.js (paid twin, real slot
// bytes) — not duplicated here. The SP-005 unpaid refusal faces live in the
// unpaid file too.

describe('useSpellMetamagicFlow — Magic Missile all-zero distribution dismiss', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('all-zero distribution dismisses the popup: nothing paid, nothing executed, nothing logged — pending cleared', async () => {
    const { result, onExecute } = renderFlow();

    await arm(result, makeSpell({ name: 'Magic Missile', level: 1, range: '120 feet', damage: spells5e.find(s => s.name === 'Magic Missile').damage }));
    expect(result.current.pendingMagicMissile).not.toBeNull();

    await act(async () => {
      await result.current.handleMagicMissileConfirm({ distribution: { 'Goblin A': 0, 'Goblin B': 0 } });
    });

    // The SILENT dismiss (contrast the SP-005 refusal, which writes an
    // automation row and keeps pending armed): zero writes of any kind.
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(onExecute).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(result.current.pendingMagicMissile).toBeNull();
  });
});

// ── Psionic Sorcery gate→confirm integration (CLA-271) ─────────────────────────
// Handler-unit payment semantics → metamagic-handler.psionic.test.js (its
// matrix incl. the spell-detail usePsionicPayment opt-in forwarding — not
// duplicated here). These rows own what only the full hook can prove: the gate
// stamps psionicCost from the RAW spell level (queueSorceryMetamagic), confirm
// folds it into the logged spCost, and the stamp is inert without activation.

describe('useSpellMetamagicFlow — psionic sorcery gate→confirm integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isPsionicSpell.mockReturnValue(true);
    hasPsionicSorcery.mockReturnValue(true);
  });

  it('popup psionicActive: SP spent once at options cost, log spCost includes gate psionicCost', async () => {
    const { result, onExecute } = renderFlow();

    await arm(result, makeSpell({ name: 'Suggestion', level: 2, range: '30 feet' }));
    // Gate stamp: psionicCost = RAW spell level (2), owned nowhere else.
    expect(result.current.pendingMetamagic.psionicCost).toBe(2);

    await act(async () => {
      await result.current.handleConfirm({ totalCost: 1, options: ['Empowered Spell'], psionicActive: true });
    });

    // Options cost only — the psionic SP is prepareSpellCast's money, never
    // spent by the chooser itself.
    expect(spendSorceryPoints).toHaveBeenCalledTimes(1);
    expect(spendSorceryPoints).toHaveBeenCalledWith(CASTER, 1, CAMPAIGN, 10);
    // One-row law (improve attack-spell-double-cast-row, 2026-12-03): the
    // folded psionic cost is disclosed by the dedicated `metamagic_use` row
    // (logMetamagicUse args); the chooser writes NO `spell` row of its own.
    expect(addEntry).not.toHaveBeenCalled();
    expect(logMetamagicUse).toHaveBeenCalledWith(
      CAMPAIGN, CASTER, 'Suggestion', ['Empowered Spell', 'Psionic Sorcery'], 3,
    );
    expect(onExecute).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ psionicSpell: true })
    );
  });

  it('psionic-capable cast without psionic selection: cost and labels stay non-psionic', async () => {
    const { result, onExecute } = renderFlow();

    await arm(result, makeSpell({ name: 'Suggestion', level: 2, range: '30 feet' }));

    await act(async () => {
      await result.current.handleConfirm({ totalCost: 1, options: ['Subtle Spell'] });
    });

    // The ONLY pin for "gate-stamped psionicCost > 0 is ignored without
    // activation" — the unit matrix's non-psionic rows all carry psionicCost 0
    // and cannot catch an unguarded fold (useMetamagicHandler.js:78).
    expect(spendSorceryPoints).toHaveBeenCalledWith(CASTER, 1, CAMPAIGN, 10);
    expect(logMetamagicUse).toHaveBeenCalledWith(
      CAMPAIGN, CASTER, 'Suggestion', ['Subtle Spell'], 1,
    );
    expect(addEntry).not.toHaveBeenCalled();
    expect(onExecute).toHaveBeenCalledWith(
      expect.any(Object),
      expect.not.objectContaining({ psionicSpell: true })
    );
  });
});

// ── Lane guards: metamagic + multi-target no-pending (not in handler-guards) ──
// House pattern (handler-guards per-lane sweep / .skip.test.js 2026-12-13
// consolidation): the four guards are shared factory no-pending early-returns —
// ONE sweep misfiring every handler in sequence, asserted after EACH misfire
// for failure locality, adds confidence where four separate `it`s add only count.

describe('useSpellMetamagicFlow — metamagic/multi-target guards (no pending ⇒ no-op)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('every no-pending misfire spends nothing, logs nothing, executes nothing, leaves pendings closed', async () => {
    const { result, onExecute } = renderFlow();

    const misfires = [
      () => result.current.handleConfirm({ totalCost: 1, options: ['Empowered Spell'] }),
      () => result.current.handleSkip(),
      () => result.current.handleMultiTargetConfirm({}),
      () => result.current.handleMultiTargetSkip(),
    ];

    for (const misfire of misfires) {
      await act(async () => {
        await misfire();
      });

      expect(spendSorceryPoints).not.toHaveBeenCalled();
      expect(prepareSpellCast).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(onExecute).not.toHaveBeenCalled();
    }

    expect(result.current.pendingMetamagic).toBeNull();
    expect(result.current.pendingMultiTarget).toBeNull();
  });
});