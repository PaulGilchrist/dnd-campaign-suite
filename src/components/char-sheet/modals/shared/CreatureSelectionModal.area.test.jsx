// @maintained-by-ai 2026-12-01
// Area-helper lane of the generic picker (Forcecage, owner shape "A: in-modal
// area helper"): with an active indoor map + token-holding candidates the
// .sp-overlay modal gains a center-cube control; choosing a center pre-checks
// the inside set, disables + marks the provably-outside rows, keeps the
// tokenless rows manually selectable, and the confirm count stays honest.
// Without a map or without any candidate token the modal must render the
// byte-identical free roster pick (zero helper UI). The pure math is pinned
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

    it('fallback: no active map renders the free roster pick with zero helper UI', async () => {
        mockLoadActiveIndoorMap.mockResolvedValue(null);
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByText('Wizard')).toBeInTheDocument());
        expect(screen.queryByTestId('area-center-select')).toBeNull();
        expect(document.querySelector('.secondary-target-note')).toBeNull();
        expect(document.querySelector('.secondary-target-dist')).toBeNull();
        // Free multi-select untouched: FarFoe is checkable.
        await act(async () => { fireEvent.click(rowNamed('FarFoe')); });
        await act(async () => { fireEvent.click(rowNamed('Wizard')); });
        expect(screen.getByRole('button', { name: /Cast Forcecage \(2\)/ })).not.toBeDisabled();
    });

    it('fallback: active map with no token-holding candidate keeps the free pick', async () => {
        mockLoadActiveIndoorMap.mockResolvedValue({ type: 'indoor', gridSize: 5, players: [], placedItems: [] });
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(mockLoadActiveIndoorMap).toHaveBeenCalledWith('test-campaign'));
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
    });
});
