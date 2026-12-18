// @maintained-by-ai 2026-12-17
// fixpass#550 follow-on (HOST-LANE OBSERVATIONS batch, Observation 1) —
// SP-005-sublane REGRESSION GUARD for the bonus-action host. The filed
// observation claimed these wrapper arrows were promise-dropping; the census
// at current bytes found every cited wrapper is an EXPRESSION-BODY arrow —
// the implicit return already propagates the async host promise
// (handleBarkskinConfirm: useCustomHandlers async; handleHealingWordConfirm /
// handleSanctuaryConfirm: createConfirmHandler async — the SP-005 lanes), so
// fireCommit sees a thenable and its settle-release already fires. Zero host
// edits were needed (stale premise); this pin closes the observation's TRUE
// gap — "no pin exists for that sublane": a promise-dropping BLOCK-BODY
// regression in any of these wrappers would HOLD the committed latch past
// settle and strand the picker behind the committed face
// ("Effects are being applied") until Skip/Escape — the SP-005
// unpaid-refusal shape, where the host promise resolves with the picker
// STILL MOUNTED (concurrent-tab slot drain during dwell keeps the lane
// armed). The Healing Word lane is the live cast path for a bonus-action
// spell (vacancy-cue sibling's framing); its mock surface is reused here.
// Template: the #550 thenable settle-release pin in
// modals/shared/SecondaryTargetModal.test.jsx.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharBonusActions from './CharBonusActions.jsx';

const { flowShape, buckets, board } = vi.hoisted(() => ({
  flowShape: () => ({
    pendingMetamagic: null,
    gateMetamagic: vi.fn(),
    handleConfirm: vi.fn(),
    handleSkip: vi.fn(),
    pendingAid: null,
    handleAidConfirm: vi.fn(),
    handleAidSkip: vi.fn(),
    pendingBarkskin: null,
    handleBarkskinConfirm: vi.fn(),
    handleBarkskinSkip: vi.fn(),
    pendingHealingWord: null,
    handleHealingWordConfirm: vi.fn(),
    handleHealingWordSkip: vi.fn(),
    pendingSanctuary: null,
    handleSanctuaryConfirm: vi.fn(),
    handleSanctuarySkip: vi.fn(),
    pendingHex: null,
    handleHexConfirm: vi.fn(),
    handleHexSkip: vi.fn(),
    pendingLesserRestoration: null,
    handleLesserRestorationConfirm: vi.fn(),
    handleLesserRestorationSkip: vi.fn(),
  }),
  // Character HP buckets (name → key → stored value).
  buckets: {},
  // Live combat board rows consumed by getCombatSummary.
  board: { creatures: [] },
}));

vi.mock('../../hooks/combat/useSpellMetamagicFlow.js', () => ({
  useSpellMetamagicFlow: vi.fn(() => flowShape()),
}));

vi.mock('../../hooks/combat/useSpellUpcastFlow.js', () => ({
  useSpellUpcastFlow: vi.fn(() => ({
    buildUpcastLevels: vi.fn(() => []),
  })),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasAutomation: vi.fn(() => false),
}));

vi.mock('../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../services/automation/handlers/combat/saveAttackHandler.js', () => ({
  isExhausted: vi.fn(() => false),
}));

vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  triggerPostCastRiderSaves: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => board),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/combat/buffs/buffService.js', () => ({
  getInnateSorceryBonus: vi.fn((_playerName, _campaignName) => ({ saveDcBonus: 0 })),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((name, key) => buckets[name]?.[key] ?? null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  useRuntimeValue: vi.fn((name, key) => buckets[name]?.[key] ?? null),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMapData: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(() => null),
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(() => null),
}));

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../hooks/combat/useActionPopup.js', () => ({
  showWeaponMasteryPopup: vi.fn(),
  buildFeatureDetailHtml: vi.fn(() => null),
}));

vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => ({ popupHtml: null, setPopupHtml: vi.fn() })),
}));

// The picker renders REAL here (the latch machinery IS the assertion surface) —
// its map-distance lane is stubbed (no map in test).
const mockGetTargetMapStatuses = vi.fn(() => Promise.resolve(null));
vi.mock('../../services/maps/spellOverlayService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
  };
});

vi.mock('./popups/MetamagicPopup.jsx', () => ({
  default: vi.fn(() => <div data-testid="metamagic-popup" />),
}));

vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
  default: vi.fn((props) => <div data-testid="spell-detail-popup">{props.spell?.name}</div>),
}));

vi.mock('./modals/HexAbilityModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="hex-ability-modal" />),
}));

vi.mock('./ArcaneVigorModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="arcane-vigor-modal">Arcane Vigor</div>),
}));

import { useSpellMetamagicFlow } from '../../hooks/combat/useSpellMetamagicFlow.js';

const CAMPAIGN = 'test-campaign';

const basePlayerStats = {
  name: 'TestCharacter',
  rules: '5e',
  level: 5,
  attacks: [],
  bonusActions: [],
  spellAbilities: {
    // A bonus-action spell keeps hasBonusContent true so the host renders its
    // modal lane (the vacancy-cue sibling's fixture shape).
    spells: [{ name: 'Healing Word', level: 1, range: '60 ft.', casting_time: '1 bonus action', prepared: 'Prepared', heal_at_slot_level: true }],
    modifier: 3,
    toHit: 7,
    saveDc: 15,
  },
};

const LANES = [
  {
    name: 'Healing Word',
    pendingKey: 'pendingHealingWord',
    pendingData: { creatureTargets: ['Ally2'] },
    handlerKey: 'handleHealingWordConfirm',
    confirmLabel: 'Cast Healing Word',
    expectedCall: [{ targetName: 'Ally2' }],
  },
  {
    name: 'Sanctuary',
    pendingKey: 'pendingSanctuary',
    pendingData: { creatureTargets: ['Ally2'] },
    handlerKey: 'handleSanctuaryConfirm',
    confirmLabel: 'Cast Sanctuary',
    expectedCall: ['Ally2'],
  },
  {
    name: 'Barkskin',
    pendingKey: 'pendingBarkskin',
    pendingData: { creatureTargets: ['Ally2'] },
    handlerKey: 'handleBarkskinConfirm',
    confirmLabel: 'Cast Barkskin',
    expectedCall: [['Ally2']],
  },
];

describe('CharBonusActions — wrapper promise propagation (fixpass#550 follow-on)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    Object.keys(buckets).forEach(k => delete buckets[k]);
    board.creatures = [];
  });

  it.each(LANES)('$name: the wrapper returns the async host promise — settle releases the committed latch (SP-005 refusal shape)', async ({ pendingKey, pendingData, handlerKey, confirmLabel, expectedCall }) => {
    let settleCommit;
    const handler = vi.fn(() => new Promise((resolve) => { settleCommit = resolve; }));
    vi.mocked(useSpellMetamagicFlow).mockReturnValue({
      ...flowShape(),
      [pendingKey]: pendingData,
      [handlerKey]: handler,
    });
    render(<CharBonusActions playerStats={basePlayerStats} campaignName={CAMPAIGN} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Select Ally2' }));
    const confirm = screen.getByRole('button', { name: confirmLabel });
    await act(async () => { fireEvent.click(confirm); });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(...expectedCall);

    // Pending window: the committed face holds while the host promise is
    // unsettled (the #550 pending-window face).
    expect(confirm).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // SP-005 refusal shape: the host promise settles with the picker still
    // mounted (the host keeps the lane armed after a refusal). The
    // settle-release MUST fire — a promise-dropping block-body regression
    // HOLDs the latch here and strands the picker behind the committed face.
    await act(async () => { settleCommit('No spell slot available — refused'); });
    expect(confirm).toBeEnabled();
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();

    // Released latch: the next press is a fresh dispatch (never wedged).
    fireEvent.click(confirm);
    expect(handler).toHaveBeenCalledTimes(2);
  });
});