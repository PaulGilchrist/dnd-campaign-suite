// @maintained-by-ai 2026-12-16
// handleSpellAttackClick lane only. The shared showCastPopup routing, confirm
// payment/metaCtx/pending-clearing semantics, skip lane, base API shape, and
// the damage-lane psionic truth table are owned by the sibling lanes
// (castClick / confirm / skip / modalRouting / aoeClick / base .test.js) —
// this file owns the attack-click contract: cannotAct gate (with denial
// popup), spell-not-found delegation, the non-sorcerer immediate cast
// (including the fixpass#348 known-spell sizing), and
// the pendingActionMetamagic the sorcerer lane queues from the SPELL object
// (spell.level — this lane ignores attack.spellLevel/castingTime; #1171/S91
// retired the pending's castingTime field — it rode NEITHER spell.casting_time
// nor attack.castingTime, the field was INERT), plus CLA-230 forcedMode/advantageReason
// threading through both cast paths and the attack-lane metamagic-wins gate,
// plus the CLA-216 Halfling Lucky autoReroll carrier (the armed triple rides
// the fold — the fold carries, the roll seam consumes).
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useActionSpellMetamagic } from './useActionSpellMetamagic.js';
import {
  makeHookProps,
  makeAttack,
  makeSpell,
  makePlayerStats,
  makeNonSorcererStats,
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
// seam's stamps and the fold's carriers ride into executeSpellCast's metaCtx
// exactly as in production. A dropping mock would hide the seam.
vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn((spell, metaCtx) => Promise.resolve({ modifiedSpell: { ...spell }, metaCtx: { ...metaCtx } })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
  executeSpellCast: vi.fn(() => Promise.resolve(null)),
}));

const { executeSpellCast } = await import('../../services/rules/spells/spellCastService.js');
const { prepareSpellCast, isFreeCastAuthorized } = await import('../../services/rules/spells/spellPreparationService.js');
const { isPsionicSpell, hasPsionicSorcery } = await import('../../services/rules/spells/metamagicRules.js');

// ── Click harness ────────────────────────────────────────────────────────────
// Renders the hook and clicks handleSpellAttackClick; returns props/result and
// a lazy lastCast() reader so assertions made after a later confirm see the
// newest cast, not a click-time snapshot. Mirrors the clickAoE pattern in the
// aoeClick lane.

async function clickAttack(propsOverrides = {}, attackOverrides = {}) {
  const props = makeHookProps(propsOverrides);
  const attack = makeAttack(attackOverrides);
  const { result } = renderHook(() => useActionSpellMetamagic(props));

  await act(async () => {
    await result.current.handleSpellAttackClick(attack);
  });

  return {
    props,
    attack,
    result,
    lastCast: () => executeSpellCast.mock.calls.at(-1) ?? [null, null, null],
  };
}

const sorcererWith = (spell) => ({
  playerStats: makePlayerStats({ spellAbilities: { spells: [spell] } }),
});

describe('useActionSpellMetamagic - handleSpellAttackClick', () => {
  setupBeforeEach();

  // ── Guards and delegation ──────────────────────────────────────────────────

  it('blocks the click when cannotAct is true: loud denial popup, no delegate, no cast, nothing queued', async () => {
    const { props, result } = await clickAttack({ cannotAct: true });

    // RB-1115: a blocked press pops the canonical condition reason (enforcement
    // off path) and stops before any spell lookup or cast dispatch.
    expect(props.setPopupHtml).toHaveBeenCalledWith(
      expect.stringContaining('cannot take actions'),
    );
    expect(props.handleAttackClick).not.toHaveBeenCalled();
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(executeSpellCast).not.toHaveBeenCalled();
    expect(result.current.pendingActionMetamagic).toBeNull();
  });

  it('delegates to handleAttackClick when the spell is not found (any class)', async () => {
    for (const stats of [makePlayerStats(), makeNonSorcererStats()]) {
      const { props, attack } = await clickAttack({
        playerStats: { ...stats, spellAbilities: { spells: [] } },
      }, { name: 'UnknownSpell' });

      expect(props.handleAttackClick).toHaveBeenCalledWith(attack);
      expect(executeSpellCast).not.toHaveBeenCalled();
    }
  });

  // ── Non-sorcerer: immediate cast (castSpellAttackWithoutMetamagic) ───────

  it('casts immediately for a non-sorcerer, threading target info and inventing no forcedMode/advantageReason', async () => {
    const spell = makeSpell();
    const buildCtx = vi.fn(async () => ({ targetName: 'Orc B' }));
    const { lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [spell] } }), buildCtx },
    );

    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    const [, castMetaCtx, castOpts] = lastCast();
    // CLA-230: no ctx.forcedMode ⇒ nothing fabricated into the cast metaCtx.
    expect(castMetaCtx.forcedMode).toBeUndefined();
    expect(castMetaCtx.advantageReason).toBeUndefined();
    expect(await castOpts.getTargetInfo()).toEqual({ name: 'Orc B' });
  });

  it('CLA-230 + attribution parity: threads ctx.forcedMode and advantageReason into the non-sorcerer cast', async () => {
    const buildCtx = vi.fn(async () => ({
      targetName: 'Zombie 1',
      forcedMode: 'disadvantage',
      advantageReason: 'Corona of Light — sunlight aura of War_Cleric — proximity unmeasured (gridless) — GM-enforced',
    }));
    const { lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell()] } }), buildCtx },
    );

    const castMetaCtx = lastCast()[1];
    expect(castMetaCtx.forcedMode).toBe('disadvantage');
    expect(castMetaCtx.advantageReason).toBe('Corona of Light — sunlight aura of War_Cleric — proximity unmeasured (gridless) — GM-enforced');
  });

  // ── CLA-216: the Halfling Lucky autoReroll carrier rides the fold ─────────
  // applyAttackFeatureContext arms ctx.autoReroll/autoRerollCondition/
  // autoRerollBonus on the press ctx (CharActions.attackFeatureContext.js —
  // pinned in CharActions.luckyAttack.test.js); the fold must CARRY the armed
  // triple into the cast metaCtx, independent of the forcedMode gate (a Lucky
  // press with no aura carries no forcedMode). The carrier keys are exactly
  // what the roll seam consumes: noSavePath spreads metaCtx into the roll
  // context (noSavePath.test.js pins the metaCtx→roll-ctx spread), and
  // d20RollComputation.js resolveAttackRoll rerolls a natural 1 on
  // { autoReroll: true, autoRerollCondition: 'roll_equals_1' } — the attack
  // face of that gate is pinned in d20RollComputation.test.js (CLA-216
  // describe). The fold carries only; it never re-implements the reroll.

  it('CLA-216: threads the armed Lucky triple into the non-sorcerer cast metaCtx — no forcedMode needed', async () => {
    const buildCtx = vi.fn(async () => ({
      targetName: 'Goblin A',
      autoReroll: true,
      autoRerollCondition: 'roll_equals_1',
      autoRerollBonus: '+5',
    }));
    const { lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell()] } }), buildCtx },
    );

    const castMetaCtx = lastCast()[1];
    expect(castMetaCtx.autoReroll).toBe(true);
    expect(castMetaCtx.autoRerollCondition).toBe('roll_equals_1');
    expect(castMetaCtx.autoRerollBonus).toBe('+5');
  });

  it('CLA-216 + CLA-230: forcedMode and the Lucky triple ride together in one cast', async () => {
    const buildCtx = vi.fn(async () => ({
      targetName: 'Goblin A',
      forcedMode: 'advantage',
      advantageReason: 'Moonlight Step — next attack advantage',
      autoReroll: true,
      autoRerollCondition: 'roll_equals_1',
      autoRerollBonus: null,
    }));
    const { lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell()] } }), buildCtx },
    );

    const castMetaCtx = lastCast()[1];
    expect(castMetaCtx.forcedMode).toBe('advantage');
    expect(castMetaCtx.advantageReason).toBe('Moonlight Step — next attack advantage');
    expect(castMetaCtx.autoReroll).toBe(true);
    expect(castMetaCtx.autoRerollCondition).toBe('roll_equals_1');
    expect(castMetaCtx.autoRerollBonus).toBeNull();
  });

  it('CLA-216 no-flag face: a press ctx without the armed Lucky flag fabricates nothing into the cast', async () => {
    const buildCtx = vi.fn(async () => ({ targetName: 'Orc B' }));
    const { lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell()] } }), buildCtx },
    );

    const castMetaCtx = lastCast()[1];
    expect(castMetaCtx.autoReroll).toBeUndefined();
    expect(castMetaCtx.autoRerollCondition).toBeUndefined();
    expect(castMetaCtx.autoRerollBonus).toBeUndefined();
  });

  // ── Non-sorcerer: known-spell cast sizing (fixpass#348) ──────────────────
  // Row-first sizing with the spell's PRINTED level as the fallback — the
  // same idiom as the damage lane's castKnownSpell/resolveSpellDamage. The
  // CharActions hit-chip rows spread the spellbook entry (`level`, never
  // `spellLevel`), so the old `attack.spellLevel || 0` cast every leveled
  // known spell at level 0 — prepareSpellCast's cantrip branch then skipped
  // slot payment AND concentration tracking.

  it('sizes a spellLevel-less attack row at the spell printed level — never 0 for a leveled spell', async () => {
    const { props, lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell({ level: 3 })] } }) },
      { spellLevel: undefined },
    );

    expect(prepareSpellCast.mock.calls[0][0].level).toBe(3);
    expect(lastCast()[0].level).toBe(3);
    // The free-cast authorization gate sees the true level too (the
    // mastery/arcanum/ritual lanes key on it).
    expect(isFreeCastAuthorized).toHaveBeenCalledWith('TestWizard', 'Fireball', 3, props.playerStats, 'test-campaign');
  });

  it('keeps the row-first leg: an explicit attack.spellLevel sizes the cast (chosen slot level)', async () => {
    const { lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell({ level: 3 })] } }) },
      { spellLevel: 5 },
    );

    expect(prepareSpellCast.mock.calls[0][0].level).toBe(5);
    expect(lastCast()[0].level).toBe(5);
  });

  it('sizes a cantrip at 0 (cantrips print level 0 — the slotless cast stays correct)', async () => {
    const { lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell({ level: 0 })] } }) },
      { spellLevel: undefined },
    );

    expect(prepareSpellCast.mock.calls[0][0].level).toBe(0);
    expect(lastCast()[0].level).toBe(0);
  });

  // ── Sorcerer: queue pending metamagic from the SPELL, not the attack row ──

  it.each([
    {
      label: 'spell.level wins over the attack row and the retired castingTime never rides the pending (spell.casting_time kept as a deletion falsifier)',
      spell: { level: 4, casting_time: '1 Bonus Action' },
      attack: { spellLevel: 0 },
      expected: { spellName: 'Fireball', spellLevel: 4 },
    },
    {
      label: 'the pending carries NO castingTime even when the spell has none — the field is retired, never fabricated',
      spell: { casting_time: undefined },
      attack: {},
      expected: { spellName: 'Fireball', spellLevel: 3 },
    },
  ])('queues pendingActionMetamagic from the SPELL — $label', async ({ spell, attack, expected }) => {
    const { result } = await clickAttack(
      sorcererWith(makeSpell(spell)),
      attack,
    );

    expect(result.current).toMatchObject({
      pendingActionMetamagic: expect.objectContaining({
        ...expected,
        isPsionic: false,
        psionicCost: 0,
        action: expect.any(Function),
      }),
    });
    // #1171 (S91 F2) pin flip — the pending shape no longer carries castingTime
    // (the retired `spell.casting_time || 'Action'` tail fabricated it; case 2's
    // old expected `castingTime: 'Action'` was a fabrication blessing). The
    // spell fixture's casting_time (case 1) is a deletion falsifier: the value
    // exists on the row and provably no longer rides the pending. INERT field —
    // zero consumers (ActionMetamagicHost forwards none of it).
    expect(result.current.pendingActionMetamagic).not.toHaveProperty('castingTime');
    // Queue-only: the click itself never prepares or casts.
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(executeSpellCast).not.toHaveBeenCalled();
  });

  it('flags psionic and charges spell.level only when spell and sorcery both agree', async () => {
    const cases = [
      // spell.level (4), not the attack row (2), sets the psionic cost.
      { isPsionic: true, hasSorcery: true, expectPsionic: true, expectCost: 4 },
      { isPsionic: true, hasSorcery: false, expectPsionic: false, expectCost: 0 },
    ];

    for (const c of cases) {
      isPsionicSpell.mockReturnValue(c.isPsionic);
      hasPsionicSorcery.mockReturnValue(c.hasSorcery);

      const { result } = await clickAttack(
        sorcererWith(makeSpell({ level: 4 })),
        { spellLevel: 2 },
      );

      const pending = result.current.pendingActionMetamagic;
      expect(pending.isPsionic, `isPsionic ${c.isPsionic} hasSorcery ${c.hasSorcery}`).toBe(c.expectPsionic);
      expect(pending.psionicCost, `isPsionic ${c.isPsionic} hasSorcery ${c.hasSorcery}`).toBe(c.expectCost);
    }
  });

  // ── Sorcerer: metamagic-resolved cast (queueSpellAttackMetamagic.action) ──

  it('executes the queued cast on confirm with ctx.forcedMode, advantageReason, and target info', async () => {
    const buildCtx = vi.fn(async () => ({
      targetName: 'Goblin A',
      forcedMode: 'disadvantage',
      advantageReason: 'Lion rage aura — enemy of raging ElderPaladin — proximity unmeasured (gridless) — GM-enforced',
    }));
    const { result, lastCast } = await clickAttack({
      ...sorcererWith(makeSpell()),
      buildCtx,
    });

    expect(executeSpellCast).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.handleActionMetamagicConfirm({});
    });

    // CLA-230 + attribution parity survive the metamagic detour; pending
    // clearing and payment are the confirm lane's contract.
    const [, castMetaCtx, castOpts] = lastCast();
    expect(castMetaCtx.forcedMode).toBe('disadvantage');
    expect(castMetaCtx.advantageReason).toBe('Lion rage aura — enemy of raging ElderPaladin — proximity unmeasured (gridless) — GM-enforced');
    expect(await castOpts.getTargetInfo()).toEqual({ name: 'Goblin A' });
  });

  it('CLA-230: a forcedMode already in the metaCtx (e.g. innate sorcery) wins over the ctx value', async () => {
    const buildCtx = vi.fn(async () => ({ targetName: 'Zombie 1', forcedMode: 'advantage' }));
    const { result } = await clickAttack({
      ...sorcererWith(makeSpell()),
      buildCtx,
    });

    // An explicit forcedMode already in metaCtx must not be overwritten by the
    // ctx value (mirrors handleNoSavePath's innate-sorcery `!metaCtx?.forcedMode` gate).
    await act(async () => {
      await result.current.pendingActionMetamagic.action({ forcedMode: 'normal' });
    });

    expect(executeSpellCast.mock.calls.at(-1)[1].forcedMode).toBe('normal');
  });

  it('CLA-216: the armed Lucky triple survives the metamagic detour (sorcerer lane)', async () => {
    const buildCtx = vi.fn(async () => ({
      targetName: 'Goblin A',
      autoReroll: true,
      autoRerollCondition: 'roll_equals_1',
      autoRerollBonus: '+5',
    }));
    const { result, lastCast } = await clickAttack({
      ...sorcererWith(makeSpell()),
      buildCtx,
    });

    await act(async () => {
      await result.current.handleActionMetamagicConfirm({});
    });

    const castMetaCtx = lastCast()[1];
    expect(castMetaCtx.autoReroll).toBe(true);
    expect(castMetaCtx.autoRerollCondition).toBe('roll_equals_1');
    expect(castMetaCtx.autoRerollBonus).toBe('+5');
  });

  // ── S304 (Class A no-fallback law — #1361 S293 census finding 1): the
  // attack lane's queued action carries the SAME payment seam as the damage
  // lane's (one pendingActionMetamagic state, one confirm/skip pair — the
  // family-extension face of the fix). Pre-fix BOTH queued actions committed
  // executeSpellCast with zero slot payment.
  it('S304: the attack lane pays through the seam — an UNPAID leveled cast refuses before executeSpellCast', async () => {
    prepareSpellCast.mockResolvedValueOnce({ modifiedSpell: {}, metaCtx: { slotConsumed: false } });
    const { props, result } = await clickAttack(sorcererWith(makeSpell()));

    expect(prepareSpellCast).not.toHaveBeenCalled(); // queue-only at click

    await act(async () => {
      await result.current.handleActionMetamagicConfirm({});
    });

    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(executeSpellCast).not.toHaveBeenCalled();
    expect(props.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      type: 'automation_info',
      name: 'Fireball',
      automationType: 'unpaid_cast_refused',
    }));
  });
});
