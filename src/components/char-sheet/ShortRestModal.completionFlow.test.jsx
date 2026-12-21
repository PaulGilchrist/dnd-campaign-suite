// @maintained-by-ai 2026-11-28
// Completion-flow lane of ShortRestModal: the applyShortRest delegation contract, the
// HP / hit-dice commit writes (clamped at max), short_rest log-line content and
// restored-resource label aggregation, and the Replenishing Meal single-spend ledger.
// Owned elsewhere, not re-tested here: zero-dice base completion + onComplete/onClose
// (ShortRestModal.test.jsx), roll-time meal staging + cancel rollback
// (ShortRestModal.test.jsx), Natural Recovery (…naturalRecovery.test.jsx), Celestial
// picker copy/grant/skip and single-click commit-drop (…celestialResilience.test.jsx),
// Memorize Spell swap (…coverage.test.jsx), hit-dice math in the service lane
// (restRules-shortRest*.test.js). This lane ALSO owns the completion in-flight LATCH
// (fixpass#33 idiom, family of run2#1976): double-click inertness while the picker is
// open, and the confirm/skip settle faces that release it.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ShortRestModal from './ShortRestModal.jsx';

const getRuntimeValueMock = vi.fn(() => null);
const setRuntimeValueMock = vi.fn();
const addEntryMock = vi.hoisted(() => vi.fn(() => Promise.resolve({})));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  // useRuntimeValue mirrors the same fake store as getRuntimeValue (production shape)
  // so meal-pool fixtures reach the modal's hasMeal gate (run2#297 probe).
  useRuntimeValue: (...args) => getRuntimeValueMock(...args),
  getRuntimeValue: vi.fn((...args) => getRuntimeValueMock(...args)),
  setRuntimeValue: vi.fn((...args) => setRuntimeValueMock(...args)),
  setRuntimeBatch: vi.fn(),
}));

// Mocked dice: rollDice(1, d) => { total: 4, rolls: [4] }; CON bonus 2 => 6 HP per die.
vi.mock('../../services/dice/diceRoller.js', () => ({
  rollDice: vi.fn((count, _die) => ({ total: count * 4, rolls: Array(count).fill(4) })),
}));

// REAL static-data producer: getShortRestResourceLabels passes through
// restRules-constants.js untouched (canned [] mocks masked the :175-179 dead-branch
// defect — the producer returns STRINGS, restRules-constants.js:41). Only dice and
// applyShortRest stay stubbed for determinism.
vi.mock('../../services/rules/effects/restRules.js', async () => {
  const constants = await import('../../services/rules/effects/restRules-constants.js');
  return {
    getHitDieSize: vi.fn(() => 8),
    computeHitDieRecovery: vi.fn((roll, conBonus) => roll + conBonus),
    getShortRestResourceLabels: vi.fn((playerStats) => constants.getShortRestResourceLabels(playerStats)),
    applyShortRest: vi.fn(async () => ({})),
  };
});

vi.mock('../../services/character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(() => ({})),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(() => 0),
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
  addEntry: addEntryMock,
}));

const setTempHpMock = vi.fn();
vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: (...args) => setTempHpMock(...args),
}));

// Prop-faithful minimal stub: the confirm/skip buttons surface ShortRestModal's
// picker settle handlers (the latch-release faces pinned below); confirm passes
// every target name, which the settle handlers resolve against creatureTargets
// (the real picker's selection/cap contract is proven in its own lane).
vi.mock('./modals/shared/CreatureSelectionModal.jsx', () => ({
  default: ({ targets = [], onConfirm, onSkip }) => (
    <div>
      <div>mock-creature-selection</div>
      <button onClick={() => onConfirm(targets.map(t => t.name || t))}>mock-grant-confirm</button>
      <button onClick={onSkip}>mock-grant-skip</button>
    </div>
  ),
}));

const mockCampaignName = 'test-campaign';

function createPlayerStats(overrides = {}) {
  return {
    name: 'Thorin',
    level: 5,
    hitPoints: 45,
    proficiency: 3,
    abilities: [
      { name: 'Constitution', bonus: 2 },
      { name: 'Charisma', bonus: 3 },
    ],
    class: { name: 'Cleric', major: { name: 'Cleric' } },
    automation: { passives: [], actions: [] },
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spells: [],
    },
    inventory: { equipped: [] },
    ...overrides,
  };
}

function renderModal(overrides = {}) {
  const playerStats = createPlayerStats(overrides);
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

function setupGetRuntimeValue(returns) {
  getRuntimeValueMock.mockImplementation((_name, key) => {
    if (key in returns) return returns[key];
    return null;
  });
}

function clickRollOne() {
  fireEvent.click(screen.getByRole('button', { name: /Roll One/i }));
}

async function completeRest() {
  fireEvent.click(screen.getByRole('button', { name: /Complete Short Rest/i }));
  await act(async () => {});
}

// Exactly one short_rest log entry, returned for message assertions.
function shortRestEntry() {
  const entries = addEntryMock.mock.calls.map(c => c[1]).filter(e => e && e.type === 'short_rest');
  expect(entries).toHaveLength(1);
  return entries[0];
}

describe('ShortRestModal - Completion Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValueMock.mockImplementation(() => null);
  });

  it.each([
    { hpBefore: 30, expected: 36, why: 'applies rolled recovery to below-max HP' },
    { hpBefore: 42, expected: 45, why: 'clamps recovery at max hit points (45)' },
  ])('on completion delegates applyShortRest(skipAutoRecovery) and writes currentHitPoints and consumed hit dice — $why', async ({ hpBefore, expected }) => {
    setupGetRuntimeValue({ currentHitPoints: hpBefore });
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
    const { playerStats } = renderModal();
    clickRollOne();
    await completeRest();

    // Base rest logic delegated once, with UI-driven recovery skipped so it is not double-applied.
    expect(applyShortRest).toHaveBeenCalledTimes(1);
    expect(applyShortRest).toHaveBeenCalledWith(playerStats, mockCampaignName, { skipAutoRecovery: true });
    // Mocked dice: roll 4 + CON 2 = 6 HP. Exactly one HP write, computed from the runtime baseline.
    expect(setRuntimeValueMock.mock.calls.filter(c => c[1] === 'currentHitPoints')).toHaveLength(1);
    expect(setRuntimeValueMock).toHaveBeenCalledWith('Thorin', 'currentHitPoints', expected, mockCampaignName);
    // One of five hit dice consumed, persisted for the next rest.
    expect(setRuntimeValueMock).toHaveBeenCalledWith('Thorin', 'shortRestHitDice', 4, mockCampaignName);
  });

  it('logs exactly one short_rest entry with roll detail and HP transition, no phantom restorations', async () => {
    setupGetRuntimeValue({ currentHitPoints: 30 });
    renderModal();
    clickRollOne();
    await completeRest();

    const { message } = shortRestEntry();
    expect(message).toContain('Thorin takes a short rest.');
    expect(message).toContain('Hit Dice: 1d8 (4→6) = 6 HP recovered');
    expect(message).toContain('Current HP: 30 → 36');
    // Plain Cleric: channelDivinityCharges IS in SHORT_REST_RESOURCES (applyShortRest
    // null re-arm), so the real producer label is an honest claim, not a phantom.
    expect(message).toContain('Resources restored: Channel Divinity');
    // Features the Cleric does not own must never appear.
    expect(message).not.toContain('Second Wind');
    expect(message).not.toContain('Arcane Recovery');
  });

  it('aggregates every resting-feature label in one completion (Warding Flare, Bolstering Treats, Tireless)', async () => {
    setupGetRuntimeValue({ exhaustionLevel: 1 });
    renderModal({
      level: 10,
      class: { name: 'Ranger', major: { name: 'Ranger' } },
      specialActions: [{ name: 'Improved Warding Flare' }],
      automation: { passives: [{ type: 'temp_hp_buff', name: 'Bolstering Treats' }] },
    });
    await completeRest();

    // The zero-dice 'Hit Dice: 0 used' face is pinned in the base lane
    // (ShortRestModal.test.jsx); this pin owns label aggregation only.
    expect(shortRestEntry().message).toContain(
      'Resources restored: Warding Flare, Bolstering Treats, Tireless (exhaustion reduced)'
    );
  });

  it.each([
    {
      desc: 'logs Second Wind for a Fighter below max',
      stats: { class: { name: 'Fighter', major: { name: 'Fighter' }, class_levels: [{ level: 5, second_wind: 1 }] } },
      runtime: { secondWindUses: 0 },
      // Real producer labels: ['Second Wind','Action Surge']; 'Action Surge' rides the
      // unconditional SHORT_REST_RESOURCES re-arm, 'Second Wind' the conditional collector.
      resources: 'Action Surge, Second Wind',
    },
    {
      desc: 'omits Second Wind when the Fighter is already at max',
      stats: { class: { name: 'Fighter', major: { name: 'Fighter' }, class_levels: [{ level: 5, second_wind: 1 }] } },
      runtime: { secondWindUses: 1 },
      resources: 'Action Surge',
      absent: 'Second Wind',
    },
    {
      desc: 'logs Rage for a 2024 Barbarian below max',
      stats: { rules: '2024', class: { name: 'Barbarian', major: { name: 'Barbarian' }, class_levels: [{ level: 5, rages: 2 }] } },
      runtime: { ragePoints: 0 },
      resources: 'Rage (2024)',
    },
    {
      desc: 'omits Rage for a 5e Barbarian (2024-only gate)',
      stats: { rules: '5e', class: { name: 'Barbarian', major: { name: 'Barbarian' }, class_levels: [{ level: 5, rages: 2 }] } },
      runtime: { ragePoints: 0 },
      resources: null,
    },
  ])('$desc', async ({ stats, runtime, resources, absent }) => {
    setupGetRuntimeValue(runtime);
    renderModal(stats);
    await completeRest();

    const { message } = shortRestEntry();
    expect(message).toContain('takes a short rest.');
    if (resources) {
      expect(message).toContain(`Resources restored: ${resources}`);
    } else {
      expect(message).not.toContain('Resources restored');
    }
    if (absent) expect(message).not.toContain(absent);
  });

  // CLA-145: the Font of Inspiration label must ride applyShortRest's write output,
  // never availability alone — both cases run with the pool below max (CHA 3, uses 0);
  // the only difference is what the producer reports it restored.
  it.each([true, false])(
    'CLA-145: Font label attribution follows applyShortRest (fontOfInspirationRestored: %s)',
    async (restored) => {
      setupGetRuntimeValue({ bardicInspirationUses: 0 });
      const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
      applyShortRest.mockResolvedValueOnce({ fontOfInspirationRestored: restored });
      renderModal({
        class: { name: 'Warlock', major: { name: 'Archfey' } },
        automation: { passives: [{ type: 'font_of_inspiration' }] },
      });
      await completeRest();

      const { message } = shortRestEntry();
      if (restored) {
        expect(message).toContain('Resources restored: Bardic Inspiration (Font of Inspiration), Pact Magic (Warlock spell slots)');
      } else {
        expect(message).not.toContain('Bardic Inspiration');
        expect(message).toContain('Resources restored: Pact Magic (Warlock spell slots)');
      }
    }
  );

  // run2#297 ledger probe: single spend owner (handleComplete). Rolls stage locally
  // (zero writes at roll time, cancel-rollback pinned in the base lane); the pool is
  // decremented exactly once at completion, from the fresh end-of-rest read, and the
  // consumption line lands in the log.
  it('Roll All after Roll One cannot double-spend: one meal write 3→2 and one meal log line', async () => {
    setupGetRuntimeValue({ replenishingMeals: 3, currentHitPoints: 30 });
    renderModal({
      automation: { passives: [{ type: 'passive_rule', effect: 'bonus_healing', name: 'Replenishing Meal' }] },
    });
    clickRollOne(); // meal bonus applied once here: 4+2+4 = 10
    fireEvent.click(screen.getByRole('button', { name: /Roll All/i })); // 4 dice, no second meal
    await completeRest();

    const mealWrites = setRuntimeValueMock.mock.calls.filter(c => c[1] === 'replenishingMeals');
    expect(mealWrites).toEqual([['Thorin', 'replenishingMeals', 2, mockCampaignName]]);
    const { message } = shortRestEntry();
    expect(message).toContain('Replenishing Meal consumed: +1d8 HP');
    expect(message).toContain('(4→10, 4→6, 4→6, 4→6, 4→6) = 34 HP recovered');
    expect(message).toContain('Current HP: 30 → 45');
  });

  // NaN-GATE family corrupt-face pins (fixpass#18 idiom, #361 pattern) — the
  // validate-first guards in handleComplete. Pre-fix, a corrupt currentHitPoints
  // bucket coerced to NaN and the post-rest commit Math.min(max, NaN + recovered)
  // RETURNED NaN and wrote it back; a corrupt replenishingMeals bucket wrote
  // Math.max(0, NaN − 1) = NaN. The rest COMPLETES (finite legs land) — only the
  // corrupt-driven commit is refused.
  it.each([
    ['a non-numeric string', 'abc'],
    ['an object', {}],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('refuses the HP commit loudly with zero HP writes when currentHitPoints is %s', async (_label, corrupt) => {
    setupGetRuntimeValue({ currentHitPoints: corrupt });
    renderModal();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await completeRest();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[ShortRestModal] Refusing short-rest HP commit — stored currentHitPoints bucket is not a finite number:',
        'Thorin', corrupt,
      );
      // Zero HP writes — the corrupt bucket is untouched (GM territory, no repair).
      expect(setRuntimeValueMock.mock.calls.filter(c => c[1] === 'currentHitPoints')).toHaveLength(0);
      // The rest completes: the hit-dice commit (finite local state) still lands.
      expect(setRuntimeValueMock).toHaveBeenCalledWith('Thorin', 'shortRestHitDice', 5, mockCampaignName);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it.each([
    ['a non-numeric string', 'abc'],
    ['an object', {}],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('refuses the meal spend loudly with zero meal writes when replenishingMeals is corrupted mid-rest (%s)', async (_label, corrupt) => {
    setupGetRuntimeValue({ replenishingMeals: 3, currentHitPoints: 30 });
    renderModal({
      automation: { passives: [{ type: 'passive_rule', effect: 'bonus_healing', name: 'Replenishing Meal' }] },
    });
    clickRollOne(); // the meal stages from the finite pool (hasMeal true at render)
    // Another writer corrupts the bucket while the modal dwells open — the meal
    // spend's FRESH end-of-rest read (run2#297 design) is the true reachability.
    setupGetRuntimeValue({ replenishingMeals: corrupt, currentHitPoints: 30 });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await completeRest();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[ShortRestModal] Refusing Replenishing Meal spend — stored replenishingMeals bucket is not a finite number:',
        'Thorin', corrupt,
      );
      // Zero meal writes — the corrupt bucket is untouched.
      expect(setRuntimeValueMock.mock.calls.filter(c => c[1] === 'replenishingMeals')).toHaveLength(0);
      // The rest completes: the finite HP commit still lands (30 + the 10 HP staged roll).
      expect(setRuntimeValueMock).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 40, mockCampaignName);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // ✅ FLIPPED from the no-latch HONEST PIN (re-entry face of the ShortRestModal
  // defect pair; family of run2#1976 long-rest double-refund, fixpass#33 idiom):
  // handleComplete now holds an in-flight latch from click until the flow settles.
  // Re-clicking Complete while the picker is open is INERT — the base rest applies
  // exactly once, the pre-branch commit legs (fixpass#39) land exactly once, and
  // completion stays gated on the picker outcome (the fixpass#39 invariant "onComplete
  // not called while the picker is open" still holds). Single-click commit-drop is
  // pinned in the celestial lane (…celestialResilience.test.jsx); the latch face is
  // unique here.
  it('LATCHED: re-clicking Complete while the ally picker is open is inert — one applyShortRest, one commit, onComplete deferred', async () => {
    const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
    const grant = {
      celestialResilienceAllies: {
        selfTempHp: 7,
        allyTempHp: 3,
        maxTargets: 1,
        creatureTargets: [{ name: 'Arrun' }],
      },
    };
    applyShortRest.mockResolvedValue(grant);
    const { onComplete } = renderModal();
    await completeRest();
    expect(screen.getByText('mock-creature-selection')).toBeInTheDocument();
    await completeRest(); // second click while the picker is open — inert
    await completeRest(); // third click — still inert

    // One click = one base-rest apply. The commit that rides it (pre-branch, fixpass#39)
    // landed exactly once: one short_rest row and one HP write — no double rest, no
    // double commit.
    expect(applyShortRest).toHaveBeenCalledTimes(1);
    const shortRestEntries = addEntryMock.mock.calls.map(c => c[1]).filter(e => e && e.type === 'short_rest');
    expect(shortRestEntries).toHaveLength(1);
    expect(setRuntimeValueMock.mock.calls.filter(c => c[1] === 'currentHitPoints')).toHaveLength(1);
    // Completion stays gated on the picker outcome — the picker is still open.
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByText('mock-creature-selection')).toBeInTheDocument();
  });

  // The latch's celestial settle faces (fixpass#33 stranding census): the picker's
  // only mounted-close paths are confirm and skip — its window-lane Escape stands
  // down behind this modal's document-lane preventDefault, and Escape/Cancel close
  // the WHOLE modal (the parent unmounts it, taking the ref with it), so no latch
  // can strand. Each settle handler releases the latch, re-arming the flow: after
  // the settle, a fresh Complete click is a live rest again.
  it.each(['confirm', 'skip'])(
    'the picker %s settle releases the latch: picker closes, onComplete fires once, and a fresh Complete re-arms',
    async (settle) => {
      const { applyShortRest } = await import('../../services/rules/effects/restRules.js');
      const { addEntry } = await import('../../services/ui/logService.js');
      const grant = {
        celestialResilienceAllies: {
          selfTempHp: 7,
          allyTempHp: 3,
          maxTargets: 1,
          creatureTargets: [{ name: 'Arrun' }],
        },
      };
      // First click opens the picker (grant); the re-arm click settles the plain
      // non-celestial path.
      applyShortRest.mockResolvedValueOnce(grant).mockResolvedValueOnce({});
      const { onComplete } = renderModal();
      await completeRest();
      expect(screen.getByText('mock-creature-selection')).toBeInTheDocument();

      if (settle === 'confirm') {
        fireEvent.click(screen.getByRole('button', { name: 'mock-grant-confirm' }));
        await act(async () => {});
        // The confirm settle grants the selected ally through the unchanged handler.
        expect(setTempHpMock).toHaveBeenCalledWith('Arrun', 3, mockCampaignName);
        // #881 (W-LOGFAMILY #7) migrated the grant row OFF ability_use ONTO the
        // dedicated temp_hp class — per-target row with sourceName attribution
        // (the sibling celestial lane pins the full copy; this lane pins the
        // settle-face stamps only).
        expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
          type: 'temp_hp',
          targetName: 'Arrun',
          amount: 3,
          sourceName: 'Celestial Resilience',
        }));
      } else {
        fireEvent.click(screen.getByRole('button', { name: 'mock-grant-skip' }));
        await act(async () => {});
        expect(setTempHpMock).not.toHaveBeenCalled();
        // The skip audit row is NOT a temp-HP grant — it keeps the ability_use class.
        expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
          type: 'ability_use',
          abilityName: 'Celestial Resilience',
        }));
      }

      // The settle closed the picker and completed the deferred rest — once.
      expect(screen.queryByText('mock-creature-selection')).not.toBeInTheDocument();
      expect(applyShortRest).toHaveBeenCalledTimes(1);
      expect(onComplete).toHaveBeenCalledTimes(1);

      // Re-arm: the latch released with the settle, so a fresh Complete click runs
      // the rest again and the non-celestial path completes normally.
      await completeRest();
      expect(applyShortRest).toHaveBeenCalledTimes(2);
      expect(onComplete).toHaveBeenCalledTimes(2);
    }
  );
});
