// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:31:07
// GM Screen party table contract: every cell derives from PlayerStats
// (fixtures) + the runtime store (seeded via getStore, the same shape SSE
// echoes adopt — store.set + notify). Pins the lookup acceptance bar: all
// six saves, AC and the passives visible for every party member, the HP cell
// tracking live store writes (default-to-max, Aid/Feast fold, bloodied/down
// thresholds, temp HP), condition badges with the sheet tone law, and zero
// mutation affordances (badges render as spans).
import { render, screen } from '@testing-library/react';
import { act } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import GMScreenPartyTable from './GMScreenPartyTable.jsx';
import { notify } from '../../hooks/runtime/useRuntimeState.js';
import { makePartyMember, seedCharStore, clearGMScreenStores, CAMPAIGN } from './gm-test-utils.jsx';

afterEach(() => {
    clearGMScreenStores(['Aragorn', 'Shadow']);
});

function renderTable(party, campaignEffects = []) {
    return render(
        <GMScreenPartyTable party={party} campaignName={CAMPAIGN} campaignEffects={campaignEffects} />
    );
}

// One SSE-echo-shaped live store write against the mounted table: the real
// subscription lane is store.set + notify, so useRuntimeValue listeners fire.
function liveWrite(entries) {
    act(() => {
        seedCharStore('Aragorn', entries);
        notify('Aragorn');
    });
}

describe('GMScreenPartyTable', () => {
    it('renders one row per party member with name, class/level and computed AC', () => {
        renderTable([makePartyMember()]);
        const row = screen.getByRole('row', { name: /Aragorn/ });
        expect(row).toHaveTextContent('Fighter 3');
        expect(row.querySelector('.gm-cell-ac')).toHaveTextContent('18');
    });

    it('shows all six saving throws with computed bonuses, proficiency highlighted', () => {
        renderTable([makePartyMember()]);
        const saves = document.querySelector('.gm-cell-saves');
        expect(saves.textContent).toContain('STR +5');
        expect(saves.textContent).toContain('DEX +1');
        expect(saves.textContent).toContain('CON +2');
        expect(saves.textContent).toContain('INT +0');
        expect(saves.textContent).toContain('WIS +3');
        // Negative bonus renders with the minus glyph (−1)
        expect(saves.textContent).toContain('CHA −1');
        const proficient = [...saves.querySelectorAll('.gm-save-proficient')].map(el => el.textContent.trim());
        expect(proficient).toEqual(['STR +5', 'WIS +3']);
    });

    it('lists only proficient skills (with bonuses), marks expertise, hides non-proficient', () => {
        renderTable([
            makePartyMember(
                { name: 'Shadow', expertise: ['Stealth'], skillProficiencies: ['Stealth', 'Acrobatics'] },
            ),
        ]);
        const skills = document.querySelector('.gm-cell-skills');
        expect(skills.textContent).toContain('Acrobatics +1');
        expect(skills.textContent).toContain('Stealth +1');
        expect(skills.textContent).not.toContain('Athletics');
        expect(skills.querySelector('.gm-skill-expert')).toHaveTextContent('Stealth +1');
    });

    it('HP cell defaults to the effective max, then tracks live store writes', () => {
        const { container } = renderTable([makePartyMember()]);
        const cell = container.querySelector('.gm-cell-hp');

        // Empty store: current HP defaults to the effective max.
        expect(cell).toHaveTextContent('30 / 30');
        expect(cell).not.toHaveClass('gm-hp-bloodied');

        // Aid + Hero's Feast increases fold into the max, live.
        liveWrite({ aidHpMaxIncrease: 5, heroesFeastHpMaxIncrease: 3 });
        expect(cell).toHaveTextContent('38 / 38');

        // Stored current HP surfaces live, crossing the bloodied threshold.
        liveWrite({ currentHitPoints: 12 });
        expect(cell).toHaveTextContent('12 / 38');
        expect(cell).toHaveClass('gm-hp-bloodied');

        // Zero HP paints the down state.
        liveWrite({ currentHitPoints: 0 });
        expect(cell).toHaveTextContent('0 / 38');
        expect(cell).toHaveClass('gm-hp-down');

        // Temporary HP rides beside the current/max pair only when granted.
        liveWrite({ currentHitPoints: 20, tempHp: 8 });
        expect(cell.textContent).toContain('20 / 38 +8');
        expect(cell).not.toHaveClass('gm-hp-down');
    });

    it('conditions from the runtime store badge In Play with sheet tone law, spans only', () => {
        seedCharStore('Aragorn', { activeConditions: ['poisoned', 'poisoned', 'invisible'] });
        renderTable([makePartyMember()]);
        const badges = screen.getAllByTestId('creature-badge');
        // Duplicate condition keys collapse (normalizeConditionKeys wiring).
        expect(badges.map(b => b.textContent.trim())).toEqual(['Poisoned', 'Invisible']);
        // Tone law mirrors the sheet: Invisible is a buff, the rest conditions.
        expect(badges[0]).toHaveClass('effect-condition');
        expect(badges[1]).toHaveClass('effect-buff');
        // Pure presentation: badges render as spans, never buttons.
        expect(badges[0].tagName).toBe('SPAN');
    });

    it('campaign target effects aimed at the character badge the In Play column', () => {
        renderTable([makePartyMember()], [
            { target: 'Aragorn', effect: 'disadvantage_next_attack', source: 'Rime' },
            { target: 'Someone Else', effect: 'disadvantage_next_attack' },
        ]);
        const status = document.querySelector('.gm-cell-status');
        expect(status.textContent).toContain('Disadv On Next Attack Roll');
        expect(status.textContent).not.toContain('Someone Else');
    });

    it('speed and resistances/immunities render compactly, with an em-dash when empty', () => {
        renderTable([makePartyMember({ resistances: ['Poison'], immunities: ['Necrotic'] })]);
        const row = screen.getByRole('row', { name: /Aragorn/ });
        expect(row.querySelector('.gm-cell-speed')).toHaveTextContent('30 ft.');
        expect(row.querySelector('.gm-cell-defense')).toHaveTextContent('Res Poison');
        expect(row.querySelector('.gm-cell-defense')).toHaveTextContent('Imm Necrotic');
        renderTable([makePartyMember({ name: 'Shadow' })]);
        const shadowRow = screen.getByRole('row', { name: /Shadow/ });
        expect(shadowRow.querySelector('.gm-cell-defense')).toHaveTextContent('—');
    });

    it('empty party renders the honest placeholder', () => {
        renderTable([]);
        expect(screen.getByText('No party members loaded yet.')).toBeInTheDocument();
        expect(document.querySelector('table')).not.toBeInTheDocument();
    });
});