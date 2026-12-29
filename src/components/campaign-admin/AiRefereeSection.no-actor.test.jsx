// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:54:48
// Backlog 2026-11-01 — the referee actor select's "(No actor)" lane and the
// actorStats wiring at the component boundary (real askAiReferee client,
// fetch stubbed — the designated home of the actorStats body branching per
// aiClient.referee-rejection.test.js): the combobox carries an explicit
// blank-first option; selecting it sends characterName '' with the actorStats
// key omitted entirely; the ask follows the SELECTED character's projection
// (not roster position); a no-actor choice never latches. The projection
// CONTRACT itself is unit-locked in services/ai/actorStats.test.js, and the
// server-side ACTOR STATS prompt gating in promptBuilder.test.js +
// campaigns-ai.test.js — not re-tested here.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

// Boundary stubs: same lane shape as AiRefereeSection.test.jsx — the synced
// store stands in for server/SSE plumbing.
const synced = {};
vi.mock('../../hooks/runtime/useSyncedState.js', () => ({
    useSyncedState: (key, prop, defaultValue) => {
        if (!(prop in synced)) synced[prop] = defaultValue;
        return [synced[prop], (v) => { synced[prop] = v; }];
    },
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(async () => ({})) }));
vi.mock('../../services/ai/aiClient.js', async () => {
    const actual = await vi.importActual('../../services/ai/aiClient.js');
    return { ...actual, fetchAiModels: vi.fn(async () => ({ ok: false, error: 'no probe' })) };
});
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 9, rolls: [4, 5] })),
    rollAdvantage: vi.fn(() => ({ total: 17, rolls: [8, 17] })),
    rollDisadvantage: vi.fn(() => ({ total: 3, rolls: [3, 12] })),
}));

import AiRefereeSection from './AiRefereeSection.jsx';

const CN = 'test-campaign';
const CONFIGURED = { endpoint: 'http://localhost:11434', model: 'llama3.1:8b', mode: 'suggest' };
const DICE = { type: 'dice', expression: '1d20+5', explanation: 'swing', confidence: 0.8 };

const res = (body, ok = true, status = ok ? 200 : 500) => ({ ok, status, json: async () => body });

/** Stats-carrying roster row (raw character-file shape, mirrors the real
 *  DivinationWizard.json) so the projection is non-null. */
const WIZARD = {
    name: 'DivinationWizard',
    level: 20,
    rules: '2024',
    class: { name: 'Wizard', subclass: { name: 'Evoker' } },
    abilities: [
        { name: 'Strength', baseScore: 8, featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0 },
        { name: 'Dexterity', baseScore: 8, featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0 },
        { name: 'Constitution', baseScore: 10, featIncrease: 0, backgroundIncrease: 1, miscIncrease: 0 },
        { name: 'Intelligence', baseScore: 16, featIncrease: 4, backgroundIncrease: 1, miscIncrease: 0 },
        { name: 'Wisdom', baseScore: 10, featIncrease: 0, backgroundIncrease: 1, miscIncrease: 0 },
        { name: 'Charisma', baseScore: 8, featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0 },
    ],
    skillProficiencies: ['Arcana', 'History'],
    expertSkills: ['Arcana'],
};

/** Minimal SECOND stats-carrying row: its whole projection is small enough to
 *  pin exactly, proving the ask follows the SELECTED character, not roster[0]. */
const CLERIC = { name: 'LifeCleric', level: 3, abilities: [{ name: 'Charisma', baseScore: 16 }] };

function stubFetch() {
    const fetchMock = vi.fn(async (url) => {
        const u = String(url);
        if (u.includes('/ai/status')) {
            return res({ configured: !!synced.aiConfig, mode: synced.aiConfig?.mode || 'off', model: synced.aiConfig?.model || null, reachable: { reachable: true, models: ['x'] } });
        }
        if (u.endsWith('/ai/referee')) return res({ ok: true, ruling: DICE });
        return res({});
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

const actorSelect = () => screen.getByRole('combobox', { name: 'Acting character' });
const refereePosts = (fetchMock) => fetchMock.mock.calls
    .filter(([url, opts]) => String(url).endsWith('/ai/referee') && opts?.method === 'POST')
    .map(([, opts]) => JSON.parse(opts.body));

function askAbout(text) {
    fireEvent.change(screen.getByPlaceholderText(/Describe what a player does/), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: /Ask AI referee|AI thinking/ }));
}

/** Wait for the nth ask to land, returning its parsed body. */
async function askBody(fetchMock, n) {
    await waitFor(() => expect(refereePosts(fetchMock)).toHaveLength(n));
    return refereePosts(fetchMock)[n - 1];
}

beforeEach(() => {
    for (const k of Object.keys(synced)) delete synced[k];
    vi.clearAllMocks();
    synced.aiConfig = CONFIGURED;
});
afterEach(() => vi.unstubAllGlobals());

describe('AiRefereeSection — no-actor option (backlog 2026-11-01)', () => {
    it('the select carries "(No actor)" as an explicit blank-first option, then the roster — default is the first PC', () => {
        stubFetch();
        render(<AiRefereeSection campaignName={CN} characters={[WIZARD, CLERIC]} />);
        const select = actorSelect();
        expect(Array.from(select.options).map(o => ({ value: o.value, text: o.textContent }))).toEqual([
            { value: '', text: '(No actor)' },
            { value: 'DivinationWizard', text: 'DivinationWizard' },
            { value: 'LifeCleric', text: 'LifeCleric' },
        ]);
        expect(select).toHaveValue('DivinationWizard');
    });

    it("an ask carries the SELECTED character's projected stats — following the selection, not roster position", async () => {
        const fetchMock = stubFetch();
        render(<AiRefereeSection campaignName={CN} characters={[WIZARD, CLERIC]} />);
        // Default actor: the ask rides the first PC's projection. Marks only —
        // the projection contract itself is unit-locked in actorStats.test.js.
        askAbout('I study the rune');
        expect(await askBody(fetchMock, 1)).toEqual({
            action: 'I study the rune',
            characterName: 'DivinationWizard',
            actorStats: expect.objectContaining({ name: 'DivinationWizard', proficiencyBonus: 6 }),
        });
        // Select the second roster PC: a positional lookup would send the
        // wizard's stats under the cleric's name — the cleric's WHOLE (tiny)
        // projection must arrive instead.
        fireEvent.change(actorSelect(), { target: { value: 'LifeCleric' } });
        askAbout('I turn the undead');
        expect(await askBody(fetchMock, 2)).toEqual({
            action: 'I turn the undead',
            characterName: 'LifeCleric',
            actorStats: { name: 'LifeCleric', abilityMods: { cha: 3 }, proficiencyBonus: 2 },
        });
    });

    it('"(No actor)" omits the actorStats key entirely — and switching back to a PC restores it (no latch)', async () => {
        const fetchMock = stubFetch();
        render(<AiRefereeSection campaignName={CN} characters={[WIZARD]} />);
        fireEvent.change(actorSelect(), { target: { value: '' } });
        askAbout('judge this roll bare');
        const bare = await askBody(fetchMock, 1);
        expect('actorStats' in bare).toBe(false); // key absent, not null
        expect(bare).toEqual({ action: 'judge this roll bare', characterName: '' });
        await waitFor(() => expect(screen.getByText(/AI proposes: dice/)).toBeInTheDocument()); // the stats-less lane still works end-to-end
        // Switch-back leg: the projection is re-derived from the CURRENT
        // selection on every ask — a no-actor choice must never latch.
        fireEvent.change(actorSelect(), { target: { value: 'DivinationWizard' } });
        askAbout('now judge it for the wizard');
        expect(await askBody(fetchMock, 2)).toEqual({
            action: 'now judge it for the wizard',
            characterName: 'DivinationWizard',
            actorStats: expect.objectContaining({ name: 'DivinationWizard' }),
        });
    });
});