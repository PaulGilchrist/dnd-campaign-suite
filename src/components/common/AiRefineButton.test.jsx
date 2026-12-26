// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Campaign-authoring Phase 6 — the AI button on an object: instruction →
// replacement lands in the CALLER's form state (never saved here), errors
// surface inline, and a closed prompt clears state.
// Coverage deliberately lives elsewhere (do NOT duplicate here):
//   • AiInstructionModal.stacked-escape.test.jsx — Escape/×/busy shell lanes
//   • proposedNoChange.test.js — the echo predicate (stamps, nesting, drops)
//   • NPCFormModal / SessionPlannerModal .ai-refine tests — host payload projection
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

const refineEntity = vi.fn();
vi.mock('../../services/ai/aiClient.js', () => ({ refineEntity: (...a) => refineEntity(...a) }));

// Backlog refine-no-op-grammar-hint: the notice reads the campaign's stored
// aiConfig from the runtime store; tests drive that read directly.
const runtime = vi.hoisted(() => ({ aiConfig: null }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: () => runtime.aiConfig,
}));

import AiRefineButton from './AiRefineButton.jsx';

beforeEach(() => {
    refineEntity.mockReset();
    runtime.aiConfig = null;
});

describe('AiRefineButton', () => {
    it('collapsed until opened; a changed proposal lands in the caller form and collapses again', async () => {
        const onReplaced = vi.fn();
        render(<AiRefineButton campaignName="c" kind="npc" entity={{ name: 'Oldhem' }} onReplaced={onReplaced} />);
        expect(screen.queryByPlaceholderText(/what should change/i)).toBeNull();
        expect(screen.queryByRole('dialog')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
        fireEvent.change(screen.getByPlaceholderText(/what should change/i), { target: { value: 'make him a cult spy' } });
        refineEntity.mockResolvedValue({ ok: true, replacement: { name: 'Oldhem', secrets: 'Cult spy' } });
        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));

        await waitFor(() => {
            expect(onReplaced).toHaveBeenCalledWith({ name: 'Oldhem', secrets: 'Cult spy' });
            // Applied → collapsed again: modal gone, trigger back, no echo hint.
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(refineEntity).toHaveBeenCalledWith({
            campaignName: 'c', kind: 'npc', entity: { name: 'Oldhem' }, instruction: 'make him a cult spy',
        });
        expect(screen.getByRole('button', { name: /refine with AI/i })).toBeTruthy();
        expect(screen.queryByRole('status')).toBeNull();
    });

    it('failure keeps the prompt open with the joined server errors in one alert', async () => {
        const onReplaced = vi.fn();
        refineEntity.mockResolvedValue({ ok: false, errors: ['attitude must be one of', 'name is required'] });
        render(<AiRefineButton campaignName="c" kind="npc" entity={{ name: 'X' }} onReplaced={onReplaced} />);
        fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
        fireEvent.change(screen.getByPlaceholderText(/what should change/i), { target: { value: 'do it' } });
        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('attitude must be one of');
        expect(alert.textContent).toContain('name is required');
        // The prompt stays open for a re-ask; nothing reached the caller.
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(onReplaced).not.toHaveBeenCalled();
    });

    it('disabled apply until an instruction exists; cancel closes cleanly', () => {
        render(<AiRefineButton campaignName="c" kind="quest" entity={{ id: 'q1' }} onReplaced={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
        expect(screen.getByRole('button', { name: /apply to form/i }).disabled).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: /close ai refine/i }));
        expect(screen.queryByPlaceholderText(/what should change/i)).toBeNull();
    });

    // Backlog refine-no-op-silent: an echo-success must surface a hint, keep
    // the row open, and NOT fire the caller's applied-success lane.
    it('surfaces "no changes" hint when the replacement echoes the input (row stays open, form untouched)', async () => {
        const onReplaced = vi.fn();
        const entity = { id: 'n1', updatedAt: 5, draft: false, name: 'Marta', description: 'Innkeeper', attitude: 'neutral' };
        render(<AiRefineButton campaignName="c" kind="npc" entity={entity} onReplaced={onReplaced} />);
        fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
        fireEvent.change(screen.getByPlaceholderText(/what should change/i), { target: { value: 'keep as is' } });
        // Server-owned stamps never round-trip in the proposal; key order differs.
        refineEntity.mockResolvedValue({ ok: true, replacement: { description: 'Innkeeper', name: 'Marta', attitude: 'neutral' } });
        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));

        const hint = await screen.findByRole('status');
        expect(hint.textContent).toMatch(/model proposed no changes/i);
        expect(onReplaced).not.toHaveBeenCalled();
        // Row stays open so the GM sees the hint, with the input ready for a new ask.
        expect(screen.getByPlaceholderText(/what should change/i).value).toBe('');
        fireEvent.click(screen.getByRole('button', { name: /close ai refine/i }));
        expect(screen.queryByRole('status')).toBeNull();
    });

    // Backlog refine-no-op-grammar-hint: with Decoding "on" (jsonSchema true)
    // stored in aiConfig, the echo notice names the usual cause; otherwise the
    // base sentence stands alone (no unattributable speculation).
    const echoEntity = { id: 'n1', name: 'Marta', description: 'Innkeeper' };
    const echoAsk = async () => {
        const onReplaced = vi.fn();
        render(<AiRefineButton campaignName="c" kind="npc" entity={echoEntity} onReplaced={onReplaced} />);
        fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
        fireEvent.change(screen.getByPlaceholderText(/what should change/i), { target: { value: 'keep as is' } });
        refineEntity.mockResolvedValue({ ok: true, replacement: { name: 'Marta', description: 'Innkeeper' } });
        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));
        const status = await screen.findByRole('status');
        return { status, onReplaced };
    };

    it('echo + aiConfig.jsonSchema=true adds the Decoding="on" hint naming "off" first', async () => {
        runtime.aiConfig = { mode: 'suggest', jsonSchema: true };
        const { status, onReplaced } = await echoAsk();
        expect(status.textContent).toMatch(/model proposed no changes/i);
        expect(status.textContent).toMatch(/Decoding is set to "on"/);
        expect(status.textContent).toMatch(/echo the input verbatim/i);
        // Backlog refine-no-op-grammar-hint-copy: "off" is the only verified
        // cure on this backend family — it must be named FIRST; "probe" may
        // appear only as a caveat, never as the first suggestion.
        expect(status.textContent).toMatch(/try setting Decoding to "off"/);
        const offIdx = status.textContent.indexOf('"off"');
        const probeIdx = status.textContent.indexOf('"probe"');
        expect(offIdx).toBeGreaterThanOrEqual(0);
        expect(probeIdx).toBeGreaterThan(offIdx);
        expect(status.textContent).toMatch(/campaign admin/i);
        expect(onReplaced).not.toHaveBeenCalled();
    });

    it.each([
        ['aiConfig absent (null)', null],
        ['aiConfig without jsonSchema', { mode: 'suggest' }],
        ['aiConfig.jsonSchema=false', { mode: 'suggest', jsonSchema: false }],
    ])('echo with %s shows only the base sentence — no Decoding speculation', async (_label, aiConfig) => {
        runtime.aiConfig = aiConfig;
        const { status } = await echoAsk();
        expect(status.textContent).toBe('The model proposed no changes — the form is unchanged.');
    });

    it('⌘/Ctrl+Enter in the instruction box applies the proposal too', async () => {
        const onReplaced = vi.fn();
        render(<AiRefineButton campaignName="c" kind="npc" entity={{ name: 'X' }} onReplaced={onReplaced} />);
        fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
        const box = screen.getByPlaceholderText(/what should change/i);
        fireEvent.change(box, { target: { value: 'sharpen it' } });
        refineEntity.mockResolvedValue({ ok: true, replacement: { name: 'X', description: 'Keeps a ledger of the offerings' } });
        fireEvent.keyDown(box, { key: 'Enter', metaKey: true });

        await waitFor(() => expect(onReplaced).toHaveBeenCalledWith({ name: 'X', description: 'Keeps a ledger of the offerings' }));
    });

    // Backlog ai-instruction-inputs-undersized (owner ruling): the instruction
    // surface is a modal with a ≥4-row textarea. The dismiss lanes (×, Escape,
    // backdrop-inert, busy lock) are pinned in AiInstructionModal.stacked-
    // escape.test.jsx and the close cases above — only the component-specific
    // wiring (kind-titled dialog, textarea inside it) stays here.
    it('opens a dialog titled for the kind whose instruction surface is a ≥4-row textarea', () => {
        render(<AiRefineButton campaignName="c" kind="quest" entity={{ id: 'q1' }} onReplaced={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
        const dialog = screen.getByRole('dialog', { name: /refine quest with AI/i });
        const box = screen.getByPlaceholderText(/what should change/i);
        expect(dialog.contains(box)).toBe(true);
        expect(box.tagName).toBe('TEXTAREA');
        expect(box.rows).toBeGreaterThanOrEqual(4);
    });
});