// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/* ------------------------------------------------------------------ */
/*  Direct-module face of the exported refundSpellBreakerSlot          */
/*  (execution/helpers.js:150-155). Canon #1478: THIS file owns the    */
/*  direct face of the export; the barrel surface and the gated twin   */
/*  are owned by siblings and NOT duplicated here.                     */
/*                                                                     */
/*  Coverage ownership map (re-verified 2026-12-24):                   */
/*   • THIS FILE — the ungated direct face: read → guard → +1 write    */
/*     at the exported function itself. The full gate table            */
/*     (tuple census, null, negative) is delegated here by             */
/*     spellCastService.test.js:249-255, which keeps only the BARREL   */
/*     re-export liveness row (0→1 at lv3).                            */
/*   • helpers-dispelMagic.test.js — the GUARDED twin                  */
/*     refundDispelSpellBreakerSlot (helpers.js:201) at the dispel-    */
/*     failure seam (triggerDispelMagic :218, checkFailed :247):       */
/*     exact-refund rows and zero-refund-no-grant rows.                */
/*   • counterSpellHandler.spellBreaker.test.js — the Counterspell     */
/*     lane; counterSpellHandler.js has its OWN same-named local       */
/*     (helpers.js:148-149: no edge to this symbol).                   */
/*                                                                     */
/*  SUT contract: ungated runtime read-modify-write — exactly one      */
/*  2-arg read of `spell_slots_level_<level>` (getRuntimeValue takes   */
/*  only (characterKey, propertyName) — useRuntimeState.js:141), then  */
/*  guard `currentSlots == null || currentSlots < 0` (:153), then one  */
/*  4-arg write of stored+1 with campaignName. Void return.            */
/*                                                                     */
/*  Disk anchor: Spell Breaker is 2024-only Abjurer lv10               */
/*  (public/data/2024/classes.json:13309; zero hits in the 5e          */
/*  classes.json). Manifest CLA-322 (docs/automations-manifest.json:   */
/*  6218): "slot isn't expended if spell fails to stop a spell" — the  */
/*  refund is an instantaneous slot-level +1 at the failure seam: no   */
/*  clock, no stored expiry (NO-CLOCK); addExpiration never fires.     */
/*                                                                     */
/*  Mock set: helpers.js imports 17 modules (:1-17); the 13            */
/*  side-effect/heavy ones are mocked below, the 4 inert pure-utility  */
/*  modules (durationLadder, damageHandlerUtils,                       */
/*  targetEffectsBucket, spellDamageUtils) load as-is. The unit under  */
/*  test (:150) is never mocked.                                       */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi } from 'vitest';

/* ------------------------------------------------------------------ */
/*  Mocks — dependencies of helpers.js                                  */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../../effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../features/spellUtils.js', () => ({
  usesSpellSlot: vi.fn(() => true),
}));

vi.mock('../../../../automation/handlers/class-wizard/arcaneWardHandler.js', () => ({
  onAbjurationSpellCast: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 5, rolls: [5] })),
  rollExpressionMaximized: vi.fn(() => ({ total: 8, rolls: [8] })),
  applyHealingRerollOnes: vi.fn(() => ({ displayRolls: [5], originalRolls: [5] })),
}));

vi.mock('../../../../combat/automation/automationService.js', () => ({
  markFortifiedHealthUsedIfGranted: vi.fn(),
  resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
  hasHealingMaximizationForTarget: vi.fn(() => false),
  hasRerollHealingOnes: vi.fn(() => false),
}));

vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

/* ------------------------------------------------------------------ */
/*  SUT imports after mocks                                             */
/* ------------------------------------------------------------------ */

import { refundSpellBreakerSlot } from './helpers.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';

/* ------------------------------------------------------------------ */
/*  Tests                                                               */
/* ------------------------------------------------------------------ */

describe('refundSpellBreakerSlot — direct slot refund (ungated face)', () => {
  it('refunds the ACTUAL cast slot level: exactly one 2-arg read of spell_slots_level_<level>, exactly one 4-arg write of stored+1, void return', () => {
    // Two arms with distinct numerics kill every hardcoded-value mutant:
    // lv5 stored-0 kills a truthy-guard mutant (0 is falsy) and pins the
    // zero-boundary; lv9/7 kills hardcoded level, off-by-one and
    // constant-write mutants. Cross-file: 0→1@lv3 barrel face lives in
    // spellCastService.test.js; 2→3 through the gated twin lives in
    // helpers-dispelMagic.test.js — no data point duplicated here.
    const arms = [
      { spellLevel: 5, stored: 0 },
      { spellLevel: 9, stored: 7 },
    ];

    for (const { spellLevel, stored } of arms) {
      vi.clearAllMocks();
      getRuntimeValue.mockReturnValue(stored);

      const result = refundSpellBreakerSlot('TestWizard', spellLevel, 'test-campaign');

      const slotKey = `spell_slots_level_${spellLevel}`;
      // Read census: exactly one read, exact 2-arg call.
      expect(getRuntimeValue.mock.calls).toEqual([['TestWizard', slotKey]]);
      // Write census: exactly one refund write, exact 4-arg tuple, stored+1.
      expect(setRuntimeValue.mock.calls).toEqual([
        ['TestWizard', slotKey, stored + 1, 'test-campaign'],
      ]);
      expect(result).toBeUndefined();
    }
  });

  it('writes nothing when the stored count is missing (null/undefined — loose `== null` guard) or negative; the guard READ happens first', () => {
    // null+undefined together kill a `=== null` mutant (undefined would reach
    // `+1` and write NaN); -1 kills a dropped `< 0` clause (would write 0).
    for (const stored of [null, undefined, -1]) {
      vi.clearAllMocks();
      getRuntimeValue.mockReturnValue(stored);

      const result = refundSpellBreakerSlot('TestWizard', 3, 'test-campaign');

      // The guard READ first — an always-return mutant that skips the read
      // fails here, not trivially.
      expect(getRuntimeValue.mock.calls).toEqual([['TestWizard', 'spell_slots_level_3']]);
      expect(setRuntimeValue.mock.calls).toEqual([]);
      expect(result).toBeUndefined();
    }
  });
});