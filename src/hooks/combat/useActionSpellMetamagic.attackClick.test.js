// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// handleSpellAttackClick lane only. The shared showCastPopup routing, confirm
// payment/metaCtx/pending-clearing semantics, skip lane, base API shape, the
// damage-lane psionic truth table, and the non-sorcerer UNPAID-REFUSAL
// authority are owned by the sibling lanes (castClick / confirm / skip /
// modalRouting / aoeClick / base .test.js / s293-unpaid-refusal — confirm
// defers the attack lane's S304 refusal twin HERE). This file owns the
// attack-click contract:
//   • the cannotAct gate (with denial popup) and spell-not-found delegation;
//   • the non-sorcerer immediate cast (castSpellAttackWithoutMetamagic):
//     fixpass#348 known-spell sizing (row-first, printed-level fallback,
//     cantrip 0) and the foldAttackRollFlags carrier faces — CLA-230
//     forcedMode/advantageReason and the CLA-216 Halfling Lucky autoReroll
//     triple (INDEPENDENT carriers: the armed triple rides the fold with no
//     forcedMode needed; the roll seam consumes it), plus the no-fabrication
//     face on a bare press ctx;
//   • the sorcerer lane queueing pendingActionMetamagic from the SPELL
//     object (spell.level — this lane ignores attack.spellLevel; #1171/S91
//     retired the pending's castingTime field — it rode NEITHER
//     spell.casting_time nor attack.castingTime, the field was INERT), the
//     psionic agreement gate, the carriers surviving the metamagic detour to
//     the queued cast, the metaCtx forcedMode precedence gate, and the S304
//     attack-lane unpaid-refusal twin.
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
const { addEntry } = await import('../../services/ui/logService.js');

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
      const { props, result, attack } = await clickAttack({
        playerStats: { ...stats, spellAbilities: { spells: [] } },
      }, { name: 'UnknownSpell' });

      expect(props.handleAttackClick).toHaveBeenCalledWith(attack);
      expect(executeSpellCast).not.toHaveBeenCalled();
      // Delegation REPLACES every class branch — a sorcerer queues nothing.
      expect(result.current.pendingActionMetamagic).toBeNull();
    }
  });

  // ── Non-sorcerer: immediate cast (castSpellAttackWithoutMetamagic) ───────

  it('casts immediately for a non-sorcerer and fabricates no roll flags — a bare press ctx threads only the target', async () => {
    const buildCtx = vi.fn(async () => ({ targetName: 'Orc B' }));
    const { lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell()] } }), buildCtx },
    );

    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    const [, castMetaCtx, castOpts] = lastCast();
    // CLA-230 + CLA-216 no-flag faces: no ctx.forcedMode and no armed Lucky
    // flag ⇒ nothing fabricated into the cast metaCtx.
    expect(castMetaCtx.forcedMode).toBeUndefined();
    expect(castMetaCtx.advantageReason).toBeUndefined();
    expect(castMetaCtx.autoReroll).toBeUndefined();
    expect(castMetaCtx.autoRerollCondition).toBeUndefined();
    expect(castMetaCtx.autoRerollBonus).toBeUndefined();
    expect(await castOpts.getTargetInfo()).toEqual({ name: 'Orc B' });
  });

  it('CLA-230 + CLA-216: forcedMode, its attribution reason, and the Lucky triple ride together into the non-sorcerer cast', async () => {
    const buildCtx = vi.fn(async () => ({
      targetName: 'Goblin A',
      forcedMode: 'advantage',
      advantageReason: 'Moonlight Step — next attack advantage',
      autoReroll: true,
      autoRerollCondition: 'roll_equals_1',
      // A null bonus rides too — the carrier assigns the triple unconditionally
      // once the armed flag is present.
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

  // The carriers are INDEPENDENT (CLA-216: "a Lucky press with no aura
  // carries no forcedMode and must still thread") — the armed triple must
  // ride with NO forcedMode present, and no forcedMode may be fabricated.

  it('CLA-216: the armed Lucky triple rides WITHOUT any forcedMode — the carriers are independent', async () => {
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
    expect(castMetaCtx.forcedMode).toBeUndefined();
  });

  // ── Non-sorcerer: known-spell cast sizing (fixpass#348) ──────────────────
  // Row-first sizing with the spell's PRINTED level as the fallback — the
  // same idiom as the damage lane's castKnownSpell/resolveSpellDamage. The
  // CharActions hit-chip rows spread the spellbook entry (`level`, never
  // `spellLevel`), so the old `attack.spellLevel || 0` cast every leveled
  // known spell at level 0 — prepareSpellCast's cantrip branch then skipped
  // slot payment AND concentration tracking.

  it.each([
    {
      label: 'an explicit attack.spellLevel sizes the cast (chosen slot level) — row-first',
      rowLevel: 5, printedLevel: 3, expected: 5,
    },
    {
      label: 'a spellLevel-less row sizes at the spell printed level — never 0 for a leveled spell',
      rowLevel: undefined, printedLevel: 3, expected: 3,
    },
    {
      label: 'a cantrip (printed 0) sizes at the slotless level-0 cast',
      rowLevel: undefined, printedLevel: 0, expected: 0,
    },
  ])('fixpass#348 sizing: $label', async ({ rowLevel, printedLevel, expected }) => {
    const { props, lastCast } = await clickAttack(
      { playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell({ level: printedLevel })] } }) },
      { spellLevel: rowLevel },
    );

    expect(prepareSpellCast.mock.calls[0][0].level).toBe(expected);
    expect(lastCast()[0].level).toBe(expected);
    // The free-cast authorization gate sees the true level too (the
    // mastery/arcanum/ritual lanes key on it).
    expect(isFreeCastAuthorized).toHaveBeenCalledWith('TestWizard', 'Fireball', expected, props.playerStats, 'test-campaign');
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

  it('flags psionic and charges spell.level only when spell and sorcery agree', async () => {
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

  it('CLA-230 + CLA-216: the press ctx carriers and target info survive the metamagic detour to the queued cast', async () => {
    const buildCtx = vi.fn(async () => ({
      targetName: 'Goblin A',
      forcedMode: 'disadvantage',
      advantageReason: 'Lion rage aura — enemy of raging ElderPaladin — proximity unmeasured (gridless) — GM-enforced',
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

    const [, castMetaCtx, castOpts] = lastCast();
    expect(castMetaCtx.forcedMode).toBe('disadvantage');
    expect(castMetaCtx.advantageReason).toBe('Lion rage aura — enemy of raging ElderPaladin — proximity unmeasured (gridless) — GM-enforced');
    expect(castMetaCtx.autoReroll).toBe(true);
    expect(castMetaCtx.autoRerollCondition).toBe('roll_equals_1');
    expect(castMetaCtx.autoRerollBonus).toBe('+5');
    expect(await castOpts.getTargetInfo()).toEqual({ name: 'Goblin A' });
  });

  it('CLA-230: a forcedMode already in the metaCtx (e.g. innate sorcery) wins over the ctx value', async () => {
    const buildCtx = vi.fn(async () => ({ targetName: 'Zombie 1', forcedMode: 'advantage' }));
    const { result, lastCast } = await clickAttack({
      ...sorcererWith(makeSpell()),
      buildCtx,
    });

    // An explicit forcedMode already in metaCtx must not be overwritten by the
    // ctx value (mirrors handleNoSavePath's innate-sorcery `!metaCtx?.forcedMode` gate).
    await act(async () => {
      await result.current.pendingActionMetamagic.action({ forcedMode: 'normal' });
    });

    expect(lastCast()[1].forcedMode).toBe('normal');
  });

  // ── S304 (Class A no-fallback law — #1361 S293 census finding 1): the
  // attack lane's queued action carries the SAME payment seam as the damage
  // lane's (one pendingActionMetamagic state, one confirm/skip pair — the
  // family-extension face of the fix). Pre-fix BOTH queued actions committed
  // executeSpellCast with zero slot payment. confirm.test.js pins the damage
  // lane's twin and defers THIS face here.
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
    // The refusal audit row lands too (the addUnpaidCastRefusalRow family
    // shape — the popup alone would leave the refusal unlogged).
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'automation',
      characterName: 'TestSorcerer',
      automationType: 'fireball_refused',
      name: 'Fireball',
      description: expect.stringContaining('No spell slot available at level 3'),
    }));
  });
});