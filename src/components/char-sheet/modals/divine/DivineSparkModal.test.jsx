// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 09:49:28 — divine spark heal/harm chooser modal surface lane
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import DivineSparkModal from './DivineSparkModal.jsx';

// ── Ownership ──
// This file owns the heal/harm choice modal UI in isolation: verbatim header
// (charge readout incl. singular grammar and non-numeric-prop omission),
// prompt line, and button labels; damage-type radio gating and selection flow
// through every channel; the range→roll→choke-point seams emitting EXACT args
// (identity-pinned frozen combatContext into applyHealingToTarget/
// applyDamageToTarget); the full-shape save prompt payload (CLA-092 damage
// transport, CLA-063 corona disadvantage flag); save-DC derivation (real
// proficiency read, sheet spell save DC wins); pay-at-CONFIRM charge economy
// (exactly one decrement write + exact ability_use row + header countdown per
// confirm; zero-spend witnesses on every abort/refusal/Cancel lane); the
// save-result listener lifecycle (promptId match, single-shot, detail
// defaults, unmount-drain inertness); exact result-view text; Done/Cancel close lanes; overlay
// inertness. The component holds all display state locally and only WRITEs
// the Channel Divinity decrement through the mocked runtime-store seam.
// useOverlayEntranceFocus is intentionally REAL (not mocked): its capture/
// pull/stranded-restore tier is benign UI focus behavior with a single 0ms
// restore timer and no game-state effect.
// Deferred to owners:
// - DivineSparkModal.save-dismissed.test.jsx — the save-dismissed refusal
//   lane (matching/mismatched promptId, both-direction listener detach,
//   post-dismiss decremented header).
// - CharActionModals.SecondaryModals.jsx render site (+ its
//   secondary-targets/async-confirm-handlers tests, which mock this component)
//   — onClose → setModalState({ divineSparkModal: null }) wiring.
// - useCharActionsAutomation.js simpleModal('divineSparkModal') — open state
//   seeding of healExpression/damageExpression/saveType/wisModifier props.
// - divineSparkHandler.js — the automation lane that launches this modal.
// - savePrompt.js createSaveListener / applyHealing.js / applyDamage.js /
//   healingRoll.js internals — SSE broadcast, real HP writes, resistance
//   resolution; consumed here only as mocked seams with exact-arg pins.

// ── Hoisted fixtures ──
// Frozen so the identity pins below prove the component forwards the SAME
// combat-context object from getCombatContext to the heal/damage choke
// points, unmutated. Roll results are destructured by the component, so
// their identity is not observable — freezing guards fixture integrity only.
// promptSeq makes every createSaveListener arming mint a UNIQUE promptId so
// leaked listeners from earlier harm clicks (defect 4) stay inert via the
// component's promptId-mismatch guard — and dispatch helpers below pin the
// id actually handed to the component rather than hardcoding one.
const { combatContext, promptSeq } = vi.hoisted(() => ({
  combatContext: Object.freeze({
    creatures: [
      Object.freeze({ name: 'Orc Warrior', type: 'npc', currentHp: 20, maxHp: 40 }),
    ],
  }),
  promptSeq: { n: 0 },
}));

// ── Mocked modules ──
// Factory keys audited against the component's CURRENT import list (12
// modules; the 11 service seams below are mocked, useOverlayEntranceFocus is
// real): every imported name has a key, and no factory carries a key the
// component never imports — the old savePrompt factory exported a phantom
// `logSaveDismissed` (imported nowhere in this tree) that was purged here.

vi.mock('../../../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
  hasHealingMaximization: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../../services/automation/common/healingRoll.js', () => ({
  logHealingToSSE: vi.fn(),
}));

vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

vi.mock('../../../../services/combat/auras/coronaAuraUtils.js', () => ({
  getCoronaSaveDisadvantage: vi.fn(),
}));

// CLA-092: canonical choke points — clamping heal + typed damage application mocks.
vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

// Pay-at-CONFIRM (2026-11-05): the modal now writes the Channel Divinity
// decrement to the runtime store itself — pin the write through the mock.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as automationService from '../../../../services/combat/automation/automationService.js';
import * as logService from '../../../../services/ui/logService.js';
import * as healingRoll from '../../../../services/automation/common/healingRoll.js';
import * as savePrompt from '../../../../services/automation/common/savePrompt.js';
import * as corona from '../../../../services/combat/auras/coronaAuraUtils.js';
import * as damageUtils from '../../../../services/rules/combat/damageUtils.js';
import * as applyHealing from '../../../../services/rules/combat/applyHealing.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import * as rangeCheck from '../../../../services/rules/combat/rangeCheck.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';

// ── Fixtures & helpers ──

// Corrupt-row guard migration (Class A no-fallback — PB-tail family): the DC
// resolver reads the Wisdom row DIRECTLY (the wisModifier prop is laundered
// upstream), so the fixture carries the real row. 8 + WIS +3 + PB +2 = 13 —
// every DC-13 pin below stays byte-identical.
const defaultPlayerStats = Object.freeze({ name: 'Paladin1', level: 3, proficiency: 2, hitPoints: 40, abilities: Object.freeze([{ name: 'Wisdom', bonus: 3 }]) });

const baseProps = Object.freeze({
  featureName: 'Divine Spark',
  attackerName: 'Paladin1',
  targetName: 'Orc Warrior',
  campaignName: 'test-campaign',
  healExpression: '2d8',
  damageExpression: '3d6',
  damageTypes: Object.freeze(['Radiant']),
  saveType: 'CON',
  channelDivinityCharges: 2,
  playerStats: defaultPlayerStats,
});

// Fresh onClose per call — no cross-test mock residue.
function makeProps(overrides = {}) {
  return { ...baseProps, onClose: vi.fn(), ...overrides };
}

function renderModal(overrides) {
  return render(<DivineSparkModal {...makeProps(overrides)} />);
}

const healBtn = () => screen.getByRole('button', { name: 'Heal (2d8)' });
const harmBtn = () => screen.getByRole('button', { name: 'Harm (3d6 Radiant, CON save)' });

// Result paragraphs interleave <strong> children, which split getByText's
// default per-element text — pin the EXACT full line via textContent.
function paragraphWithText(text) {
  return screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === text);
}

function lastPromptId() {
  const results = savePrompt.createSaveListener.mock.results;
  expect(results, 'test dispatched a save-result before the modal armed a prompt').not.toHaveLength(0);
  return results[results.length - 1].value.promptId;
}

// Pin the promptId the component was actually issued (unique per arming —
// see promptSeq) rather than a hardcoded constant.
function dispatchSaveResult(success, overrides = {}) {
  return new CustomEvent('save-result', {
    detail: {
      promptId: lastPromptId(),
      success,
      total: success ? 8 : 5,
      roll: success ? 6 : 3,
      saveBonus: overrides.saveBonus ?? 2,
      ...overrides,
    },
  });
}

function findLogEntry(type, calls = logService.addEntry.mock.calls) {
  return calls.find((call) => call[1].type === type);
}

const spendCalls = () => logService.addEntry.mock.calls.filter((c) => c[1]?.type === 'ability_use');
const rollCalls = () => logService.addEntry.mock.calls.filter((c) => c[1]?.type === 'roll');

// NOTE — defect ledger after fixpass#449 (2026-12-17, the run2#1934 six-face
// line): FIXED here (source edits landed with these pin flips):
// 1. Dead guard REMOVED: handleHarm's `damageTypes.length > 1 && !damageType`
//    could never fire — damageType initialises to damageTypes[0] || 'Radiant'
//    and the radio onChange only ever sets non-empty strings (vestigial;
//    code-simplicity law).
// 2. `(Maximized)` suffix WIRED: handleHeal's setResult now carries
//    `maximized` — the suffix renders on a maximized heal (pinned below).
// 4. Listener leak FIXED: the harm lane's window listeners ride a
//    listenerLedgerRef with an unmount drain (StepsOfTheFeyTauntModal
//    fix#145 family idiom) — unmounting with a pending prompt makes late
//    save-result/save-dismissed inert (pinned below). The unique-per-arming
//    promptId guard still applies (see promptSeq).
// 6. Range gate now precedes the roll in BOTH lanes (fail-closed canon:
//    refuse before the spend) — refused casts consume no dice (pinned in the
//    refusal tests).
// 7. Chooser-face double-press FIXED (fixpass#SUB-BATCH-C B4-FAMILY
//    SELF-APPLY FLEET): both branch handlers dispatch INLINE through the
//    first await (isWithinRange) with no latch — a same-tick double-press
//    (same button OR the other branch) re-fired the whole lane (double heal /
//    double log; a SECOND save prompt armed = two GM adjudications + double
//    damage downstream). The shared dispatchedRef latch gates both faces —
//    REF-ONLY shape (the #551 HurlThroughHell precedent: setMode + setRolling
//    batch the chooser face away at stamp, so no state face survives to
//    drive); the null-roll abort branches RELEASE it (#510-#512 — the abort
//    commits nothing, the chooser returns re-armable). Pinned in the
//    'same-tick double-press latch' describe below + the abort re-arm legs.
// KEPT / adjudicated, NOT changed:
// 3. Unguarded awaits — DESIGN-EXACT (#449 trace): isWithinRange catches its
//    whole await body (rangeCheck.js try/catch → lenient true) and
//    getCombatContext in lenient mode catches fetch failure → null
//    (damageUtils.js) — both are contractually non-rejecting, so the
//    "Rolling..." strand is unreachable; a modal-side catch would be a dead
//    branch (#370 single-source-of-truth precedent). The UNCITED
//    applyHarmDamage lane (inside handleSaveResult) is NOT contractually
//    safe — applyDamageToTarget throws on bad input (applyDamage.js
//    validation throws) — recorded here, outside the filed faces' scope.
// 5. Formula defect KEPT PINNED per the filing instruction: '+' +
//    event.detail.saveBonus with an undefined bonus logs '1d20+undefined'
//    (pinned below); the saveBonus:0 → bare '1d20' leg is pinned alongside.

// ── Tests ──

describe('DivineSparkModal', () => {
  beforeEach(() => {
    // Re-baseline EVERY overridable stub on entry: mockReset drops leftover
    // mockReturnValueOnce queues, then each stub's baseline is re-stamped
    // explicitly (clearAllMocks would keep stale mockReturnValue overrides).
    for (const fn of [
      diceRoller.rollExpression,
      diceRoller.rollExpressionMaximized,
      automationService.hasHealingMaximization,
      logService.addEntry,
      healingRoll.logHealingToSSE,
      savePrompt.createSaveListener,
      corona.getCoronaSaveDisadvantage,
      damageUtils.getCombatContext,
      applyHealing.applyHealingToTarget,
      applyDamage.applyDamageToTarget,
      rangeCheck.isWithinRange,
      useRuntimeState.setRuntimeValue,
    ]) {
      fn.mockReset();
    }
    diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [4, 6], modifier: 0 });
    diceRoller.rollExpressionMaximized.mockReturnValue({ total: 20, rolls: [10, 10], modifier: 0, maximized: true });
    automationService.hasHealingMaximization.mockReturnValue(false);
    logService.addEntry.mockImplementation(() => Promise.resolve());
    savePrompt.createSaveListener.mockImplementation(() => ({ promptId: `test-prompt-${++promptSeq.n}` }));
    corona.getCoronaSaveDisadvantage.mockResolvedValue({ disadvantage: false });
    damageUtils.getCombatContext.mockResolvedValue(combatContext);
    applyHealing.applyHealingToTarget.mockImplementation((cs, targetName, amount) => {
      const creature = cs?.creatures?.find((c) => c.name === targetName);
      const maxHp = creature?.maxHp ?? 40;
      const currentHp = creature?.currentHp ?? 20;
      const newHp = Math.min(maxHp, currentHp + amount);
      return { newHp, oldHp: currentHp, maxHp, actualHeal: newHp - currentHp };
    });
    applyDamage.applyDamageToTarget.mockImplementation(async (cs, targetName, rawDamage) => ({
      finalDamage: rawDamage,
      oldHp: 20,
      newHp: Math.max(0, 20 - rawDamage),
    }));
    rangeCheck.isWithinRange.mockResolvedValue(true);
  });

  // ── Rendering & close lanes ──

  it('renders the overlay, header, prompt line, and enabled Heal/Harm/Cancel exactly', () => {
    renderModal();
    expect(document.querySelector('.sp-overlay')).toBeInTheDocument();
    // Header carries the charge readout — split-text: pin via container.
    expect(document.querySelector('.sp-header')).toHaveTextContent('Divine Spark');
    expect(screen.getByText('2 charges remaining')).toBeInTheDocument();
    expect(paragraphWithText('Channel divine energy at Orc Warrior.')).toBeInTheDocument();
    expect(healBtn()).toBeEnabled();
    expect(harmBtn()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.queryByText(/Rolling/)).not.toBeInTheDocument();
  });

  it.each([
    {
      label: 'multiple damage types',
      damageTypes: Object.freeze(['Radiant', 'Fire']),
      hasRadios: true,
    },
    {
      label: 'a single damage type',
      damageTypes: Object.freeze(['Radiant']),
      hasRadios: false,
    },
  ])('shows radio gating for $label', ({ damageTypes, hasRadios }) => {
    renderModal({ damageTypes });
    if (hasRadios) {
      expect(screen.getAllByRole('radio')).toHaveLength(2);
      expect(screen.getByRole('radio', { name: 'Radiant' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'Fire' })).not.toBeChecked();
    } else {
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    }
    // Harm label always names the currently selected type once, not each.
    expect(harmBtn()).toBeInTheDocument();
  });

  it('closes only via Cancel, and Cancel is a full zero-action witness at every seam', () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    // Overlay backdrop and modal container clicks stay inert — no close.
    fireEvent.click(document.querySelector('.sp-overlay'));
    fireEvent.click(document.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(diceRoller.rollExpressionMaximized).not.toHaveBeenCalled();
    expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    expect(corona.getCoronaSaveDisadvantage).not.toHaveBeenCalled();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
    // Pay-at-confirm: Cancel is the leak this move closes — no spend row,
    // no decrement write.
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // ── Same-tick double-press latch (fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY
  // FLEET — ShieldBash #481 / #510 / #511 / #519 / #521 / #524 / #528 / #551
  // idiom; the #551 HurlThroughHell REF-ONLY shape: setMode + setRolling batch
  // the chooser face away at stamp time, so the "Rolling…" face is the whole
  // user-facing contract during the window — no state face, no committed note) ──
  // Raw-dispatchEvent same-tick shape (#511/#521 mutant-discriminating): jsdom
  // fires onClick on programmatically disabled buttons, so the ref latch is the
  // only guard in the window; WITHOUT it a same-tick second press — same button
  // OR the other branch — re-fires the whole lane (double heal / double log; a
  // SECOND save prompt armed = two GM adjudications + double damage downstream).
  describe('same-tick double-press latch', () => {
    // The heal-leg double-press test was trimmed here (2026-12-26): the latch
    // is a single dispatchedRef, so a latch-removal mutant is already caught
    // by the harm leg below (second prompt + second spend) AND by the
    // cross-press test (which pins applyHealingToTarget called ONCE in the
    // heal lane). Keeping both remaining legs covers every distinct latch
    // mutation class at one test fewer.
    it('same-tick double-press on Harm arms exactly ONE save prompt and spends exactly once', async () => {
      renderModal();

      act(() => {
        const btn = harmBtn();
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await act(async () => {});

      expect(rangeCheck.isWithinRange).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(spendCalls()).toHaveLength(1);
      // One prompt armed → the modal parks on the Rolling face (the chooser
      // face is gone for the whole pending window).
      expect(screen.getByText(/Rolling/i)).toBeInTheDocument();
    });

    it('same-tick cross-press (Heal then Harm) runs exactly one lane — the shared latch gates both faces', async () => {
      renderModal();

      act(() => {
        healBtn().dispatchEvent(new MouseEvent('click', { bubbles: true }));
        harmBtn().dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await act(async () => {});

      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledTimes(1);
      expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
  });

  // ── Heal flow ──

  describe('heal seam', () => {
    it('rolls 2d8 once, routes through the canonical choke points with exact args, and renders the exact result lines (CLA-092)', async () => {
      renderModal();

      await act(async () => {
        fireEvent.click(healBtn());
      });

      expect(automationService.hasHealingMaximization).toHaveBeenCalledWith(defaultPlayerStats);
      expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('2d8');
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('Paladin1', 'Orc Warrior', 30);
      expect(damageUtils.getCombatContext).toHaveBeenCalledTimes(1);
      expect(damageUtils.getCombatContext).toHaveBeenCalledWith('test-campaign');
      // Identity pin: the exact frozen context object, never the fake-playerStats lane.
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledTimes(1);
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(combatContext, 'Orc Warrior', 10, 'test-campaign');
      expect(healingRoll.logHealingToSSE).toHaveBeenCalledWith('test-campaign', {
        targetName: 'Orc Warrior',
        sourceName: 'Divine Spark',
        actualHeal: 10,
        newHp: 30,
        maxHp: 40,
      });
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(paragraphWithText('Orc Warrior healed for 10 HP.')).toBeInTheDocument();
      expect(screen.getByText('Roll: 2d8 = 10')).toBeInTheDocument();
      expect(screen.getByText('Current HP: 30 / 40 (healed 10)')).toBeInTheDocument();
      expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    });

    it('propagates the clamped choke-point values (not the raw roll) into the SSE row and result view (CLA-092)', async () => {
      applyHealing.applyHealingToTarget.mockImplementationOnce((cs, targetName, amount) => {
        const maxHp = cs.creatures.find((c) => c.name === targetName).maxHp;
        const currentHp = 38;
        const newHp = Math.min(maxHp, currentHp + amount);
        return { newHp, oldHp: currentHp, maxHp, actualHeal: newHp - currentHp };
      });
      renderModal();

      await act(async () => {
        fireEvent.click(healBtn());
      });

      // Roll total 10, clamp leaves actualHeal 2 — both channels must carry
      // the clamped values.
      expect(paragraphWithText('Orc Warrior healed for 10 HP.')).toBeInTheDocument();
      expect(screen.getByText('Current HP: 40 / 40 (healed 2)')).toBeInTheDocument();
      expect(healingRoll.logHealingToSSE).toHaveBeenCalledWith('test-campaign', {
        targetName: 'Orc Warrior',
        sourceName: 'Divine Spark',
        actualHeal: 2,
        newHp: 40,
        maxHp: 40,
      });
    });

    it('refuses, logs, and spends nothing when the heal choke point returns null', async () => {
      applyHealing.applyHealingToTarget.mockImplementationOnce(() => null);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      renderModal();

      await act(async () => {
        fireEvent.click(healBtn());
      });

      expect(errorSpy).toHaveBeenCalledWith('[DivineSparkModal] applyHealingToTarget returned null for', 'Orc Warrior');
      expect(paragraphWithText('Orc Warrior was not found in combat — no healing applied.')).toBeInTheDocument();
      expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
      const refusal = findLogEntry('automation');
      expect(refusal).toBeDefined();
      expect(refusal[1]).toEqual({
        type: 'automation',
        characterName: 'Paladin1',
        abilityName: 'Divine Spark',
        automationType: 'divine_spark',
        automationDetail: 'divine_spark_refused',
        reason: 'Orc Warrior was not found in combat — no healing applied.',
        description: 'Divine Spark refused — Orc Warrior was not found in combat — no healing applied.',
        timestamp: expect.any(Number),
      });
      // Zero-spend witness: refusal keeps the charge.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(spendCalls()).toHaveLength(0);
      errorSpy.mockRestore();
    });

    it('uses the maximized roll when healing maximization applies', async () => {
      automationService.hasHealingMaximization.mockReturnValue(true);
      renderModal();

      await act(async () => {
        fireEvent.click(healBtn());
      });

      expect(diceRoller.rollExpressionMaximized).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollExpressionMaximized).toHaveBeenCalledWith('2d8');
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(paragraphWithText('Orc Warrior healed for 20 HP.')).toBeInTheDocument();
      // Defect 2 FIXED (fixpass#449): setResult carries maximized — the
      // "(Maximized)" suffix renders on the maximized roll line.
      expect(screen.getByText('Roll: 2d8 = 20 (Maximized)')).toBeInTheDocument();
      expect(screen.getByText('Current HP: 40 / 40 (healed 20)')).toBeInTheDocument();
      expect(screen.getByText(/\(Maximized\)/)).toBeInTheDocument();
    });
  });

  // ── Roll abort (null roll) ──

  it.each([
    { mode: 'heal', button: 'Heal (2d8)' },
    { mode: 'harm', button: 'Harm (3d6 Radiant, CON save)' },
  ])('aborts $mode with no side effects and zero spend when rollExpression returns null', async ({ mode, button }) => {
    diceRoller.rollExpression.mockReturnValue(null);
    renderModal();

    // act-flushed: the range gate is now the FIRST await (fixpass#449
    // defect 6 — gate before roll), so the abort settles inside the flush.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: button }));
    });

    expect(rangeCheck.isWithinRange).toHaveBeenCalledTimes(1);
    expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('Paladin1', 'Orc Warrior', 30);
    expect(diceRoller.rollExpression).toHaveBeenCalledWith(mode === 'heal' ? '2d8' : '3d6');
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    // Zero-spend witness: the aborted branch never decrements.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(screen.getByText('2 charges remaining')).toBeInTheDocument();
    // Mode resets: action buttons and Cancel are back, no result shown.
    expect(screen.getByRole('button', { name: 'Heal (2d8)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
    // Roll-gate release (#510-#512 — the SUB-BATCH-C latch's release leg): the
    // abort commits NOTHING, so the chooser returns RE-ARMABLE (enabled), never
    // committed-inert — the abort-then-confirm charge lane below depends on it.
    expect(screen.getByRole('button', { name: button })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  // ── Range-gate refusal (both lanes) ──
  // Fail-closed canon (fixpass#449 defect 6): the 30 ft gate precedes the roll
  // in BOTH lanes — a refused cast consumes no dice, touches no combat state,
  // and spends nothing. Each case lists the lane-specific seams that must stay
  // untouched. The refusal row's FULL shape is pinned canonically by the null-
  // choke-point refusal test in the heal seam; these legs pin the shared row's
  // detail + reason.
  it.each([
    {
      mode: 'heal',
      button: 'Heal (2d8)',
      untouched: [damageUtils.getCombatContext, applyHealing.applyHealingToTarget, healingRoll.logHealingToSSE],
    },
    {
      mode: 'harm',
      button: 'Harm (3d6 Radiant, CON save)',
      untouched: [corona.getCoronaSaveDisadvantage, savePrompt.createSaveListener, applyDamage.applyDamageToTarget],
    },
  ])('refuses an out-of-range $mode before any lane side effect and spends nothing (CLA-092)', async ({ button, untouched }) => {
    rangeCheck.isWithinRange.mockResolvedValueOnce(false);
    renderModal();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: button }));
    });

    expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('Paladin1', 'Orc Warrior', 30);
    expect(paragraphWithText('Orc Warrior is out of range for Divine Spark (30 ft).')).toBeInTheDocument();
    for (const fn of untouched) {
      expect(fn).not.toHaveBeenCalled();
    }
    // The gate precedes the roll — a refused cast consumes no dice.
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    const refusal = findLogEntry('automation');
    expect(refusal).toBeDefined();
    expect(refusal[1]).toMatchObject({
      type: 'automation',
      automationDetail: 'divine_spark_refused',
      reason: 'Orc Warrior is out of range for Divine Spark (30 ft).',
    });
    // Zero-spend witness: refusal keeps the charge.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(spendCalls()).toHaveLength(0);
  });

  // ── Harm initiation + pay-at-CONFIRM spend ──

  describe('harm seam', () => {
    it('rolls 3d6 once and arms the save prompt with the exact full payload (CLA-092)', async () => {
      renderModal();

      await act(async () => {
        fireEvent.click(harmBtn());
      });

      expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('3d6');
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('Paladin1', 'Orc Warrior', 30);
      expect(corona.getCoronaSaveDisadvantage).toHaveBeenCalledWith({
        targetName: 'Orc Warrior',
        damageType: 'Radiant',
        campaignName: 'test-campaign',
      });
      // CLA-063/CLA-092: the prompt payload is the machine-truth channel
      // consumed by SavePromptModal — full shape, no omissions.
      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', {
        targetName: 'Orc Warrior',
        attackerName: 'Paladin1',
        saveType: 'CON',
        saveDc: 13,
        disadvantage: false,
        sourceName: 'Divine Spark',
        damageFormula: '3d6 Radiant',
        damageType: 'Radiant',
        rawDamage: 10,
      });
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(diceRoller.rollExpressionMaximized).not.toHaveBeenCalled();
    });

    it('spends atomically at harm confirm: one decrement write, exact ability_use row, header decremented through the Rolling face', async () => {
      renderModal({ channelDivinityCharges: 3 });
      expect(screen.getByText('3 charges remaining')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(harmBtn());
      });

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Paladin1', 'channelDivinityCharges', 2, 'test-campaign',
      );
      // The spend row is atomic with the write and its remaining-tail agrees.
      expect(spendCalls()).toHaveLength(1);
      expect(spendCalls()[0][1]).toEqual({
        type: 'ability_use',
        characterName: 'Paladin1',
        abilityName: 'Divine Spark',
        description: 'Divine Spark (Harm) — targeting Orc Warrior, Radiant damage, CON save DC 13. Channel Divinity: 2 remaining.',
      });
      // Header-freeze regression (2026-11-06 DA): on the harm lane spendCharge
      // is the last statement, so the header must re-render to the decremented
      // count immediately — while the "Rolling…" face is up.
      expect(screen.getByText(/Rolling/i)).toBeInTheDocument();
      expect(screen.getByText('2 charges remaining')).toBeInTheDocument();
      expect(screen.queryByText('3 charges remaining')).not.toBeInTheDocument();
    });

    // CLA-092 + Class A no-fallback (PB-tail family): the resolver reads the
    // Wisdom row DIRECTLY + validates PB (the wisModifier prop is laundered
    // upstream; the `?? 2` PB tail is struck). Baseline 8+3+2=13 is already
    // pinned by the full-payload test above; the two legs here pin the two
    // derivation branches uniquely.
    it.each([
      {
        label: 'reads the Wisdom row + PB: lv8 WIS +4 PB +3 gets 15, not 14',
        playerStats: Object.freeze({ name: 'War_Cleric', level: 8, proficiency: 3, abilities: Object.freeze([{ name: 'Wisdom', bonus: 4 }]) }),
        saveDc: 15,
      },
      {
        label: 'sheet spell save DC wins',
        playerStats: Object.freeze({ name: 'War_Cleric', level: 8, proficiency: 3, spellAbilities: { saveDc: 19 } }),
        saveDc: 19,
      },
    ])('arms the prompt with $label', async ({ playerStats, saveDc }) => {
      renderModal({ playerStats });

      await act(async () => {
        fireEvent.click(harmBtn());
      });

      expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', {
        targetName: 'Orc Warrior',
        attackerName: 'Paladin1',
        saveType: 'CON',
        saveDc,
        disadvantage: false,
        sourceName: 'Divine Spark',
        damageFormula: '3d6 Radiant',
        damageType: 'Radiant',
        rawDamage: 10,
      });
    });

    // Class A no-fallback guard (the `?? 2` PB tail is struck; the resolver
    // inspects the Wisdom row DIRECTLY — the wisModifier prop is laundered
    // upstream). Corrupt PB / WIS row → loud console.error + honest refusal
    // BEFORE any write: no prompt, no charge spend, NO refusal-log row
    // (W13-A console-only). Healthy rows stay byte-identical (the DC-13 pins
    // above + the negative-mod leg below).
    it.each([
      { label: 'missing PB', playerStats: Object.freeze({ name: 'War_Cleric', level: 8, abilities: Object.freeze([{ name: 'Wisdom', bonus: 4 }]) }) },
      { label: 'corrupt PB (0)', playerStats: Object.freeze({ name: 'War_Cleric', level: 8, proficiency: 0, abilities: Object.freeze([{ name: 'Wisdom', bonus: 4 }]) }) },
      { label: 'missing Wisdom row', playerStats: Object.freeze({ name: 'War_Cleric', level: 8, proficiency: 3 }) },
      { label: 'corrupt Wisdom bonus', playerStats: Object.freeze({ name: 'War_Cleric', level: 8, proficiency: 3, abilities: Object.freeze([{ name: 'Wisdom', bonus: 'abc' }]) }) },
    ])('refuses harm on $label: loud console.error, zero writes, no fabricated DC', async ({ playerStats }) => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      renderModal({ playerStats });

      await act(async () => {
        fireEvent.click(harmBtn());
      });

      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Refusing Divine Spark save DC — Wisdom bonus or proficiency bonus missing/corrupt'),
        'War_Cleric',
        expect.any(Object),
      );
      // Zero writes: no save prompt, no charge decrement, no spend row, and NO
      // refusal-log row (a corrupt row is NOT a feature-refusal row).
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(spendCalls()).toHaveLength(0);
      expect(logService.addEntry.mock.calls.filter((c) => c[1]?.automationDetail === 'divine_spark_refused')).toHaveLength(0);
      // Honest refusal face — nothing spent, Done closes.
      expect(paragraphWithText('Divine Spark could not be used — the Wisdom modifier or proficiency bonus is invalid. Nothing was spent.')).toBeInTheDocument();
      errorSpy.mockRestore();
    });

    it('rules-true negative Wisdom modifier does NOT refuse: 8 + (-1) + 3 = 10 arms (finiteness, not positivity)', async () => {
      renderModal({ playerStats: Object.freeze({ name: 'War_Cleric', level: 8, proficiency: 3, abilities: Object.freeze([{ name: 'Wisdom', bonus: -1 }]) }) });

      await act(async () => {
        fireEvent.click(harmBtn());
      });

      expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', expect.objectContaining({ saveDc: 10 }));
    });

    // CLA-063: Corona of Light — Radiant/Fire saves vs a sunlit enemy arm
    // with disadvantage on the payload flag.
    it('threads corona sunlight disadvantage onto the save prompt payload (CLA-063)', async () => {
      corona.getCoronaSaveDisadvantage.mockResolvedValue({ disadvantage: true, source: 'War_Cleric' });
      renderModal();

      await act(async () => {
        fireEvent.click(harmBtn());
      });

      expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', {
        targetName: 'Orc Warrior',
        attackerName: 'Paladin1',
        saveType: 'CON',
        saveDc: 13,
        disadvantage: true,
        sourceName: 'Divine Spark',
        damageFormula: '3d6 Radiant',
        damageType: 'Radiant',
        rawDamage: 10,
      });
    });

    // W11(a) ruling (2026-12-18): Maximized meta-magic wires into the DAMAGE
    // roll — the identical pattern to the heal lane's maximize test (the
    // handOfUltimateMercyHandler sibling precedent). The maximized total
    // flows through the save prompt payload, the damage resolver, the roll
    // row, and the result view's "(Maximized)" suffix (the harm twin of the
    // heal lane's fixpass#449 defect-2 face). The non-maximized harm path
    // stays byte-identical (pinned by the full-payload test above).
    it('uses the maximized roll for damage when healing maximization applies (W11a)', async () => {
      automationService.hasHealingMaximization.mockReturnValue(true);
      renderModal();

      await act(async () => {
        fireEvent.click(harmBtn());
      });

      expect(automationService.hasHealingMaximization).toHaveBeenCalledWith(defaultPlayerStats);
      expect(diceRoller.rollExpressionMaximized).toHaveBeenCalledTimes(1);
      expect(diceRoller.rollExpressionMaximized).toHaveBeenCalledWith('3d6');
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      // The maximized total rides the save prompt payload as rawDamage.
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        damageFormula: '3d6 Radiant',
        damageType: 'Radiant',
        rawDamage: 20,
      }));

      await act(async () => {
        window.dispatchEvent(dispatchSaveResult(false));
      });

      // The failed save applies the MAXIMIZED total through the resolver.
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(combatContext, 'Orc Warrior', 20, ['Radiant'], expect.objectContaining({
        campaignName: 'test-campaign',
        attackerName: 'Paladin1',
      }));
      // Row CONTRACT (all 18 fields) is pinned canonically by the failed-save
      // test; this leg pins only the maximized totals flowing into the row.
      const entry = findLogEntry('roll');
      expect(entry).toBeDefined();
      expect(entry[1]).toMatchObject({ saveResult: 'failure', rawDamage: 20, finalDamage: 20 });
      expect(paragraphWithText('Orc Warrior takes 20 Radiant damage.')).toBeInTheDocument();
      expect(screen.getByText('Damage roll: 3d6 Radiant = 20 (Maximized)')).toBeInTheDocument();
    });
  });

  // ── Save result — failed save ──

  it('applies typed damage through the canonical resolver with exact args, logs the exact full roll row, and renders the failed-save lines (CLA-092)', async () => {
    renderModal();

    await act(async () => {
      fireEvent.click(harmBtn());
    });
    await act(async () => {
      window.dispatchEvent(dispatchSaveResult(false));
    });

    expect(damageUtils.getCombatContext).toHaveBeenCalledTimes(1);
    expect(damageUtils.getCombatContext).toHaveBeenCalledWith('test-campaign');
    // Identity pin: same frozen context; no player-type creatures in it.
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(combatContext, 'Orc Warrior', 10, ['Radiant'], {
      campaignName: 'test-campaign',
      characters: [],
      ignoreResistance: false,
      attackerName: 'Paladin1',
    });
    const entry = findLogEntry('roll');
    expect(entry).toBeDefined();
    expect(entry[1]).toEqual({
      type: 'roll',
      name: 'Divine Spark',
      characterName: 'Paladin1',
      rollType: 'save-damage',
      targetName: 'Orc Warrior',
      saveDc: 13,
      saveType: 'CON',
      saveResult: 'failure',
      total: 5,
      rolls: [3],
      bonus: 2,
      formula: '1d20+2',
      damageFormula: '3d6 Radiant',
      damageType: 'Radiant',
      rawDamage: 10,
      finalDamage: 10,
      timestamp: expect.any(Number),
    });
    expect(paragraphWithText('Orc Warrior — CON save (DC 13): Failed')).toBeInTheDocument();
    expect(paragraphWithText('Orc Warrior takes 10 Radiant damage.')).toBeInTheDocument();
    expect(screen.getByText('Damage roll: 3d6 Radiant = 10')).toBeInTheDocument();
  });

  it('emits the bare 1d20 formula when the save bonus is exactly 0', async () => {
    renderModal();

    await act(async () => {
      fireEvent.click(harmBtn());
    });
    await act(async () => {
      window.dispatchEvent(dispatchSaveResult(false, { saveBonus: 0 }));
    });

    const entry = findLogEntry('roll');
    expect(entry).toBeDefined();
    const { bonus, formula } = entry[1];
    expect({ bonus, formula }).toEqual({ bonus: 0, formula: '1d20' });
  });

  it('renders 0 damage and logs finalDamage 0 when the resolver returns null', async () => {
    applyDamage.applyDamageToTarget.mockImplementationOnce(async () => null);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderModal();

    await act(async () => {
      fireEvent.click(harmBtn());
    });
    await act(async () => {
      window.dispatchEvent(dispatchSaveResult(false));
    });

    expect(errorSpy).toHaveBeenCalledWith('[DivineSparkModal] applyDamageToTarget returned null for', 'Orc Warrior');
    expect(paragraphWithText('Orc Warrior takes 0 Radiant damage.')).toBeInTheDocument();
    const entry = findLogEntry('roll');
    expect(entry).toBeDefined();
    const { rawDamage, finalDamage } = entry[1];
    expect({ rawDamage, finalDamage }).toEqual({ rawDamage: 10, finalDamage: 0 });
    errorSpy.mockRestore();
  });

  // ── Save result — successful save ──

  it('applies nothing, renders the success lines, and logs the success roll (CLA-092)', async () => {
    renderModal();

    await act(async () => {
      fireEvent.click(harmBtn());
    });
    await act(async () => {
      window.dispatchEvent(dispatchSaveResult(true));
    });

    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(paragraphWithText('Orc Warrior — CON save (DC 13): Success')).toBeInTheDocument();
    expect(screen.getByText('Target saved and takes no damage.')).toBeInTheDocument();
    expect(screen.getByText('Damage roll: 3d6 Radiant = 10')).toBeInTheDocument();
    // Row CONTRACT (all 18 fields) is pinned canonically by the failed-save
    // test; this leg pins only the success-branch fields.
    const entry = findLogEntry('roll');
    expect(entry).toBeDefined();
    expect(entry[1]).toMatchObject({ saveResult: 'success', total: 8, rolls: [6], finalDamage: 0 });
  });

  // ── Damage type selection ──

  it('routes a selected Fire type through label, corona check, prompt payload, log, and result view', async () => {
    renderModal({ damageTypes: Object.freeze(['Radiant', 'Fire']) });

    fireEvent.click(screen.getByRole('radio', { name: 'Fire' }));
    const fireHarmBtn = screen.getByRole('button', { name: 'Harm (3d6 Fire, CON save)' });
    expect(fireHarmBtn).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Harm (3d6 Radiant, CON save)' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(fireHarmBtn);
    });
    expect(corona.getCoronaSaveDisadvantage).toHaveBeenCalledWith({
      targetName: 'Orc Warrior',
      damageType: 'Fire',
      campaignName: 'test-campaign',
    });
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      damageFormula: '3d6 Fire',
      damageType: 'Fire',
      rawDamage: 10,
    }));
    const abilityCall = spendCalls()[0];
    expect(abilityCall).toBeDefined();
    expect(abilityCall[1].description).toBe('Divine Spark (Harm) — targeting Orc Warrior, Fire damage, CON save DC 13. Channel Divinity: 1 remaining.');

    await act(async () => {
      window.dispatchEvent(dispatchSaveResult(false));
    });
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(combatContext, 'Orc Warrior', 10, ['Fire'], expect.objectContaining({
      campaignName: 'test-campaign',
      attackerName: 'Paladin1',
    }));
    expect(paragraphWithText('Orc Warrior takes 10 Fire damage.')).toBeInTheDocument();
    expect(screen.getByText('Damage roll: 3d6 Fire = 10')).toBeInTheDocument();
  });

  // ── Save-result listener lifecycle ──

  it('ignores a mismatched promptId, handles the first matching event once, and drops duplicates', async () => {
    renderModal();

    await act(async () => {
      fireEvent.click(harmBtn());
    });
    // Mismatched id — inert, and the listener stays armed.
    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId: 'wrong-id', success: false, total: 5, roll: 3, saveBonus: 2 },
      }));
    });
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
    expect(rollCalls()).toHaveLength(0);
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();

    // Matching id — handled exactly once.
    await act(async () => {
      window.dispatchEvent(dispatchSaveResult(false));
    });
    expect(rollCalls()).toHaveLength(1);
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(paragraphWithText('Orc Warrior takes 10 Radiant damage.')).toBeInTheDocument();

    // Duplicate for the same promptId — the listener detached after handling.
    await act(async () => {
      window.dispatchEvent(dispatchSaveResult(true));
    });
    expect(rollCalls()).toHaveLength(1);
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Target saved and takes no damage.')).not.toBeInTheDocument();
  });

  // fixpass#449 defect 4 (StepsOfTheFeyTauntModal fix#145 family idiom): the
  // harm lane's listeners ride a ledger drained on unmount — unmounting with
  // a prompt still pending makes late events inert. Pre-fix the leaked
  // listeners resolved the late save-result and ran applyHarmDamage + the
  // roll row against unmounted state.
  it('unmount with a pending prompt drains both listeners: a late save-result and save-dismissed are inert', async () => {
    const view = renderModal();

    await act(async () => {
      fireEvent.click(harmBtn());
    });
    const promptId = lastPromptId();

    // Unmount BEFORE any save event arrives (cancel/navigation/clobber path).
    view.unmount();

    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId, success: false, total: 5, roll: 3, saveBonus: 2 },
      }));
      window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId } }));
    });

    // The dead lane adds NOTHING: no damage chain, no roll row, no refusal
    // row — only the harm-confirm spend row from before the unmount.
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    expect(rollCalls()).toHaveLength(0);
    expect(findLogEntry('automation')).toBeUndefined();
    expect(spendCalls()).toHaveLength(1);
  });

  // ── Save-result detail defaults ──

  it('defaults total/rolls/bonus to 0 for a minimal event detail', async () => {
    renderModal();

    await act(async () => {
      fireEvent.click(harmBtn());
    });
    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId: lastPromptId(), success: false },
      }));
    });

    // Row CONTRACT (all 18 fields) is pinned canonically by the failed-save
    // test; this leg pins only the minimal-detail defaults + the defect-5
    // formula stringification.
    const entry = findLogEntry('roll');
    expect(entry).toBeDefined();
    expect(entry[1]).toMatchObject({
      total: 0,
      rolls: [0],
      bonus: 0,
      // NOTE defect 5: '+' + undefined bonus stringifies to '1d20+undefined' —
      // pinned current behavior; fix should default with `?? 0`.
      formula: '1d20+undefined',
    });
  });

  // ── Done button ──

  it('replaces Heal/Harm/Cancel with Done once a result exists and closes exactly once', async () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    await act(async () => {
      fireEvent.click(healBtn());
    });

    const done = screen.getByRole('button', { name: 'Done' });
    expect(screen.queryByRole('button', { name: 'Heal (2d8)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Harm/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();

    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Channel Divinity charge economy (pay-at-CONFIRM, 2026-11-05) ──
  // Handler row-click no longer spends; the charge write + ability_use spend
  // row move atomically into branch-confirm (SetConditionModal.handleApplyOverride
  // pattern, playbook §166). Harm confirm, every refusal/abort lane, and Cancel
  // zero-spend witnesses live inside their flow tests above; what remains here
  // is the untracked-charges branch, the heal-lane atomicity (which also pins
  // the post-spend singular grammar), and the abort-then-confirm single-spend
  // lane.

  describe('charge economy', () => {
    it('treats a non-numeric charges prop as untracked: header readout omitted, no decrement write, spend row without tail', async () => {
      renderModal({ channelDivinityCharges: undefined });
      // Header face: the readout span is omitted entirely.
      expect(document.querySelector('.sp-header')).toHaveTextContent('Divine Spark');
      expect(screen.queryByText(/charge(s)? remaining/)).not.toBeInTheDocument();

      await act(async () => {
        fireEvent.click(healBtn());
      });

      // Spend face: the ability_use row still logs, without the remaining-charge
      // tail and without any decrement write.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(spendCalls()).toHaveLength(1);
      expect(spendCalls()[0][1].description).toBe('Divine Spark (Heal) — targeting Orc Warrior, healed 10 HP.');
    });

    it('spends atomically at heal confirm: decrement write, exact ability_use row, singular decremented header in the result view', async () => {
      renderModal({ channelDivinityCharges: 2 });

      await act(async () => {
        fireEvent.click(healBtn());
      });

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Paladin1', 'channelDivinityCharges', 1, 'test-campaign',
      );
      expect(spendCalls()).toHaveLength(1);
      expect(spendCalls()[0][1]).toEqual({
        type: 'ability_use',
        characterName: 'Paladin1',
        abilityName: 'Divine Spark',
        description: 'Divine Spark (Heal) — targeting Orc Warrior, healed 10 HP. Channel Divinity: 1 remaining.',
      });
      // 2 charges → spent → singular '1 charge remaining', never plural.
      expect(screen.getByText('1 charge remaining')).toBeInTheDocument();
      expect(screen.queryByText(/1 charges/)).not.toBeInTheDocument();
      expect(screen.queryByText('2 charges remaining')).not.toBeInTheDocument();
    });

    it('never spends when a branch aborts on a null roll; the later confirm spends exactly once and never respends', async () => {
      diceRoller.rollExpression.mockReturnValueOnce(null);
      renderModal();

      // Aborted heal branch leaves the ref guard untripped. act-flushed: the
      // range gate is the first await (fixpass#449 defect 6), so the abort
      // settles before the harm click looks up its button.
      await act(async () => {
        fireEvent.click(healBtn());
      });
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.click(harmBtn());
      });

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Paladin1', 'channelDivinityCharges', 1, 'test-campaign',
      );

      // Double-commit detector: resolving the save must not re-spend.
      await act(async () => {
        window.dispatchEvent(dispatchSaveResult(false));
      });
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(spendCalls()).toHaveLength(1);
    });
  });
});
