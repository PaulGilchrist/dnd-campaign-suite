// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Cast-flow lane: cast preamble logging, per-target effect routing, heighten
// disadvantage, Careful protection, and player save-prompt resolution.
// Render/interaction faces live in CalmEmotionsModal.test.jsx; the
// save-dismissed drain lives in CalmEmotionsModal.save-dismissed.test.jsx.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CalmEmotionsModal from './CalmEmotionsModal.jsx';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

vi.mock('../../../../services/automation/handlers/spells/calmEmotionsHandler.js', () => ({
    applyCalmEmotionsImmunity: vi.fn().mockResolvedValue(undefined),
    applyCalmEmotionsIndifferent: vi.fn().mockResolvedValue(undefined),
    resolveCalmEmotionsEligibility: vi.fn().mockImplementation(async ({ creatures }) => ({
        eligible: (creatures || []).map(c => c.name),
        ineligible: [],
        advisory: [],
    })),
    logCalmEmotionsEligibility: vi.fn().mockResolvedValue(undefined),
    registerCalmEmotionsExpiration: vi.fn(),
    // Module-graph stub: AreaEffectSaveFlow.utils -> applyDamage -> automation/index
    // references this dispatcher export; the lane never exercises it.
    handle: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { storeSpellLastAttack, addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { applyCalmEmotionsImmunity, applyCalmEmotionsIndifferent, resolveCalmEmotionsEligibility, registerCalmEmotionsExpiration, logCalmEmotionsEligibility } from '../../../../services/automation/handlers/spells/calmEmotionsHandler.js';

const campaignName = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = {
    name: 'Calm Emotions',
    automation: { type: 'calm_emotions' },
};

// Goblin fails saves on low rolls (cha +0), Orc fails only below 12 (cha +2),
// so constant-random pins exercise both NPCs through the same roll.
const baseCombatSummary = {
    creatures: [
        { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { cha: 0 } },
        { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 22, saveBonuses: { cha: 2 } },
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { cha: 1 } },
    ],
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName,
        saveType: 'CHA',
        saveDc: 14,
        onClose: vi.fn(),
        ...overrides,
    };
}

async function castAll() {
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Cast Calm Emotions \(\d+\)/ }));
    });
}

function rowFor(name) {
    return [...document.querySelectorAll('.secondary-target-row')]
        .find(row => row.textContent.includes(name));
}

async function setChoice(name, index) {
    await act(async () => {
        const radios = document.querySelectorAll(`input[name="choice-${name}"]`);
        fireEvent.click(radios[index]);
    });
}

async function dispatchSaveResult(promptId, detail) {
    await act(async () => {
        window.dispatchEvent(new CustomEvent('save-result', {
            detail: { promptId, ...detail },
        }));
    });
}

function saveResultCalls(targetName) {
    return addEntry.mock.calls.filter(
        call => call[1]?.type === 'save_result' && call[1]?.targetName === targetName
    );
}

function promptIdFor(targetName) {
    const call = sendSavePrompt.mock.calls.find(c => c[1]?.targetName === targetName);
    expect(call, `save prompt sent for ${targetName}`).toBeDefined();
    return call[1].promptId;
}

beforeEach(() => {
    vi.resetAllMocks();
    getCombatSummary.mockReturnValue(baseCombatSummary);
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
    persistAndNotify.mockReturnValue(undefined);
    getAllyList.mockReturnValue(null);
    resolveCalmEmotionsEligibility.mockImplementation(async ({ creatures }) => ({
        eligible: (creatures || []).map(c => c.name),
        ineligible: [],
        advisory: [],
    }));
    logCalmEmotionsEligibility.mockResolvedValue(undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('CalmEmotionsModal - Cast Flow', () => {
    it('cast logs use, stores rollback, registers duration, prompts players; failed NPC saves apply each target\'s own chosen effect', async () => {
        // Constant low roll: Goblin (cha +0) and Orc (cha +2) both fail DC 14.
        vi.spyOn(Math, 'random').mockReturnValue(0.01);
        render(<CalmEmotionsModal {...makeProps()} />);

        await setChoice('Orc', 1); // Become Indifferent; Goblin keeps default immunity
        await castAll();

        // Cast preamble is outcome-independent: use logged, rollback stored,
        // SP-020 B5/B2: duration clock registered and eligibility outcome recorded.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'Wizard1',
            abilityName: 'Calm Emotions',
            description: expect.stringContaining('Selecting 3 target'),
        }));
        expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
            casterName: 'Wizard1',
            spellName: 'Calm Emotions',
            saveType: 'CHA',
            saveDc: 14,
            attackScope: 'aoe',
        });
        expect(registerCalmEmotionsExpiration).toHaveBeenCalledWith({ casterName: 'Wizard1', campaignName });
        expect(logCalmEmotionsEligibility).toHaveBeenCalledWith(expect.objectContaining({
            casterName: 'Wizard1',
            campaignName,
        }));

        await waitFor(() => {
            expect(applyCalmEmotionsImmunity).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'Goblin', casterName: 'Wizard1', campaignName, dc: 14,
            }));
            expect(applyCalmEmotionsIndifferent).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'Orc', casterName: 'Wizard1', campaignName, dc: 14,
            }));
        });
        // Each target receives only its own chosen effect.
        expect(applyCalmEmotionsImmunity).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Orc' }));
        expect(applyCalmEmotionsIndifferent).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Goblin' }));
        expect(saveResultCalls('Goblin')[0][1].success).toBe(false);
        expect(saveResultCalls('Orc')[0][1].success).toBe(false);
        // Players are prompted (even with the default immunity choice) instead of
        // rolled here, and nothing applies until their own response arrives.
        expect(sendSavePrompt).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            targetName: 'PlayerAlly',
            saveType: 'CHA',
            saveDc: 14,
            sourceName: 'Wizard1',
        }));
        expect(applyCalmEmotionsImmunity).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'PlayerAlly' }));
        expect(applyCalmEmotionsIndifferent).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'PlayerAlly' }));
        expect(persistAndNotify).toHaveBeenCalledWith(baseCombatSummary, campaignName);
    });

    it('unchecked targets are excluded from the cast — no save row, no effect, no prompt', async () => {
        // Constant low roll: included targets all fail; the unchecked Goblin must
        // receive NOTHING even though it would otherwise fail its save.
        vi.spyOn(Math, 'random').mockReturnValue(0.01);
        render(<CalmEmotionsModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(rowFor('Goblin').querySelector('input[type="checkbox"]'));
        });
        await castAll();

        await waitFor(() => {
            expect(applyCalmEmotionsImmunity).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Orc' }));
        });
        expect(saveResultCalls('Goblin')).toHaveLength(0);
        expect(applyCalmEmotionsImmunity).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Goblin' }));
        expect(sendSavePrompt).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ targetName: 'Goblin' }));
    });

    // B4-1 fleet sweep (fixpass#728 PLAYER-check canon, ruling 2026-12-20) —
    // C2 census miss: this file was OUTSIDE the ruling's seven-list and still
    // carried the `type === 'npc'` allowlist at the routing seam. ONLY an
    // exact 'player' type takes the player-prompt branch; the former allowlist
    // misrouted 'monster'-typed AND type-less creatures into the PLAYER prompt
    // (the #560-traced quirk) — these two arms pin the fixed routing: both
    // auto-roll on the MONSTER branch (the seeded nat 1 fails DC 14) and NO
    // prompt is sent; the failed save lands the target's own chosen effect.
    it.each([
        { label: 'a "monster"-typed creature', creature: { name: 'Monster M', type: 'monster', currentHp: 5, maxHp: 7, saveBonuses: { cha: 0 } } },
        { label: 'a type-less creature', creature: { name: 'Mystery M', currentHp: 5, maxHp: 7, saveBonuses: { cha: 0 } } },
    ])('routing: $label auto-rolls on the MONSTER branch — chosen effect lands, no prompt', async ({ creature }) => {
        getCombatSummary.mockReturnValue({ creatures: [creature] });
        // Constant low roll: the creature fails DC 14 on the monster branch.
        vi.spyOn(Math, 'random').mockReturnValue(0.01);
        render(<CalmEmotionsModal {...makeProps()} />);

        await castAll();

        await waitFor(() => {
            expect(applyCalmEmotionsImmunity).toHaveBeenCalledWith(expect.objectContaining({
                targetName: creature.name, casterName: 'Wizard1', campaignName, dc: 14,
            }));
        });
        // The monster branch fired: NO player prompt was sent (the pre-C2
        // misroute would have queued one), and the failed save logged its row.
        expect(sendSavePrompt).not.toHaveBeenCalled();
        expect(saveResultCalls(creature.name)[0][1].success).toBe(false);
        expect(applyCalmEmotionsIndifferent).not.toHaveBeenCalled();
    });

    it('heightened target saves at disadvantage and still fails on a high first draw', async () => {
        // Draw order: Goblin +0 → 20 (succeeds); heightened Orc +2 draws twice →
        // min(13, 1) = 1 + 2 = 3 < DC 14, so it fails even though its first
        // draw alone (13 + 2 = 15) would have succeeded.
        vi.spyOn(Math, 'random')
            .mockReturnValueOnce(0.99)
            .mockReturnValueOnce(0.6)
            .mockReturnValue(0.01);
        render(<CalmEmotionsModal {...makeProps({ metamagicHeighten: true })} />);

        await setChoice('Orc', 1);
        await act(async () => {
            fireEvent.click(rowFor('Orc').querySelector('input[name="heightenTarget"]'));
        });
        await castAll();

        await waitFor(() => {
            expect(applyCalmEmotionsIndifferent).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'Orc', casterName: 'Wizard1', campaignName, dc: 14,
            }));
        });
        // SP-020 B6: both save lanes log their row; the successful Goblin is
        // logged as a success and receives no effect.
        expect(saveResultCalls('Goblin')[0][1].success).toBe(true);
        expect(saveResultCalls('Orc')[0][1].success).toBe(false);
        expect(applyCalmEmotionsImmunity).not.toHaveBeenCalled();
    });

    it('Careful Spell auto-succeeds protected NPC and player while unprotected targets still suffer', async () => {
        getAllyList.mockReturnValue(['Goblin', 'PlayerAlly']);
        // Constant low roll: Goblin fails raw but Careful forces success; Orc (non-ally) fails.
        vi.spyOn(Math, 'random').mockReturnValue(0.01);
        render(<CalmEmotionsModal {...makeProps({ metamagicCareful: true })} />);

        await setChoice('Goblin', 1);
        await castAll();

        await waitFor(() => {
            // Unprotected Orc still takes its chosen/default effect — protection is per-ally.
            expect(applyCalmEmotionsImmunity).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Orc' }));
        });
        expect(applyCalmEmotionsIndifferent).not.toHaveBeenCalled();
        expect(applyCalmEmotionsImmunity).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Goblin' }));
        const goblinEntries = saveResultCalls('Goblin');
        expect(goblinEntries.length).toBeGreaterThan(0);
        expect(goblinEntries[0][1].success).toBe(true);
        expect(goblinEntries[0][1].description).toContain('Careful Spell protected');
        // Protected players skip the save prompt entirely.
        expect(sendSavePrompt).not.toHaveBeenCalled();
    });

    it('player save prompts resolve per choice: failures apply the chosen effect, successes nothing, modal closes when all answered', async () => {
        const playerSummary = {
            creatures: [
                { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7, saveBonuses: { cha: 0 } },
                { name: 'PlayerOne', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { cha: 1 } },
                { name: 'PlayerTwo', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { cha: 1 } },
                { name: 'PlayerThree', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { cha: 1 } },
            ],
        };
        getCombatSummary.mockReturnValue(playerSummary);
        // Deterministic rolls that all succeed (>= 15 + bonus) AND yield distinct
        // promptIds per draw — a constant random would collide the players' promptIds.
        let tick = 0;
        vi.spyOn(Math, 'random').mockImplementation(() => 0.7 + (tick++ % 30) / 100);
        const onClose = vi.fn();
        render(<CalmEmotionsModal {...makeProps({ onClose })} />);

        await setChoice('PlayerTwo', 1); // Become Indifferent; One and Three keep immunity
        await castAll();

        // Every unprotected player is prompted; nothing is applied before they answer.
        // (promptIdFor fails the test if the prompt was never sent.)
        ['PlayerOne', 'PlayerTwo', 'PlayerThree'].forEach(promptIdFor);
        expect(applyCalmEmotionsImmunity).not.toHaveBeenCalled();
        expect(applyCalmEmotionsIndifferent).not.toHaveBeenCalled();

        // Success — no effect, and the modal stays open while others are pending.
        await dispatchSaveResult(promptIdFor('PlayerThree'), { success: true, roll: 18, total: 19, saveBonus: 1 });
        await waitFor(() => expect(saveResultCalls('PlayerThree')[0][1].success).toBe(true));
        expect(applyCalmEmotionsImmunity).not.toHaveBeenCalledWith(expect.objectContaining({ targetName: 'PlayerThree' }));
        expect(onClose).not.toHaveBeenCalled();

        // Failure with immunity choice — immunity applied, modal still open.
        await dispatchSaveResult(promptIdFor('PlayerOne'), { success: false, roll: 5, total: 6, saveBonus: 1 });
        await waitFor(() => {
            expect(applyCalmEmotionsImmunity).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'PlayerOne', casterName: 'Wizard1', campaignName, dc: 14,
            }));
            expect(saveResultCalls('PlayerOne')[0][1].success).toBe(false);
        });
        expect(onClose).not.toHaveBeenCalled();

        // Failure with indifferent choice — indifference applied; last prompt resolved, modal closes.
        await dispatchSaveResult(promptIdFor('PlayerTwo'), { success: false, roll: 5, total: 6, saveBonus: 1 });
        await waitFor(() => {
            expect(applyCalmEmotionsIndifferent).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'PlayerTwo', casterName: 'Wizard1', campaignName, dc: 14,
            }));
            // Modal auto-closes ~500ms after the final prompt resolves.
            expect(onClose).toHaveBeenCalledTimes(1);
        }, { timeout: 2000 });
    });

    it('two matching save-results in ONE flush resolve ONCE (fixpass#515 FACE-1): single immunity apply, single target result, single close', async () => {
        getCombatSummary.mockReturnValue({
            creatures: [
                { name: 'PlayerOne', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { cha: 1 } },
            ],
        });
        const onClose = vi.fn();
        render(<CalmEmotionsModal {...makeProps({ onClose })} />);

        await castAll();

        const detail = { promptId: promptIdFor('PlayerOne'), success: false, roll: 5, total: 6, saveBonus: 1 };
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail }));
            // The second dispatch of the ONE flush shares the SAME stale
            // pendingPrompts snapshot (React has not re-rendered) — without
            // the claim guard it passes the same findIndex and double-resolves.
            window.dispatchEvent(new CustomEvent('save-result', { detail }));
        });

        // Resolved EXACTLY once: one immunity apply, one target result, one
        // save_result row (the pre-fix double stacked all three).
        expect(applyCalmEmotionsImmunity).toHaveBeenCalledTimes(1);
        expect(addTargetResult).toHaveBeenCalledTimes(1);
        expect(saveResultCalls('PlayerOne')).toHaveLength(1);

        // The drain ran once → one deferred close.
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 2000 });
    });

    // ── Committed latch during dispatch (fixpass#522 CLASS-A A1, #481 idiom —
    // the Stride/TacticalMaster same-tick raw-dispatchEvent shape): Cast
    // dispatches the whole cast (ability_use log + resolveAllSaves: duration
    // clock, eligibility log, NPC saves) and parks on the INDEFINITE player
    // save wait with this modal mounted. State drives the disabled faces; the
    // ref guards same-tick re-entry. Scoped-reset verdict (SecondaryModals
    // host shape): the host mounts the modal once per fixed payload — the
    // in-place phase transition to pendingPrompts is the SAME dispatch and
    // must NOT unlatch; a committed resolve HOLDS (terminal truth); only a
    // REJECT releases (#510 catch-release — the sole re-arm lane here).
    describe('CalmEmotionsModal - committed latch during dispatch', () => {
        it('same-tick double-press on Cast dispatches once, commits both faces inert, and the phase transition does NOT unlatch', async () => {
            // Deferred eligibility log: holds the dispatch inside resolveAllSaves
            // (after storeSpellLastAttack, before the duration clock) — the real
            // pending window.
            let resolveEligibility;
            logCalmEmotionsEligibility.mockReturnValue(new Promise(r => { resolveEligibility = r; }));
            // Constant low roll: both NPCs fail DC 14 (Goblin immunity, Orc default).
            vi.spyOn(Math, 'random').mockReturnValue(0.01);
            render(<CalmEmotionsModal {...makeProps()} />);

            // Same-tick double-press: both clicks dispatch BEFORE React can re-render
            // the committed state — the ref latch is the only guard in this window.
            // Mutant-discriminating against a disabled-attribute-only fix: without
            // the ref guard the second click re-dispatches (second ability_use row).
            await act(async () => {
                const castBtn = screen.getByRole('button', { name: /Cast Calm Emotions \(\d+\)/ });
                castBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                castBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use')).toHaveLength(1);
            expect(storeSpellLastAttack).toHaveBeenCalledTimes(1);

            // Committed face: both action faces inert + the family committed-note.
            expect(screen.getByRole('button', { name: /Cast Calm Emotions/ })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // User-face re-click during the pending wait — still no second dispatch.
            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Cast Calm Emotions/ }));
            });
            expect(addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use')).toHaveLength(1);

            // The dispatch settles: the in-place phase transition to
            // pendingPrompts (the player prompt is armed) — the latch HOLDS
            // through it (#492 scoped-reset direction 1: a legitimate
            // re-render is not a new dispatch, and the committed resolve
            // holds per the host-shape verdict).
            await act(async () => { resolveEligibility(undefined); });
            await waitFor(() => expect(sendSavePrompt).toHaveBeenCalledTimes(1));
            expect(registerCalmEmotionsExpiration).toHaveBeenCalledTimes(1);
            expect(screen.getByRole('button', { name: /Cast Calm Emotions/ })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
        });

        it('a REJECT inside the dispatch releases the latch — the cast re-arms and retries, never wedged', async () => {
            // #492 scoped-reset direction 2: the ONLY legitimate re-arm in this
            // host shape is the reject-release (no prop key, no payload
            // re-injection — see the latch verdict comment in the modal).
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            logCalmEmotionsEligibility.mockRejectedValueOnce(new Error('network error'));
            render(<CalmEmotionsModal {...makeProps()} />);

            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Cast Calm Emotions \(\d+\)/ }));
            });
            await waitFor(() => {
                expect(errorSpy).toHaveBeenCalledWith('Calm Emotions cast failed', expect.any(Error));
            });
            // Released: both faces live again, the committed-note is gone.
            expect(screen.getByRole('button', { name: /Cast Calm Emotions/ })).toBeEnabled();
            expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled();
            expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();

            // The retained selection retries: the second press dispatches exactly
            // once (the reject never armed the duration clock — it died before it).
            vi.spyOn(Math, 'random').mockReturnValue(0.01);
            await act(async () => {
                fireEvent.click(screen.getByRole('button', { name: /Cast Calm Emotions \(\d+\)/ }));
            });
            expect(sendSavePrompt).toHaveBeenCalledTimes(1);
            expect(registerCalmEmotionsExpiration).toHaveBeenCalledTimes(1);
            expect(screen.getByRole('button', { name: /Cast Calm Emotions/ })).toBeDisabled();
            errorSpy.mockRestore();
        });
    });
});
