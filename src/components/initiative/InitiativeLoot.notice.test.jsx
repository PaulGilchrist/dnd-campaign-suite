// Honest-refusal popup face (improve 2026-12-30): the two deterministic
// Generate Loot refusals (no defeated monsters / none high enough difficulty)
// render through the shared Popup tier when useLootHandlers arms `lootNotice`.
// Copy/when-to-arm laws are owned by useLootHandlers.test.jsx (the notice
// constants + the pre-roll gates); this lane pins only the RENDERING contract:
// the popup carries the notice, Done dismisses through the host callback, and
// the TV display tier hides it with the rest of the loot lane.
import { render, screen, fireEvent } from '@testing-library/react';
import InitiativeLoot from './InitiativeLoot.jsx';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => null),
}));

const NO_MONSTERS_COPY = 'There are no monsters to generate loot from. Generate Loot rolls treasure for monsters DEFEATED in combat.';
const LOW_DIFFICULTY_COPY = 'None of the defeated monsters are difficult enough to carry treasure — monsters of CR 1.5 or lower drop no loot.';

const baseProps = () => ({
    lootData: { lootEntries: [], totalEncounterXp: 0 },
    generatingLoot: false,
    lootTextValue: '',
    setLootTextValue: vi.fn(),
    showAwardLoot: false,
    setShowAwardLoot: vi.fn(),
    awardingLoot: false,
    handleGenerateLoot: vi.fn(),
    handleAwardLoot: vi.fn(),
    handleClearLoot: vi.fn(),
    characters: [{ name: 'Thorin' }],
    campaignName: 'test-campaign',
    playtestActive: false,
});

describe('InitiativeLoot — Generate Loot refusal popup', () => {
    it('no notice armed: the panel renders with no popup overlay', () => {
        render(<InitiativeLoot {...baseProps()} lootNotice={null} onDismissLootNotice={vi.fn()} />);
        expect(screen.queryByText(/No loot to generate/)).not.toBeInTheDocument();
        expect(document.querySelector('.popup-overlay')).toBeNull();
    });

    it('the no-monsters notice renders verbatim with the Done dismissal lane', () => {
        const onDismissLootNotice = vi.fn();
        render(<InitiativeLoot {...baseProps()} lootNotice={NO_MONSTERS_COPY} onDismissLootNotice={onDismissLootNotice} />);
        expect(screen.getByRole('heading', { name: /No loot to generate/ })).toBeInTheDocument();
        expect(screen.getByText(NO_MONSTERS_COPY)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onDismissLootNotice).toHaveBeenCalledTimes(1);
    });

    it('the low-difficulty notice rides the same face — the copy is the host state, not a component branch', () => {
        render(<InitiativeLoot {...baseProps()} lootNotice={LOW_DIFFICULTY_COPY} onDismissLootNotice={vi.fn()} />);
        expect(screen.getByText(LOW_DIFFICULTY_COPY)).toBeInTheDocument();
    });

    it('the TV display tier hides the popup with the rest of the loot lane', () => {
        render(<InitiativeLoot {...baseProps()} tvMode lootNotice={NO_MONSTERS_COPY} onDismissLootNotice={vi.fn()} />);
        expect(document.querySelector('.initiative-loot-section')).toBeNull();
        expect(document.querySelector('.popup-overlay')).toBeNull();
    });
});
