// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// LANE: ConditionEffectBadges control-spell badges — the five dedicated
// find-spec faces (Tasha's Hideous Laughter / Banishment / Maze /
// Imprisonment / Confusion): target-scoped rendering, save-reroll dispatch
// payloads, and tooltip threading.
//
// Lane ownership (do not re-pin here):
// - Absent-dc honest display for the save-reroll family, INCLUDING Maze's
//   ratified DC-20 book floor (owner ruling 1.5): dc-absent.test.jsx — its
//   Maze ratification test is the SOLE owner of the dc-less maze fallback.
// - Confusion dispatch inside a mixed-badge fixture (#820 eager-capture
//   isolation) + the PFP/Forcecage inert faces: auras.test.jsx.
// - × removal of these te rows (banishment/maze/imprisonment/confusion):
//   target-effect-removal.test.jsx.
// - banished_demiplane (monster legendary Banish) badge: banished-demiplane.
//   test.jsx — which delegates the wrong-target exclusion and the PC-spell
//   banishment tooltip lanes HERE.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

// Trimmed to the two functions the component imports (#828 pattern, as
// dc-absent.test.jsx).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

// Neutral computeConditionEffects result ({}): every accumulator guard in
// the badge specs is falsy-tolerant, so only the find-based control-spell
// specs can produce badges in these tests.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({})),
}));

const CREATURE_NAME = 'Alice';
const CAMPAIGN_NAME = 'test-campaign';

// targetEffect may be a single te or an array (for coexistence renders);
// extra props pass straight through to the component.
function renderWithTargetEffect(targetEffect, props = {}) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === CREATURE_NAME && key === 'activeBuffs') return [];
        return null;
    });
    const targetEffects = Array.isArray(targetEffect) ? targetEffect : targetEffect ? [targetEffect] : [];
    return render(
        <ConditionEffectBadges
            conditions={[]}
            targetEffects={targetEffects}
            creatureName={CREATURE_NAME}
            campaignName={CAMPAIGN_NAME}
            isLocalhost={true}
            {...props}
        />
    );
}

// The five control-spell te rows the dedicated specs own. Tasha's and
// Confusion carry a dc because their builders read the row's dc through
// resolveTeSaveDc — a dc-less row would fire the absent-DC console.error,
// and that lane is pinned in dc-absent.test.jsx, not here. Banishment, Maze
// and Imprisonment rows never read dc in the render lane.
const controlSpellBadges = [
    { effect: 'tashas_hideous_laughter', label: "Tasha's Hideous Laughter", dc: 15 },
    { effect: 'banishment', label: 'Banished' },
    { effect: 'maze', label: 'Mazed' },
    { effect: 'imprisonment', label: 'Imprisoned' },
    { effect: 'confusion', label: 'Confused', dc: 15 },
];

describe('ConditionEffectBadges - Control Spell Badges', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each(controlSpellBadges)(
        'should render %s badge when %s targetEffect is present for this creature',
        ({ effect, label, dc }) => {
            renderWithTargetEffect({ target: CREATURE_NAME, effect, source: 'Wizard', dc });
            expect(screen.getByText(label)).toBeInTheDocument();
        }
    );

    it('should not render ANY badge when the control-spell rows target a different creature', () => {
        // ONE shared findDirect predicate gates every spec, and the generic
        // registry fallback skips rows whose target is not this creature —
        // one wrong-target row per effect proves the exclusion for the whole
        // family, and the zero-badge count proves nothing leaked in.
        renderWithTargetEffect(
            controlSpellBadges.map(({ effect }) => ({ target: 'Bob', effect, source: 'Wizard' }))
        );
        expect(screen.queryByTestId('creature-badge')).not.toBeInTheDocument();
    });

    describe('Control spell save callbacks', () => {
        // Maze's dc is 25 — NOT the book's 20 — so the case proves the ROW's
        // dc overrides the ratified book floor (`ctx.te.dc || 20`); a dc-20
        // fixture could not tell pass-through from the floor. The floor
        // itself (dc-less row ⇒ DC 20, zero error) is pinned by
        // dc-absent.test.jsx's Maze ratification test.
        const controlSpellSaves = [
            {
                name: "Tasha's Hideous Laughter",
                effect: 'tashas_hideous_laughter',
                clickText: "Tasha's Hideous Laughter",
                expectedSave: { key: 'prone', label: 'Prone', dc: 15, ability: 'wis' },
            },
            {
                name: 'Maze',
                effect: 'maze',
                clickText: 'Mazed',
                expectedSave: { key: 'incapacitated', label: 'Incapacitated', dc: 25, ability: 'int' },
            },
            {
                name: 'Confusion',
                effect: 'confusion',
                clickText: 'Confused',
                expectedSave: { key: 'confused', label: 'Confused', dc: 15, ability: 'wis' },
            },
        ];

        it.each(controlSpellSaves)(
            'should roll the %s escape check when the badge is clicked with onRollConditionSave callback',
            ({ effect, clickText, expectedSave }) => {
                const onRollConditionSave = vi.fn();
                renderWithTargetEffect(
                    { target: CREATURE_NAME, effect, source: 'Wizard', dc: expectedSave.dc },
                    { onRollConditionSave }
                );
                fireEvent.click(screen.getByText(clickText));
                expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, expectedSave);
            }
        );
    });

    it('should render the three save-face control badges together, each tooltip threading its own caster name and DC', () => {
        renderWithTargetEffect([
            { target: CREATURE_NAME, effect: 'tashas_hideous_laughter', source: 'Wizard', dc: 12 },
            { target: CREATURE_NAME, effect: 'maze', source: 'Wizard', dc: 18 },
            { target: CREATURE_NAME, effect: 'confusion', source: 'Bard', dc: 16 },
        ]);
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(3);
        expect(screen.getByText("Tasha's Hideous Laughter")).toBeInTheDocument();
        expect(screen.getByText('Mazed')).toBeInTheDocument();
        expect(screen.getByText('Confused')).toBeInTheDocument();
        expect(screen.getByTitle(/Tasha's Hideous Laughter from Wizard: .*DC 12/)).toBeInTheDocument();
        expect(screen.getByTitle(/Mazed by Wizard: .*DC 18/)).toBeInTheDocument();
        expect(screen.getByTitle(/Confused by Bard: .*DC 16/)).toBeInTheDocument();
    });

    describe('Banishment badge', () => {
        // The permanent flag branches the tooltip's closing claim (the PC
        // spell's demiplane exit). The exact-byte pins cover caster threading
        // AND make the two branches mutually exclusive — a tooltip claiming
        // both can never equal either string. (banished-demiplane.test.jsx
        // delegates this lane here; the monster Banish face lives there.)
        it.each([
            {
                permanent: true,
                expectedTitle: 'Banished by Paladin: Incapacitated in demiplane. Permanent banishment - target will not return.',
            },
            {
                permanent: false,
                expectedTitle: 'Banished by Paladin: Incapacitated in demiplane. Concentration, up to 1 minute.',
            },
        ])('should render the exact permanent=$permanent tooltip with caster and branch claim', ({ permanent, expectedTitle }) => {
            renderWithTargetEffect({ target: CREATURE_NAME, effect: 'banishment', source: 'Paladin', permanent });
            expect(screen.getByTitle(expectedTitle)).toBeInTheDocument();
        });
    });

    describe('Imprisonment badge', () => {
        it('should render Imprisoned and pass the authored prisonType and duration through to the tooltip', () => {
            renderWithTargetEffect({ target: CREATURE_NAME, effect: 'imprisonment', source: 'Wizard', prisonType: 'Minimization', duration: '1 hour' });
            expect(screen.getByText('Imprisoned')).toBeInTheDocument();
            expect(screen.getByTitle('Imprisoned by Wizard: Minimization. 1 hour')).toBeInTheDocument();
        });

        // fixpass#1205 S133 (item-29=A): the tooltip interpolates the STAMPED
        // prisonType verbatim; an absent face claims NOTHING — the retired
        // `|| 'Slumber'` tail fabricated a prison type no source ever wrote
        // (the 2024 row authors options[0]='Burial'; Slumber is 5th of 5).
        it('claims NO prison type when the te row carries none — never a fabricated default', () => {
            renderWithTargetEffect({ target: CREATURE_NAME, effect: 'imprisonment', source: 'Wizard' });
            expect(screen.getByTitle('Imprisoned by Wizard. Until dispelled')).toBeInTheDocument();
            expect(screen.queryByTitle(/Slumber/)).not.toBeInTheDocument();
        });
    });
});
