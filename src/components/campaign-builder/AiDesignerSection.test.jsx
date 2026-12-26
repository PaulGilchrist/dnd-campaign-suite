// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Campaign-authoring Phase 4 — designer section lanes: AI-off hint, chat
// round-trip, plan proposal → editable counts → generate → draft summary,
// honest failure surfacing, and the pending-plan persistence added for the
// designer-plan-state-volatile backlog (rehydrate on mount, edits POST to
// design-notes, explicit clear, clean fresh-campaign state).
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

const api = vi.hoisted(() => ({
    getAiStatus: vi.fn(),
    loadDesignerConversation: vi.fn(),
    clearDesignerConversation: vi.fn(),
    saveDesignerPendingPlan: vi.fn(),
    designerChat: vi.fn(),
    designerPlan: vi.fn(),
    designerGenerate: vi.fn(),
}));
vi.mock('../../services/ai/aiClient.js', () => api);

import AiDesignerSection from './AiDesignerSection.jsx';

beforeEach(() => {
    Object.values(api).forEach(fn => fn.mockReset());
    api.getAiStatus.mockResolvedValue({ configured: true });
    api.loadDesignerConversation.mockResolvedValue({ messages: [{ role: 'ai', content: 'What are we building?', at: 1 }] });
    api.saveDesignerPendingPlan.mockResolvedValue({ ok: true, pending: true });
    api.clearDesignerConversation.mockResolvedValue({ ok: true });
});

describe('AiDesignerSection', () => {
    it('points to Admin config when AI is off', async () => {
        api.getAiStatus.mockResolvedValue({ configured: false });
        render(<AiDesignerSection campaignName="c" />);
        expect(await screen.findByText(/configure AI in Admin/i)).toBeTruthy();
    });

    it('loads the persisted conversation and sends a chat turn', async () => {
        api.designerChat.mockResolvedValue({ ok: true, reply: 'Love the cult idea — what is its public face?' });
        render(<AiDesignerSection campaignName="c" />);
        await screen.findByText('What are we building?');

        fireEvent.change(screen.getByPlaceholderText('What are we building?'), { target: { value: 'A frost cult' } });
        fireEvent.click(screen.getByRole('button', { name: /send/i }));

        await waitFor(() => expect(api.designerChat).toHaveBeenCalledWith({ campaignName: 'c', message: 'A frost cult' }));
        expect(await screen.findByText(/public face/)).toBeTruthy();
        expect(screen.getByText('A frost cult')).toBeTruthy();
    });

    it('renders persisted gm+ai messages sharing one at-timestamp without duplicate React keys', async () => {
        // designNotes.appendMessages stamps both messages of a round-trip with the
        // SAME Date.now() — the thread must still key each row uniquely (bug: the
        // shared `at` produced "two children with the same key" on every rehydrate).
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        api.loadDesignerConversation.mockResolvedValue({
            messages: [
                { role: 'gm', content: 'Hi there', at: 1793447128891 },
                { role: 'ai', content: 'Hello GM', at: 1793447128891 },
            ],
        });
        render(<AiDesignerSection campaignName="c" />);
        expect(await screen.findByText('Hi there')).toBeTruthy();
        expect(screen.getByText('Hello GM')).toBeTruthy();

        const dupKeyCall = errSpy.mock.calls.find(args => String(args[0]).includes('same key'));
        errSpy.mockRestore();
        expect(dupKeyCall).toBeUndefined();
    });

    it('proposes a plan, GM edits a count, generation lands as drafts', async () => {
        api.designerPlan.mockResolvedValue({
            ok: true,
            scope: { scope: 'session', sessionNumber: 4, storySummary: 'The ferry ambush', entityPlan: [{ kind: 'encounter', count: 1 }, { kind: 'npc', count: 1 }] },
        });
        api.designerGenerate.mockResolvedValue({ ok: true, created: { encounters: 1, npcs: 1, factions: 0, quests: 0, settlements: 0, sessions: 0, maps: 0 }, snapshot: 'c-2026.zip', errors: [] });
        const onGenerated = vi.fn();
        render(<AiDesignerSection campaignName="c" onGenerated={onGenerated} />);

        fireEvent.click(await screen.findByRole('button', { name: /propose build plan/i }));
        await screen.findByText('Review the build plan');

        // Editable: bump the encounter count from 1 → 2.
        const encounterInput = screen.getByLabelText('encounters');
        fireEvent.change(encounterInput, { target: { value: '2' } });

        fireEvent.click(screen.getByRole('button', { name: /generate drafts/i }));
        await waitFor(() => expect(api.designerGenerate).toHaveBeenCalledWith(
            expect.objectContaining({ campaignName: 'c' })
        ));
        const sentScope = api.designerGenerate.mock.calls[0][0].scope;
        expect(sentScope.entityPlan.find(p => p.kind === 'encounter').count).toBe(2);
        expect(sentScope.sessionNumber).toBe(4); // untouched fields ride through

        expect(await screen.findByText(/restore point/)).toBeTruthy();
        expect(onGenerated).toHaveBeenCalled();
    });

    it('surfaces generation validation errors verbatim', async () => {
        api.designerPlan.mockResolvedValue({ ok: true, scope: { scope: 'bespoke', entityPlan: [] } });
        api.designerGenerate.mockResolvedValue({ ok: false, errors: ['npcs: "Ogre" is a bestiary monster', 'encounters[0]: index unknown'] });
        render(<AiDesignerSection campaignName="c" />);
        fireEvent.click(await screen.findByRole('button', { name: /propose build plan/i }));
        await screen.findByText('Review the build plan');
        fireEvent.click(screen.getByRole('button', { name: /generate drafts/i }));
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('bestiary monster');
        expect(alert.textContent).toContain('index unknown');
    });

    it('reports a mid-resume stop honestly: stop copy + "n of m drafted" notice + draft refresh', async () => {
        api.designerPlan.mockResolvedValue({
            ok: true,
            scope: { scope: 'arc', storySummary: 's', entityPlan: [{ kind: 'faction', count: 1 }, { kind: 'quest', count: 1 }] },
        });
        api.designerGenerate.mockResolvedValue({
            ok: false,
            code: 'AI_NEEDS_HUMAN',
            errors: ['generation stopped at quest #1/1 — model output kept failing validation'],
            partial: { drafted: 1, planned: 2 },
            created: { factions: 1, maps: 0 },
            snapshot: 'c-2026.zip',
        });
        const onGenerated = vi.fn();
        render(<AiDesignerSection campaignName="c" onGenerated={onGenerated} />);
        fireEvent.click(await screen.findByRole('button', { name: /propose build plan/i }));
        await screen.findByText('Review the build plan');
        fireEvent.click(screen.getByRole('button', { name: /generate drafts/i }));

        // Failure explanation stays in the alert strip…
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('stopped at quest #1/1');
        // …alongside the honest partial count + restore point.
        const notice = await screen.findByText(/1 of 2 planned entities drafted/);
        expect(notice.textContent).toContain('c-2026.zip');
        expect(notice.textContent).toContain('reviewable draft');
        // Drafts landed on disk → the drafts panel is told to refresh, and the
        // unconsumed plan stays editable for a top-up rerun.
        expect(onGenerated).toHaveBeenCalled();
        expect(screen.getByText('Review the build plan')).toBeTruthy();
    });

    // --- designer-plan-state-volatile: persistence lanes -------------------

    it('rehydrates the PlanEditor (plan + edited counts) and the last error from stored notes on mount', async () => {
        api.loadDesignerConversation.mockResolvedValue({
            messages: [{ role: 'gm', content: 'A frost cult', at: 1 }],
            plans: [],
            pendingPlan: { scope: 'one_shot', storySummary: 'Cult on the ice', entityPlan: [{ kind: 'npc', count: 3 }], savedAt: 5 },
            lastError: { stage: 'generate', error: 'encounters[0]: monster index unknown', at: 6 },
        });
        render(<AiDesignerSection campaignName="c" />);
        expect(await screen.findByText('Review the build plan')).toBeTruthy();
        expect(screen.getByLabelText('npcs').value).toBe('3');
        expect(screen.getByDisplayValue('Cult on the ice')).toBeTruthy();
        // last generate error survived the navigation/reload
        expect((await screen.findByRole('alert')).textContent).toContain('monster index unknown');
    });

    it('bumping a kind absent from the plan appends it to the debounced save; planned kinds ride through untouched', async () => {
        api.designerPlan.mockResolvedValue({ ok: true, scope: { scope: 'arc', storySummary: 's', entityPlan: [{ kind: 'npc', count: 1 }] } });
        render(<AiDesignerSection campaignName="c" />);
        fireEvent.click(await screen.findByRole('button', { name: /propose build plan/i }));
        await screen.findByText('Review the build plan');

        // 'encounters' is not in the proposed plan — the edit must ADD the row.
        fireEvent.change(screen.getByLabelText('encounters'), { target: { value: '4' } });
        await waitFor(() => expect(api.saveDesignerPendingPlan).toHaveBeenCalledWith(
            expect.objectContaining({
                campaignName: 'c',
                scope: expect.objectContaining({
                    entityPlan: expect.arrayContaining([
                        expect.objectContaining({ kind: 'encounter', count: 4 }),
                        expect.objectContaining({ kind: 'npc', count: 1 }),
                    ]),
                }),
            })
        ));
    });

    it('a fresh campaign (no stored plan) renders the clean chat state without stale bleed', async () => {
        api.loadDesignerConversation.mockResolvedValue({ messages: [], plans: [], pendingPlan: null, lastError: null });
        render(<AiDesignerSection campaignName="c" />);
        expect(await screen.findByPlaceholderText('What are we building?')).toBeTruthy();
        expect(screen.queryByText('Review the build plan')).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(api.saveDesignerPendingPlan).not.toHaveBeenCalled();
    });

    it('Back to chat explicitly clears the stored pending plan', async () => {
        api.designerPlan.mockResolvedValue({ ok: true, scope: { scope: 'arc', entityPlan: [] } });
        render(<AiDesignerSection campaignName="c" />);
        fireEvent.click(await screen.findByRole('button', { name: /propose build plan/i }));
        await screen.findByText('Review the build plan');
        fireEvent.click(screen.getByRole('button', { name: /back to chat/i }));
        expect(await screen.findByPlaceholderText('What are we building?')).toBeTruthy();
        expect(api.saveDesignerPendingPlan).toHaveBeenCalledWith({ campaignName: 'c', scope: null, savedAt: null });
    });
});
