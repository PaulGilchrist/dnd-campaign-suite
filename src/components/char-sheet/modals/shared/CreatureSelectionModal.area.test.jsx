// @maintained-by-ai 2026-12-01
// Area-helper lane of the generic picker (Forcecage, owner shape "A: in-modal
// area helper"): with an active indoor map + token-holding candidates the
// .sp-overlay modal gains a center-cube control; choosing a center pre-checks
// the inside set, disables + marks the provably-outside rows, keeps the
// tokenless rows manually selectable, and the confirm count stays honest.
// Without a map or without any candidate token the modal keeps the free
// roster pick but gains a one-line .secondary-target-note explaining why the
// spatial helper is unavailable (backlog 2026-12-09 run CJ); non-area
// consumers render nothing new. The pure math is pinned
// in services/maps/areaMembership.test.js — these tests keep the REAL math
// (importOriginal spread) over a fixture document.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetCurrentOverlayTarget = vi.fn();
const mockGetCreaturesInsideOverlay = vi.fn();
const mockGetTargetMapStatuses = vi.fn();
const mockLoadActiveIndoorMap = vi.fn();

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getCurrentOverlayTarget: (...args) => mockGetCurrentOverlayTarget(...args),
        getCreaturesInsideOverlay: (...args) => mockGetCreaturesInsideOverlay(...args),
        getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
    };
});

vi.mock('../../../../services/maps/areaMembership.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        loadActiveIndoorMap: (...args) => mockLoadActiveIndoorMap(...args),
    };
});

vi.mock('../../../../hooks/runtime/useRuntimeState.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, getRuntimeValue: () => null };
});

import CreatureSelectionModal from './CreatureSelectionModal.jsx';

// 5-ft-cell fixture (caster at 10,10): NearAlly one cell away is inside the
// 20-ft cube, FarFoe ten cells away is provably outside, GhostPC holds no
// token (position unknown).
const MAP_DOC = {
    type: 'indoor',
    gridSize: 5,
    players: [
        { id: 'w', name: 'Wizard', gridX: 10, gridY: 10 },
        { id: 'n', name: 'NearAlly', gridX: 10, gridY: 11 },
        { id: 'f', name: 'FarFoe', gridX: 10, gridY: 20 },
    ],
    placedItems: [],
};

const TARGETS = [
    { name: 'Wizard', type: 'player' },
    { name: 'NearAlly', type: 'player' },
    { name: 'FarFoe', type: 'enemy' },
    { name: 'GhostPC', type: 'player' },
];

const mockOnConfirm = vi.fn();
const mockOnSkip = vi.fn();

function makeProps(overrides) {
    return {
        title: 'Forcecage',
        icon: 'fa-dungeon',
        targets: TARGETS,
        confirmLabel: 'Cast Forcecage',
        onConfirm: mockOnConfirm,
        onSkip: mockOnSkip,
        campaignName: 'test-campaign',
        attackerName: 'Wizard',
        areaCubeFt: 20,
        ...overrides,
    };
}

function rowNamed(name) {
    return [...document.querySelectorAll('.secondary-target-row')]
        .find(row => row.textContent.includes(name));
}

function checkboxes() {
    return document.querySelectorAll('.secondary-target-list input[type="checkbox"]');
}

async function pickCenter(centerName) {
    await act(async () => {
        fireEvent.change(screen.getByTestId('area-center-select'), { target: { value: centerName } });
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    mockGetCurrentOverlayTarget.mockResolvedValue(null);
    mockGetCreaturesInsideOverlay.mockResolvedValue([]);
    mockGetTargetMapStatuses.mockResolvedValue(null);
    mockLoadActiveIndoorMap.mockResolvedValue(MAP_DOC);
});

describe('CreatureSelectionModal area helper (Forcecage)', () => {
    it('renders the center-cube control listing token-holding candidates', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        // Armed face: the un-armed explainer never renders next to the helper.
        expect(screen.queryByTestId('area-helper-unavailable-note')).toBeNull();
        const options = [...screen.getByTestId('area-center-select').querySelectorAll('option')];
        expect(options.map(o => o.textContent)).toEqual([
            '— no cube placed (free pick) —',
            'Center cube on Wizard',
            'Center cube on NearAlly',
            'Center cube on FarFoe',
        ]);
        // GhostPC holds no token — never offered as a center.
        expect(screen.getByTestId('area-center-select').textContent).not.toContain('GhostPC');
        // Armed but uncentered: free pick, nothing pre-checked, count 0.
        expect([...checkboxes()].every(cb => !cb.checked)).toBe(true);
        expect(screen.getByRole('button', { name: /Cast Forcecage \(0\)/ })).toBeDisabled();
    });

    it('centering pre-checks inside, disables + marks outside, keeps tokenless selectable, honest count', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');

        await waitFor(() => {
            expect(rowNamed('Wizard').querySelector('input')).toBeChecked();
            expect(rowNamed('NearAlly').querySelector('input')).toBeChecked();
        });
        // Provably outside: disabled, marked "Outside area", click cannot check it.
        const far = rowNamed('FarFoe').querySelector('input');
        expect(far).toBeDisabled();
        expect(rowNamed('FarFoe').textContent).toContain('Outside area');
        expect(rowNamed('FarFoe')).toHaveClass('secondary-target-disabled');
        await act(async () => { fireEvent.click(far); });
        expect(far).not.toBeChecked();
        // Tokenless: enabled, marked position-unknown, still manually checkable.
        const ghost = rowNamed('GhostPC').querySelector('input');
        expect(ghost).toBeEnabled();
        expect(rowNamed('GhostPC').textContent).toContain('No map token');
        await act(async () => { fireEvent.click(rowNamed('GhostPC')); });
        expect(ghost).toBeChecked();
        // Inside rows carry the In-area mark.
        expect(rowNamed('NearAlly').textContent).toContain('In area');
        // Count reflects ONLY the checked set (2 inside + 1 manual tokenless).
        expect(screen.getByRole('button', { name: /Cast Forcecage \(3\)/ })).not.toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: /Cast Forcecage \(3\)/ }));
        expect(mockOnConfirm).toHaveBeenCalledTimes(1);
        expect(mockOnConfirm).toHaveBeenCalledWith(['Wizard', 'NearAlly', 'GhostPC']);
    });

    it('re-centering recomputes membership and drops outside picks while keeping tokenless picks', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');
        await waitFor(() => expect(rowNamed('NearAlly').querySelector('input')).toBeChecked());
        await act(async () => { fireEvent.click(rowNamed('GhostPC')); });
        await pickCenter('FarFoe');
        // Cube now sits on FarFoe: Wizard/NearAlly are provably outside, FarFoe
        // itself is inside; the manual GhostPC pick survives (never measurable).
        await waitFor(() => {
            expect(rowNamed('FarFoe').querySelector('input')).toBeChecked();
            expect(rowNamed('GhostPC').querySelector('input')).toBeChecked();
        });
        expect(rowNamed('Wizard').querySelector('input')).toBeDisabled();
        expect(rowNamed('Wizard').querySelector('input')).not.toBeChecked();
        expect(rowNamed('NearAlly').querySelector('input')).toBeDisabled();
        expect(screen.getByRole('button', { name: /Cast Forcecage \(2\)/ })).toBeInTheDocument();
    });

    it('fallback: no active map keeps the free pick and explains the missing helper', async () => {
        mockLoadActiveIndoorMap.mockResolvedValue(null);
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByText('Wizard')).toBeInTheDocument());
        expect(screen.queryByTestId('area-center-select')).toBeNull();
        await waitFor(() => expect(screen.getByTestId('area-helper-unavailable-note')).toBeInTheDocument());
        const note = screen.getByTestId('area-helper-unavailable-note');
        expect(note).toHaveClass('secondary-target-note');
        expect(note.textContent.trim()).toBe(
            'Position creature tokens on an active indoor map to center the Forcecage cube.'
        );
        expect(document.querySelector('.secondary-target-dist')).toBeNull();
        // Free multi-select untouched: FarFoe is checkable.
        await act(async () => { fireEvent.click(rowNamed('FarFoe')); });
        await act(async () => { fireEvent.click(rowNamed('Wizard')); });
        expect(screen.getByRole('button', { name: /Cast Forcecage \(2\)/ })).not.toBeDisabled();
    });

    it('fallback: active map with no token-holding candidate keeps the free pick and shows the note', async () => {
        mockLoadActiveIndoorMap.mockResolvedValue({ type: 'indoor', gridSize: 5, players: [], placedItems: [] });
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-helper-unavailable-note')).toBeInTheDocument());
        expect(screen.queryByTestId('area-center-select')).toBeNull();
        expect(document.querySelector('.secondary-target-dist')).toBeNull();
        await act(async () => { fireEvent.click(rowNamed('GhostPC')); });
        expect(screen.getByRole('button', { name: /Cast Forcecage \(1\)/ })).not.toBeDisabled();
    });

    it('consumers without areaCubeFt never arm the helper (other picker spells untouched)', async () => {
        render(<CreatureSelectionModal {...makeProps({ areaCubeFt: undefined })} />);
        await waitFor(() => expect(screen.getByText('Wizard')).toBeInTheDocument());
        expect(mockLoadActiveIndoorMap).not.toHaveBeenCalled();
        expect(screen.queryByTestId('area-center-select')).toBeNull();
        // Non-area spell pickers (e.g. Globe of Invulnerability) never see the
        // un-armed explainer either.
        expect(screen.queryByTestId('area-helper-unavailable-note')).toBeNull();
    });

    // Fresh-fetch law (backlog 2026-12-01 run E): the mount-time load is only
    // the INITIAL arm value — every center change re-fetches the active map,
    // so a second tab's mid-pick token moves recomputes membership inside the
    // SAME open picker instead of staying stale-disabled off the snapshot.
    it('mount load arms without a second fetch (loader called exactly once until a center change)', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        expect(mockLoadActiveIndoorMap).toHaveBeenCalledTimes(1);
        // Reverting to "no cube placed" needs no map data — still one fetch.
        await pickCenter('Wizard');
        await waitFor(() => expect(rowNamed('FarFoe').querySelector('input')).toBeDisabled());
        expect(mockLoadActiveIndoorMap).toHaveBeenCalledTimes(2);
        await pickCenter('');
        expect(mockLoadActiveIndoorMap).toHaveBeenCalledTimes(2);
    });

    it('center change re-fetches the map: a mid-pick move INTO the cube re-enables + pre-checks the row (no stale snapshot)', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        // Second client's PUT lands: FarFoe walks from 10,20 to one cell off
        // the Wizard and GhostPC gains a token at a diagonal cell — both are
        // provably INSIDE the 20-ft cube now (Chebyshev-1 at grid 5).
        const FRESH_DOC = {
            type: 'indoor',
            gridSize: 5,
            players: [
                { id: 'w', name: 'Wizard', gridX: 10, gridY: 10 },
                { id: 'n', name: 'NearAlly', gridX: 10, gridY: 11 },
                { id: 'f', name: 'FarFoe', gridX: 10, gridY: 11 },
                { id: 'g', name: 'GhostPC', gridX: 11, gridY: 11 },
            ],
            placedItems: [],
        };
        mockLoadActiveIndoorMap.mockResolvedValueOnce(FRESH_DOC);
        await pickCenter('Wizard');
        await waitFor(() => expect(mockLoadActiveIndoorMap).toHaveBeenCalledTimes(2));
        // Recompute rode the FRESH doc, not the mount-time MAP_DOC: FarFoe is
        // no longer "Outside area"/disabled — it is pre-checked In area.
        const far = rowNamed('FarFoe').querySelector('input');
        expect(far).toBeEnabled();
        expect(far).toBeChecked();
        expect(rowNamed('FarFoe').textContent).toContain('In area');
        expect(rowNamed('FarFoe').textContent).not.toContain('Outside area');
        expect(rowNamed('Wizard').querySelector('input')).toBeChecked();
        expect(rowNamed('NearAlly').querySelector('input')).toBeChecked();
        // GhostPC read a token only on the fresh doc: no longer the stale
        // "No map token" row, it is measured In area and pre-checked too.
        expect(rowNamed('GhostPC').textContent).toContain('In area');
        expect(rowNamed('GhostPC').textContent).not.toContain('No map token');
        expect(rowNamed('GhostPC').querySelector('input')).toBeChecked();
        expect(screen.getByRole('button', { name: /Cast Forcecage \(4\)/ })).not.toBeDisabled();
    });

    it('fresh fetch finding nothing mid-pick (map deactivated/outdoor) degrades clean: badges cleared, rows re-enabled, no crash', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');
        await waitFor(() => expect(rowNamed('FarFoe').querySelector('input')).toBeDisabled());
        // GM deactivates the map (or flips it outdoor) while the picker is open.
        mockLoadActiveIndoorMap.mockResolvedValueOnce(null);
        await pickCenter('NearAlly');
        await waitFor(() => expect(mockLoadActiveIndoorMap).toHaveBeenCalledTimes(3));
        // No spurious re-arm, no badges, every row back to the free pick —
        // and the earlier inside picks stay checked (selection is not lost).
        expect(document.querySelector('.secondary-target-dist-in')).toBeNull();
        expect(document.querySelector('.secondary-target-dist-out')).toBeNull();
        expect(rowNamed('FarFoe').querySelector('input')).toBeEnabled();
        expect(rowNamed('Wizard').querySelector('input')).toBeChecked();
        expect(rowNamed('NearAlly').querySelector('input')).toBeChecked();
        expect(screen.getByTestId('area-center-select')).toBeInTheDocument();
        // Picker still functional: the free pick can confirm.
        expect(screen.getByRole('button', { name: /Cast Forcecage \(2\)/ })).not.toBeDisabled();
    });
});
