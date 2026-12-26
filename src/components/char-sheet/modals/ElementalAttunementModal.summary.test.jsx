// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
/**
 * ElementalAttunementModal — EXPIRATION LOG ROW lane (fixpass#1058 flip).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): this lane used to pin the
 * fabricated RESULTS face (per-element summary variant lines, multi-target aggregate
 * rows, the "— Results" header) plus the Close-seam log copy. The book-true Elemental
 * Attunement (PHB 2024 pp. 106-107) resolves NO targets, so there is NO results face —
 * the commit's durable record is the single ability_use expiration row.
 *
 * This lane owns the row's bytes:
 *   1. the exact full-payload toEqual for the disk-true row (the retired face's
 *      "Elemental Attunement (Fire)" element suffix is GONE — the book commits to no
 *      element at activation);
 *   2. custom-action-name fidelity — abilityName AND the description's <strong> both
 *      follow action.name (the retired lane hardcoded "Elemental Attunement" in the
 *      description while abilityName interpolated action.name — the silent-drift pair
 *      flagged in future-tidyup :531 is closed);
 *   3. exactly ONE ability_use row per commit — the dead save lane's 'roll'/'ability_use'
 *      rows never appear.
 *
 * Ownership map (siblings, do not duplicate):
 * - .test.jsx / .phase-flow.test.jsx — mount + commit writes.
 * - .deactivation.test.jsx — the exact CLA-113 arm payload + write ORDER.
 * - .duration-clock.test.jsx — duration DERIVATION (a re-authored row re-shapes the
 *   clock AND the row's duration words).
 */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ElementalAttunementModal from './ElementalAttunementModal.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import * as expirations from '../../../services/rules/effects/expirations.js';

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

const BOOK_DESCRIPTION = 'At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated condition. You gain the following benefits while this feature is active. <ul><li><b>Reach.</b> When you make an Unarmed Strike, your reach is 10 feet greater than normal, as elemental energy extends from you.</li><li><b>Elemental Strikes.</b> Whenever you hit with your Unarmed Strike, you can cause it to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its normal damage type. When you deal one of these types with it, you can also force the target to make a Strength saving throw. On a failed save, you can move the target up to 10 feet toward or away from you, as elemental energy swirls around it.</li></ul>';

const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    description: BOOK_DESCRIPTION,
    automation: Object.freeze({ type: 'elemental_attunement', duration: '10_minutes', saveDc: 'ability', saveAbility: 'WIS' }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

function seedFocusPoints(amount) {
    runtime.getRuntimeValue.mockImplementation((_name, key) => (key === 'focusPoints' ? amount : null));
}

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

function activate(props) {
    render(<ElementalAttunementModal {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    runtime.getRuntimeValue.mockReset().mockReturnValue(null);
    runtime.setRuntimeValue.mockReset().mockResolvedValue(undefined);
    logService.addEntry.mockReset().mockResolvedValue(undefined);
    expirations.addExpiration.mockReset();
});

describe('ElementalAttunementModal — expiration log row', () => {

    it('the commit rides EXACTLY ONE ability_use row with the exact full payload — no element suffix (the retired face printed "Elemental Attunement (Fire)")', () => {
        seedFocusPoints(5);
        activate(makeProps());

        const abilityUseRows = logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use');
        expect(abilityUseRows).toEqual([[CAMPAIGN, {
            type: 'ability_use',
            characterName: PLAYER,
            abilityName: 'Elemental Attunement',
            description: 'Monk1\'s <strong>Elemental Attunement</strong> lasts 10 minutes.',
        }]]);
        // The fabricated element suffix is dead in the copy.
        expect(abilityUseRows[0][1].description).not.toContain('Elemental Attunement (');
    });

    it('a custom action name flows through BOTH the abilityName and the description <strong> — the pair cannot drift (fixpass#1058 closes the future-tidyup :531 flag)', () => {
        seedFocusPoints(5);
        const customAction = Object.freeze({ ...baseAction, name: 'Custom Surge' });
        activate(makeProps({ action: customAction }));

        const abilityUseRows = logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use');
        expect(abilityUseRows).toHaveLength(1);
        expect(abilityUseRows[0][1].abilityName).toBe('Custom Surge');
        expect(abilityUseRows[0][1].description).toBe('Monk1\'s <strong>Custom Surge</strong> lasts 10 minutes.');
    });

    it('the dead save lane leaves NO log residue — no \'roll\' rows, no per-target rows, one row total', () => {
        seedFocusPoints(5);
        activate(makeProps());

        // The fabricated manifestation logged a 'roll' (save-damage) row per NPC target
        // and 'ability_use' rows per player target. The book-true commit resolves nothing:
        // exactly ONE log call total (the ability_use row), zero 'roll' rows.
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.rollType === 'save-damage')).toHaveLength(0);
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'roll')).toHaveLength(0);
    });
});
