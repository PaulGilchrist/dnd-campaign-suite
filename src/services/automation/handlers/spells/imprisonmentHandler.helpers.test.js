// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * imprisonment PAIR lane 1/2 (helpers) — partner: imprisonmentHandler.test.js (#1928).
 *
 * This lane owns the exported predicate isImprisonmentBlocked — the LIVE
 * Imprisonment-barrier gate. Production consumers (verified 2026-12-11):
 * hooks/combat/attackBlockers.js, rules/spells/spellCastService/execution/
 * blockChecks.js, combat/steps/attackRollHousekeeping.js. Every consumer test
 * (blockChecks*.test.js, useLoggedDiceRollAttack.*.test.js) vi.mock()s this
 * module, so this file is the repo's ONLY direct pin of the gate — full
 * contract kept.
 *
 * The private helper getImprisonmentEffects is pinned through the live
 * predicate: exact-key TWO-ARG read of campaign:targetEffects (the gate
 * deliberately ignores its _campaignName param — the runtime store is a
 * module-global Map keyed by characterKey only), `|| []` null-store guard,
 * pure read (never writes), falsy-arg short-circuit BEFORE the store read.
 *
 * #1928 owns handle() orchestration (imports handle only) and, through it,
 * rollNpcImprisonmentSave + applyImprisonmentEffect. The handler has NO
 * dispatch lane — the former dispatchSaveResult/savePromptService seam refs
 * were retired as vacuous (partner re-audit 2026-12-11). No overlap here.
 *
 * The dead trapped-twin export isCreatureTrappedInImprisonment was deleted
 * 2026-11-30 (owner ruling W7=A — full rationale in the source comment);
 * this lane was already export-free, so nothing changed here beyond line
 * drift. This re-audit (2026-12-11) drops all line-number refs in favour of
 * names and consolidates fixture duplication: 17 cases → 10, every branch
 * of the gate still pinned (see test names).
 *
 * Consolidation flag (separate owner decision): AreaEffectTargetModalBase.jsx
 * trapEffectBlocksAttack re-implements the same same-source rule inline,
 * generalized across forcecage/maze/banishment/imprisonment — candidate to
 * call the predicate family instead of duplicating it.
 *
 * Turn-based: pure read predicates only — no timers, no game-state writes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

import { isImprisonmentBlocked } from './imprisonmentHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

describe('imprisonmentHandler.isImprisonmentBlocked (live gate — attackBlockers, blockChecks, attackRollHousekeeping)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads the campaign targetEffects bucket by exact key, tolerates a null store, and never writes', () => {
    // null is the production absent-key shape (getStore returns null for
    // missing keys) — exercises the || [] guard; the gate must not throw.
    getRuntimeValue.mockReturnValue(null);

    expect(isImprisonmentBlocked('Wizard', 'Goblin', 'test-campaign')).toBe(false);

    expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it.each([
    ['null attacker', null, 'Goblin'],
    ['empty target name', 'Wizard', ''],
  ])('%s short-circuits false BEFORE any store read', (_label, attacker, target) => {
    // Seed the NON-falsy side as imprisoned: without the falsy guard the
    // name-match would still trap it and the gate would return true.
    const trappedName = attacker || target;
    getRuntimeValue.mockReturnValue([
      { effect: 'imprisonment', target: trappedName, source: 'Archmage' },
    ]);

    expect(isImprisonmentBlocked(attacker, target, 'test-campaign')).toBe(false);
    expect(getRuntimeValue).not.toHaveBeenCalled();
  });

  it('non-imprisonment noise alone can never block — effect-name match is exact, near-misses excluded', () => {
    // 'imprisonment-adjacent' is the substring-trap: a filter that matches by
    // includes()/startsWith() would count it and block.
    getRuntimeValue.mockReturnValue([
      { effect: 'sanctuary', target: 'Wizard', source: 'Cleric' },
      { effect: 'imprisonment-adjacent', target: 'Goblin', source: 'Archmage' },
    ]);

    expect(isImprisonmentBlocked('Wizard', 'Goblin', 'test-campaign')).toBe(false);
  });

  it('prisoners elsewhere are irrelevant — neither attacker nor target imprisoned is not blocked', () => {
    getRuntimeValue.mockReturnValue([
      { effect: 'imprisonment', target: 'Ogre', source: 'CasterA' },
      { effect: 'sanctuary', target: 'Wizard', source: 'Cleric' },
    ]);

    expect(isImprisonmentBlocked('Wizard', 'Goblin', 'test-campaign')).toBe(false);
  });

  it.each([
    ['attacker', [{ effect: 'imprisonment', target: 'Wizard', source: 'Archmage' }]],
    ['target', [{ effect: 'imprisonment', target: 'Goblin', source: 'Archmage' }]],
  ])('only the %s is imprisoned by another caster → blocked', (_side, effects) => {
    getRuntimeValue.mockReturnValue(effects);

    expect(isImprisonmentBlocked('Wizard', 'Goblin', 'test-campaign')).toBe(true);
  });

  it('both imprisoned but by different casters → blocked, even when the attacker carries multiple imprisonment rows', () => {
    getRuntimeValue.mockReturnValue([
      { effect: 'imprisonment', target: 'Wizard', source: 'CasterA' },
      { effect: 'imprisonment', target: 'Wizard', source: 'CasterB' },
      { effect: 'imprisonment', target: 'Goblin', source: 'CasterC' },
    ]);

    expect(isImprisonmentBlocked('Wizard', 'Goblin', 'test-campaign')).toBe(true);
  });

  it('both imprisoned by the same caster → allowed: allies inside the barrier may fight; prisonType is not part of the match and a third prisoner changes nothing', () => {
    getRuntimeValue.mockReturnValue([
      { effect: 'imprisonment', target: 'Wizard', source: 'Archmage', prisonType: 'Slumber' },
      { effect: 'imprisonment', target: 'Goblin', source: 'Archmage', prisonType: 'Burial' },
      { effect: 'imprisonment', target: 'Ogre', source: 'Cleric' },
    ]);

    expect(isImprisonmentBlocked('Wizard', 'Goblin', 'test-campaign')).toBe(false);
  });

  it('any one of the attacker multiple sources matching the target source → allowed (some semantics)', () => {
    getRuntimeValue.mockReturnValue([
      { effect: 'imprisonment', target: 'Wizard', source: 'CasterA' },
      { effect: 'imprisonment', target: 'Wizard', source: 'CasterB' },
      { effect: 'imprisonment', target: 'Goblin', source: 'CasterA' },
    ]);

    expect(isImprisonmentBlocked('Wizard', 'Goblin', 'test-campaign')).toBe(false);
  });
});
