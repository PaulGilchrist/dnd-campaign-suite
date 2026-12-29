// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:11:57
// S247 FACE 2 (owner ruling 2026-12-23) — the SleepModal TWO-FACE wiring. The
// hpPool payload flag (set by handleSleep's 5e no-dc branch) discriminates the
// 5e HP-pool face from the 2024 save face. This lane owns the MOUNT/WIRING
// contract ONLY: the 5e face renders the pool copy (no save, 5d8, 20-foot
// sphere, ascending HP, the book's wake enders) + OMITS the Heightened picker
// (5e Sleep has no save — Heightened affects saves only) + its confirm routes
// to resolveSleepHpPoolSpell with NO modal-level log row (the service's cast
// row IS the confirm record); the 2024 save face is UNCHANGED (save copy +
// Heightened picker + the 'Selecting' log row + triggerSleep) — pinned here as
// regression protection for the branch addition. Both faces exclude the caster
// from the picker targets, and skip closes without casting. The pool
// RESOLUTION + staging are owned by sleepService.hpPool.test.js +
// hpPoolResolution.test.js; the cast-lane reachability (handleSleep's 5e branch)
// by earlyReturns-modal.test.js. The picker is mocked (the established
// BlindnessDeafnessModal pattern) so this lane never loads the map/overlay deps.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SleepModal from './SleepModal.jsx';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import { triggerSleep, resolveSleepHpPoolSpell } from '../../../../services/rules/features/sleepService.js';
import { addEntry } from '../../../../services/ui/logService.js';

vi.mock('./CreatureSelectionModal.jsx', () => ({
    default: vi.fn(() => <div data-testid="creature-picker" />),
}));

vi.mock('../../../../services/rules/features/sleepService.js', () => ({
    triggerSleep: vi.fn(() => Promise.resolve()),
    resolveSleepHpPoolSpell: vi.fn(() => Promise.resolve()),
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

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const playerStats = { name: 'Wizard' };
const action = { name: 'Sleep' };

function lastPickerProps() {
    return CreatureSelectionModal.mock.calls.at(-1)[0];
}

describe('SleepModal — two-face wiring (S247 FACE 2)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('hpPool face: renders the 5e HP-pool copy (no save, 5d8, 20-foot sphere, ascending HP, the wake enders) + OMITS the Heightened picker + confirm routes to resolveSleepHpPoolSpell with NO modal-level log row', async () => {
        const onClose = vi.fn();
        const spell = { name: 'Sleep', level: 1 };
        render(
            <SleepModal
                action={action}
                spell={spell}
                playerStats={playerStats}
                campaignName="test-campaign"
                characters={[]}
                hpPool={true}
                onClose={onClose}
            />,
        );

        expect(screen.getByTestId('creature-picker')).toBeInTheDocument();
        const props = lastPickerProps();
        // The picker offers every creature EXCEPT the caster (the name filter
        // drops the Wizard entry from the mocked combat summary).
        expect(props.targets).toEqual([{ name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 }]);
        // The 5e pool copy — NO save language; the 5d8 pool + 20-foot sphere +
        // ascending-HP order.
        expect(props.description).toContain('5d8');
        expect(props.description).toContain('no save');
        expect(props.description).toContain('20 feet');
        expect(props.description).toContain('ascending order');
        expect(props.note).toContain('Unconscious');
        expect(props.note).toContain('shake or slap');
        expect(props.note).toContain('Undead');
        // NO Heightened picker (5e Sleep has no save — Heightened affects saves only).
        expect(props.heightenTarget).toBeUndefined();
        expect(props.setHeightenTarget).toBeUndefined();
        expect(props.metamagicHeighten).toBeUndefined();

        // Confirm routes to resolveSleepHpPoolSpell with the selected targets.
        await props.onConfirm(['Goblin']);
        expect(resolveSleepHpPoolSpell).toHaveBeenCalledWith({
            spell,
            metaCtx: { selectedTargets: ['Goblin'] },
            playerStats,
            campaignName: 'test-campaign',
            characters: [],
        });
        expect(triggerSleep).not.toHaveBeenCalled();
        // NO modal-level log row — the pool face's cast row is written by the
        // service itself; the save face's 'Selecting' row must NOT leak here.
        expect(addEntry).not.toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
    });

    it('2024 save face (no hpPool): UNCHANGED — save copy + Heightened picker + the Selecting log row + confirm routes to triggerSleep (regression protection for the branch addition)', async () => {
        const onClose = vi.fn();
        const spell = { name: 'Sleep', level: 1 };
        render(
            <SleepModal
                action={action}
                spell={spell}
                playerStats={playerStats}
                campaignName="test-campaign"
                saveType="WIS"
                saveDc={17}
                characters={[]}
                onClose={onClose}
            />,
        );

        const props = lastPickerProps();
        // The picker offers every creature EXCEPT the caster.
        expect(props.targets).toEqual([{ name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 }]);
        // The 2024 save copy.
        expect(props.description).toContain('saving throw');
        expect(props.description).toContain('DC 17');
        expect(props.description).toContain('5-foot-radius Sphere');
        expect(props.note).toContain('Incapacitated');
        // The Heightened picker is wired (the 2024 face has a save).
        expect(typeof props.setHeightenTarget).toBe('function');

        // Confirm logs the 'Selecting' row, then routes to triggerSleep.
        await props.onConfirm(['Goblin']);
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({
                type: 'ability_use',
                characterName: 'Wizard',
                abilityName: 'Sleep',
                // Class D log honesty (Batch #481): the row names the saveType the
                // render honors (WIS here) — not a hardcoded string that could drift.
                description: expect.stringContaining('for WIS save (DC 17)'),
            }),
        );
        expect(triggerSleep).toHaveBeenCalledWith({
            spell,
            metaCtx: { spellSaveDc: 17, selectedTargets: ['Goblin'], heightenTarget: null },
            playerStats,
            campaignName: 'test-campaign',
            mapName: null,
            characters: [],
        });
        expect(resolveSleepHpPoolSpell).not.toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
    });

    it('skip closes the modal without casting (no service fires on either face)', () => {
        const onClose = vi.fn();
        render(
            <SleepModal
                action={action}
                spell={{ name: 'Sleep', level: 1 }}
                playerStats={playerStats}
                campaignName="test-campaign"
                characters={[]}
                onClose={onClose}
            />,
        );

        lastPickerProps().onSkip();
        expect(triggerSleep).not.toHaveBeenCalled();
        expect(resolveSleepHpPoolSpell).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
    });

    // ── Batch #481 regression pins (the two adjudicated faces) ───────────────

    it('2024 save face logs the saveType the render honors — a non-WIS saveType is NOT logged as a hardcoded "WIS" (Class D log honesty)', async () => {
        const onClose = vi.fn();
        render(
            <SleepModal
                action={action}
                spell={{ name: 'Sleep', level: 1 }}
                playerStats={playerStats}
                campaignName="test-campaign"
                saveType="CON"
                saveDc={15}
                characters={[]}
                onClose={onClose}
            />,
        );

        await lastPickerProps().onConfirm(['Goblin']);
        expect(addEntry).toHaveBeenCalledTimes(1);
        const entry = addEntry.mock.calls[0][1];
        // The row mirrors the saveType the render honors — CON, not a hardcoded WIS.
        expect(entry.description).toContain('for CON save (DC 15)');
        expect(entry.description).not.toContain('WIS save');
    });

    it.each([
        ['missing', undefined],
        ['non-object', 'garbage'],
    ])('a %s spell prop refuses LOUDLY — no fabricated level-1 object, no cast, zero writes (B5-13 no-fallback)', async (_label, badSpell) => {
        const onClose = vi.fn();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(
            <SleepModal
                action={action}
                spell={badSpell}
                playerStats={playerStats}
                campaignName="test-campaign"
                saveType="WIS"
                saveDc={17}
                characters={[]}
                onClose={onClose}
            />,
        );

        await lastPickerProps().onConfirm(['Goblin']);
        // Loud refusal naming the fabricate-ban.
        expect(errorSpy.mock.calls.some(c => String(c[0]).includes('refusing to fabricate'))).toBe(true);
        // No fabricated level-1 spell laundering into the slot-consumption lane.
        expect(triggerSleep).not.toHaveBeenCalled();
        // Zero writes — the dishonest "Selecting … save" row never fires either.
        expect(addEntry).not.toHaveBeenCalled();
        expect(resolveSleepHpPoolSpell).not.toHaveBeenCalled();
        // The honest exit dismisses the picker (no stranded committed-latch note).
        expect(onClose).toHaveBeenCalled();
        errorSpy.mockRestore();
    });
});
