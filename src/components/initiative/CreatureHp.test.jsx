// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:35:09
// CreatureHp leaf contract — HP display bytes + input commit semantics (props-in/callback-out).
// Owned here (input lane):
//   status badge thresholds DEAD/BLOODIED/OK vs effective max (incl. floor-half boundary)
//   lane census: NPC remote badge / summoned numeric / localhost editable / player static
//   tvMode lane: numeric for players/summoned/localhost, badge-only for remote monsters
//   current HP commit (NPC lane): onChange(name, clamped 0..effectiveMax) — bug-initiative-hp-input-no-range-clamp
//     (in-range echo, NaN→0, negative→0, overshoot clamps to base max AND to effective
//     max when aid is live) — input echoes the stored number
//   current HP commit (player lane): ceiling pass-through — temp-HP overshoot above max is
//     legitimate; negatives floor to 0 — bug-gm-hp-input-negative-player-hp
//   Enter key blurs → commits once; other keys never commit
//   max HP commit: onChange(name, clamped current, base max = value - aid - feast), exactly
//     once; the creature prop is never mutated — #854 removed direct creature writes
//     (ESM strict mode: any reintroduced mutation throws, so the unmutated-prop pins
//     cover what the old frozen-object test proved)
//   max HP blur guard (Class-A, owner ruling B5-13 no-fallback): blank/0/negative/non-whole/
//     non-numeric on blur REFUSES the commit — loud console.error, input re-syncs to the
//     committed effective max, onChange never fires (zero board writes / zero hp_change
//     rows); incl. the live-Aid face where the old `parseInt || 1` fabrication stamped a
//     negative base max (1 − 5 = −4)
//   defaults: currentHp ?? 0, maxHp ?? 1 reflected in bytes across lanes
//   runtime aid/heroesFeast sum into effective max display + bloodied threshold
//   fresh-mount settle gate (improvement 2026-11-16 XB): player rows flagged hpPending by
//     buildPlayerDisplayFields render a disabled em-dash-placeholder HP input (no fabricated
//     live 0, no commit lane); the settle flip REMOUNTS keyed → uncontrolled defaultValue
//     re-syncs to the baked value and the commit lane returns; monster rows never gate
// NOT owned here (do not duplicate):
//   card-level HP blur seam → CreatureCard.interactions.test.jsx (#851)
//   input labeling census → CreatureCard.inputs-a11y.test.jsx
//   hpPending FLAGGING by buildPlayerDisplayFields → displayCreatureUtils.test.js
//   TempHpDisplay gate + byte → CreatureCard.rendering.test.jsx (#853)
//   HpBar fill % / color math → HpBar.test.jsx
//   store writes per lane → createCreatureHandlers.test.jsx
// Trimmed 2026-11-28: frozen-prop mutation test (subsumed by unmutated-prop pins in
//   strict ESM); summoned+aid display (cross-product of lane census × effective-max sum);
//   no-flag enabled row (player lane census already renders an unflagged enabled input);
//   settle placeholder + settle-flip consolidated into one lifecycle test.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureHp from './CreatureHp.jsx';

vi.mock('./HpBar.jsx', () => ({
    default: () => <div data-testid="hp-bar" />,
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => null),
}));

import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

describe('CreatureHp', () => {
    let props;

    const player = { name: 'Alice', type: 'player', currentHp: 15, maxHp: 20 };
    const npc = { name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 };

    const currentInput = (name) => screen.getByRole('spinbutton', { name: `${name} current HP` });
    const maxInput = (name) => screen.getByRole('spinbutton', { name: `${name} max HP` });

    const mockAid = (aid) =>
        useRuntimeValue.mockImplementation((_, prop) => (prop === 'aidHpMaxIncrease' ? aid : null));

    beforeEach(() => {
        props = {
            creature: npc,
            isLocalhost: true,
            onChange: vi.fn(),
        };
        useRuntimeValue.mockReturnValue(null);
    });

    it.each`
        currentHp | maxHp | expectedStatus
        ${0}      | ${7}  | ${'DEAD'}
        ${3}      | ${7}  | ${'BLOODIED'}
        ${11}     | ${20} | ${'OK'}
    `('NPC non-localhost shows $expectedStatus badge at $currentHp/$maxHp', ({ currentHp, maxHp, expectedStatus }) => {
        render(<CreatureHp {...props} creature={{ ...npc, currentHp, maxHp }} isLocalhost={false} />);
        expect(screen.getByText(expectedStatus)).toBeInTheDocument();
    });

    it('summoned NPC on non-localhost shows numeric HP without status badge', () => {
        render(<CreatureHp {...props} creature={{ ...npc, currentHp: 3 }} isLocalhost={false} isPlayerSummoned />);
        expect(screen.getByText('3/7')).toBeInTheDocument();
        expect(screen.queryByText('BLOODIED')).not.toBeInTheDocument();
    });

    it('NPC localhost shows editable current and max inputs with exact bytes', () => {
        render(<CreatureHp {...props} creature={{ ...npc, currentHp: 5, maxHp: 12 }} />);
        expect(screen.getByText('HP')).toBeInTheDocument();
        expect(currentInput('Goblin').value).toBe('5');
        expect(maxInput('Goblin').value).toBe('12');
    });

    it('player localhost edits current only; non-localhost is fully static (zero spinbuttons)', () => {
        const { unmount } = render(<CreatureHp {...props} creature={player} />);
        expect(currentInput('Alice').value).toBe('15');
        expect(screen.getByText('20')).toBeInTheDocument();
        expect(screen.queryByRole('spinbutton', { name: 'Alice max HP' })).not.toBeInTheDocument();
        unmount();

        render(<CreatureHp {...props} creature={player} isLocalhost={false} />);
        expect(screen.getByText('15/20')).toBeInTheDocument();
        expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
    });

    it.each`
        aid    | inputValue | expectedHp | echoValue | label
        ${null} | ${'5'}    | ${5}       | ${'5'}    | ${'in-range value passes through'}
        ${null} | ${'abc'}  | ${0}       | ${'0'}    | ${'non-numeric commits 0'}
        ${null} | ${'-5'}   | ${0}       | ${'0'}    | ${'negative clamps to 0'}
        ${null} | ${'99'}   | ${7}       | ${'7'}    | ${'overshoot clamps to base max'}
        ${5}    | ${'99'}   | ${12}      | ${'12'}   | ${'overshoot clamps to effective max with aid +5'}
    `('NPC current HP blur of "$inputValue" — $label — commits onChange(name, $expectedHp) and echoes $echoValue', ({ aid, inputValue, expectedHp, echoValue }) => {
        if (aid !== null) mockAid(aid);
        render(<CreatureHp {...props} />);
        const input = currentInput('Goblin');
        input.value = inputValue;
        fireEvent.blur(input);
        expect(props.onChange).toHaveBeenCalledWith('Goblin', expectedHp);
        expect(input.value).toBe(echoValue);
    });

    it('player current HP blur passes overshoot through unclamped (temp-HP lane) but floors negative at 0', () => {
        render(<CreatureHp {...props} creature={player} />);
        const input = currentInput('Alice');
        input.value = '99';
        fireEvent.blur(input);
        expect(props.onChange).toHaveBeenCalledWith('Alice', 99);
        expect(input.value).toBe('99');
        // bug-gm-hp-input-negative-player-hp: player commits share the damage
        // lane's death floor — echo and payload both land on 0.
        input.value = '-5';
        fireEvent.blur(input);
        expect(props.onChange).toHaveBeenCalledWith('Alice', 0);
        expect(input.value).toBe('0');
    });

    it('Enter in current HP input commits once; other keys do not', () => {
        render(<CreatureHp {...props} />);
        const input = currentInput('Goblin');
        input.value = '4';
        input.focus();
        fireEvent.keyDown(input, { key: 'a' });
        expect(props.onChange).not.toHaveBeenCalled();
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(props.onChange).toHaveBeenCalledTimes(1);
        expect(props.onChange).toHaveBeenCalledWith('Goblin', 4);
    });

    it.each`
        currentHp | expectedOnChange | label
        ${8}      | ${5}             | ${'clamps current down to new max'}
        ${3}      | ${3}             | ${'passes current through when still under new max'}
    `('max HP blur commits $label via exactly one onChange(name, currentHp, baseMax) — never mutates the prop', ({ currentHp, expectedOnChange }) => {
        const creature = { ...npc, currentHp, maxHp: 10 };
        render(<CreatureHp {...props} creature={creature} />);
        const input = maxInput('Goblin');
        input.value = '5';
        fireEvent.blur(input);
        expect(props.onChange).toHaveBeenCalledTimes(1);
        expect(props.onChange).toHaveBeenCalledWith('Goblin', expectedOnChange, 5);
        expect(creature.maxHp).toBe(10);
        expect(creature.currentHp).toBe(currentHp);
    });

    it('max HP commit subtracts runtime aid increases from base max', () => {
        mockAid(5);
        const creature = { ...npc, currentHp: 7, maxHp: 7 };
        render(<CreatureHp {...props} creature={creature} />);
        const input = maxInput('Goblin');
        expect(input.value).toBe('12');
        input.value = '10';
        fireEvent.blur(input);
        expect(props.onChange).toHaveBeenCalledWith('Goblin', 7, 5);
        expect(creature.maxHp).toBe(7);
    });

    // Class-A blur guard (owner ruling B5-13 no-fallback): the max HP blur used to
    // commit `parseInt(value) || 1` — a fabricated max for blank/0/negative/non-whole/
    // non-numeric input, and with a live Aid/Heroes' Feast buff the fabricated 1 minus
    // the buff stamped a NEGATIVE base max (1 − 5 = −4). Blur IS the commit point, so
    // the guard refuses invalid input AT the source: onChange never fires (the sole
    // write path — no board write, no hp_change row downstream), the loud console.error
    // fires once, and the uncontrolled input re-syncs to the committed effective max.
    it.each`
        inputValue | label
        ${''}      | ${'blank'}
        ${'0'}     | ${'zero'}
        ${'-3'}    | ${'negative'}
        ${'1.5'}   | ${'non-whole'}
        ${'abc'}   | ${'non-numeric'}
    `('max HP blur of $label ("$inputValue") refuses the commit — console.error, input re-syncs to the committed max, onChange never fires', ({ inputValue }) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const creature = { ...npc, currentHp: 7, maxHp: 12 };
        render(<CreatureHp {...props} creature={creature} />);
        const input = maxInput('Goblin');
        input.value = inputValue;
        fireEvent.blur(input);
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(props.onChange).not.toHaveBeenCalled();
        expect(input.value).toBe('12'); // re-synced committed value, never the fabricated input
        expect(creature.maxHp).toBe(12);
        expect(creature.currentHp).toBe(7);
        errorSpy.mockRestore();
    });

    it('max HP blur with a live Aid buff refuses blank input — the fabricated 1 minus the buff can never stamp a negative base max', () => {
        mockAid(5);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const creature = { ...npc, currentHp: 7, maxHp: 7 };
        render(<CreatureHp {...props} creature={creature} />);
        const input = maxInput('Goblin');
        expect(input.value).toBe('12'); // effective max = base 7 + Aid 5
        input.value = '';
        fireEvent.blur(input);
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(props.onChange).not.toHaveBeenCalled(); // the old `|| 1` lane committed base max −4 here
        expect(input.value).toBe('12'); // re-synced, never the fabricated value
        errorSpy.mockRestore();
    });

    it('undefined HP defaults to 0 current / 1 max across lanes', () => {
        const broken = { ...npc, currentHp: undefined, maxHp: undefined };
        const { unmount } = render(<CreatureHp {...props} creature={broken} />);
        expect(currentInput('Goblin').value).toBe('0');
        expect(maxInput('Goblin').value).toBe('1');
        unmount();

        render(<CreatureHp {...props} creature={broken} isLocalhost={false} />);
        expect(screen.getByText('DEAD')).toBeInTheDocument();
    });

    it('sums aid and heroesFeast runtime increases into effective max', () => {
        useRuntimeValue.mockImplementation((_, prop) => {
            if (prop === 'aidHpMaxIncrease') return 5;
            if (prop === 'heroesFeastHpMaxIncrease') return 3;
            return null;
        });
        render(<CreatureHp {...props} creature={player} isLocalhost={false} />);
        expect(screen.getByText('15/28')).toBeInTheDocument();
    });

    it('bloodied threshold uses effective max', () => {
        mockAid(10);
        render(<CreatureHp {...props} creature={{ ...npc, currentHp: 8, maxHp: 7 }} isLocalhost={false} />);
        expect(screen.getByText('BLOODIED')).toBeInTheDocument();
    });

    it('tvMode hides monster HP numbers from non-localhost players (badge + bar only)', () => {
        render(<CreatureHp {...props} creature={npc} isLocalhost={false} tvMode />);
        expect(screen.queryByText('7/7')).not.toBeInTheDocument();
        expect(screen.queryByText('HP')).not.toBeInTheDocument();
        expect(screen.getByTestId('hp-bar')).toBeInTheDocument();
        expect(screen.getByText('OK')).toBeInTheDocument();
    });

    // OWNER LAW 2026-12-31 (P2-06): a TV is the shared table screen — monster
    // exact HP is GM-only and lives in the tracker ONLY, never in TV mode. So
    // TV hides the numbers for every non-player row on EVERY tab (the GM's own
    // TV tab included — the old localhost exemption leaked), while player rows
    // keep theirs everywhere. The non-TV lanes keep their own pins above.
    it('tvMode hides monster HP numbers on EVERY tab while player rows keep theirs', () => {
        // GM's own TV tab: monster numbers GONE (bar + badge only).
        const { unmount } = render(<CreatureHp {...props} creature={npc} tvMode />);
        expect(screen.queryByText('7/7')).not.toBeInTheDocument();
        expect(screen.getByText('OK')).toBeInTheDocument();
        expect(screen.getByTestId('hp-bar')).toBeInTheDocument();
        unmount();

        // Remote TV tab: summoned creatures hide too (they are monsters).
        const { unmount: unmount2 } = render(<CreatureHp {...props} creature={{ ...npc, currentHp: 3 }} isLocalhost={false} isPlayerSummoned tvMode />);
        expect(screen.queryByText('3/7')).not.toBeInTheDocument();
        unmount2();

        // Player rows keep their numbers on the shared screen, every tab.
        const { unmount: unmount3 } = render(<CreatureHp {...props} creature={player} isLocalhost={false} tvMode />);
        expect(screen.getByText('15/20')).toBeInTheDocument();
        unmount3();
    });

    // Improvement 2026-11-16 XB: fresh-mount settle gate. buildPlayerDisplayFields
    // flags the pre-bake window (runtime bucket AND roster stats absent) with
    // hpPending — during it the HP input is a disabled em-dash placeholder (no
    // misleading fabricated 0, no commit lane), and the settle flip REMOUNTS the
    // input (presence-keyed idiom from InitiativeControl) so the uncontrolled
    // defaultValue paints the real baked value instead of lingering on 0.
    // (Flag-setting itself is owned by displayCreatureUtils.test.js.)
    describe('fresh-mount settle gate (hpPending)', () => {
        const settling = { ...player, currentHp: 0, maxHp: 0, hpPending: true };

        it('settle window shows a disabled placeholder with no commit, and the bake flip remounts to the real value with the commit lane restored', () => {
            const { rerender } = render(<CreatureHp {...props} creature={settling} />);
            const pending = currentInput('Alice');
            expect(pending).toBeDisabled();
            expect(pending.value).toBe('');
            expect(pending).toHaveAttribute('placeholder', '—');
            expect(screen.getByText('—')).toBeInTheDocument(); // max span, not a fabricated 0
            pending.value = '5';
            fireEvent.blur(pending);
            expect(props.onChange).not.toHaveBeenCalled();

            rerender(<CreatureHp {...props} creature={{ ...player, hpPending: false }} />);
            const input = currentInput('Alice');
            expect(input).toBeEnabled();
            expect(input.value).toBe('15'); // re-synced baked value, never a lingering 0
            expect(input).not.toHaveAttribute('placeholder');
            expect(screen.getByText('20')).toBeInTheDocument();
            input.value = '12';
            fireEvent.blur(input);
            expect(props.onChange).toHaveBeenCalledWith('Alice', 12);
        });

        it('monster rows never settle-gate — their HP rides the combatSummary row', () => {
            render(<CreatureHp {...props} creature={{ ...npc, hpPending: true }} />);
            expect(currentInput('Goblin')).toBeEnabled();
            expect(maxInput('Goblin')).toBeEnabled();
        });
    });
});
