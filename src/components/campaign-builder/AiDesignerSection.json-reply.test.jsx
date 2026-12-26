// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Backlog 2026-11-01 AZ2 + 2026-11-22 PPP: designer-chat raw-JSON replies.
// The chat lane sends no response_format by design, so any misbehaving model
// can answer in JSON. Faces: a whole-message JSON object with a non-empty
// string `text` renders that prose as a plain message (PPP text-extract);
// any other whole-JSON document (bare object, array) collapses behind a
// <details> disclosure whose expansion holds the AZ2 indented pretty-print
// block (PPP details-collapse). Prose, malformed lookalikes, mid-prose JSON,
// GM rows and scalar text all render byte-identically to the old plain-text
// path.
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

const JSON_REPLY = {
    scope: 'arc',
    storySummary: 'The drowned chapel',
    entityPlan: [{ kind: 'npc', count: 2 }],
};

beforeEach(() => {
    Object.values(api).forEach(fn => fn.mockReset());
    api.getAiStatus.mockResolvedValue({ configured: true });
    api.loadDesignerConversation.mockResolvedValue({ messages: [] });
});

function seedMessages(messages) {
    api.loadDesignerConversation.mockResolvedValue({ messages });
}

async function renderThread() {
    const { container } = render(<AiDesignerSection campaignName="c" />);
    await screen.findByPlaceholderText('What are we building?'); // mounted past the status probe
    return container;
}

describe('AiDesignerSection raw-JSON replies (PPP text-extract + details-collapse)', () => {
    it('a whole-JSON object without a usable text field collapses behind a details disclosure holding the exact indented pretty-print', async () => {
        seedMessages([{ role: 'ai', content: JSON.stringify(JSON_REPLY), at: 1 }]);
        const container = await renderThread();

        const details = container.querySelector('details.ai-designer-msg-json-details');
        expect(details).toBeTruthy();
        expect(details.open).toBe(false);
        expect(details.querySelector('summary').textContent).toMatch(/raw json/i);
        // The AZ2 block is byte-exact: fully indented (multi-line, 2-space
        // nesting) with every byte of data preserved (no truncation).
        const block = details.querySelector('pre.ai-designer-msg-json');
        expect(block.textContent).toBe(JSON.stringify(JSON_REPLY, null, 2));
        expect(block.textContent).toContain('\n');
        expect(block.textContent).toContain('  "scope": "arc"');
        expect(block.textContent).toContain('The drowned chapel');
        expect(block.textContent).toContain('"count": 2');
        // No plain-text face leaks the raw blob outside the disclosure.
        expect(container.querySelector('span.ai-designer-msg-text')).toBeNull();
    });

    it('a whole-JSON object with a non-empty string text field renders that prose as a plain message — no JSON painted', async () => {
        const prose = 'Dusk settles over the drowned chapel as the cult gathers.';
        seedMessages([{ role: 'ai', content: `{"type":"narrative","text":${JSON.stringify(prose)},"confidence":0.9}`, at: 1 }]);
        const container = await renderThread();

        const text = container.querySelector('span.ai-designer-msg-text');
        expect(text.textContent).toBe(prose);
        expect(container.querySelector('pre')).toBeNull();
        expect(container.querySelector('details')).toBeNull();
        expect(container.textContent).not.toContain('confidence');
    });

    it('a live chat reply shaped {"type":"narrative",…} shows prose only', async () => {
        api.designerChat.mockResolvedValue({ ok: true, reply: '{"type":"narrative","text":"The marsh fog thickens.","confidence":0.9}' });
        const container = await renderThread();

        fireEvent.change(screen.getByPlaceholderText('What are we building?'), { target: { value: 'Set the scene' } });
        fireEvent.click(screen.getByRole('button', { name: /send/i }));
        await waitFor(() => expect(screen.getByText('The marsh fog thickens.')).toBeTruthy());
        expect(container.querySelector('pre')).toBeNull();
        expect(container.querySelector('details')).toBeNull();
    });

    it('a whole-JSON array (no text field anywhere) uses the details-collapsed face', async () => {
        seedMessages([{ role: 'ai', content: '[{"kind":"faction"},{"kind":"npc"}]', at: 1 }]);
        const container = await renderThread();

        const details = container.querySelector('details.ai-designer-msg-json-details');
        expect(details).toBeTruthy();
        expect(details.querySelector('pre.ai-designer-msg-json').textContent).toContain('"kind": "faction"');
    });

    it('a whitespace-only or non-string text field is not usable — the reply collapses like any other raw JSON', async () => {
        seedMessages([
            { role: 'ai', content: '{"text":"   "}', at: 1 },
            { role: 'ai', content: '{"text":42}', at: 2 },
        ]);
        const container = await renderThread();

        const disclosures = container.querySelectorAll('details.ai-designer-msg-json-details');
        expect(disclosures.length).toBe(2);
        expect(container.querySelector('span.ai-designer-msg-text')).toBeNull();
    });

    it('everything that is not a whole-JSON designer document stays plain text, verbatim and silently', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const mixed = `Here is my proposal: ${JSON.stringify(JSON_REPLY)} — thoughts?`;
        const rows = [
            { role: 'ai', content: 'Love the cult idea — what is its public face?', at: 1 }, // plain prose
            { role: 'ai', content: '{"a": ', at: 2 },      // malformed lookalike — must not crash or log
            { role: 'ai', content: '[1,2', at: 3 },        // malformed lookalike
            { role: 'ai', content: mixed, at: 4 },         // JSON embedded mid-prose stays mixed text
            { role: 'gm', content: JSON.stringify(JSON_REPLY), at: 5 }, // GM rows are never pretty-printed
            { role: 'ai', content: '42', at: 6 },          // scalar that happens to be valid JSON
        ];
        seedMessages(rows);
        const container = await renderThread();

        expect(container.querySelector('pre')).toBeNull();
        expect(container.querySelector('details')).toBeNull();
        const spans = container.querySelectorAll('span.ai-designer-msg-text');
        expect(Array.from(spans).map(s => s.textContent)).toEqual(rows.map(r => r.content));
        expect(errSpy).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});