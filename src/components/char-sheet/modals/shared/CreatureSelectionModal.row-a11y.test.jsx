// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-01
// Accessible-name composition of the picker rows (backlog 2026-12-01 run E):
// before the fix the label textContent concatenated name/HP/distance/area
// chips into glued word salad ("ElderPaladinIn range · 10 ftOutside area",
// "AasimarTestOff mapNo map token"). The checkbox now carries an explicit
// comma-separated aria-label (SecondaryTargetModal rowAriaLabel idiom) and
// the AreaStatusBadge keeps its honest title tooltip WITHOUT gluing it into
// visible content. Faces pinned here: in-range+outside, off-map+no-token,
// in-area, plus the helper-less plain-distance face.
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

// NearAlly is the HP-bearing player row (bucket pair 20/40 → 50% HP chip);
// every other row degrades to no HP chip (bucket absent).
const HP_BUCKETS = {
    'NearAlly:currentHitPoints': '20',
    'NearAlly:hitPoints': '40',
};
vi.mock('../../../../hooks/runtime/useRuntimeState.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, getRuntimeValue: (name, key) => HP_BUCKETS[`${name}:${key}`] ?? null };
});

import CreatureSelectionModal from './CreatureSelectionModal.jsx';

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

const STATUSES = {
    Wizard: { status: 'in', distFt: 0 },
    NearAlly: { status: 'in', distFt: 5 },
    FarFoe: { status: 'out', distFt: 30 },
    GhostPC: { status: 'off-map', distFt: null },
};

function makeProps(overrides) {
    return {
        title: 'Forcecage',
        icon: 'fa-dungeon',
        targets: TARGETS,
        confirmLabel: 'Cast Forcecage',
        onConfirm: vi.fn(),
        onSkip: vi.fn(),
        campaignName: 'test-campaign',
        attackerName: 'Wizard',
        areaCubeFt: 20,
        ...overrides,
    };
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
    mockGetTargetMapStatuses.mockResolvedValue(STATUSES);
    mockLoadActiveIndoorMap.mockResolvedValue(MAP_DOC);
});

describe('CreatureSelectionModal row accessible names (separating aria-label)', () => {
    it('outside-area + distance chip row reads comma-separated, no glued words', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');

        // Playwright-style regex resolution (criterion: getByRole('checkbox',
        // { name: /FarFoe.*Outside area/ })) now lands with separators present.
        const far = screen.getByRole('checkbox', { name: /FarFoe.*Outside area/ });
        expect(far).toHaveAttribute('aria-label', 'FarFoe, Out of range · 30 ft, Outside area');
        expect(far.getAttribute('aria-label')).not.toContain('FarFoeOut');
        expect(far.getAttribute('aria-label')).not.toContain('ftOutside');
    });

    it('off-map + no-token row reads comma-separated (was "AasimarTestOff mapNo map token")', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');

        const ghost = screen.getByRole('checkbox', { name: 'GhostPC, Off map, No map token' });
        expect(ghost.getAttribute('aria-label')).not.toContain('GhostPCOff');
        expect(ghost.getAttribute('aria-label')).not.toContain('Off mapNo map token');
    });

    it('in-area face participates in the same composition, HP segment included', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');

        // NearAlly carries the bucket HP pair 20/40 → "50% HP" segment rides
        // the label between name and distance; Wizard (no bucket) stays bare.
        expect(screen.getByRole('checkbox', { name: 'NearAlly, 50% HP, In range · 5 ft, In area' }))
            .toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: 'Wizard, In range · 0 ft, In area' }))
            .toBeInTheDocument();
    });

    it('helper-less rows still separate the plain distance face', async () => {
        render(<CreatureSelectionModal {...makeProps({ areaCubeFt: undefined })} />);
        await waitFor(() =>
            expect(screen.getByRole('checkbox', { name: 'FarFoe, Out of range · 30 ft' }))
                .toBeInTheDocument());
        expect(screen.getByRole('checkbox', { name: 'GhostPC, Off map' })).toBeInTheDocument();
    });

    it('Careful Spell mark rides a distinct segment instead of gluing', async () => {
        render(<CreatureSelectionModal {...makeProps({
            areaCubeFt: undefined,
            targets: [{ name: 'Goblin', type: 'enemy', carefulSpellProtected: true }],
        })} />);
        await waitFor(() => expect(screen.getByText('Goblin')).toBeInTheDocument());
        expect(screen.getByRole('checkbox', { name: 'Goblin, Careful Spell protected' }))
            .toBeInTheDocument();
    });

    it('badge tooltips stay honest title attributes and never glue into visible text', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');

        const list = document.querySelector('.secondary-target-list');
        // Playbook law: key badges on TEXT, never on .secondary-target-dist-*
        // classes — the plain range-distance chips share those class names.
        const badgeByText = (text) =>
            [...list.querySelectorAll('.secondary-target-dist')]
                .find(span => span.textContent === text);
        for (const text of ['In area', 'Outside area', 'No map token']) {
            const badge = badgeByText(text);
            expect(badge).toBeTruthy();
            expect(badge.getAttribute('title')).toContain('cube');
        }
        // Tooltip copy is hover/AT-only: no row's visible text carries it.
        expect(list.textContent).not.toContain('provably outside the centered cube');
    });

    it('Heighten radio keeps its own tooltip after the row aria-label landed', async () => {
        render(<CreatureSelectionModal {...makeProps({
            areaCubeFt: undefined,
            metamagicHeighten: true,
            heightenTarget: null,
            setHeightenTarget: vi.fn(),
        })} />);
        await waitFor(() => expect(screen.getAllByText('Heighten').length).toBeGreaterThan(0));
        const radio = screen.getAllByRole('radio')[0];
        expect(radio).toHaveAttribute('title', 'Select this target for Heightened Spell disadvantage');
    });
});
