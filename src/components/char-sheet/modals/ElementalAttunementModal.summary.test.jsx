// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:56:02
/**
 * ElementalAttunementModal — EXPIRATION LOG ROW lane (fixpass#1058 flip).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): this lane used to pin the
 * fabricated RESULTS face (per-element summary variant lines, multi-target aggregate
 * rows, the "— Results" header) plus the Close-seam log copy. The book-true Elemental
 * Attunement (PHB 2024 pp. 106-107) resolves NO targets, so there is NO results face —
 * the commit's durable record is the single ability_use expiration row.
 *
 * This lane owns the row's bytes (ONE parameterized pin, two cases):
 *   1. the exact full-payload toEqual for the disk-true row — the retired face's
 *      "Elemental Attunement (Fire)" element suffix is GONE (the book commits to no
 *      element at activation), so the exact description byte leaves no room for it;
 *   2. custom-action-name fidelity — abilityName AND the description's <strong> both
 *      follow action.name (the retired lane hardcoded "Elemental Attunement" in the
 *      description while abilityName interpolated action.name — the silent-drift pair
 *      flagged in future-tidyup :531 is closed);
 *   3. EXACTLY ONE addEntry call total — the dead save lane's 'roll'/'save-damage'
 *      residue can never appear: a second call of ANY type trips the count, and the
 *      one call IS the ability_use row pinned above (a filter miss empties the array
 *      and fails the toEqual).
 *
 * Ownership map (siblings, do not duplicate):
 * - .test.jsx / .phase-flow.test.jsx — mount + commit writes; the double-tap
 *   exactly-once contract.
 * - .deactivation.test.jsx — the exact CLA-113 arm payload + write ORDER.
 * - .duration-clock.test.jsx — duration DERIVATION (a re-authored row re-shapes the
 *   clock AND the row's duration words).
 * - .npc-save.test.jsx — the fabricated manifestation's dependency census (no combat
 *   reads, no dice, no damage, no prompts).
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

    it.each([
        ['the disk-true name', 'Elemental Attunement'],
        ['a custom action name', 'Custom Surge'],
    ])('the commit rides EXACTLY ONE addEntry — the ability_use row\'s exact full payload, with %s flowing through BOTH abilityName and the description <strong> and no element suffix', (_label, actionName) => {
        seedFocusPoints(5);
        const action = Object.freeze({ ...baseAction, name: actionName });
        activate(makeProps({ action }));

        // Exactly ONE log call total, and the one call IS the ability_use row pinned
        // below (a filter miss empties the array and fails the toEqual). The dead
        // save lane's 'roll'/'save-damage' residue can never appear — a second call
        // of any type trips the count. (The fabricated manifestation's dependency
        // census is .npc-save's — not re-walked here.)
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry.mock.calls.filter(([, e]) => e.type === 'ability_use')).toEqual([[CAMPAIGN, {
            type: 'ability_use',
            characterName: PLAYER,
            abilityName: actionName,
            // The element suffix the retired face printed ("Elemental Attunement (Fire)")
            // is dead — the book commits to no element at activation, and the exact
            // description byte leaves no room for it.
            description: `Monk1's <strong>${actionName}</strong> lasts 10 minutes.`,
        }]]);
    });
});
