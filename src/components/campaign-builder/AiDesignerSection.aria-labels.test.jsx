// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:04:44
// Backlog 2026-11-13 XA: every form control inside the PlanEditor
// (.ai-designer-plan) must carry an explicit, unique, non-empty aria-label
// mirroring its visible label text, so automation can resolve controls by
// accessible name (getByRole(..., { name }) / getByLabelText — never nth()).
// One table-driven test pins all eleven controls: Scope select, Levels
// (min)/(max), Story spine, and the 7 entity-kind counts. The edit lane these
// names drive (count change → debounced pending-plan save) is covered by the
// sibling AiDesignerSection.test.jsx / .pending-plan-freshness.test.jsx tests,
// which resolve the same inputs via getByLabelText — no duplicate here.
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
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
});

// Mirrors the visible label text: PLAN_KINDS rendered as `${kind}s`.
const KIND_COUNT_LABELS = ['factions', 'settlements', 'npcs', 'quests', 'encounters', 'sessions', 'mapPlans'];

// Every PlanEditor control as [implicit role, accessible name] — the accessible
// name must equal the visible label text exactly.
const PLAN_EDITOR_CONTROLS = [
    ['combobox', 'Scope'],
    ['spinbutton', 'Levels (min)'],
    ['spinbutton', 'Levels (max)'],
    ['textbox', 'Story spine'],
    ...KIND_COUNT_LABELS.map(label => ['spinbutton', label]),
];

async function openPlanEditor() {
    api.designerPlan.mockResolvedValue({
        ok: true,
        scope: { scope: 'arc', storySummary: 'Cult on the ice', entityPlan: [{ kind: 'npc', count: 2 }] },
    });
    render(<AiDesignerSection campaignName="c" />);
    fireEvent.click(await screen.findByRole('button', { name: /propose build plan/i }));
    await screen.findByText('Review the build plan');
}

describe('PlanEditor accessible names', () => {
    it('names all eleven controls uniquely, resolvable by role+name AND by label text', async () => {
        await openPlanEditor();
        for (const [role, name] of PLAN_EDITOR_CONTROLS) {
            // exactly one match per accessible name — no nth() fallback needed
            const matches = screen.getAllByRole(role, { name });
            expect(matches, `${role} "${name}": expected exactly one match`).toHaveLength(1);
            // the explicit aria-label carries the name itself
            expect(matches[0].getAttribute('aria-label'), name).toBe(name);
            // label-text queries land on the same single control
            expect(screen.getByLabelText(name)).toBe(matches[0]);
        }
    });
});