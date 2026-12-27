// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:36:31
// Magic Missile distribute picker — Current-target ward warning face.
// When the pre-assigned (Current) armed target sits inside an active
// Globe/AMF/Forcecage, the picker must surface the gate's reason BEFORE the
// cast commits — the pre-assignment was otherwise a silent guaranteed-block
// slot spend. The leaf itself (blockChecks.getCastBlockReason: gate mirror,
// level rungs, branch order) is owned by blockChecks.protection-cues.test.js;
// this lane pins the RENDER + dispatch face only. The caster-less "never
// reads the ward store" leg is pinned by the slot-echo-adoption sibling file
// (its caster-less mount test is the stronger of the two).
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetCastBlockReason = vi.fn();

vi.mock('../../../services/rules/spells/spellCastService/execution/blockChecks.js', () => ({
    getCastBlockReason: (...args) => mockGetCastBlockReason(...args),
}));

import MagicMissileTargetPopup from './MagicMissileTargetPopup.jsx';

const targets = ['Goblin', 'Orc'];
const playerStats = { name: 'DivinationWizard', rules: '2024' };

const GLOBE_REASON = {
    effect: 'globe_barrier',
    name: 'Globe of Invulnerability',
    description: 'Magic Missile (level 1) is blocked by Globe of Invulnerability protecting Orc.',
};

function popup(props = {}) {
    return (
        <MagicMissileTargetPopup
            spell={{ name: 'Magic Missile', level: 1 }}
            playerStats={playerStats}
            campaignName="test-campaign"
            totalMissiles={3}
            missileDamage="1d4 + 1"
            creatureTargets={targets}
            currentTargetName="Orc"
            onConfirm={vi.fn()}
            onSkip={vi.fn()}
            {...props}
        />
    );
}

beforeEach(() => {
    mockGetCastBlockReason.mockReset().mockResolvedValue(null);
});

describe('MagicMissileTargetPopup — Current-target blocked warning', () => {
    it('surfaces the gate reason on the pre-assigned Current target before any commit', async () => {
        mockGetCastBlockReason.mockResolvedValue(GLOBE_REASON);
        render(popup());

        const warning = await screen.findByTestId('mm-current-target-blocked');
        expect(warning).toHaveAttribute('role', 'alert');
        expect(warning.textContent).toContain(
            'Current target Orc: Magic Missile (level 1) is blocked by Globe of Invulnerability protecting Orc.');
        expect(warning.textContent).toContain('re-distribute them or Cancel before casting');
        // The pre-assignment itself stays intact (the player re-distributes) —
        // the warning makes the block visible, it never silently moves darts.
        expect(screen.getByRole('spinbutton', { name: 'Orc (Current)' })).toHaveValue(3);
    });

    it('dispatches the gate mirror with the cast bytes: spell (incl. upcast rung), caster, armed target, ruleset', async () => {
        render(popup({ spell: { name: 'Magic Missile', level: 1, upcastLevel: 6 } }));
        await waitFor(() => expect(mockGetCastBlockReason).toHaveBeenCalled());
        // Discriminating: a wrong-args mirror (e.g. bare spell.level, wrong
        // caster) would still render the mocked reason — only the bytes here
        // prove the leaf is asked the right question.
        expect(mockGetCastBlockReason).toHaveBeenCalledWith(
            { name: 'Magic Missile', level: 1, upcastLevel: 6 },
            'DivinationWizard',
            'Orc',
            '2024',
        );
    });

    it('ungated faces render nothing: null reason, and no armed target (leaf never read)', async () => {
        const { unmount } = render(popup());
        await waitFor(() => expect(mockGetCastBlockReason).toHaveBeenCalled());
        expect(screen.queryByTestId('mm-current-target-blocked')).not.toBeInTheDocument();
        unmount();
        mockGetCastBlockReason.mockClear();

        // No (Current) armed target — nothing to warn about, leaf never read.
        render(popup({ currentTargetName: undefined }));
        await waitFor(() => expect(screen.getByRole('spinbutton', { name: 'Goblin' })).toBeInTheDocument());
        expect(mockGetCastBlockReason).not.toHaveBeenCalled();
        expect(screen.queryByTestId('mm-current-target-blocked')).not.toBeInTheDocument();
    });
});