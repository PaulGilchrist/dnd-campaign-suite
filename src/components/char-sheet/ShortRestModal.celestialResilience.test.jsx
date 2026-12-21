// @maintained-by-ai 2026-11-28
// Celestial Resilience lane of ShortRestModal: when applyShortRest resolves with a
// celestialResilienceAllies grant (shape { creatureTargets, allyTempHp, selfTempHp,
// maxTargets } or null), the modal opens an ally picker; confirm dispatches setTempHp
// per selected ally + a temp_hp log row per ally (#7 family conversion); skip logs and completes. Class/feature/level
// gating lives in restRules (covered in restRules-shortRest.test.js); this lane gates
// on the payload's truthiness only. Self temp HP is granted by the PRODUCER
// (restRules-shortRest.js setTempHp inside applyShortRest), never here — pinned so a
// UI-side re-grant can't double it. Picker-internal cap enforcement and the
// confirm-disabled-until-selection contract are tested against the REAL
// CreatureSelectionModal in modals/shared/CreatureSelectionModal.test.jsx and
// modals/CelestialResilienceModal.test.jsx — the stub here only surfaces the props
// ShortRestModal passes. The no-grant completion path is owned by the base lane
// (ShortRestModal.test.jsx, whose default mock returns a falsy grant).
// No timers: flow advances only on explicit user clicks.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ShortRestModal from './ShortRestModal.jsx';

const getRuntimeValueMock = vi.fn(() => null);
const setRuntimeValueMock = vi.fn();
const setRuntimeBatchMock = vi.fn();
const setTempHpMock = vi.fn();

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (...args) => getRuntimeValueMock(...args),
  setRuntimeValue: (...args) => setRuntimeValueMock(...args),
  setRuntimeBatch: (...args) => setRuntimeBatchMock(...args),
  useRuntimeValue: () => null,
}));

// Deterministic stand-ins (no real dice): each d8 rolls a 4.
vi.mock('../../services/dice/diceRoller.js', () => ({
  rollDice: vi.fn((count, _die) => ({ total: count * 4, rolls: Array(count).fill(4) })),
}));

// REAL static-data producer for labels (restRules-constants.js passthrough).
vi.mock('../../services/rules/effects/restRules.js', async () => {
  const constants = await import('../../services/rules/effects/restRules-constants.js');
  return {
    getHitDieSize: vi.fn(() => 8),
    computeHitDieRecovery: vi.fn((roll, conBonus) => roll + conBonus),
    getShortRestResourceLabels: vi.fn((playerStats) => constants.getShortRestResourceLabels(playerStats)),
    applyShortRest: vi.fn(async () => ({ celestialResilienceAllies: null })),
  };
});

vi.mock('../../services/character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(() => ({})),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(() => 2),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(() => null),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpellData: vi.fn(() => Promise.resolve([])),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: (...args) => setTempHpMock(...args),
}));

// Minimal producer-faithful stub: checkbox rows toggle selection, confirm receives
// the selected NAMES array (the real CreatureSelectionModal contract). Cap
// enforcement deliberately NOT mirrored — ShortRestModal only has to pass maxTargets
// through (pinned via the max-targets testid); enforcement is proven against the
// real component in its own lane.
vi.mock('./modals/shared/CreatureSelectionModal.jsx', async () => {
  const { useState } = await import('react');
  function CreatureSelectionModalStub({ title, description, note, confirmLabel, icon, confirmIcon, onConfirm, onSkip, targets, maxTargets }) {
    const [selected, setSelected] = useState([]);
    const toggle = (name) =>
      setSelected((prev) =>
        prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
      );
    return (
      <div data-testid="creature-selection-modal">
        {icon && <i data-testid="modal-icon" className={`fa-solid ${icon}`} />}
        <span data-testid="modal-title">{title}</span>
        <span data-testid="modal-description">{description}</span>
        <span data-testid="modal-note">{note}</span>
        <span data-testid="max-targets">{maxTargets}</span>
        {targets.map((target) => (
          <label key={target.name}>
            <input
              type="checkbox"
              checked={selected.includes(target.name)}
              onChange={() => toggle(target.name)}
            />
            {target.name}
          </label>
        ))}
        <button onClick={() => onConfirm(selected)}>
          {confirmIcon && <i data-testid="confirm-icon" className={`fa-solid ${confirmIcon}`} />}
          {confirmLabel || 'Confirm'} ({selected.length})
        </button>
        {onSkip && <button onClick={onSkip}>Skip</button>}
      </div>
    );
  }
  return { default: CreatureSelectionModalStub };
});

const mockCampaignName = 'test-campaign';

function celestialGrant(overrides = {}) {
  return {
    creatureTargets: [
      { name: 'Ally1', type: 'player' },
      { name: 'Ally2', type: 'npc' },
      { name: 'Ally3', type: 'player' },
    ],
    allyTempHp: 7,
    selfTempHp: 8,
    maxTargets: 3,
    ...overrides,
  };
}

function renderModal(overrides = {}) {
  const playerStats = {
    name: 'Thorin',
    level: 5,
    hitPoints: 45,
    proficiency: 3,
    abilities: [
      { name: 'Constitution', bonus: 2 },
      { name: 'Charisma', bonus: 3 },
    ],
    class: { name: 'Warlock', major: { name: 'Celestial Patron' } },
    automation: { passives: [] },
    specialActions: [{ name: 'Celestial Resilience' }],
    spellAbilities: { spells: [] },
    inventory: { equipped: [] },
    ...overrides,
  };
  const onClose = vi.fn();
  const onComplete = vi.fn();
  const rendered = render(
    <ShortRestModal
      playerStats={playerStats}
      campaignName={mockCampaignName}
      onClose={onClose}
      onComplete={onComplete}
    />
  );
  return { ...rendered, onClose, onComplete, playerStats };
}

async function completeShortRest(applyShortRest, grant) {
  vi.mocked(applyShortRest).mockResolvedValueOnce(grant);
  fireEvent.click(screen.getByText('Complete Short Rest'));
  await act(async () => {});
}

async function flush() {
  await act(async () => {});
}

describe('ShortRestModal - Celestial Resilience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValueMock.mockReturnValue(null);
  });

  it('opens the ally picker on completion with every copy face, cap, target row and icon sourced from the grant payload', async () => {
    renderModal();
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');

    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();

    // maxTargets 4 differs from the fixture default (3), the target count (3), and
    // every other number in the payload — so each rendered "4" is interpolated from
    // celestialResilienceModal.maxTargets, never a retyped literal (fix#158
    // single-source law; disk source: classes.json automation.maxAllies). self(8)
    // ≠ ally(7) amounts pin the note template against a swap.
    await completeShortRest(applyShortRest, { celestialResilienceAllies: celestialGrant({ maxTargets: 4 }) });

    expect(screen.getByTestId('modal-title')).toHaveTextContent('Celestial Resilience');
    expect(screen.getByTestId('modal-description')).toHaveTextContent('Choose up to 4 allies to gain temporary hit points from your Celestial Resilience.');
    expect(screen.getByTestId('modal-note')).toHaveTextContent('You gain 8 temporary hit points.');
    expect(screen.getByTestId('modal-note')).toHaveTextContent('Each selected ally gains 7 temporary hit points.');
    expect(screen.getByTestId('max-targets')).toHaveTextContent('4');
    // Every creatureTarget renders as a checkbox row, player and npc alike.
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(screen.getByRole('checkbox', { name: 'Ally1' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Ally2' })).toBeInTheDocument();

    // Typo regression pin (bug-shortrest-celestial-icon-typo): Font Awesome has no
    // `fa-shield-hart` glyph (content:none → dead icon).
    expect(screen.getByTestId('modal-icon')).toHaveClass('fa-shield-heart');
    expect(screen.getByTestId('confirm-icon')).toHaveClass('fa-shield-heart');
    expect(document.querySelector('.fa-shield-hart')).toBeNull();
  });

  it('grants temp HP to exactly the selected allies, logs a temp_hp row per ally (#7 family), closes the picker, and completes once', async () => {
    const { onComplete } = renderModal();
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    await completeShortRest(applyShortRest, { celestialResilienceAllies: celestialGrant() });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ally1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ally3' }));
    fireEvent.click(screen.getByRole('button', { name: /Grant Resilience/ }));
    await flush();

    expect(setTempHpMock).toHaveBeenCalledTimes(2);
    expect(setTempHpMock).toHaveBeenCalledWith('Ally1', 7, mockCampaignName);
    expect(setTempHpMock).toHaveBeenCalledWith('Ally3', 7, mockCampaignName);
    // Unselected ally gets nothing, and SELF gets nothing here — the producer
    // applies selfTempHp inside applyShortRest, so a UI-side re-grant would double it.
    expect(setTempHpMock).not.toHaveBeenCalledWith('Ally2', 7, mockCampaignName);
    expect(setTempHpMock).not.toHaveBeenCalledWith('Thorin', 8, mockCampaignName);

    // The commit lands its short_rest row BEFORE the picker opens (celestial
    // commit-drop fix), so the log carries exactly three rows: the short_rest
    // commit plus ONE temp_hp row per granted ally (#7 family conversion —
    // the temp_hp class stamps ONE recipient per row).
    expect(addEntry).toHaveBeenCalledTimes(3);
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
      type: 'short_rest',
    }));
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
      type: 'temp_hp',
      targetName: 'Ally1',
      amount: 7,
      sourceName: 'Celestial Resilience',
      description: 'Thorin grants 7 temporary hit points to Ally1.',
    }));
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
      type: 'temp_hp',
      targetName: 'Ally3',
      amount: 7,
      sourceName: 'Celestial Resilience',
      description: 'Thorin grants 7 temporary hit points to Ally3.',
    }));
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('skips the grant: zero temp HP, skip logged, picker closes, completes once', async () => {
    const { onComplete } = renderModal();
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    await completeShortRest(applyShortRest, { celestialResilienceAllies: celestialGrant() });

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await flush();

    expect(setTempHpMock).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
      type: 'ability_use',
      abilityName: 'Celestial Resilience',
      description: expect.stringContaining('skipped'),
    }));
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
  });

  // ✅ FLIPPED from the commit-drop HONEST PIN (bug list: handleComplete's celestial
  // branch early-returned BEFORE the commit block, silently dropping a Celestial
  // Patron's staged recovery). The commit now lands BEFORE the branch: with the
  // picker open every commit leg has landed — exact HP write from the staged die,
  // dice consumption, and the short_rest log row. Only onComplete is deferred to the
  // picker's settle handlers, whose behavior is unchanged.
  it('picker branch commits the rest before opening the picker: staged dice, exact HP write, dice consumption, and short_rest log all land while the picker waits, then the settle grants the ally and completes once', async () => {
    // currentHitPoints 30 (under the 45 max) so the staged-die write is exact, not
    // clamped to max.
    getRuntimeValueMock.mockImplementation((_name, key) => (key === 'currentHitPoints' ? 30 : null));
    const { onComplete } = renderModal();
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    // Stage one d8 (rolls 4 + CON 2 = 6 HP) before completing.
    fireEvent.click(screen.getByRole('button', { name: /Roll One/ }));

    await completeShortRest(applyShortRest, { celestialResilienceAllies: celestialGrant() });

    // The picker opened ...
    expect(screen.getByTestId('creature-selection-modal')).toBeInTheDocument();
    // ... completion is still gated on the picker outcome ...
    expect(onComplete).not.toHaveBeenCalled();

    // ... yet the commit legs HAVE landed while the picker waits: exact HP write from
    // the staged die (30 + 6, under the 45 max), dice consumption (5 → 4), and the
    // short_rest row carrying the die detail, the HP transition, and the celestial
    // restored-resource label.
    expect(setRuntimeValueMock).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 36, mockCampaignName);
    expect(setRuntimeValueMock).toHaveBeenCalledWith('Thorin', 'shortRestHitDice', 4, mockCampaignName);
    const shortRestCall = vi.mocked(addEntry).mock.calls.find((c) => c[1]?.type === 'short_rest');
    expect(shortRestCall).toBeDefined();
    expect(shortRestCall[1].message).toContain('Thorin takes a short rest.');
    expect(shortRestCall[1].message).toContain('Hit Dice: 1d8 (4→6) = 6 HP recovered');
    expect(shortRestCall[1].message).toContain('Current HP: 30 → 36');
    expect(shortRestCall[1].message).toContain('Celestial Resilience (temp HP)');

    // The settle handlers keep their unchanged behavior: the ally grant flows exactly,
    // the temp_hp row logs (#7 family conversion), the picker closes, and onComplete fires exactly once.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ally1' }));
    fireEvent.click(screen.getByRole('button', { name: /Grant Resilience/ }));
    await flush();

    expect(setTempHpMock).toHaveBeenCalledTimes(1);
    expect(setTempHpMock).toHaveBeenCalledWith('Ally1', 7, mockCampaignName);
    expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
      type: 'temp_hp',
      targetName: 'Ally1',
      amount: 7,
      sourceName: 'Celestial Resilience',
      description: 'Thorin grants 7 temporary hit points to Ally1.',
    }));
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  // The restoration legs of the commit ride the same pre-picker landing. This lane
  // gates on the grant payload's truthiness only (class/feature gating lives in
  // restRules), so a Wizard fixture with a requested Arcane Recovery exercises the
  // commit's restoration writes behind an open picker — the early-return shape used
  // to drop the CLA-011 merged batch write AND the short_rest detail line too.
  it('picker branch commits requested restorations before opening the picker: Arcane Recovery batch write + consumption stamp land while the picker waits', async () => {
    // Slots start at 0 of 1 so the recovery budget (ceil(5/2) = 3 levels) is spendable.
    getRuntimeValueMock.mockImplementation((_name, key) => (
      key === 'spell_slots_level_1' || key === 'spell_slots_level_2' ? 0 : null
    ));
    renderModal({
      class: { name: 'Wizard', major: { name: 'Celestial Patron' } },
      automation: { passives: [{ type: 'resource_restoration', resourceKey: 'arcaneRecoveryLevels', name: 'Arcane Recovery' }] },
      spellAbilities: { spell_slots_level_1: 1, spell_slots_level_2: 1 },
    });
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    fireEvent.click(screen.getByRole('button', { name: /Recover Spell Slots/ }));

    await completeShortRest(applyShortRest, { celestialResilienceAllies: celestialGrant() });

    expect(screen.getByTestId('creature-selection-modal')).toBeInTheDocument();

    // CLA-011 merged batch: recovered slots + the once-per-long-rest consumption
    // stamp (arcaneRecoveryLevels 0) in ONE write — landed while the picker waits.
    expect(setRuntimeBatchMock).toHaveBeenCalledTimes(1);
    expect(setRuntimeBatchMock).toHaveBeenCalledWith('Thorin', {
      spell_slots_level_1: 1,
      spell_slots_level_2: 1,
      arcaneRecoveryLevels: 0,
    }, mockCampaignName);
    const shortRestCall = vi.mocked(addEntry).mock.calls.find((c) => c[1]?.type === 'short_rest');
    expect(shortRestCall[1].message).toContain('Arcane Recovery: recovered 1x level 1, 1x level 2 (3/3 levels)');
  });

  // ── Re-entry-while-in-flight pin (fixpass#520 M4 — the partial latch made
  // whole): the confirm handler IS the picker settle that releases the rest
  // latch, and this lane is sync-shaped — a same-tick re-entry (raw
  // double-dispatch, the #511 mutant shape: the second call runs before React
  // flushes the picker unmount) arrives AFTER the first call released the
  // latch. The released-latch check stands the stale entry down: exactly one
  // grant + one audit row + one completion. Mutant-discriminating: without the
  // guard the second entry re-runs the temp-HP loop and the log (times(2)
  // legs). The picker stub here calls onConfirm directly — the real picker's
  // central latch (CreatureSelectionModal fixpass#520 M1) guards the production
  // lane; this pin proves the HOST-side guard independently.
  it('a same-tick re-entry of the confirm handler is inert — the released rest latch is the stale-entry signal', async () => {
    const { onComplete } = renderModal();
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    await completeShortRest(applyShortRest, { celestialResilienceAllies: celestialGrant() });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ally1' }));
    const confirmBtn = screen.getByRole('button', { name: /Grant Resilience/ });
    await act(async () => {
      confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(setTempHpMock).toHaveBeenCalledTimes(1);
    expect(setTempHpMock).toHaveBeenCalledWith('Ally1', 7, mockCampaignName);
    expect(onComplete).toHaveBeenCalledTimes(1);
    // #7 family conversion: the grant audit row is the temp_hp class.
    expect(vi.mocked(addEntry).mock.calls.filter((c) => c[1]?.type === 'temp_hp')).toHaveLength(1);
  });

  // ── Same-tick double-skip regression pin (fixpass#526 — the skip twin of the
  // #520 M4(b) pin above): the skip handler IS the picker settle that releases
  // the rest latch, and this lane is sync-shaped — a same-tick stale re-entry
  // (raw double-dispatch, the #511 mutant shape) arrives AFTER the first call
  // released the latch. The released-latch check stands it down: exactly ONE
  // "skipped" audit row + one completion. Mutant-discriminating: without the
  // guard the second entry re-logs the "skipped" row and re-fires the
  // completion (the length legs fail). The settle-rearm leg stays un-wedged:
  // the released latch re-arms on the next Complete, and a fresh picker's skip
  // runs again.
  it('a same-tick double-skip is inert — one "skipped" audit row, one completion, and the settle re-arm stays un-wedged', async () => {
    const { onComplete } = renderModal();
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
    const { addEntry } = await import('../../services/ui/logService.js');

    await completeShortRest(applyShortRest, { celestialResilienceAllies: celestialGrant() });

    const skipBtn = screen.getByRole('button', { name: 'Skip' });
    await act(async () => {
      skipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      skipBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Exactly ONE "skipped" audit row + one completion (the mutant duplicates
    // both legs).
    expect(vi.mocked(addEntry).mock.calls.filter((c) => c[1]?.description?.includes('skipped'))).toHaveLength(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('creature-selection-modal')).not.toBeInTheDocument();

    // Settle-rearm leg (never wedged): the settle released the latch, so a
    // fresh Complete re-arms the flow — the fresh picker opens and its skip
    // runs (guard passes while the rest is in flight): one more "skipped" row,
    // two completions.
    await completeShortRest(applyShortRest, { celestialResilienceAllies: celestialGrant() });
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await flush();

    expect(vi.mocked(addEntry).mock.calls.filter((c) => c[1]?.description?.includes('skipped'))).toHaveLength(2);
    expect(onComplete).toHaveBeenCalledTimes(2);
  });
});
