// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:49:47
// Accessible-name composition of the picker rows (backlog 2026-12-01 run E):
// before the fix the label textContent concatenated name/HP/distance/area chips
// into glued word salad ("ElderPaladinIn range · 10 ftOutside area"). The
// checkbox now carries an explicit comma-separated aria-label (SecondaryTargetModal
// rowAriaLabel idiom) and the AreaStatusBadge keeps its honest title tooltip
// WITHOUT gluing it into visible content. Pinned here: the full four-face
// composition (area armed), the helper-less plain faces + Careful Spell segment,
// badge-tooltip honesty, and the Heighten radio's own accessible name. Lane
// boundaries: the main CreatureSelectionModal.test.jsx delegates row aria-labels
// here; ward-cue aria segments live in CreatureSelectionModal.ward-cue.test.jsx;
// heal-lane (fullHpCue/dead) segments live in MassCureWoundsModal.live-hp-vacancy-cue.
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

// Resolve a row exactly as an assistive technology would: the accessible name
// must BE the composed string. Without the explicit aria-label the name falls
// back to the label's glued textContent, so every lookup below fails on the
// pre-fix face — no separate "not glued" negatives needed.
function checkboxNamed(name) {
    return screen.getByRole('checkbox', { name });
}

beforeEach(() => {
    vi.clearAllMocks();
    mockGetCurrentOverlayTarget.mockResolvedValue(null);
    mockGetCreaturesInsideOverlay.mockResolvedValue([]);
    mockGetTargetMapStatuses.mockResolvedValue(STATUSES);
    mockLoadActiveIndoorMap.mockResolvedValue(MAP_DOC);
});

describe('CreatureSelectionModal row accessible names (separating aria-label)', () => {
    it('every row face composes one comma-separated accessible name (area armed)', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');

        // All four faces in one composition: bare in-range row, bucket-HP row
        // (20/40 → "50% HP" segment between name and distance), out-of-range +
        // outside-area row, and off-map + no-token row.
        expect(checkboxNamed('Wizard, In range · 0 ft, In area')).toBeInTheDocument();
        expect(checkboxNamed('NearAlly, 50% HP, In range · 5 ft, In area')).toBeInTheDocument();
        expect(checkboxNamed('FarFoe, Out of range · 30 ft, Outside area')).toBeInTheDocument();
        expect(checkboxNamed('GhostPC, Off map, No map token')).toBeInTheDocument();
    });

    it('helper-less rows keep the plain distance/off-map faces and give Careful Spell its own segment', async () => {
        render(<CreatureSelectionModal {...makeProps({
            areaCubeFt: undefined,
            targets: [...TARGETS, { name: 'Goblin', type: 'enemy', carefulSpellProtected: true }],
        })} />);
        // No areaCubeFt → helper never arms → no area segment on any row; the
        // distance face still separates cleanly. waitFor rides the async
        // map-status resolution (pre-resolution rows carry the bare name).
        await waitFor(() => expect(checkboxNamed('FarFoe, Out of range · 30 ft')).toBeInTheDocument());
        expect(checkboxNamed('GhostPC, Off map')).toBeInTheDocument();
        expect(checkboxNamed('Goblin, Careful Spell protected')).toBeInTheDocument();
    });

    it('area badge tooltips ride title attributes and never glue into visible text', async () => {
        render(<CreatureSelectionModal {...makeProps()} />);
        await waitFor(() => expect(screen.getByTestId('area-center-select')).toBeInTheDocument());
        await pickCenter('Wizard');

        const list = document.querySelector('.secondary-target-list');
        // Playbook law: key badges on TEXT, never on .secondary-target-dist-*
        // classes — the plain range-distance chips share those class names.
        for (const text of ['In area', 'Outside area', 'No map token']) {
            const badge = [...list.querySelectorAll('.secondary-target-dist')]
                .find(span => span.textContent === text);
            expect(badge, `area badge "${text}" renders`).toBeTruthy();
            const title = badge.getAttribute('title');
            expect(title, `badge "${text}" carries a tooltip`).toBeTruthy();
            // Tooltip copy is hover/AT-only: the badge's own title must never
            // appear in the list's visible text (self-referential, so the law
            // survives tooltip copy edits).
            expect(list.textContent).not.toContain(title);
        }
    });

    it('Heighten radio resolves to its own accessible name, not the row label', async () => {
        render(<CreatureSelectionModal {...makeProps({
            areaCubeFt: undefined,
            targets: [{ name: 'Goblin', type: 'enemy' }],
            metamagicHeighten: true,
            heightenTarget: null,
            setHeightenTarget: vi.fn(),
        })} />);
        // The radio sits inside the row's <label>, but that label's control is
        // the checkbox — so the radio's accessible name comes from its own
        // title. Resolving BY NAME proves AT users get one (an attribute-only
        // pin would pass even if the name never resolved).
        expect(screen.getByRole('radio', {
            name: 'Select this target for Heightened Spell disadvantage',
        })).toBeInTheDocument();
    });
});
