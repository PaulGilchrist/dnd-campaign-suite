// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 13:05:03
// Campaign-authoring residual item 2 — the AI Dress row affordance: instruction
// → validated op PREVIEW (nothing saved), GM Apply → the pre-validated merged
// document goes through the normal map save lane and logs the applied dressing.
// Two mounts, one component: list shortcut (centered modal) and map-view
// toolbar (right-docked shell + ops mirror via onProposalChange).
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { vi, beforeEach, afterEach } from 'vitest';

const dressMapProposal = vi.fn();
const saveMapData = vi.fn();
const addEntry = vi.fn();

// aiConfig runtime-store lane: stubbed the same way AiDirectorPanel.test.jsx
// stubs the synced state — tests set `synced.aiConfig` to steer the gate.
const synced = {};
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: (_key, prop) => (prop in synced ? synced[prop] : null),
}));

vi.mock('../../services/ai/aiClient.js', () => ({ dressMapProposal: (...a) => dressMapProposal(...a) }));
vi.mock('../../services/maps/mapsService.js', () => ({ saveMapData: (...a) => saveMapData(...a) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: (...a) => addEntry(...a) }));

import AiDressButton from './AiDressButton.jsx';

const MAP = { name: 'Battle Arena', fileName: 'battle-arena.json', slug: 'battle-arena' };
const CONFIGURED = { endpoint: 'http://localhost:11434/v1', model: 'stub-llm', mode: 'suggest' };
const PROPOSAL = {
    ok: true,
    map: 'battle-arena',
    ops: [{ op: 'add', target: 'item', item: { type: 'chest' }, gridX: 12, gridY: 8 }],
    preview: ['add chest at 12,8', 'remove torch-0-2-4', 'move Goblin → 9,6'],
    updated: { name: 'battle-arena', draft: true, placedItems: [] },
};

beforeEach(() => {
    dressMapProposal.mockReset(); saveMapData.mockReset(); addEntry.mockReset();
    saveMapData.mockResolvedValue({ message: 'Map saved successfully' });
    addEntry.mockResolvedValue({});
    synced.aiConfig = CONFIGURED; // ask/Apply lanes below assume a live config
});
afterEach(cleanup);

async function askForProposal() {
    fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
    fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: 'trap the throne room' } });
    dressMapProposal.mockResolvedValue(PROPOSAL);
    fireEvent.click(screen.getByRole('button', { name: /dress map/i }));
    await waitFor(() => expect(screen.getByText('remove torch-0-2-4')).toBeInTheDocument());
}

describe('AiDressButton', () => {
    it('previews the validated op list WITHOUT writing, and only Apply saves through the normal lane', async () => {
        render(<AiDressButton campaignName="test-campaign" map={MAP} />);
        expect(screen.queryByPlaceholderText(/how should this map change/i)).toBeNull();

        await askForProposal();
        expect(dressMapProposal).toHaveBeenCalledWith({
            campaignName: 'test-campaign', mapName: 'battle-arena', instruction: 'trap the throne room',
        });
        // Preview rendered… and NOTHING has been persisted yet.
        expect(screen.getByText('add chest at 12,8')).toBeInTheDocument();
        expect(screen.getByText('move Goblin → 9,6')).toBeInTheDocument();
        expect(saveMapData).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /apply to map/i }));
        // Apply's chain is save → log → collapse: a waitFor that only watches
        // saveMapData's INVOCATION resolves while the save mock's continuations
        // (the addEntry call, close()) are still queued microtasks — under
        // full-suite load that raced the collapse assertion (boundary #458's
        // only failure). Poll all three observable outcomes until it settles.
        await waitFor(() => {
            expect(saveMapData).toHaveBeenCalledWith('test-campaign', 'battle-arena', PROPOSAL.updated);
            // Applied dressing lands in the campaign log (automation-logging rule):
            // human `description`, singular op count reads "1 op".
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ai_dress', action: 'applied', map: 'battle-arena', ops: 1,
                description: 'AI dressed "battle-arena" with 1 op (applied)',
            }));
            // Applied → collapsed again, ready for the next pass.
            expect(screen.getByRole('button', { name: /dress "battle arena" with ai/i })).toBeInTheDocument();
        });
    });

    it('dress errors surface inline and never reach the save lane', async () => {
        render(<AiDressButton campaignName="test-campaign" map={MAP} />);
        fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
        fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: 'do it' } });
        dressMapProposal.mockResolvedValue({ ok: false, errors: ['ops[0] lands at (30,3) — outside the map', 'id "ghost" is not in this map'] });
        fireEvent.click(screen.getByRole('button', { name: /dress map/i }));

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('outside the map');
        expect(alert.textContent).toContain('ghost');
        expect(saveMapData).not.toHaveBeenCalled();
    });

    it('a failing map save keeps the preview visible and skips the applied-log', async () => {
        render(<AiDressButton campaignName="test-campaign" map={MAP} />);
        await askForProposal();
        saveMapData.mockRejectedValue(new Error('Map save rejected: players array'));
        fireEvent.click(screen.getByRole('button', { name: /apply to map/i }));

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toMatch(/players array/);
        expect(addEntry).not.toHaveBeenCalled();
        expect(screen.getByText('add chest at 12,8')).toBeInTheDocument(); // retry stays possible
    });

    // Backlog ai-instruction-inputs-undersized: the ask lives in a modal with a
    // ≥4-row textarea. (Escape-to-dismiss itself is pinned in
    // AiInstructionModal.stacked-escape.test.jsx — not re-tested here.)
    it('opens a dialog holding a ≥4-row instruction textarea', () => {
        render(<AiDressButton campaignName="test-campaign" map={MAP} />);
        fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
        const dialog = screen.getByRole('dialog', { name: /ai dress/i });
        const box = screen.getByPlaceholderText(/how should this map change/i);
        expect(dialog.contains(box)).toBe(true);
        expect(box.tagName).toBe('TEXTAREA');
        expect(box.rows).toBeGreaterThanOrEqual(4);
    });

    it('cancel resets the whole ask state — reopening shows an empty prompt and no stale preview', async () => {
        render(<AiDressButton campaignName="test-campaign" map={MAP} />);
        await askForProposal();
        fireEvent.click(screen.getByRole('button', { name: /close ai dress/i }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(saveMapData).not.toHaveBeenCalled();

        // The reset is observable: reopen and the ask form is blank, not the
        // old instruction with its preview still stacked behind it.
        fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
        expect(screen.getByPlaceholderText(/how should this map change/i)).toHaveValue('');
        expect(screen.queryByText('add chest at 12,8')).toBeNull();
    });

    it('a locked map (rename in flight) disables the trigger with the lock title', () => {
        render(<AiDressButton campaignName="test-campaign" map={MAP} locked lockedTitle="Finish the rename first" />);
        const trigger = screen.getByRole('button', { name: /dress "battle arena" with ai/i });
        expect(trigger).toBeDisabled();
        expect(trigger).toHaveAttribute('title', 'Finish the rename first');
    });

    // Backlog ai-dress-belongs-in-map-view: the SAME component mounted in the
    // open map view's toolbar. The ask/Apply/log cycle is identical (pinned by
    // the list-mount tests above); what the map mount adds is the right-docked
    // shell (grid stays readable) plus the canvas-marker hint.
    it('the map mount docks the shell and hints at canvas markers; the list mount stays a plain centered modal', async () => {
        const { container: mapContainer, unmount } = render(
            <AiDressButton campaignName="test-campaign" map={MAP} mount="map" onProposalChange={vi.fn()} />
        );
        fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
        expect(mapContainer.querySelector('.ai-instruction-overlay-dock')).not.toBeNull();
        fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: 'add a chest' } });
        dressMapProposal.mockResolvedValue(PROPOSAL);
        fireEvent.click(screen.getByRole('button', { name: /dress map/i }));
        await waitFor(() => expect(screen.getByText('add chest at 12,8')).toBeInTheDocument());
        expect(screen.getByText(/markers show on the map/i)).toBeInTheDocument();
        unmount();

        const { container: listContainer } = render(<AiDressButton campaignName="test-campaign" map={MAP} />);
        await askForProposal();
        expect(listContainer.querySelector('.ai-instruction-overlay')).not.toHaveClass('ai-instruction-overlay-dock');
        expect(screen.queryByText(/markers show on the map/i)).toBeNull();
    });

    it('mirrors the proposed ops out for the canvas overlay', async () => {
        const onProposalChange = vi.fn();
        render(
            <AiDressButton campaignName="test-campaign" map={MAP} mount="map" onProposalChange={onProposalChange} />
        );
        await askForProposal();
        // The ops mirror is pushed from a passive effect (useEffect), which React
        // flushes AFTER the commit that paints the preview — and RTL runs waitFor
        // with IS_REACT_ACT_ENVIRONMENT off, so askForProposal's DOM wait does not
        // guarantee that effect has run. Under full-suite load the effect's flush
        // macrotask can land after this assertion reads the mock, leaving the
        // pre-proposal null as the "last" call (sweep-#5's face). Wait for the
        // mirror call itself instead of trusting the DOM sync point.
        await waitFor(() => expect(onProposalChange).toHaveBeenLastCalledWith(PROPOSAL.ops));
    });

    it('close and unmount both wipe the ops mirror and POST nothing (disk byte-clean)', async () => {
        const onProposalChange = vi.fn();
        const { unmount } = render(
            <AiDressButton campaignName="test-campaign" map={MAP} mount="map" onProposalChange={onProposalChange} />
        );
        await askForProposal();
        onProposalChange.mockClear();
        fireEvent.click(screen.getByRole('button', { name: /close ai dress/i }));
        expect(onProposalChange).toHaveBeenCalledWith(null);

        // Re-propose, then unmount mid-preview (e.g. the 2D↔3D toolbar
        // switch): the effect cleanup wipes the mirror too.
        await askForProposal();
        onProposalChange.mockClear();
        unmount();
        expect(onProposalChange).toHaveBeenCalledWith(null);
        expect(saveMapData).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // Backlog (2026-11-01 AW): "toolbar dress button reachable during preview" —
    // live-proved benign: the component REPLACES its toolbar button with the
    // modal (button + modal are mutually exclusive render arms), so while any
    // dress dialog is open there is no second trigger to click. This pins that
    // invariant so a future split into simultaneous mounts trips here.
    it('the toolbar trigger unmounts while the dialog is open (no mid-preview re-click target)', async () => {
        const trigger = () => screen.queryByRole('button', { name: /dress "battle arena" with ai/i });
        render(
            <AiDressButton campaignName="test-campaign" map={MAP} mount="map" onProposalChange={vi.fn()} />
        );
        expect(trigger()).toBeTruthy(); // closed → the button is the only surface
        fireEvent.click(trigger());
        expect(trigger()).toBeNull();   // ask stage → button gone, dialog up
        fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: 'add a chest' } });
        dressMapProposal.mockResolvedValue(PROPOSAL);
        fireEvent.click(screen.getByRole('button', { name: /dress map/i }));
        await waitFor(() => expect(screen.getByText('add chest at 12,8')).toBeInTheDocument());
        // preview stage → still exactly one dialog, still no trigger to stack
        expect(trigger()).toBeNull();
        expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });

    // Backlog (2026-11-12 WY) ai-dress-hides-vocabulary: the modal states its
    // ITEM-only capability vocabulary up front, and an honestly furniture-only
    // answer to a structure-implied ask is called out with a sentinel instead
    // of silently dropping the walls.
    describe('capability vocabulary (hint + structure sentinel)', () => {
        const CAPABILITY_HINT = /dress supports item-level operations only/i;
        const SENTINEL = /the model proposed no structural changes \(dress supports items only\)/i;

        async function askWith(text) {
            fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
            fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: text } });
            dressMapProposal.mockResolvedValue(PROPOSAL);
            fireEvent.click(screen.getByRole('button', { name: /dress map/i }));
            await waitFor(() => expect(screen.getByText('add chest at 12,8')).toBeInTheDocument());
        }

        it('the modal states the item-only vocabulary and serves prop doors', () => {
            const { container } = render(<AiDressButton campaignName="test-campaign" map={MAP} />);
            fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
            const hint = screen.getByText(CAPABILITY_HINT);
            expect(container.querySelector('.ai-instruction-overlay').contains(hint)).toBe(true);
            expect(hint.textContent).toMatch(/cannot add, move or remove real walls, paint or fog/i);
            // bug-ai-dress-wall-as-item: prop doors ARE served (sprite art +
            // prompt vocabulary) — the hint must not forbid them.
            expect(hint.textContent).toMatch(/prop doors/i);
            expect(hint.textContent).not.toMatch(/cannot add, move or remove walls, doors/i);
        });

        it('a structure-implied ask answered with furniture-only ops gets the honest sentinel near the preview', async () => {
            render(<AiDressButton campaignName="test-campaign" map={MAP} />);
            await askWith('enclose the room with walls');
            const notice = screen.getByRole('status');
            expect(notice.textContent).toMatch(SENTINEL);
            // The preview is still offered (the model honestly obeyed the subset).
            expect(screen.getByText('add chest at 12,8')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /apply to map/i })).toBeInTheDocument();
        });

        it('a purely item-only instruction never shows the sentinel (no false positives)', async () => {
            render(<AiDressButton campaignName="test-campaign" map={MAP} />);
            await askWith('add a table at 10,10 and two chairs');
            expect(screen.queryByText(SENTINEL)).toBeNull();
        });

        // bug-ai-dress-wall-as-item-sentinel-contradiction — the filed face:
        // a wall-typed item proposal smuggled through the item-class target.
        // While any preview line reads like masonry, "no structural changes"
        // must never render beside it.
        it('a preview listing add-wall rows never pairs with the no-structural-changes sentinel', async () => {
            render(<AiDressButton campaignName="test-campaign" map={MAP} />);
            const smuggled = {
                ok: true,
                map: 'battle-arena',
                ops: [
                    { op: 'add', target: 'item', item: { type: 'wall', name: 'stone wall' }, gridX: 3, gridY: 3 },
                    { op: 'add', target: 'item', item: { type: 'chest' }, gridX: 5, gridY: 5 },
                ],
                preview: ['add wall at 3,3', 'add chest at 5,5'],
                updated: { name: 'battle-arena', placedItems: [] },
            };
            fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
            fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), {
                target: { value: 'Build a stone wall around the center of the room and place a treasure chest inside the enclosure.' },
            });
            dressMapProposal.mockResolvedValue(smuggled);
            fireEvent.click(screen.getByRole('button', { name: /dress map/i }));
            await waitFor(() => expect(screen.getByText('add wall at 3,3')).toBeInTheDocument());
            expect(screen.queryByText(SENTINEL)).toBeNull();
        });

        // WY backlog (2026-11-12): the applied row names the map + op count in a
        // plural register ("4 ops") exactly mirroring the server's preview row.
        it('a multi-op Apply logs the plural description', async () => {
            render(<AiDressButton campaignName="test-campaign" map={MAP} />);
            const manyOps = {
                ...PROPOSAL,
                ops: Array.from({ length: 4 }, (_, i) => ({ op: 'add', target: 'item', item: { type: 'chest' }, gridX: 5 + i, gridY: 5 })),
            };
            fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
            fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: 'dress it up' } });
            dressMapProposal.mockResolvedValue(manyOps);
            fireEvent.click(screen.getByRole('button', { name: /dress map/i }));
            await waitFor(() => expect(screen.getByText('add chest at 12,8')).toBeInTheDocument());
            fireEvent.click(screen.getByRole('button', { name: /apply to map/i }));
            // Same settle-the-whole-chain rule as the flagship test: poll the
            // plural log row together with the save so the addEntry microtask
            // can't race the synchronous assertion.
            await waitFor(() => {
                expect(saveMapData).toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                    type: 'ai_dress', action: 'applied', ops: 4,
                    description: 'AI dressed "battle-arena" with 4 ops (applied)',
                }));
            });
        });
    });

    // Backlog (2026-11-05 CX) no-config-path-POSTs-before-telling: with AI
    // unset/off the gate mirrors AiRefereeSection (`mode && mode !== 'off'`):
    // notice up-front, submit disabled from the first paint, and the
    // Cmd/Ctrl+Enter lane guarded too — zero traffic end to end.
    describe('no-config pre-disable', () => {
        for (const [label, cfg] of [['unset (null)', null], ['mode off', { ...CONFIGURED, mode: 'off' }]]) {
            it(`${label}: notice + disabled submit before typing, typing and ⌘Enter stay inert`, () => {
                synced.aiConfig = cfg;
                render(<AiDressButton campaignName="test-campaign" map={MAP} mount="map" onProposalChange={vi.fn()} />);
                fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));

                expect(screen.getByRole('status').textContent).toMatch(/AI is not enabled for this campaign/i);
                const submit = screen.getByRole('button', { name: /dress map/i });
                expect(submit).toBeDisabled(); // BEFORE anything is typed

                fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: 'line the gallery with banners' } });
                expect(submit).toBeDisabled(); // typing changes nothing
                fireEvent.keyDown(screen.getByPlaceholderText(/how should this map change/i), { key: 'Enter', metaKey: true });
                fireEvent.click(submit); // jsdom dispatches on disabled? belt-and-braces inertness check
                expect(dressMapProposal).not.toHaveBeenCalled();

                fireEvent.click(screen.getByRole('button', { name: /close ai dress/i }));
                expect(dressMapProposal).not.toHaveBeenCalled(); // open→type→close: zero POSTs
            });
        }

        it('the gate is live: config arriving while the dialog is open enables submit (SSE echo face)', () => {
            synced.aiConfig = null;
            render(<AiDressButton campaignName="test-campaign" map={MAP} />);
            fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
            expect(screen.getByRole('button', { name: /dress map/i })).toBeDisabled();

            // Simulate the store update an SSE aiConfig echo produces: new
            // hook value on the next render.
            synced.aiConfig = CONFIGURED;
            fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: 'add a chest' } });
            expect(screen.queryByRole('status')).toBeNull(); // notice gone…
            expect(screen.getByRole('button', { name: /dress map/i })).toBeEnabled(); // …button live-enables
        });
    });
});