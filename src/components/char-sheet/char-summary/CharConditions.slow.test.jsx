// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
/**
 * CharConditions — SP-109: store hydration safety and Slow ending on itself.
 *
 * Scope (owned by this suite):
 * - SP-109 mount race: an un-hydrated store (no activeConditions key) must
 *   not be answered with a stale empty POST that wipes server-side conditions
 *   nor a fabricated sheet; conditions that hydrate AFTER mount (via the
 *   storage change listener) appear and are echoed back intact, never wiped.
 *   (A hydrated-to-empty mount echo is a production no-op — the store already
 *   holds [] and valuesEqual skips the POST — so it is intentionally unpinned.)
 * - a successful repeat save vs the stored DC ends Slow AND strips its
 *   target effects (removeSlowEffectsForTarget) with a 'Slow effects'
 *   removal log entry
 * - negatives: a failed repeat save keeps Slow and its effects untouched,
 *   and ending any OTHER condition never strips Slow's target effects
 *
 * Covered by sibling suites (intentionally NOT re-tested here):
 * - CharConditions.logging.test.jsx         — addEntry/logConditionSave payload
 *   shapes, persistence, onConditionsChange, popup payload
 * - CharConditions.rendering.test.jsx       — badge text/tooltips, dedup,
 *   empty state, popup render, re-mount on name change
 * - CharConditions.condition-saves.test.jsx — advantage triggers, dice/bonus
 *   math, unsavable badges, per-condition save scoping
 * - CharConditions.exhaustion.test.jsx      — exhaustion +/- flow and DC math
 * - CharConditions.repeatSaveGate.test.jsx  — repeatSave/holdRepeatSave badge
 *   click gating (active-turn posture, round latch, refusal rows)
 * - CharConditions.staleSwitch.test.jsx     — character-switch stale-state
 *   guard (adoption-only persistence lane across name flips)
 *
 * slowEffects unit math is unit-tested at the service level
 * (services/combat/conditions/slowEffects.test.js); this suite only asserts
 * the component calls it at the right moment, with the right arguments.
 *
 * Known gap (NOT pinned — would enshrine a defect, reported to the
 * orchestrator 2026-12-26): removeSlowEffectsForTarget returns false when
 * the target has no Slow effects to strip, but CharConditions.jsx logs the
 * 'Slow effects' removal claim regardless of the return value.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharConditions from './CharConditions.jsx';

const CHAR = 'Test Character';
const CAMPAIGN = 'test-campaign';

// Runtime-store fake keyed strictly by `${name}::${key}`. Writes flow through
// to the same table so assertions observe real end state, and every write is
// recorded on the setRuntimeValue spy so "POSTed" / "did not POST" is
// positive evidence, not the absence of a coincidence.
let runtimeValues = {};
// Captured storage-change callbacks so tests can simulate the store
// hydrating with server data AFTER the sheet has mounted (the SP-109 race).
let storageListeners = [];

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => runtimeValues[`${name}::${key}`] ?? null),
  setRuntimeValue: vi.fn((name, key, value) => {
    runtimeValues[`${name}::${key}`] = value;
  }),
  addStorageChangeListener: vi.fn((_name, callback) => {
    storageListeners.push(callback);
    return () => {
      storageListeners = storageListeners.filter((cb) => cb !== callback);
    };
  }),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/conditions/conditionUtils.js', () => ({
  // Realistic label mapping so a wrong ability label threaded into the log
  // is caught (an identity mock would echo any garbage).
  getAbilityLabel: vi.fn((abbr) => {
    const labels = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
    return labels[abbr] || abbr || 'None';
  }),
  // Save bonus is always +2 in this suite — the DC math in comments relies on it.
  getAbilitySaveBonus: vi.fn(() => 2),
}));

// Sentinel descriptions: this suite never asserts rules prose.
vi.mock('../../../services/combat/conditions/effectDescriptions.js', () => ({
  CONDITION_DESCRIPTIONS: {
    Slow: 'TEST slow description',
    Charmed: 'TEST charmed description',
  },
}));

vi.mock('../../../services/combat/conditions/exhaustionRules.js', () => ({
  EXHAUSTION_LEVELS: 6,
  isDeadFromExhaustion: vi.fn((level) => level >= 6),
  getExhaustionSaveDC: vi.fn((level) => 10 + level),
}));

vi.mock('../../../hooks/combat/usePopup.js', () => ({
  default: vi.fn(() => ({ popupHtml: null, setPopupHtml: vi.fn() })),
}));

// NOTE: exact specifier case matters — the file on disk is lowercase
// popup.jsx (mocking 'Popup.jsx' silently does nothing).
vi.mock('../../common/popup.jsx', () => ({
  default: vi.fn(({ children }) => <div data-testid="popup">{children}</div>),
}));

vi.mock('../DiceRollResult.jsx', () => ({
  default: vi.fn(() => <div data-testid="dice-roll-result" />),
}));

vi.mock('../../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatLoggingService.js', () => ({
  logConditionSave: vi.fn(() => Promise.resolve()),
  logConcentrationSave: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/conditions/conditionEffects.js', () => ({
  hasSaveAdvantage: vi.fn(() => false),
}));

// importOriginal merge (fixpass B6-4): CharConditions now also imports
// HOLD_REPEAT_SAVE_MARKER from holdMonsterHandler.js, whose graph reaches the
// automation registry (automation/index.js evaluates the aura_of_purity
// handler's `handle` export at load) — the mock must keep the REAL module's
// other exports alive while stubbing the two aura queries the component's
// advantage logic reads.
vi.mock('../../../services/automation/handlers/buffs/auraOfPurityHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isAuraOfPurityActive: vi.fn(() => false),
    getAuraOfPuritySaveAdvantageConditions: vi.fn(() => []),
  };
});

// One spy for the Slow-teardown service; the service's own unit tests own
// what stripping actually does.
const removeSlowEffects = vi.fn(() => true);
vi.mock('../../../services/combat/conditions/slowEffects.js', () => ({
  removeSlowEffectsForTarget: (...args) => removeSlowEffects(...args),
}));

import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { rollD20 } from '../../../services/dice/diceRoller.js';
import { addEntry } from '../../../services/ui/logService.js';

describe('CharConditions — SP-109 store hydration and Slow teardown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // mockReset (not just clear) so unconsumed mockReturnValueOnce queues
    // from a failed test can never leak into the next one.
    vi.mocked(rollD20).mockReset().mockReturnValue(15);
    removeSlowEffects.mockReset().mockReturnValue(true);
    runtimeValues = {};
    storageListeners = [];
  });

  // Per-test props objects — nothing shared between renders.
  const sheet = (props = {}) => (
    <CharConditions
      playerStats={{
        name: CHAR,
        abilities: [{ name: 'Wisdom', bonus: 1, save: 2 }],
      }}
      campaignName={CAMPAIGN}
      activeMapName={null}
      characters={[]}
      exhaustionLevel={0}
      onConditionsChange={vi.fn()}
      conditionEffects={{}}
      {...props}
    />
  );

  function seedConditions(conditions, meta = {}) {
    runtimeValues[`${CHAR}::activeConditions`] = conditions;
    runtimeValues[`${CHAR}::activeConditionMeta`] = meta;
  }

  // Every activeConditions POST made by the component, newest last.
  const conditionWrites = () =>
    setRuntimeValue.mock.calls.filter(([, key]) => key === 'activeConditions');

  const readStoredConditions = () => runtimeValues[`${CHAR}::activeConditions`];

  const conditionLogEntries = () =>
    addEntry.mock.calls.filter(([, entry]) => entry.type === 'condition');

  it('stays silent on an un-hydrated mount, then shows and echoes conditions that hydrate after mount', () => {
    // The SP-109 race: the sheet mounts against an un-hydrated store (NO
    // activeConditions key at all), then server data arrives through the
    // storage change listener. The mount must not answer with a stale empty
    // POST that wipes server-side conditions, nor invent a sheet either.
    const { container } = render(sheet());
    expect(conditionWrites()).toHaveLength(0);
    expect(container.firstChild).toBeNull();

    seedConditions(['slow'], { slow: { dc: 12, ability: 'wis' } });
    act(() => storageListeners.forEach((callback) => callback()));

    expect(screen.getByRole('button', { name: 'Slow DC 12' })).toBeInTheDocument();
    // The follow-up write carries the hydrated list, never an empty one.
    expect(conditionWrites()).toEqual([[CHAR, 'activeConditions', ['slow'], CAMPAIGN]]);
  });

  // Slow sits at DC 12; roll 15 + save bonus 2 = 17 clears it.
  function seedSlow() {
    seedConditions(['slow'], { slow: { dc: 12, ability: 'wis' } });
  }

  it('clears Slow on a successful repeat save, strips its target effects, and logs the removal', async () => {
    seedSlow();
    render(sheet());

    fireEvent.click(screen.getByRole('button', { name: 'Slow DC 12' }));

    // Effect-strip is scoped to this character and campaign, exactly once.
    await waitFor(() =>
      expect(removeSlowEffects).toHaveBeenCalledWith(CHAR, CAMPAIGN)
    );
    expect(removeSlowEffects).toHaveBeenCalledTimes(1);

    // Condition gone from the store and off the sheet.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Slow DC 12' })).not.toBeInTheDocument()
    );
    expect(readStoredConditions()).toEqual([]);

    // Exactly one condition-removal log entry, naming the stripped effects.
    // timestamp is Date.now() metadata — only its presence is asserted.
    const entries = conditionLogEntries();
    expect(entries).toHaveLength(1);
    const [, entry] = entries[0];
    expect(entry).toEqual(expect.objectContaining({
      type: 'condition',
      action: 'removed',
      characterName: CHAR,
      condition: 'Slow effects',
      reason: 'Slow (successful repeat save)',
    }));
    expect(entry.timestamp).toEqual(expect.any(Number));
  });

  it('keeps Slow and leaves target effects untouched when the repeat save fails', async () => {
    vi.mocked(rollD20).mockReturnValue(5); // 5 + 2 < DC 12
    seedSlow();
    render(sheet());

    fireEvent.click(screen.getByRole('button', { name: 'Slow DC 12' }));

    // Positive evidence the save flow ran and FAILED, then the negatives.
    await waitFor(() =>
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        rollType: 'save',
        dc: 12,
        success: false,
      }))
    );

    expect(removeSlowEffects).not.toHaveBeenCalled();
    expect(conditionLogEntries()).toHaveLength(0);
    expect(readStoredConditions()).toEqual(['slow']);
    expect(screen.getByRole('button', { name: 'Slow DC 12' })).toBeInTheDocument();
  });

  it('never strips Slow target effects when a different condition ends', async () => {
    // Same savable shape, different condition — the Slow teardown must not
    // piggyback on unrelated successful saves.
    seedConditions(['charmed'], { charmed: { dc: 12, ability: 'wis' } });
    render(sheet());

    fireEvent.click(screen.getByRole('button', { name: 'Charmed DC 12' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Charmed DC 12' })).not.toBeInTheDocument()
    );

    // Positive evidence the save succeeded end-to-end (persisted), so the
    // negatives below are about WHAT ran, not about the flow stalling.
    expect(readStoredConditions()).toEqual([]);
    expect(removeSlowEffects).not.toHaveBeenCalled();
    expect(conditionLogEntries()).toHaveLength(0);
  });
});
