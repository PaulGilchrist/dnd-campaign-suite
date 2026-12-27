// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:24:42
//
// ── SecondaryTargetModal — dead rows sort below the living (run BL heal-picker improve) ──
// Candidates arrive in board order, so a dead creature rolled first parked a
// disabled `0 of N HP, Dead` row in the top slots the GM must scan past on
// every heal pick. The shared candidate-list source now applies a STABLE
// partition — all living rows first (board order preserved), all dead rows
// last (board order preserved); no wounded-vs-full tiering, no other
// reordering.
// Division of labor (do NOT re-add duplicates here):
//   • ORDER only lives here: the exact partitioned row list + radio aria
//     order on a fully interleaved roster (the first aria entry also pins the
//     original bug's regression spec — a dead row rolled first never occupies
//     radio index 0), plus the all-dead identity branch of partitionDeadLast
//     (dead.length === targets.length early return — covered nowhere else;
//     the zero-dead branch is covered by the base spec + dead-cue test 2).
//   • FACE ownership is dead-cue.test.jsx: its test-1 roster ([dead Goblin,
//     Wolf]) rides the SAME relocation (Goblin sinks below Wolf), so the
//     relocated dead row keeping its exact shipped gated face (disabled radio,
//     cue/row chrome classes, `Select <Name>, 0 of N HP, Dead` aria) is
//     exercised and locked THERE — this file never re-asserts chrome.
//   • COMMIT ownership is dead-cue test 1's living-commit leg: same roster,
//     position-independent getByRole click, confirm disabled/enabled
//     transitions, and onTargetSelected('Wolf') — selection commits by NAME
//     (handleSelect(targetName)), so relocation adds no distinct commit
//     observable here.
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockGetTargetMapStatuses = vi.fn();

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
    };
});

import SecondaryTargetModal from './SecondaryTargetModal.jsx';

const fetchMock = vi.fn(() => Promise.reject(new Error('no network in test')));

function renderPicker(targets) {
    const onTargetSelected = vi.fn();
    const onSkip = vi.fn();
    render(
        <SecondaryTargetModal
            title="Aura of Vitality"
            targets={targets}
            onTargetSelected={onTargetSelected}
            onSkip={onSkip}
            campaignName="test-campaign"
            liveHp={true}
            fullHpCue={true}
            confirmLabel="Cast Aura of Vitality"
        />
    );
    return { onTargetSelected };
}

// Rendered candidate names, top-to-bottom, straight off the row list.
function rowNames() {
    return [...document.querySelectorAll('.secondary-target-row .secondary-target-name strong')]
        .map(el => el.textContent);
}

// Radio accessible names, top-to-bottom — the AT row-nav order the GM scans.
function ariaOrder() {
    return [...document.querySelectorAll('input[name="secondaryTarget"]')].map(r => r.getAttribute('aria-label'));
}

const DEAD_GOBBLIN = { name: 'Goblin', type: 'creature', currentHp: 0, maxHp: 7, dead: true };
const DEAD_ZOMBIE = { name: 'Zombie', type: 'creature', currentHp: 0, maxHp: 22, dead: true };
const WOUNDED_WOLF = { name: 'Wolf', type: 'creature', currentHp: 3, maxHp: 11 };
const WOUNDED_OGRE = { name: 'Ogre', type: 'creature', currentHp: 47, maxHp: 68 };
const FULL_CLERIC = { name: 'Cleric', type: 'creature', currentHp: 30, maxHp: 30 };

describe('SecondaryTargetModal - dead rows sort below the living', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockClear();
        mockGetTargetMapStatuses.mockReset().mockResolvedValue(null);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('renders living rows before dead rows regardless of board order, stable within each group', () => {
        // Board order leads with BOTH dead rows interleaved with the living.
        renderPicker([DEAD_GOBBLIN, WOUNDED_WOLF, DEAD_ZOMBIE, WOUNDED_OGRE, FULL_CLERIC]);

        // Living first in board order (Wolf, Ogre, Cleric — no wounded-vs-full
        // tiering), then dead in board order (Goblin, Zombie). The exact
        // ariaOrder array also pins the original bug's spec: the dead row
        // rolled FIRST never occupies radio index 0 (index 0 is Wolf's aria).
        expect(rowNames()).toEqual(['Wolf', 'Ogre', 'Cleric', 'Goblin', 'Zombie']);
        expect(ariaOrder()).toEqual([
            'Select Wolf, 3 of 11 HP',
            'Select Ogre, 47 of 68 HP',
            'Select Cleric, 30 of 30 HP, At full HP',
            'Select Goblin, 0 of 7 HP, Dead',
            'Select Zombie, 0 of 22 HP, Dead',
        ]);
    });

    it('an all-dead roster renders unchanged (identity partition — no living row to hoist)', () => {
        renderPicker([DEAD_ZOMBIE, DEAD_GOBBLIN]);
        expect(rowNames()).toEqual(['Zombie', 'Goblin']);
    });
});
