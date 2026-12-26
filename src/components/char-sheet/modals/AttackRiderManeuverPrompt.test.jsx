// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import AttackRiderManeuverPrompt from './AttackRiderManeuverPrompt.jsx';

// AttackRiderManeuverPrompt — component-only unit tests (presentational chooser + result screens).
//
// Adjacent coverage lives elsewhere — do NOT duplicate it here:
// - onUse/onSkip handler lane (handleAttackRiderManeuverUse/Skip, pipeline resume,
//   MN-015 size-gate, precision-miss reroll): useAttackDamageResolution.*.test.js
// - CharActionModals mounting of this prompt (component is mocked there):
//   CharActionModals.secondary-targets.test.jsx
// - MN-018 Sweeping Attack external chooser that `chooserOpened` defers to:
//   CharActionModals.inline-modals.test.jsx
//
// FLAG (source defect, reported not fixed here): the maneuver list uses inline
// styles (AttackRiderManeuverPrompt.jsx lines ~103-126) — violates the project's
// no-inline-styles rule; should move to a co-located CSS file.
//
// Conventions: fresh vi.fn callbacks per makeProps call (no cross-test bleed);
// no module mocks (the component imports only React + one hook); findBy idiom
// for async result screens; role-scoped queries throughout.

const baseManeuvers = [
    { name: 'Disarming Attack', damageBonus: true, saveType: 'STR', effect: 'disarm' },
    { name: 'Distracting Strike', damageBonus: true, saveType: null, effect: 'distracting_strike_advantage' },
    { name: 'Goading Attack', damageBonus: true, saveType: 'WIS', effect: 'goad', conditionInflicted: 'goaded' },
    { name: 'Trip Attack', damageBonus: true, saveType: 'STR', effect: 'prone' },
];

const baseAttack = {
    name: 'Longsword',
    weaponType: 'melee',
};

const basePopupHtml = {
    hit: true,
    isCrit: false,
    targetName: 'Orc',
};

function makeProps(overrides = {}) {
    return {
        maneuvers: baseManeuvers,
        attack: baseAttack,
        popupHtml: basePopupHtml,
        onUse: vi.fn(),
        onSkip: vi.fn(),
        ...overrides,
    };
}

function renderPrompt(overrides = {}) {
    return render(<AttackRiderManeuverPrompt {...makeProps(overrides)} />);
}

function getManeuverRadio(name) {
    return screen.getByRole('radio', { name: new RegExp(name) });
}

// ── Chooser: chrome, descriptors, mode gating ──

describe('AttackRiderManeuverPrompt - chooser rendering and gating', () => {
    it('renders header, instruction, all maneuver radios, and gates Use Maneuver behind a selection', () => {
        renderPrompt();
        expect(screen.getByText(/Battle Master — Attack Rider Maneuver/)).toBeInTheDocument();
        expect(screen.getByText(/Choose an attack rider maneuver to use on this hit/)).toBeInTheDocument();
        baseManeuvers.forEach((m) => {
            expect(getManeuverRadio(m.name)).toBeInTheDocument();
        });
        expect(screen.getByRole('button', { name: /Use Maneuver/ })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled();
    });

    // One case per descriptor branch, each asserting its fragment(s) present AND
    // the other branches' fragments absent (cross-branch leakage is the mutation
    // class here). The no-flags case pins the bare label via exact text.
    it.each([
        ['damage bonus + save type', { name: 'Disarming Attack', damageBonus: true, saveType: 'STR' }, ['adds superiority die to damage', 'STR save']],
        ['attack-roll bonus only', { name: 'Menacing Attack', effect: 'attack_roll_bonus' }, ['adds superiority die to attack roll']],
        ['no descriptor flags', { name: 'Evasive Footwork' }, []],
    ])('renders the %s with exactly its descriptor fragment(s)', (_case, maneuver, fragments) => {
        renderPrompt({ maneuvers: [maneuver] });
        const label = getManeuverRadio(maneuver.name).closest('label');
        fragments.forEach((fragment) => expect(label.textContent).toContain(fragment));
        if (!maneuver.damageBonus) expect(label.textContent).not.toContain('adds superiority die to damage');
        if (!maneuver.saveType) expect(label.textContent).not.toContain(' save');
        if (maneuver.effect !== 'attack_roll_bonus') expect(label.textContent).not.toContain('attack roll');
        if (fragments.length === 0) expect(label.textContent).toBe(maneuver.name);
    });

    it('switches header and instruction to Precision Attack mode when isMiss', () => {
        renderPrompt({ isMiss: true });
        expect(screen.getByText(/Battle Master — Precision Attack/)).toBeInTheDocument();
        expect(screen.getByText(/The attack missed\. Choose a maneuver to attempt to turn the miss into a hit/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Use Maneuver/ })).toBeDisabled();
    });

    it('renders an empty maneuver list without crashing — no radios, Use stays disabled', () => {
        renderPrompt({ maneuvers: [] });
        expect(screen.queryAllByRole('radio')).toHaveLength(0);
        expect(screen.getByRole('button', { name: /Use Maneuver/ })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled();
    });
});

// ── Selection and the onUse write contract ──

describe('AttackRiderManeuverPrompt - selection and onUse contract', () => {
    it('enables Use Maneuver and marks the chosen radio checked', () => {
        renderPrompt();
        fireEvent.click(getManeuverRadio('Goading Attack'));
        expect(getManeuverRadio('Goading Attack')).toBeChecked();
        expect(screen.getByRole('button', { name: /Use Maneuver/ })).toBeEnabled();
    });

    it('calls onUse once with the selected maneuver, attack, and popupHtml objects by identity', () => {
        const onUse = vi.fn().mockResolvedValue({});
        renderPrompt({ onUse });
        fireEvent.click(getManeuverRadio('Goading Attack'));
        fireEvent.click(screen.getByRole('button', { name: /Use Maneuver/ }));

        expect(onUse).toHaveBeenCalledTimes(1);
        const [maneuverArg, attackArg, popupArg] = onUse.mock.calls[0];
        expect(maneuverArg).toBe(baseManeuvers[2]); // Goading Attack — the exact object, not a copy
        expect(attackArg).toBe(baseAttack);
        expect(popupArg).toBe(basePopupHtml);
    });

    it('is inert with no selection — disabled Use, overlay, and inner-modal clicks fire nothing', () => {
        const onUse = vi.fn();
        const onSkip = vi.fn();
        renderPrompt({ onUse, onSkip });

        fireEvent.click(screen.getByRole('button', { name: /Use Maneuver/ }));
        fireEvent.click(document.querySelector('.sp-overlay'));
        fireEvent.click(document.querySelector('.sp-modal'));

        expect(onUse).not.toHaveBeenCalled();
        expect(onSkip).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    });
});

// ── Result screens ──

describe('AttackRiderManeuverPrompt - result screens', () => {
    // Every result face: renders its copy, replaces the chooser, and Done dismisses
    // via onSkip exactly once. Producer-shape plain copy — executeAttackRider.js
    // builds plain prose (fixtures previously echoed an HTML-parsing sink; migrated
    // per the injection-audit wave rule — the escaped-render tests below carry the
    // discriminating coverage). The isMissResult case pins the Precision header
    // from a HIT-mode prompt: result faces are driven solely by the result shape,
    // never by the isMiss prop (every case here renders the hit-mode chooser).
    const resultCases = [
        ['payload screen', { payload: { name: 'Rider Result', description: 'Rider applied.' } }, 'Rider Result', 'Rider applied.'],
        ['payload screen with fallback header when payload.name is missing', { payload: { description: 'Nameless body.' } }, 'Maneuver', 'Nameless body.'],
        ['generic applied screen when result carries no payload', {}, 'Maneuver Applied', 'Maneuver applied. Proceed with damage.'],
        ['isMissResult screen — Precision header from a hit-mode prompt', { isMissResult: true, description: 'Turned into a hit!' }, 'Precision Attack', 'Turned into a hit!'],
    ];

    it.each(resultCases)('renders the %s, replaces the chooser, and Done calls onSkip once', async (_case, res, headerText, bodyText) => {
        const onUse = vi.fn().mockResolvedValue(res);
        const onSkip = vi.fn();
        renderPrompt({ onUse, onSkip });
        fireEvent.click(getManeuverRadio('Disarming Attack'));
        fireEvent.click(screen.getByRole('button', { name: /Use Maneuver/ }));

        await screen.findByRole('button', { name: 'Done' });
        expect(screen.getByText(headerText)).toBeInTheDocument();
        expect(screen.getByText(bodyText)).toBeInTheDocument();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onSkip).toHaveBeenCalledTimes(1);
    });

    // Escaped-render regressions (injection-audit Wave C #21/#22, 2026-12-15):
    // both result faces render their copy as JSX text (the old
    // dangerouslySetInnerHTML sinks are gone). Markup in the description must
    // render LITERALLY, never as injected elements — #22's producer lane
    // interpolates GM-authored targetName/allyName (executeAttackRider.js);
    // #21's dieDesc is numeric-only (handlePrecisionAttackMiss), pinned
    // shape-uniform so the sink cannot return on either face. They are separate
    // render branches, so both sinks stay pinned.
    it.each([
        [
            'payload face (#22)',
            { payload: { name: 'Rider Result', description: 'Disarming Attack: Rolled d8 for 5. Target: <b>Bolgor</b>.' } },
            'Disarming Attack: Rolled d8 for 5. Target: <b>Bolgor</b>.',
        ],
        [
            'isMissResult face (#21)',
            { isMissResult: true, description: 'Precision Attack: Added 5 to the attack roll (12 + 3 + 5 = 20). <img src=x> The attack now hits!' },
            'Precision Attack: Added 5 to the attack roll (12 + 3 + 5 = 20). <img src=x> The attack now hits!',
        ],
    ])('the %s escapes markup — literal text, zero element injection', async (_case, res, literal) => {
        const onUse = vi.fn().mockResolvedValue(res);
        const { container } = renderPrompt({ onUse });
        fireEvent.click(getManeuverRadio('Disarming Attack'));
        fireEvent.click(screen.getByRole('button', { name: /Use Maneuver/ }));

        await screen.findByRole('button', { name: 'Done' });
        const body = container.querySelector('.sp-body');
        expect(body).not.toBeNull();
        expect(screen.getByText(literal)).toBeInTheDocument();
        expect(body.innerHTML).toContain('&lt;');
        expect(body.querySelector('b, i, img, script')).toBeNull();
    });

    it.each([
        ['chooserOpened (MN-018 external chooser)', { chooserOpened: true }],
        ['null result', null],
    ])('stays on the chooser when onUse resolves %s — no result screen, selection retained', async (_case, res) => {
        const onUse = vi.fn().mockResolvedValue(res);
        const onSkip = vi.fn();
        renderPrompt({ onUse, onSkip });
        fireEvent.click(getManeuverRadio('Disarming Attack'));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Use Maneuver/ }));
        });

        expect(onUse).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(screen.getAllByRole('radio')).toHaveLength(baseManeuvers.length);
        expect(getManeuverRadio('Disarming Attack')).toBeChecked();
        expect(screen.getByRole('button', { name: /Use Maneuver/ })).toBeEnabled();
        expect(onSkip).not.toHaveBeenCalled();
    });
});