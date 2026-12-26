// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// L5-003 §8.1 token-move seam regression (bug-steps-of-the-fey-ignores-token-moving):
// with enforcement + tokenMoving ON and the caster armed on a target token, EVERY
// committing face of StepsOfTheFeyTauntModal (the 2024 fleet + the 2014 Misty
// Escape face — the only leg with a non-default 60-ft budget) must call
// applyTeleportTokenMove (anchor = selected combat target) and, when the seam
// reports a move, carry "Token moved (x,y) → (x,y) — N ft." prose plus a
// teleport_token_move automation log entry. Off / degrade (moved:false) ⇒ the
// seam is STILL invoked (it self-gates on enforcement itself), NO token-move
// entry is logged, and the pre-seam off-branch prose survives. The byte-identical
// off-branch pins live with the per-step siblings (refreshingStep.test.jsx
// description+innerHTML toBe, disappearingStep.test.jsx description, integration
// .test.jsx chooser-skip body+log); this file pins the seam CONTRACT: the
// moved:true path for every face, always-call-when-off, the null-anchor
// derivation, and the Bewitching "GM positions the token." suffix (which
// bewitching.test.jsx deliberately does not pin). Seam call shape mirrors
// tempTeleportHandler.applyPlainTeleport; seam mock shape mirrors
// tempTeleportHandler.test.js §8.1 describe.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StepsOfTheFeyTauntModal from './StepsOfTheFeyTauntModal.jsx';
import { createSaveListener } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import * as teleportService from '../../../services/combat/teleportService.js';

const { promptState, anchorState } = vi.hoisted(() => ({
    promptState: { n: 0 },
    // Armed combat target for getTargetFromAttacker (damageUtils is mocked
    // wholesale here, so the anchor comes through this hoisted switch).
    anchorState: { name: 'NPC 1' },
}));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may now import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
    createSaveListener: vi.fn((_campaignName, _config) => {
        const promptId = `save-guid-${++promptState.n}`;
        const promise = new Promise((resolve) => {
            const handleSaveResult = (event) => {
                if (event.detail.promptId !== promptId) return;
                window.removeEventListener('save-result', handleSaveResult);
                resolve(event.detail);
            };
            window.addEventListener('save-result', handleSaveResult);
        });
        return { promptId, promise };
    }),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => []),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve({ creatures: [] })),
    getTargetFromAttacker: vi.fn(() => (anchorState.name ? { name: anchorState.name } : null)),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

// Seam mocked per tempTeleportHandler.test.js:37-38 — default is the OFF
// degrade shape; moved legs re-pin it per test.
vi.mock('../../../services/combat/teleportService.js', () => ({
    applyTeleportTokenMove: vi.fn(async () => ({ moved: false, reason: 'token-moving-off' })),
}));

const MOVED = { moved: true, from: { gridX: 4, gridY: 4 }, to: { gridX: 6, gridY: 4 }, distanceFeet: 20 };
const MOVE_CLAUSE = 'Token moved (4,4) → (6,4) — 20 ft.';

const baseProps = {
    mode: 'normal',
    title: 'Steps of the Fey',
    targets: [{ name: 'Goblin1', currentHp: 5, maxHp: 7 }],
    action: { name: 'Steps of the Fey', automation: { type: 'class_feature' } },
    playerStats: { name: 'FeyTrickster' },
    campaignName: 'test-campaign',
    saveDc: 14,
    featureName: 'Steps of the Fey',
    newCount: 3,
    freeCastCountKey: 'stepsRemaining',
    onClose: vi.fn(),
};

function makeProps(overrides) {
    return { ...baseProps, ...(overrides || {}) };
}

function entryWhere(predicate) {
    return addEntry.mock.calls.map(([, e]) => e).filter(predicate);
}

function tokenMoveEntries() {
    return entryWhere((e) => e && e.automationType === 'teleport_token_move');
}

function openStep(key) {
    fireEvent.click(screen.getByText(`${{ refreshing: 'Refreshing', taunting: 'Taunting', disappearing: 'Disappearing', dreadful: 'Dreadful' }[key]} Step`));
}

async function confirmSelection() {
    fireEvent.click(screen.getByRole('checkbox', { name: /Goblin1/ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Taunt|Dreadful/ })); });
}

async function resolveFirstSave(success) {
    // The first createSaveListener mint belongs to the lone selected target.
    const promptId = createSaveListener.mock.results[0].value.promptId;
    await act(async () => {
        window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, success } }));
    });
}

// Every committing face shares the applyMistyStepTokenMove seam + movedClause,
// so one parameterized table covers them with a UNIFORM assertion set: full
// seam shape (per-leg maxFeet — every 2024/pool face passes 30, the 2014
// Misty Escape face the 2014 book's own 60), exactly one named
// teleport_token_move entry carrying the budget, and the moved clause in the
// result copy. `logsAbilityUseWithClause` marks the faces whose ability_use log
// embeds the prose; save legs additionally pin (inside their driver) that the
// seam fires at CAST time, before the save resolves.
const movedLegs = [
    {
        name: 'Refreshing Step',
        open: 'refreshing',
        maxFeet: 30,
        drive: () => fireEvent.click(screen.getByRole('button', { name: 'Refresh' })),
        logsAbilityUseWithClause: true,
    },
    {
        name: 'Disappearing Step',
        open: 'disappearing',
        maxFeet: 30,
        drive: () => fireEvent.click(screen.getByRole('button', { name: 'Disappear' })),
        logsAbilityUseWithClause: true,
    },
    {
        name: 'Taunting Step',
        open: 'taunting',
        maxFeet: 30,
        drive: async () => {
            await confirmSelection();
            // Cast-time ordering: the teleport resolves before the save is rolled.
            expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
            await resolveFirstSave(true);
        },
    },
    {
        name: 'Dreadful Step',
        open: 'dreadful',
        maxFeet: 30,
        drive: async () => {
            await confirmSelection();
            expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
            await resolveFirstSave(true);
        },
    },
    {
        name: 'Bewitching Magic free cast',
        props: { mode: 'bewitchingMagic', unlimited: true, featureName: 'Bewitching Magic' },
        maxFeet: 30,
        // logFreeCast falls back to featureName for the move-log label.
        moveLogName: 'Bewitching Magic',
        drive: () => fireEvent.click(screen.getByTestId('bewitching-free-cast-btn')),
        logsAbilityUseWithClause: true,
    },
    {
        name: 'Misty-Step-only skip',
        maxFeet: 30,
        // handleFreeCastSkip labels the move with the feature name.
        moveLogName: 'Steps of the Fey',
        drive: () => fireEvent.click(screen.getByRole('button', { name: 'Skip' })),
        logsAbilityUseWithClause: true,
    },
    {
        name: 'Taunting-chooser skip (no targets)',
        open: 'taunting',
        maxFeet: 30,
        // handleSkip (taunting/dreadful chooser → Skip) resolves the free cast
        // like handleFreeCastSkip — CLA-037 row + shared seam. The move is the
        // free cast's (the step never fired: no targets), so it is labelled with
        // the feature name, mirroring the 'Misty-Step-only skip' leg.
        moveLogName: 'Steps of the Fey',
        drive: () => fireEvent.click(screen.getByRole('button', { name: 'Skip' })),
        logsAbilityUseWithClause: true,
    },
    {
        name: '2014 Misty Escape face (60 ft)',
        // The ONLY face with a non-default maxFeet: applyMistyEscape5e passes
        // 60 — the 2014 book's own distance ("teleport up to 60 feet"). No
        // sibling covers this face's moved:true path (integration.test.jsx only
        // exercises its degrade via the real service), so the 60-ft budget
        // propagation is pinned here. Handler owns the 2014 spend: null key.
        props: {
            mode: 'mistyEscape',
            title: 'Misty Step',
            featureName: 'Misty Escape',
            action: { name: 'Misty Escape', automation: { type: 'misty_escape' } },
            newCount: 1,
            freeCastCountKey: null,
        },
        maxFeet: 60,
        moveLogName: 'Misty Escape',
        drive: () => fireEvent.click(screen.getByTestId('misty-escape-5e-btn')),
        logsAbilityUseWithClause: true,
    },
];

describe('StepsOfTheFeyTauntModal - §8.1 teleport token-move seam', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        anchorState.name = 'NPC 1';
        // Off/degrade default; moved legs re-pin per case.
        teleportService.applyTeleportTokenMove.mockResolvedValue({ moved: false, reason: 'token-moving-off' });
    });

    it.each(movedLegs)('$name: seam called with armed-target anchor + $maxFeet ft budget; moved ⇒ result clause + one teleport_token_move entry', async (leg) => {
        teleportService.applyTeleportTokenMove.mockResolvedValue(MOVED);
        render(<StepsOfTheFeyTauntModal {...makeProps(leg.props)} />);
        if (leg.open) openStep(leg.open);
        await leg.drive();
        await waitFor(() => { expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument(); });

        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
        expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledWith(
            expect.objectContaining({ campaignName: 'test-campaign', mapName: null, creatureName: 'FeyTrickster', anchorName: 'NPC 1', maxFeet: leg.maxFeet }),
        );
        const moveLog = tokenMoveEntries();
        expect(moveLog).toHaveLength(1);
        expect(moveLog[0]).toMatchObject({ type: 'automation', characterName: 'FeyTrickster', automationType: 'teleport_token_move', name: leg.moveLogName || leg.name });
        expect(moveLog[0].description).toContain(`(4,4) → (6,4) within ${leg.maxFeet} feet.`);
        expect(document.querySelector('.sp-body').textContent).toContain(MOVE_CLAUSE);
        if (leg.logsAbilityUseWithClause) {
            const [abilityUse] = entryWhere((e) => e.type === 'ability_use');
            expect(abilityUse.description).toContain(MOVE_CLAUSE);
        }
    });

    describe('OFF / degrade (moved:false) — seam contract', () => {
        it('Refreshing Step with moved:false ⇒ seam still invoked once (it self-gates), no Token-moved clause, no teleport_token_move entry', async () => {
            render(<StepsOfTheFeyTauntModal {...makeProps()} />);
            openStep('refreshing');
            fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
            await waitFor(() => { expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument(); });

            // The byte-identical off-branch prose (ability_use description +
            // sp-body innerHTML) is pinned by refreshingStep.test.jsx; this lane
            // pins the seam contract: ALWAYS call, and a moved:false return
            // suppresses the move entry + clause.
            expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledTimes(1);
            expect(document.querySelector('.sp-body').textContent).not.toContain('Token moved');
            expect(tokenMoveEntries()).toHaveLength(0);
        });

        it('no armed target ⇒ seam receives anchorName:null (anchor derivation degrades, never crashes)', async () => {
            anchorState.name = null;
            render(<StepsOfTheFeyTauntModal {...makeProps()} />);
            openStep('disappearing');
            fireEvent.click(screen.getByRole('button', { name: 'Disappear' }));
            await waitFor(() => { expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument(); });

            expect(teleportService.applyTeleportTokenMove).toHaveBeenCalledWith(
                expect.objectContaining({ anchorName: null, maxFeet: 30 }),
            );
        });

        it('Bewitching Magic with moved:false ⇒ "GM positions the token." result suffix retained (no moved clause, no entry)', async () => {
            render(<StepsOfTheFeyTauntModal {...makeProps({ mode: 'bewitchingMagic', unlimited: true, featureName: 'Bewitching Magic' })} />);
            fireEvent.click(screen.getByTestId('bewitching-free-cast-btn'));
            await waitFor(() => { expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument(); });

            const body = document.querySelector('.sp-body').textContent;
            expect(body).toContain('Teleport up to 30 feet — GM positions the token.');
            expect(body).not.toContain('Token moved');
            expect(tokenMoveEntries()).toHaveLength(0);
        });
    });
});