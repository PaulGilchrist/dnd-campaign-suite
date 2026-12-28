// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:28:52
// EncounterPlaytestButton — EB's Playtest CTA (plan 2026-11-25). Owns ONLY
// the button/modal wiring: one-test-at-a-time locking while a stamp is
// active, the confirm-copy name resolution, start wiring (args + onStarted
// on success, onToast on failure). The orchestration itself is owned by
// playtestService.test.js — cited, never re-driven.
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import EncounterPlaytestButton from './EncounterPlaytestButton.jsx';
import { startEncounterPlaytest } from '../../services/encounters/playtestService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(),
}));
vi.mock('../../services/encounters/playtestService.js', () => ({
    startEncounterPlaytest: vi.fn(),
    fetchOtherConnectedClients: vi.fn(async () => 0),
}));

import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const baseProps = {
    campaignName: 'test-campaign',
    encounterTitle: 'Ambush from the Brush',
    currentEncounterName: null,
    selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }],
    characters: [{ name: 'Thorin' }],
    onStarted: vi.fn(),
    onToast: vi.fn(),
};

function mount(overrides = {}) {
    const props = { ...baseProps, onStarted: vi.fn(), onToast: vi.fn(), ...overrides };
    render(<EncounterPlaytestButton {...props} />);
    return props;
}

async function openConfirmAndCommit() {
    fireEvent.click(screen.getByRole('button', { name: /Playtest/i }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'Start Playtest' }));
}

beforeEach(() => {
    vi.mocked(useRuntimeValue).mockReturnValue(null);
    vi.mocked(startEncounterPlaytest).mockReset().mockResolvedValue({ snapshot: 's.zip' });
});

it('is enabled with an honest title when no playtest is stamped', () => {
    mount();
    const btn = screen.getByRole('button', { name: /Playtest/i });
    expect(btn).toBeEnabled();
    expect(btn).toHaveAttribute('title', expect.stringContaining('roll back'));
});

it('locks with the cause while a playtest session is already active', () => {
    vi.mocked(useRuntimeValue).mockReturnValue({ active: true, snapshot: 's.zip', encounterName: 'X' });
    mount();
    const btn = screen.getByRole('button', { name: /Playtest/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', expect.stringContaining('End the current playtest before starting a new one'));
});

// The confirm's name resolution (currentEncounterName wins through the REAL
// formatEncounterName — never mocked here; unnamed draft falls back to the
// 'this encounter' phrase) plus the static full-party rollback contract copy.
const NAME_CASES = [
    { props: { currentEncounterName: 'brush-ambush' }, expectName: 'Brush Ambush' },
    { props: { currentEncounterName: null, encounterTitle: 'Ambush from the Brush' }, expectName: 'Ambush from the Brush' },
    { props: { currentEncounterName: null, encounterTitle: 'Encounter Builder' }, expectName: 'this encounter' },
];

it('confirm copy names the encounter under test and promises the full-party rollback contract', async () => {
    for (const { props, expectName } of NAME_CASES) {
        mount(props);
        fireEvent.click(screen.getByRole('button', { name: /Playtest/i }));
        const dialog = await screen.findByRole('dialog');
        expect(dialog).toHaveTextContent(expectName);
        expect(dialog).toHaveTextContent('full party');
        expect(dialog).toHaveTextContent('no player tabs');
        cleanup();
    }
});

it('Cancel closes the confirm without starting anything', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Playtest/i }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(startEncounterPlaytest).not.toHaveBeenCalled();
});

it('Start rides the service with the draft and hands off onStarted', async () => {
    const props = mount();
    await openConfirmAndCommit();
    await waitFor(() => expect(startEncounterPlaytest).toHaveBeenCalledWith({
        campaignName: 'test-campaign',
        encounterName: 'Ambush from the Brush',
        selectedMonsters: props.selectedMonsters,
        characters: props.characters,
    }));
    await waitFor(() => expect(props.onStarted).toHaveBeenCalled());
    expect(props.onToast).not.toHaveBeenCalled();
});

it('a failed start toasts the reason and never navigates', async () => {
    vi.mocked(startEncounterPlaytest).mockRejectedValue(new Error('Failed to snapshot the campaign'));
    const props = mount();
    await openConfirmAndCommit();
    await waitFor(() => expect(props.onToast).toHaveBeenCalledWith(
        'Failed to start playtest: Failed to snapshot the campaign', true
    ));
    expect(props.onStarted).not.toHaveBeenCalled();
});
