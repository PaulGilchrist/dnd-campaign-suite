// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 07:29:02
/**
 * CharSpecialActions — Elemental Attunement HOSTING lane (fixpass#1133 B2 —
 * the EA fu1 row-economy re-route, owner-mandated BOOK-COMPLIANCE build).
 *
 * OWNER ADJUDICATION: IMPLEMENT — "We never defer; an unimplemented
 * book-granted feature makes the game not follow the rules and disadvantages
 * that player."
 *
 * THE BUG: the EA row [public/data/2024/classes.json, Monk → Warrior of the
 * Elements lv3] authored `action: 'bonus_action'` +
 * `casting_time: '1 bonus action'` — book-wrong hosting. The row's own
 * description IS the book text (PHB 2024 pp.106-107): "At the start of your
 * turn, you can expend 1 Focus Point to imbue yourself with elemental energy"
 * — a START-OF-YOUR-TURN activation, NOT a bonus action. The economy fields
 * routed the row into the bonus bar (categorizeFeatures → bonusActions →
 * CharBonusActions) AND armed the CLA-405 Fleet Step grant on every EA use
 * (the arming gate is field-driven — Fleet Step arms ONLY on actual Bonus
 * Actions: "When you take a Bonus Action other than Step of the Wind, you can
 * also use Step of the Wind immediately after that Bonus Action." — 2024 PHB
 * Open Hand lv11).
 *
 * THE FIX (this lane's pins): the row's economy fields are DELETED (the
 * Superior Defense precedent — a start-of-turn FP activation with NO
 * action/casting_time), so the categorizer lands the row in specialActions
 * (∉ bonusActions), CharSpecialActions hosts the row + its modal via
 * dispatchModalResult's setElementalAttunementModal setter, and the Fleet
 * Step arming can never match (pinned in useCharActionsAutomation.fleetStep
 * .test.js — the CLA-405 falsifier).
 *
 * Ownership map (siblings, do not duplicate):
 * - THIS FILE is the ONE home of the save-contract disk pins (the
 *   automation type/cost/saveType/saveDc/saveAbility/duration bytes + the
 *   book-true prose anchors below) — ElementalAttunementModal.
 *   duration-clock.test.jsx explicitly delegates them here ("the economy/
 *   save-contract bytes ... are the trigger lane's B3 pin — not re-walked").
 *   Never trim them from this file: one home, not neither.
 * - ElementalAttunementModal.phase-flow/.duration-clock/.deactivation/... —
 *   the modal's OWN commit internals (FP read chain, refusal family, clock
 *   derivation, the exact CLA-113 arm payload, the ability_use log bytes,
 *   release effects). This lane drives the REAL modal through the new
 *   hosting but does not re-walk its internals — the commit test here keeps
 *   only the hosting-unique proof (prop passthrough: the real row's payload
 *   reaches the real modal and its spend/flag land in the store).
 * - CharSpecialActions.modalOnClose.elemental.test.jsx — the same
 *   dismiss/reopen ordering for elementalAffinity/wildMagicSurge (different
 *   modals); the EA dismiss/reopen lifecycle is pinned here.
 * - elementalAttunementHandler.test.js — the handler's open gates
 *   (already-active / empty-pool popups; the modal result shape re-mirrored
 *   here is its committed output).
 * - automationService.interactive.test.js — the REAL
 *   INTERACTIVE_HANDLER_TYPES membership (the modalMocks mirror is cited,
 *   not re-pinned, per that file's contract).
 * - useCharActionsAutomation.fleetStep.test.js — the CLA-405 arming
 *   falsifier (the EA row's post-reroute shape never arms a grant).
 * - turnStartEffects.elemental-attunement-incapacitated.test.js — the #1128
 *   watcher (hosting-independent; untouched by the re-route).
 *
 * Disk-true rig: the row is read from public/data/2024/classes.json and run
 * through the REAL categorizeFeatures + REAL categories2024 (the
 * CharBonusActions.illusoryReality.test.jsx mirror shape, inverted: EA must
 * land in specialActions, NOT bonusActions).
 */
import { readFileSync } from 'node:fs';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import './CharSpecialActions.modalMocks.jsx';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import CharSpecialActions from './CharSpecialActions.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { categorizeFeatures } from '../../services/character/featureCategorizationUtils.js';
import { categories2024 } from '../../services/character/featureCategories.js';
import * as runtime from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));
import * as expirations from '../../services/rules/effects/expirations.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

// The REAL disk row — the re-route's source of truth (Monk → majors →
// Warrior of the Elements → lv3 feature).
const classes2024 = JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8'));
const monk = classes2024.find(c => c.name === 'Monk');
const warriorOfTheElements = monk.majors.find(m => m.name === 'Warrior of the Elements');
const eaFeature = warriorOfTheElements.features.find(f => f.name === 'Elemental Attunement');

function makePlayerStats(specialActions) {
    return {
        name: 'Monk1',
        rules: '2024',
        level: 5,
        class: { name: 'Monk', fightingStyles: [], class_levels: [{ level: 5, focus_points: 5 }] },
        actions: [],
        bonusActions: [],
        reactions: [],
        specialActions,
        characterAdvancement: [],
    };
}

// The categorizer output is what CharSpecialActions renders (buildItemSummary
// carries {name, level, description, details, automation} — the automation
// object VERBATIM, so the modal sees the disk row's duration as authored).
function categorizedEA() {
    return categorizeFeatures([eaFeature], categories2024);
}

// Mirrors elementalAttunementHandler's committed modal output (the handler's
// own open gates are owned by elementalAttunementHandler.test.js).
function mockModalResult() {
    executeHandler.mockImplementation(async (action, playerStats, campaignName) => ({
        type: 'modal',
        modalName: 'elementalAttunement',
        payload: { action, playerStats, campaignName },
    }));
}

function renderSheet(specialActions) {
    return render(
        <CharSpecialActions
            playerStats={makePlayerStats(specialActions)}
            campaignName={CAMPAIGN}
            cannotAct={false}
            characters={[]}
            mapName={MAP}
            conditionAttackMode="normal"
        />
    );
}

async function openEAFromRow() {
    const row = screen.getByText('Elemental Attunement:');
    fireEvent.click(row);
    return screen.findByRole('button', { name: 'Activate' });
}

describe('B2 EA fu1 re-route — the disk row economy (public/data/2024/classes.json)', () => {
    it('carries NO bonus-action economy — the bonus-bar hosting is dead and the CLA-405 arming gate can never match (negative)', () => {
        // The pre-reroute row authored action:'bonus_action' +
        // casting_time:'1 bonus action' — both BOOK-WRONG (start-of-turn
        // activation) and both DELETED by the re-route. The absence is the
        // negative pin: BonusFeatureList can never host the row, and the
        // Fleet Step arming gate (casting_time/action field match) can never
        // fire on it.
        expect(eaFeature.automation.action).toBeUndefined();
        expect(eaFeature.automation.casting_time).toBeUndefined();
    });

    it('the activation economy + the B3 save contract SURVIVE the re-route byte-identical', () => {
        // B3 CAUTION (#1126): the row's saveType/saveDc/saveAbility contract
        // is B3's canonical per-hit contract — it must survive B2 untouched.
        expect(eaFeature.automation.type).toBe('elemental_attunement');
        expect(eaFeature.automation.cost).toStrictEqual({ resource: 'focus_points', amount: 1 });
        expect(eaFeature.automation.saveType).toBe('STR');
        expect(eaFeature.automation.saveDc).toBe('ability');
        expect(eaFeature.automation.saveAbility).toBe('WIS');
        expect(eaFeature.automation.duration).toBe('10_minutes');
        // The book-true timing + cost anchors live in the row's own prose
        // (the modal renders it single-source).
        expect(eaFeature.description).toContain('At the start of your turn');
        expect(eaFeature.description).toContain('expend 1 Focus Point');
        expect(eaFeature.description).toContain('lasts for 10 minutes');
    });
});

describe('B2 EA fu1 re-route — categorizer hosting (real categorizeFeatures + real categories2024)', () => {
    it('lands the disk row in specialActions — NOT in bonusActions (the Superior Defense precedent shape)', () => {
        const result = categorizedEA();
        expect(result.specialActions.map(f => f.name)).toContain('Elemental Attunement');
        // The negative: the bonus bar (CharBonusActions renders
        // playerStats.bonusActions) can never host the row.
        expect(result.bonusActions.map(f => f.name)).not.toContain('Elemental Attunement');
        expect(result.actions.map(f => f.name)).not.toContain('Elemental Attunement');
        expect(result.reactions.map(f => f.name)).not.toContain('Elemental Attunement');
    });
});

describe('B2 EA fu1 re-route — CharSpecialActions hosting: open/commit/close through the new lane', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        for (const key of Object.keys(mockRuntimeStore)) delete mockRuntimeStore[key];
    });

    it('renders the row clickable in the Special Actions grid; the click dispatches the handler and opens the modal via dispatchModalResult', async () => {
        mockModalResult();
        renderSheet(categorizedEA().specialActions);

        const row = screen.getByText('Elemental Attunement:');
        expect(row).toHaveClass('clickable');

        fireEvent.click(row);
        await screen.findByRole('button', { name: 'Activate' });

        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'Elemental Attunement',
                automation: expect.objectContaining({ type: 'elemental_attunement' }),
            }),
            expect.objectContaining({ name: 'Monk1' }),
            CAMPAIGN,
            MAP,
            [],
        );
    });

    it('Cancel dismisses with ZERO runtime writes; a second row click re-opens the modal with a fresh dispatch (the dismiss/reopen lifecycle)', async () => {
        mockModalResult();
        mockRuntimeStore.focusPoints = 5;
        renderSheet(categorizedEA().specialActions);

        await openEAFromRow();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        // The no-commit dismiss face: unmount + zero writes of any kind.
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Activate' })).not.toBeInTheDocument());
        expect(mockRuntimeStore.focusPoints).toBe(5);
        expect(mockRuntimeStore.elementalAttunementActive).toBeUndefined();
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();

        // Reopen-after-close ordering: the row is live again and a second
        // click re-dispatches (fresh payload, free by construction).
        await openEAFromRow();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(executeHandler).toHaveBeenCalledTimes(2);
    });

    it('Activate commits THROUGH the hosting — the hosted REAL modal\'s 1-FP spend + attunement flag land in the store (the prop-passthrough proof)', async () => {
        mockModalResult();
        mockRuntimeStore.focusPoints = 5;
        renderSheet(categorizedEA().specialActions);

        await openEAFromRow();
        fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

        // The commit writes land through the hosted modal's own lane
        // (ElementalAttunementModal.handleActivate) — 1 FP spend exactly
        // (currentFP − 1) + the attunement flag. The FP READ is the
        // hosting-unique proof: the modal only spends 5→4 if the host wired
        // the real disk row's payload (playerStats/campaignName) into the
        // REAL modal — the modal family drives it with hand-made props. The
        // exact CLA-113 arm payload + write ORDER (.deactivation), the
        // ability_use log bytes (.summary) and the spend/flag/clock/close
        // commit lane (.phase-flow) are the modal family's pins — not
        // re-walked here; the hosted unmount is the dismiss test's.
        await waitFor(() => expect(mockRuntimeStore.focusPoints).toBe(4));
        expect(mockRuntimeStore.elementalAttunementActive).toBe(true);
    });
});