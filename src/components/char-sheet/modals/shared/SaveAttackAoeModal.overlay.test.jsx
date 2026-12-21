// @maintained-by-ai 2026-11-28
// SaveAttackAoeModal OVERLAY lane: the `isOverlayTargeted && activeOverlay`
// branch in SaveAttackAoeModal.jsx is the only place in the family that
// mounts AreaEffectTargetModalBase — so the base is mounted LIVE here (its own
// wiring to renderBody/renderActions/handleApplyOverride is the behavior under
// test). The picker lane it competes with is also live (real CreatureSelectionModal,
// proven deterministic by creature-selection/damage-resolution siblings).
//
// Owned here (not duplicated in siblings):
//   1. overlay- + activeOverlay → base lane renders AND round-trips an NPC
//      save through the base ctx.apply seam (honest full-on-fail damage), and
//      the results face commits atomically with exactly one honest row (#226).
//   2. either operand falsy → fallback to the CreatureSelectionModal picker
//      (branch-matrix pin: picker chrome present, base chrome absent).
//   3. fixpass#525: the PC save-prompt half on this lane — handleApply arms
//      prompts into the BASE ctx state (the component-local pendingPrompts
//      stays empty here), so handleSaveResult's lookup must read the ctx
//      queue; a local-only read always missed and stranded the lane on
//      "Waiting for save roll..." forever.
//   4. fixpass#538: the overlay apply REJECT release — handleApply used to
//      bare-await resolveAllSavesAndDamage with no catch; a pipeline throw
//      (or a vanished combatSummary's undefined-return destructure TypeError)
//      wedged the lane on the "Resolving..." face forever (renderActions null:
//      no apply, no Cancel) beside an unhandled rejection.
//   5. ruling W19(a) (fixpass#757, #538 follow-on unification): the overlay
//      apply button rides the base's latched ctx.handleApply — a second apply
//      while the page-wide applyBusy flag is armed by another consumer is
//      REFUSED, and the freed-latch retry re-arms the flag (the closure
//      bypass the ruling retired).
// NOT re-litigated here: the `rolled R + B = T vs DC D` equation copy (owned by
// results-face-equation.test.jsx), picker description copy (creature-selection /
// damage-resolution), NPC auto-resolve details (lastAttack stamp, CLA-109
// disadvantage, MA-0563 dual pools, PC prompt halves — damage-resolution.test.jsx).
//
// persistAndNotify stays LIVE (#225) — combatData cache setter mocked, storage
// backed by the inert localStorage/fetch from src/test/setup.js.

import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';
import { isApplyBusy, setApplyBusy } from './areaEffectModalInstances.js';

// ── Mocked modules (data seams only — honest save semantics) ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  // Honest save semantics: failed save pays FULL damage, successful save
  // takes floor-half, Evasion on a successful half-damage save takes 0.
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess, evasionActive) => {
    if (dcSuccess !== 'half') return raw;
    if (!success) return raw;
    return evasionActive ? 0 : Math.floor(raw / 2);
  }),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin A', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Goblin B', type: 'npc', currentHp: 3, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
    ],
  })),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => null),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// ── Re-import mocked modules ──

import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as damageRollback from '../../../../services/automation/common/damageRollback.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';

// ── Fixtures ──

const baseProps = {
  action: { name: 'Fireball', automation: { scaling: { damage: '8d6' } } },
  campaignName: 'test-campaign',
  range: 20,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

function overlayProps(overrides) {
  return {
    ...baseProps,
    playerStats: { name: 'Cleric1', level: 12, targetName: 'overlay-1' },
    activeOverlay: true,
    ...overrides,
  };
}

// ── Helpers ──

function baseLaneCheckbox(name) {
  const row = [...document.querySelectorAll('.abjure-target-row')].find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

function npcSaveDamageLogs(targetName) {
  return logService.addEntry.mock.calls
    .map(c => c[1])
    .filter(e => e && e.rollType === 'save-damage' && e.targetName === targetName);
}

// ── RNG stream: computeNpcSave draws exactly TWO Math.random per NPC
// (raw1, raw2; min only taken under disadvantage). 0.01 ⇒ raw roll
// Math.floor(0.01 * 20) + 1 = 1 → 1 + 2 dex = 3 fails DC 15 honestly.

let randomSpy;
let randomDraws = [];

beforeEach(() => {
  vi.clearAllMocks();
  randomDraws = [];
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => (randomDraws.length ? randomDraws.shift() : 0.99));
  diceRoller.rollExpression.mockImplementation((f) => ({ total: 12, rolls: [12], modifier: 0, formula: f }));
});

afterEach(() => randomSpy.mockRestore());

// ── Tests ──

describe('SaveAttackAoeModal - overlay targeting path', () => {
  it('overlay- target + activeOverlay mounts the base lane and round-trips the NPC save: full damage on a failed save', async () => {
    randomDraws = [0.01, 0.01]; // NPC draws two dice; no disadvantage → raw1=1 decides
    const onClose = vi.fn();
    render(<SaveAttackAoeModal {...overlayProps({ onClose })} />);

    // Base lane chrome (renderBody/renderActions rendered live through the base):
    expect(screen.getByText('Targets selected: 0/3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    // Inert before confirm: nothing rolled, no prompts, no damage applied.
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();

    fireEvent.click(baseLaneCheckbox('Goblin A'));
    // #226 setState-during-render pin (flipped from the old "row content
    // intentionally NOT pinned" note): renderActions' in-render setSummary drew
    // React's cross-component setState-during-render warning while allResolved
    // flipped early on the base's own empty selected (shadowed by
    // extraState.selected at AreaEffectTargetModalBase.jsx:214). The commit seam
    // now lives in the base's post-commit onAllResolved effect: no such warning
    // may ever appear on this lane.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
    });
    expect(errorSpy.mock.calls.map(c => String(c[0])).filter(m => m.includes('Cannot update a component'))).toEqual([]);
    errorSpy.mockRestore();

    // Failed save pays the FULL 12 — honest dice (rolled 1 + 2 = 3 vs DC 15).
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
      expect.anything(), 'Goblin A', 12, ['Fire'], expect.objectContaining({ attackerName: 'Cleric1' }));

    const logs = npcSaveDamageLogs('Goblin A');
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      formula: '8d6', damageType: 'Fire', saveResult: 'failure',
      saveRoll: 1, saveBonus: 2, mode: 'normal', finalDamage: 12,
    });
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'ability_use',
      abilityName: 'Fireball',
      description: 'Fireball: Selecting 1 target(s) for save (DC 15 DEX)',
    }));
    const rollbackRow = damageRollback.addTargetResult.mock.calls.map(c => c[1]).find(r => r && r.targetName === 'Goblin A');
    expect(rollbackRow).toMatchObject({ saveResult: 'failure', roll: 1, total: 3, appliedDamage: 12 });

    // Results view replaces the base picker, and post-#226-fix it carries the
    // FULL row set: the base's post-commit onAllResolved effect is now the commit
    // seam, so the header arrives atomically with exactly 1 honest row. A
    // zero-row render on this lane is now a hard failure, not documented behavior.
    await waitFor(() => expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument());
    const summaryRows = [...document.querySelectorAll('.abjure-results-list .abjure-result')];
    expect(summaryRows).toHaveLength(1);
    // Verdict + adjudicated damage is this lane's commit seam; the trailing
    // `(rolled 1 + 2 = 3 vs DC 15)` equation copy law is owned by
    // results-face-equation.test.jsx and not re-pinned here.
    expect(summaryRows[0].textContent).toMatch(/^Goblin A: Failed — takes 12 Fire damage/);
    expect(document.querySelector('.abjure-result-pending')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('overlay lane: a PC save prompt armed via the ctx lane RESOLVES through handleSaveResult (fixpass#525)', async () => {
    render(<SaveAttackAoeModal {...overlayProps({ characters: [{ name: 'Player One' }] })} />);

    fireEvent.click(baseLaneCheckbox('Player One'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
    });

    // The prompt arms through the BASE ctx lane: handleApply writes the
    // prompts with ctx.setPendingPrompts (the component-local pendingPrompts
    // stays empty on this lane) and the base shows the waiting row.
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      targetName: 'Player One',
      saveType: 'DEX',
      saveDc: 15,
      sourceName: 'Cleric1',
      rawDamage: 12,
      dcSuccess: 'half',
    }));
    expect(document.querySelector('.abjure-result-pending')).not.toBeNull();
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();

    // The player's save-result lands on the base's window listener and is
    // forwarded with the base ctx — the lookup MUST find the ctx-armed prompt
    // (fixpass#525: a local-only read always missed → no damage, no drain,
    // allResolved never flips, the lane stranded on the waiting row forever).
    const prompt = savePromptService.sendSavePrompt.mock.calls[0][1];
    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: prompt.promptId, success: false, saveBonus: 4, rawDamage: 12, total: 5, roll: 1, saveType: 'DEX', dcSuccess: 'half' } }));
    });

    // Failed save pays the FULL 12 — resolved EXACTLY once.
    const targetCalls = applyDamage.applyDamageToTarget.mock.calls.filter(c => c[1] === 'Player One');
    expect(targetCalls).toHaveLength(1);
    expect(targetCalls[0][2]).toBe(12);
    expect(targetCalls[0][3]).toEqual(['Fire']);
    const playerDamageLogs = logService.addEntry.mock.calls
      .map(c => c[1])
      .filter(e => e && e.rollType === 'save-damage' && e.targetName === 'Player One');
    expect(playerDamageLogs).toHaveLength(1);
    expect(damageRollback.addTargetResult.mock.calls.map(c => c[1]).find(r => r && r.targetName === 'Player One'))
      .toMatchObject({ saveResult: 'failure', roll: 1, total: 5, appliedDamage: 12 });

    // The ctx-armed prompt drained and the results face committed.
    await waitFor(() => expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument());
    expect(document.querySelector('.abjure-result-pending')).toBeNull();
    expect(screen.getByText('Player One').closest('.abjure-result').textContent).toContain('Failed — takes 12 Fire damage');
  });

  it('overlay lane: a REJECTED resolve leg releases the lane for retry — no wedge, loud log, nothing committed (fixpass#538)', async () => {
    // The overlay apply button invoked the modal's OWN handleApply closure
    // (renderActions) with NO catch around the resolve leg: a pipeline throw (the per-target
    // resolveNpcTarget awaits ride it — the #520-M1 class) or a vanished
    // combatSummary (resolveAllSavesAndDamage returns undefined → the
    // destructure throws) used to leave processing stuck true: the base
    // rendered the "Resolving..." face forever with renderActions null — no
    // apply, no Cancel — beside an unhandled rejection. fixpass#527's
    // picker-lane catch-release is the shape; this lane's transport is the
    // loud log (it draws no UI error face — do not invent one).
    randomDraws = [0.01, 0.01, 0.01, 0.01]; // both attempts fail honestly (1 + 2 = 3 vs DC 15)
    const boom = new Error('applyDamageToTarget pipeline boom');
    applyDamage.applyDamageToTarget.mockRejectedValueOnce(boom);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SaveAttackAoeModal {...overlayProps()} />);

    fireEvent.click(baseLaneCheckbox('Goblin A'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
    });

    // Loud log: this lane's error surface.
    expect(errorSpy).toHaveBeenCalledWith('[SaveAttackAoeModal] overlay apply rejected:', boom);

    // No wedge: the resolving face is gone; the selection lane is back with
    // the retained selection — apply enabled (retryable) + Cancel present.
    expect(screen.queryByText(/Resolving/)).toBeNull();
    expect(screen.queryByText(/Fireball — Results/)).toBeNull(); // nothing committed
    const applyButton = screen.getByRole('button', { name: /Fireball \(1 target\)/ });
    expect(applyButton).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    // The rejected attempt committed no result row and no rollback row.
    expect(npcSaveDamageLogs('Goblin A')).toHaveLength(0);
    errorSpy.mockRestore();

    // Retryable: the same selection now resolves and commits the honest row.
    await act(async () => {
      fireEvent.click(applyButton);
    });
    await waitFor(() => expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument());
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(2); // rejected attempt + retry
    expect(npcSaveDamageLogs('Goblin A')).toHaveLength(1);
    expect(document.querySelector('.abjure-result-pending')).toBeNull();
  });

  it('overlay apply carries the page-wide applyBusy latch: busy refuses, freed retry re-arms (ruling W19(a))', async () => {
    // The button rides the base's latched ctx.handleApply — NEVER the modal's
    // own handleApply closure (the bypass the unification ruling retired).
    // REAL latch module (setup.js clears it between tests): the base's
    // mount-release effect (processing=false) has already run by the time
    // this arms, so setApplyBusy(true) here models another consumer's apply
    // in flight — the page-wide wedge shape the latch exists for.
    randomDraws = [0.01, 0.01]; // the retry's NPC draw: 1 + 2 = 3 vs DC 15, honest failure
    render(<SaveAttackAoeModal {...overlayProps()} />);

    fireEvent.click(baseLaneCheckbox('Goblin A'));
    setApplyBusy(true);

    // Refused while busy: the closure never runs — no ability_use log, no
    // roll, no damage — and the lane stays on the selection face (processing
    // never armed; apply still enabled).
    fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
    expect(logService.addEntry.mock.calls.filter(c => c[1] && c[1].type === 'ability_use')).toHaveLength(0);
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    expect(screen.queryByText(/Resolving/)).toBeNull();
    expect(screen.getByRole('button', { name: /Fireball \(1 target\)/ })).not.toBeDisabled();

    // Freed latch: the same click proceeds through the base and RE-ARMS the
    // page-wide flag (the base path's setApplyBusy(true) — pre-unification
    // this lane armed nothing), committing the honest row.
    setApplyBusy(false);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
    });
    expect(isApplyBusy()).toBe(true);
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
      expect.anything(), 'Goblin A', 12, ['Fire'], expect.objectContaining({ attackerName: 'Cleric1' }));
    await waitFor(() => expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument());
  });

  it('falls back to the CreatureSelectionModal picker lane when either overlay operand is falsy', () => {
    // Operand 1: overlay- target but no active overlay → picker chrome, no base.
    // (Picker description copy is owned by creature-selection/damage-resolution.)
    const { unmount } = render(<SaveAttackAoeModal {...overlayProps({ activeOverlay: false })} />);
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    unmount();

    // Operand 2: active overlay but the target is not an overlay target.
    render(<SaveAttackAoeModal {...overlayProps({ playerStats: { name: 'Cleric1', level: 12, targetName: 'normal-target' } })} />);
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});
