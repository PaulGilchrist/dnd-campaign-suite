// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:54:29
// Lane: TargetSelect.jsx render gate (bug-visitor-arms-any-pc-target-cross-
// player-write). On a LAN (non-localhost) tab the target-arm <select> renders
// ONLY for the PC row THIS device plays (localCharacterName — the sidebar-
// selection "mine" signal, Players.jsx isTokenOwnedHere precedent) and for
// delegated monster rows. Every other player's PC card renders the target as
// plain read-only text (the visitor HP plain-span face idiom) — the bug's
// exact repro face: 13 enabled selects on a visitor tab letting a bystander
// re-arm anyone's targetName. The GM sees the live select everywhere.
// NOT re-pinned here: the controlled-monster (delegation D2) arm lane —
// pinned through the real component at card level
// (CreatureCard.interactions.test.jsx, wildShapeSource derivation) and modal
// level (MonsterCardModal.target-arm.test.jsx, direct isPlayerSummoned prop).
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import TargetSelect from './TargetSelect.jsx';

const PLAYER = { name: 'ElderPaladin', type: 'player', currentHp: 20 };
const OTHER_PLAYER = { name: 'FeyRanger', type: 'player', currentHp: 18 };
const MONSTER = { name: 'Goblin', type: 'npc', currentHp: 7 };
const ALL = [PLAYER, OTHER_PLAYER, MONSTER];

function renderSelect(props) {
    return render(
        <div className="initiative">
            <TargetSelect
                allCreatures={ALL}
                overlays={[]}
                onTargetChange={vi.fn()}
                {...props}
            />
        </div>
    );
}

describe('TargetSelect visitor PC-row ownership gate', () => {
    it.each([
        {
            label: 'foreign PC row shows its armed target as read-only text',
            creature: { ...PLAYER, targetName: 'FeyRanger' },
            localCharacterName: 'FeyRanger', // this device plays FeyRanger — ElderPaladin is foreign
            expectedText: 'FeyRanger',
        },
        {
            label: 'no sidebar selection: every PC row is read-only with the em-dash fallback',
            creature: PLAYER,
            localCharacterName: undefined,
            expectedText: '—',
        },
    ])('visitor tab, $label', ({ creature, localCharacterName, expectedText }) => {
        renderSelect({ creature, isLocalhost: false, localCharacterName });
        expect(screen.queryByTestId('target-select')).toBeNull();
        const readonly = screen.getByTestId('target-readonly');
        expect(readonly.tagName).toBe('SPAN');
        expect(readonly.textContent).toBe(expectedText);
        expect(readonly.getAttribute('aria-label')).toBe('ElderPaladin target');
    });

    it('visitor tab, PC row this device DOES play (sidebar selection): live select, current target selected', () => {
        renderSelect({
            creature: { ...PLAYER, targetName: 'Goblin' },
            isLocalhost: false,
            localCharacterName: 'ElderPaladin',
        });
        const select = screen.getByTestId('target-select');
        expect(select).toBeEnabled();
        expect(select.value).toBe('Goblin');
        expect(screen.queryByTestId('target-readonly')).toBeNull();
    });

    it('GM (localhost) tab keeps the live select on EVERY PC row, even one the GM does not play', () => {
        renderSelect({ creature: PLAYER, isLocalhost: true, localCharacterName: 'FeyRanger' });
        expect(screen.getByTestId('target-select')).toBeEnabled();
        expect(screen.queryByTestId('target-readonly')).toBeNull();
    });

    it('unchanged monster law: uncontrolled monster row on a visitor tab renders NOTHING', () => {
        const { container } = renderSelect({
            creature: MONSTER, isLocalhost: false, localCharacterName: 'ElderPaladin',
        });
        expect(container.querySelector('.creature-target')).toBeNull();
    });
});