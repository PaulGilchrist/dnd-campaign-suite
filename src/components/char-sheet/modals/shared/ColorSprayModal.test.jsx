// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 20:25:17
// S291 (owner ruling 2026-12-23) — the ColorSprayModal wiring (the Class C
// family-extension of S247's SleepModal hpPool face). The modal is SINGLE-FACE
// (the 2024 Color Spray save face declines handleColorSpray and keeps its
// landed save-path lane — it never mounts here), so this lane pins the MOUNT/
// WIRING contract ONLY: the 5e face renders the pool copy (no save, 6d10,
// 15-foot cone, ascending HP, BOTH ignore gates, the Blinded duration) +
// OMITS the Heightened picker (5e Color Spray has no save — Heightened affects
// saves only) + its confirm routes to resolveColorSprayHpPoolSpell. The pool
// RESOLUTION + staging are owned by colorSprayService.hpPool.test.js +
// hpPoolResolution.test.js; the producer gate (handleColorSpray's no-dc face)
// by modalSpells.colorSpray.test.js. The picker is mocked (the established
// SleepModal/BlindnessDeafnessModal pattern) so this lane never loads the
// map/overlay deps.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ColorSprayModal from './ColorSprayModal.jsx';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import { resolveColorSprayHpPoolSpell } from '../../../../services/rules/features/colorSprayService.js';

vi.mock('./CreatureSelectionModal.jsx', () => ({
    default: vi.fn(() => <div data-testid="creature-picker" />),
}));

vi.mock('../../../../services/rules/features/colorSprayService.js', () => ({
    resolveColorSprayHpPoolSpell: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    // Include the caster so the exclusion filter is actually exercised.
    getCombatSummary: vi.fn(() => ({
        creatures: [
            { name: 'Wizard', type: 'pc', currentHp: 9, maxHp: 9 },
            { name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 },
        ],
    })),
}));

const playerStats = { name: 'Wizard' };
const action = { name: 'Color Spray' };

function lastPickerProps() {
    return CreatureSelectionModal.mock.calls.at(-1)[0];
}

describe('ColorSprayModal — 5e HP-pool face wiring (S291)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders the 5e HP-pool copy (no save, 6d10, 15-foot cone, ascending HP, both ignore gates, the Blinded duration) + OMITS the Heightened picker + confirm routes to resolveColorSprayHpPoolSpell', async () => {
        const onClose = vi.fn();
        const spell = { name: 'Color Spray', level: 1 };
        render(
            <ColorSprayModal
                action={action}
                spell={spell}
                playerStats={playerStats}
                campaignName="test-campaign"
                onClose={onClose}
            />,
        );

        expect(screen.getByTestId('creature-picker')).toBeInTheDocument();
        const props = lastPickerProps();
        // The picker offers every creature EXCEPT the caster (the name filter
        // drops the Wizard entry from the mocked combat summary).
        expect(props.targets).toEqual([{ name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 }]);
        // The 5e pool copy — NO save language; the 6d10 pool + the cone + the
        // ascending-HP order + BOTH the book's ignore gates.
        expect(props.description).toContain('6d10');
        expect(props.description).toContain('no save');
        expect(props.description).toContain('15-foot cone');
        expect(props.description).toContain('ascending order');
        expect(props.description).toContain('unconscious');
        expect(props.description).toContain("can't see");
        expect(props.note).toContain('Blinded');
        expect(props.note).toContain('Subtract');
        expect(props.note).toContain('equal to or less than the remaining total');
        // NO Heightened picker (5e Color Spray has no save — Heightened affects saves only).
        expect(props.heightenTarget).toBeUndefined();
        expect(props.setHeightenTarget).toBeUndefined();
        expect(props.metamagicHeighten).toBeUndefined();
        // NO save fields ride the face (the producer payload carries none either).
        expect(props.saveType).toBeUndefined();
        expect(props.saveDc).toBeUndefined();

        // Confirm routes to resolveColorSprayHpPoolSpell with the selected targets.
        await props.onConfirm(['Goblin']);
        expect(resolveColorSprayHpPoolSpell).toHaveBeenCalledWith({
            spell,
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats,
            campaignName: 'test-campaign',
        });
        expect(onClose).toHaveBeenCalled();
    });

    it('skip closes the modal without resolving (the pool is never rolled)', () => {
        const onClose = vi.fn();
        render(
            <ColorSprayModal
                action={action}
                spell={{ name: 'Color Spray', level: 1 }}
                playerStats={playerStats}
                campaignName="test-campaign"
                onClose={onClose}
            />,
        );

        lastPickerProps().onSkip();
        expect(resolveColorSprayHpPoolSpell).not.toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
    });
});
