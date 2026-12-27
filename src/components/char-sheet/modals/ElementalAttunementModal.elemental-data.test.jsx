// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 07:27:20
/**
 * ElementalAttunementModal — FEATURE-FACE CONTENT lane (fixpass#1058 flip).
 *
 * fixpass#1058 (ledger #26 — BOOK-TRUE completion, wave C): this lane used to pin the
 * FABRICATED ELEMENT_DATA picker — four element buttons (Cold/Fire/Lightning/Thunder)
 * with fabricated area effects (speed-reduction / 1d10 / line 1d8 / push), rendered in
 * fixed order with exact icons. None of that exists in the book (PHB 2024, Warrior of
 * the Elements, pp. 106-107): Elemental Attunement commits to NO element at activation —
 * Elemental Strikes let the monk choose the damage type per Unarmed Strike hit.
 *
 * The book-true face presents the ROW'S OWN DESCRIPTION single-source (sanitized): the
 * pins below hold (1) the book-true feature text renders as authored, (2) the fabricated
 * picker/manifestation surface is dead, and (3) the description sink is sanitized (XSS
 * — the row data is trusted content, but the render path stays the fleet's sanitizeHtml).
 *
 * Ownership map (siblings, do not duplicate):
 * - .test.jsx                — mount contract/purity, Cancel.
 * - .phase-flow.test.jsx     — the Activate commit lane + double-tap exactly-once.
 * - .deactivation.test.jsx   — the exact CLA-113 arm payload + write ORDER + backdrop inertness.
 * - .summary.test.jsx        — expiration log row bytes.
 * - .error-handling.test.jsx — the refusal family.
 * - .npc-save.test.jsx / .player-save.test.jsx / .save-dismissed.test.jsx — the dead
 *   save/damage lanes (no NPC writes, no prompts, no listeners).
 * - .duration-clock.test.jsx — disk-anchored duration parsing + release-clock drain matrix.
 */
import { render, screen, cleanup } from '@testing-library/react';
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

const PLAYER = 'Monk1';
const CAMPAIGN = 'test-campaign';

// Disk-true action row (public/data/2024/classes.json Elemental Attunement): the
// description is the book-true feature text (PHB 2024 pp. 106-107). B2
// (fixpass#1133) re-routed the row's hosting — the bonus-action economy fields
// (action/casting_time) are GONE from the disk row (a start-of-turn activation,
// the Superior Defense precedent); this fixture mirrors the current disk shape.
const BOOK_DESCRIPTION = 'At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated condition. You gain the following benefits while this feature is active. <ul><li><b>Reach.</b> When you make an Unarmed Strike, your reach is 10 feet greater than normal, as elemental energy extends from you.</li><li><b>Elemental Strikes.</b> Whenever you hit with your Unarmed Strike, you can cause it to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its normal damage type. When you deal one of these types with it, you can also force the target to make a Strength saving throw. On a failed save, you can move the target up to 10 feet toward or away from you, as elemental energy swirls around it.</li></ul>';

const baseAction = Object.freeze({
    name: 'Elemental Attunement',
    description: BOOK_DESCRIPTION,
    // Disk-true automation (public/data/2024/classes.json, Warrior of the Elements
    // features) — INERT on this content lane (the component reads only name/
    // description while rendering; the commit payload is sibling-owned), kept
    // row-shaped so the fixture can never drift from the disk row.
    automation: Object.freeze({
        type: 'elemental_attunement',
        cost: Object.freeze({ resource: 'focus_points', amount: 1 }),
        saveType: 'STR',
        saveDc: 'ability',
        saveAbility: 'WIS',
        duration: '10_minutes',
    }),
});
const basePlayerStats = Object.freeze({
    name: PLAYER,
    level: 5,
    class: Object.freeze({ class_levels: Object.freeze([{ level: 5, focus_points: 5 }]) }),
});

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        ...overrides,
    };
}

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('ElementalAttunementModal — book-true feature-face content', () => {

    it('renders the row description single-source with its list structure intact (Reach + Elemental Strikes + the Strength save)', () => {
        const { container } = render(<ElementalAttunementModal {...makeProps()} />);
        // The full book-true prose renders verbatim as text...
        expect(container.textContent).toContain('At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy.');
        expect(container.textContent).toContain('The energy lasts for 10 minutes or until you have the Incapacitated condition.');
        expect(container.textContent).toContain('your reach is 10 feet greater than normal');
        expect(container.textContent).toContain('force the target to make a Strength saving throw');
        expect(container.textContent).toContain('move the target up to 10 feet toward or away from you');
        // ...and the authored HTML structure survives sanitization (ul/li/b are allowed).
        expect(container.querySelector('ul')).not.toBeNull();
        expect(container.querySelectorAll('li')).toHaveLength(2);
        const bolds = Array.from(container.querySelectorAll('b')).map(el => el.textContent);
        expect(bolds).toEqual(['Reach.', 'Elemental Strikes.']);
    });

    it('carries NO element picker and NO manifestation copy — the fabricated surface is dead', () => {
        const { container } = render(<ElementalAttunementModal {...makeProps()} />);
        // The fabricated picker offered Cold/Fire/Lightning/Thunder buttons with
        // area-effect copy. The book-true face offers NONE of it: activation commits
        // to no element (the damage type is chosen per Unarmed Strike hit).
        expect(screen.queryByText(/Choose the element/)).not.toBeInTheDocument();
        for (const element of ['Cold', 'Fire', 'Lightning', 'Thunder']) {
            expect(screen.queryByRole('button', { name: new RegExp(`^${element}`) })).not.toBeInTheDocument();
        }
        expect(container.textContent).not.toMatch(/speed reduced by 15 ft/i);
        expect(container.textContent).not.toMatch(/1d10/i);
        expect(container.textContent).not.toMatch(/60-ft line/i);
        expect(container.textContent).not.toMatch(/pushed 10 ft/i);
        // Exactly two buttons on the face: Activate (commit) and Cancel (no-commit).
        expect(container.querySelectorAll('button')).toHaveLength(2);
        expect(screen.getByRole('button', { name: 'Activate' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('sanitizes the description sink — script/img nodes and event-handler attributes never render (XSS)', () => {
        const maliciousAction = Object.freeze({
            ...baseAction,
            description: '<b onmouseover="window.__pwned = true;">Safe.</b><script>window.__pwned = true;</script><img src=x onerror="window.__pwned = true;">',
        });
        const { container } = render(<ElementalAttunementModal {...makeProps({ action: maliciousAction })} />);
        // The allowed formatting survives...
        expect(container.textContent).toContain('Safe.');
        const bold = container.querySelector('b');
        expect(bold).not.toBeNull();
        // ...while the fleet sanitizeHtml sink strips BOTH the disallowed NODES
        // (script, img — with the script's payload text, which must not leak as
        // visible text) AND event-handler attributes on ALLOWED tags (onmouseover
        // is not in the sink's ALLOWED_ATTR list). Node/attribute probes are the
        // honest checks here: jsdom never executes innerHTML-inserted scripts, so
        // a window-flag probe could never fail in this environment.
        expect(container.querySelector('script')).toBeNull();
        expect(container.querySelector('img')).toBeNull();
        expect(container.textContent).not.toContain('__pwned');
        expect(bold.hasAttribute('onmouseover')).toBe(false);
    });
});
