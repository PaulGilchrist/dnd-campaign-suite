// @maintained-by-ai 2026-12-15
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Liveness (verified 2026-10-16, re-verified 2026-12-13) ──────────
// handle: LIVE — public/data/spells.json (5e "Resilient Sphere") and
//   public/data/2024/spells.json ("Otiluke's Resilient Sphere") both
//   declare automation.type "resilient_sphere" → HANDLER_MAP
//   (automation/index.js) → executeHandler on cast.

// ── Findings for owner follow-up (reported, not fixed here) ─────────
// 1. RESOLVED (fixpass#277, 2026-12-15): the dead verbatim duplicate exports
//    isResilientSphereActive / getResilientSphereSource were deleted from
//    the tail of this module — zero in-file callers, and the only import of
//    the module anywhere is `handle` (automation/index.js). The canonical
//    copies live in automationPassives.js, which is what every production
//    consumer imports (CreatureCard.jsx, useLoggedDiceRollAttack.js,
//    useLoggedDiceRollEventHandlers.js, contextBuilder-sync.js) — covered by
//    automationPassives.test.js. d20RollComputation.js receives the check as
//    an injected parameter (computeD20Roll), not an import.
// 2. Arity: getRuntimeValue is 2-arg (characterKey, propertyName) — the
//    handler's reads pass exactly 2 args (the dead 3rd campaignName arg was
//    pruned 2026-12-17; reads are characterKey-scoped regardless).
// 3. Name identity split: 5e data names the spell "Resilient Sphere", 2024
//    data "Otiluke's Resilient Sphere". The buff toggle keys on action.name;
//    the condition log hardcodes 'Resilient Sphere'.

// ── Coverage notes ──────────────────────────────────────────────────
// The targetEffects write lane routes through writeTargetEffectsBucket —
// its own delete-vs-POST law is covered by targetEffectsBucket.test.js, so
// the tests here pin only the handler's row shapes. The duration backstop
// uses the REAL clauseDurationClock (pure parser: 'Up to 1 minute' ⇒
// {rounds: 10, until: 'combat'} per the owner duration law). The
// toggle-off recast defect (fixed 2026-11-28 — the te lane used to
// re-add unconditionally, keeping the barrier stuck up) is pinned by the
// toggle-off test below.

// ── Mocks BEFORE imports ───────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  // Completes the module surface for targetEffectsBucket.js, which imports
  // it for the drained-bucket eviction branch (never exercised here — that
  // law lives in targetEffectsBucket.test.js).
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn().mockReturnValue(13),
  createSaveListener: vi.fn(() => ({
    promptId: 'test-prompt-id',
    promise: Promise.resolve({ success: false }),
  })),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn().mockReturnValue(['TestWizard', 'AllyPlayer']),
}));

// ── Imports ──────────────────────────────────────────────────────────

import { handle } from './resilientSphereHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Helpers ──────────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const casterName = 'TestWizard';
const targetName = 'EnemyGoblin';

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: { STR: 10, DEX: 10, CON: 10, INT: 16, WIS: 10, CHA: 10 },
    ...overrides,
  };
}

// Mirrors the real automation blocks in spells.json / 2024 spells.json;
// overrides MERGE over the defaults.
function makeAction(automation = {}, metaCtx = {}) {
  return {
    name: 'Resilient Sphere',
    automation: {
      type: 'spell',
      saveDc: 'ability',
      saveType: 'DEX',
      // Class A #1089: the disk resilient_sphere automation authors the
      // duration (5e 'Up to 1 minute' / 2024 'Concentration, up to 1 minute')
      // and the trigger lane now threads it through — the default mirrors that
      // healthy production byte (the retired literal value) instead of leaning
      // on the handler-side `|| 'Concentration, up to 1 minute'` fabrication
      // (now a refusal face, pinned below).
      duration: 'Concentration, up to 1 minute',
      ...automation,
    },
    metaCtx,
  };
}

function mockSaveResult(success) {
  savePrompt.createSaveListener.mockReturnValue({
    promptId: 'test-prompt-id',
    promise: Promise.resolve({ success, roll: 1, total: success ? 14 : 5 }),
  });
}

// Realistic state reads keyed by (characterKey, propertyName) — avoids the
// cross-contamination of mockReturnValue also feeding the targetEffects read.
function mockStore({ buffs = [], targetEffects = [] } = {}) {
  runtimeState.getRuntimeValue.mockImplementation((key, prop) => {
    if (prop === 'activeBuffs') return key === targetName ? buffs : [];
    if (prop === 'targetEffects') return targetEffects;
    return null;
  });
}

// ── Tests ────────────────────────────────────────────────────────────

describe('resilientSphereHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: targetName } });
    mockSaveResult(false);
    mockStore();
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [{ name: targetName }],
    });
  });

  describe('handle', () => {
    it('returns an info popup and writes nothing when combat context has no creatures (null, missing prop, or empty array)', async () => {
      for (const cs of [null, {}, { creatures: [] }]) {
        damageUtils.getCombatContext.mockResolvedValue(cs);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Resilient Sphere');
        expect(result.payload.description).toContain('No creatures in combat');
      }
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('Class A #1089: refuses with zero writes when the automation carries no duration (the retired `|| \'Concentration, up to 1 minute\'` fabrication is DELETED)', async () => {
      // validate-first guard at the TOP of handle() — before storeSpellLastAttack
      // and before ANY store write. S98/#1163 post-spend re-shape: handle() IS
      // the applier and runs AFTER the slot is paid (the trigger lane —
      // resilientSphereService inside executeSpellCast, downstream of the
      // metamagic pay), so the W13=A "Nothing spent." refusal row would be a
      // FALSE claim (#1119/#1157/#1163 doctrine) — the guard mints NO log row.
      // The fabricated duration never launders onto the buff row. Strongest
      // form: addEntry NOT called + exact console.error.
      const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
      const corruptAction = { name: 'Resilient Sphere', automation: { type: 'spell', saveDc: 'ability', saveType: 'DEX' }, metaCtx: {} };

      const result = await handle(corruptAction, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Resilient Sphere');
      expect(result.payload.description).toContain('refused');
      expect(result.payload.description).toContain('— zero writes.');
      expect(consoleSpy).toHaveBeenCalledWith(
        '[resilientSphereHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        corruptAction
      );
      // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
      // guard writes NOTHING (cast log AND refusal log both absent).
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('returns an info popup and writes nothing when no target resolves (null, undefined, or empty object)', async () => {
      for (const resolved of [null, undefined, {}]) {
        targetResolver.resolveTarget.mockResolvedValue(resolved);

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No target selected');
      }
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('prompts the DEX save with exact config; heightened casting flips disadvantage on', async () => {
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      await handle(makeAction({}, { metamagicHeighten: true }), makePlayerStats(), campaignName, null);

      expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'spell', saveDc: 'ability', saveType: 'DEX' }),
        expect.objectContaining({ name: casterName }),
      );
      expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName,
        spellName: 'Resilient Sphere',
        saveType: 'DEX',
        saveDc: 13,
        attackScope: 'single',
      });
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(1, campaignName, {
        targetName,
        saveType: 'DEX',
        saveDc: 13,
        dcSuccess: 'none',
        disadvantage: false,
      });
      expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(2, campaignName,
        expect.objectContaining({ targetName, saveType: 'DEX', saveDc: 13, disadvantage: true }));
    });

    it('save success: popup, ability_use + save_result only, zero-damage rollback record, no buff or expiration writes', async () => {
      mockSaveResult(true);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        `${targetName} succeeded on DEX save against Resilient Sphere.`
      );
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Resilient Sphere',
        description: `${casterName} casts Resilient Sphere on ${targetName}! ${targetName} must make a DEX save (DC 13) or be enclosed in a Resilient Sphere.`,
        promptId: 'test-prompt-id',
      });
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-resilient-sphere',
        targetName,
        saveDc: 13,
        saveType: 'DEX',
        success: true,
        description: `${targetName} succeeded on DEX save against Resilient Sphere.`,
      });
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveResult: 'success',
        roll: 1,
        total: 14,
        conditions: [],
        appliedDamage: 0,
      });
      // Exactly two log entries (no condition entry), no buff, no expiration.
      expect(logService.addEntry).toHaveBeenCalledTimes(2);
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('save failure (fresh enclosure): writes buff + targetEffect, queues the 10-round combat backstop, logs the ledger, records the failure rollback, returns the enclosure toast', async () => {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      // ── Toast ──
      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        `${targetName} failed DEX save and is enclosed in a Resilient Sphere. Nothing passes through the barrier. The sphere is immune to all damage. Inside can't be damaged from outside; inside can't damage outside. Creature can use action to roll sphere at half speed. Others can move it. Disintegrate destroys it.`
      );

      // ── Grant channels: target-side buff mirror + campaign targetEffect ──
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(targetName, 'activeBuffs', [
        {
          name: 'Resilient Sphere',
          effect: 'resilient_sphere',
          duration: 'Concentration, up to 1 minute',
          sourceCharacter: casterName,
        },
      ], campaignName);
      // writeTargetEffectsBucket forwards the 5th `true` arg verbatim
      // (repo-wide targetEffects-write convention).
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
        {
          target: targetName,
          effect: 'resilient_sphere',
          source: casterName,
          duration: 'concentration',
        },
      ], campaignName, true);

      // ── Concentration backstop expiration (exact removal pair, canonical
      // 1-minute ⇒ 10-round 'combat'-class clock) ──
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: casterName,
        targetName,
        effects: [
          { type: 'remove_active_buff', buffName: 'Resilient Sphere', effect: 'resilient_sphere' },
          { type: 'remove_target_effect', effectKey: 'resilient_sphere', target: targetName, source: casterName },
        ],
        campaignName,
        rounds: 10,
        until: 'combat',
      });

      // ── Ledger: cast, failed save, condition applied ──
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Resilient Sphere',
        description: `${casterName} casts Resilient Sphere on ${targetName}! ${targetName} must make a DEX save (DC 13) or be enclosed in a Resilient Sphere.`,
        promptId: 'test-prompt-id',
      });
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-resilient-sphere',
        targetName,
        saveDc: 13,
        saveType: 'DEX',
        success: false,
        description: `${targetName} failed DEX save against Resilient Sphere and is enclosed in a Resilient Sphere.`,
      });
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Resilient Sphere',
        reason: 'Resilient Sphere',
        note: expect.stringContaining('enclosed in Otiluke\'s Resilient Sphere'),
        timestamp: expect.any(Number),
      });

      // ── Rollback record ──
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: 1,
        total: 5,
        conditions: ['resilient_sphere'],
        appliedDamage: 0,
      });
    });

    it('custom automation duration flows onto the buff', async () => {
      const action = makeAction({ duration: 'Concentration, up to 2 minutes' });

      await handle(action, makePlayerStats(), campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        targetName,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({ duration: 'Concentration, up to 2 minutes' }),
        ]),
        campaignName,
      );
    });

    it('ally target auto-fails: no prompt, no target resolution, encloses via both grant channels', async () => {
      const action = makeAction({}, { resilientSphereTargetName: 'AllyPlayer' });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('failed DEX save');
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(targetResolver.resolveTarget).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'AllyPlayer',
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({ effect: 'resilient_sphere', sourceCharacter: casterName }),
        ]),
        campaignName,
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        expect.arrayContaining([
          expect.objectContaining({
            target: 'AllyPlayer',
            effect: 'resilient_sphere',
            source: casterName,
          }),
        ]),
        campaignName,
        true,
      );
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: casterName,
        targetName: 'AllyPlayer',
        effects: [
          { type: 'remove_active_buff', buffName: 'Resilient Sphere', effect: 'resilient_sphere' },
          { type: 'remove_target_effect', effectKey: 'resilient_sphere', target: 'AllyPlayer', source: casterName },
        ],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });

    it('toggle-off recast clears BOTH grant channels and skips the expiration — the barrier opens', async () => {
      const sphereTe = { target: targetName, effect: 'resilient_sphere', source: casterName, duration: 'concentration' };
      const hexTe = { target: targetName, effect: 'hex', source: 'OtherCaster' };
      mockStore({
        buffs: [{ name: 'Resilient Sphere', effect: 'resilient_sphere', sourceCharacter: casterName }],
        targetEffects: [sphereTe, hexTe],
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Buff mirror removed.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        targetName,
        'activeBuffs',
        [],
        campaignName,
      );
      // The targetEffect lane is filter-first on toggle-off — the sphere te
      // is evicted byte-exactly around the hex bystander, so
      // automationPassives.isResilientSphereActive reports the barrier DOWN.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [hexTe],
        campaignName,
        true,
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Honest ledger + toast: a release row, not an "applied" row, and no
      // phantom condition on the recorded target result.
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName,
        expect.objectContaining({ type: 'condition', action: 'removed', characterName: targetName, condition: 'Resilient Sphere' }));
      expect(logService.addEntry).not.toHaveBeenCalledWith(campaignName,
        expect.objectContaining({ type: 'condition', action: 'applied', characterName: targetName }));
      expect(result.payload.description).toContain('collapses');
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName,
        expect.objectContaining({ conditions: [] }));
    });
  });
});