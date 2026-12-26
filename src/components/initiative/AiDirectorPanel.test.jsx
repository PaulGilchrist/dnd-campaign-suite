// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// §9.3 — AI director panel: hidden unless live+localhost+living-NPC turn; exact
// director request bytes; suggest confirm gate; autopilot auto-stamps safe intents
// at the turn seam (deduped per creature+round, no timers); advisory/needs_human
// never stamp. Apply-lane bytes are owned by applyDirectorIntent.test.js — this
// file pins only stable fragments crossing the panel's notice surface.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const CN = 'test-campaign';
const DIRECTOR_URL = `/api/campaigns/${CN}/ai/director`;

// Strict synced-state fake: this lane may only READ campaign.aiConfig (default
// null, current campaign). Any other owner/key or any write is a defect — throw.
const synced = {};
vi.mock('../../hooks/runtime/useSyncedState.js', () => ({
    useSyncedState: (owner, key, defaultValue, campaign) => {
        if (owner !== 'campaign' || key !== 'aiConfig' || defaultValue !== null || campaign !== 'test-campaign')
            throw new Error(`unexpected synced read: ${owner}.${key} (default=${defaultValue}, campaign=${campaign})`);
        if (!(key in synced)) synced[key] = defaultValue;
        return [synced[key], () => { throw new Error('the director panel must never write aiConfig'); }];
    },
}));
// consumed transitively by the REAL applyDirectorIntent audit (kept unmocked)
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(async () => ({})) }));

import AiDirectorPanel from './AiDirectorPanel.jsx';
import { addEntry } from '../../services/ui/logService.js';

const NPC = { name: 'Goblin 1', type: 'npc', currentHp: 7 };
const DEAD_NPC = { name: 'Goblin 1', type: 'npc', currentHp: 0 };
const PLAYER = { name: 'Rakan', type: 'player', currentHp: 20 };
const OTHER_NPC = { name: 'Orc 2', type: 'npc', currentHp: 12 };
const CONFIGURED = { endpoint: 'http://localhost:11434', model: 'stub-llm', mode: 'suggest' };
const AUTO = { ...CONFIGURED, mode: 'autopilot' };
const ATTACK = { ok: true, mode: 'suggest', intent: { intent: 'attack', creatureName: 'Goblin 1', actionName: 'Scimitar', targetName: 'Rakan', explanation: 'melee', confidence: 0.9 } };

// Strict transport: only the director POST is legal here — any other URL/verb/
// header throws, so stray traffic can never silently pass as a green test.
// HTTP-level failure is shaped via { ok:false, status }.
function stubFetch(response, { ok = true, status = 200 } = {}) {
    const fetchFn = vi.fn(async (url, opts) => {
        if (url !== DIRECTOR_URL || opts?.method !== 'POST' || opts?.headers?.['Content-Type'] !== 'application/json')
            throw new Error(`unexpected director transport: ${url} ${JSON.stringify(opts)}`);
        return { ok, status, json: async () => response };
    });
    vi.stubGlobal('fetch', fetchFn);
    return fetchFn;
}

const askButton = (name) => screen.getByRole('button', { name: new RegExp(`AI director: decide ${name}'s turn`) });

beforeEach(() => {
    for (const k of Object.keys(synced)) delete synced[k];
    vi.clearAllMocks();
    // NOTE: the component's module-level auto-ask dedupe Set survives tests in
    // this file (it is exactly what remount-dedup pins). Autopilot tests below
    // therefore use disjoint creature+round keys.
});
afterEach(() => vi.unstubAllGlobals());

describe('AiDirectorPanel', () => {
    it('hidden unless localhost + live config + living NPC turn (zero DOM, zero traffic)', () => {
        const fetchFn = stubFetch(ATTACK);

        // unset config, off-localhost, player turn, dead NPC — each renders nothing
        const hidden = [
            ['unset config', undefined, true, NPC],
            ['not localhost', CONFIGURED, false, NPC],
            ['player active', CONFIGURED, true, PLAYER],
            ['dead NPC', CONFIGURED, true, DEAD_NPC],
        ];
        for (const [label, cfg, local, creature] of hidden) {
            if (cfg) synced.aiConfig = cfg;
            const { container, unmount } = render(
                <AiDirectorPanel campaignName={CN} activeCreature={creature} isLocalhost={local} onStampTarget={vi.fn()} />);
            expect(container.innerHTML, label).toBe('');
            unmount();
        }
        expect(fetchFn).not.toHaveBeenCalled();

        // positive control: the gate opens on a live NPC turn, and suggest mode never auto-asks
        synced.aiConfig = CONFIGURED;
        render(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={vi.fn()} />);
        expect(askButton('Goblin 1')).toBeInTheDocument();
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it('suggest: exact request bytes, card replaces the button with proposal fields, nothing stamps until Confirm stamps once', async () => {
        synced.aiConfig = CONFIGURED;
        const fetchFn = stubFetch(ATTACK);
        const stamp = vi.fn();
        render(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} />);

        fireEvent.click(askButton('Goblin 1'));
        // full call tuple = exact transport bytes for this lane
        expect(fetchFn.mock.calls).toEqual([[DIRECTOR_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ creatureName: 'Goblin 1' }),
        }]]);
        await waitFor(() => expect(screen.getByText(/Scimitar → Rakan/)).toBeInTheDocument());
        expect(screen.getByText('attack')).toBeInTheDocument();
        expect(screen.getByText('melee')).toBeInTheDocument();
        expect(screen.queryByText(/AI director: decide Goblin 1's turn/)).toBeNull(); // card owns the surface
        expect(stamp).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
        await waitFor(() => expect(stamp).toHaveBeenCalledWith('Goblin 1', 'Rakan'));
        expect(stamp).toHaveBeenCalledTimes(1);
        // "Confirmed: " prefix is panel logic; the detail sentence is apply-lane copy
        expect(screen.getByText(/Confirmed: Scimitar → Rakan/)).toBeInTheDocument();
        expect(addEntry).toHaveBeenCalledWith(CN, expect.objectContaining({ type: 'ai_director_applied' }));
        expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
        expect(askButton('Goblin 1')).toBeInTheDocument();
    });

    it('suggest: dismiss discards without stamping; manual re-ask re-fires; AI failure is honest, never faked', async () => {
        synced.aiConfig = CONFIGURED;
        const fetchFn = stubFetch(ATTACK);
        const stamp = vi.fn();
        render(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} />);

        fireEvent.click(askButton('Goblin 1'));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
        await waitFor(() => expect(screen.queryByText(/Scimitar → Rakan/)).toBeNull());
        expect(stamp).not.toHaveBeenCalled();
        expect(askButton('Goblin 1')).toBeInTheDocument();

        // manual asks are never deduped — the referee clicking twice means it twice
        fireEvent.click(askButton('Goblin 1'));
        expect(fetchFn).toHaveBeenCalledTimes(2);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

        stubFetch({ ok: false, error: 'model timeout' }, { ok: false, status: 500 });
        fireEvent.click(askButton('Goblin 1'));
        await waitFor(() => expect(screen.getByText('model timeout')).toBeInTheDocument());
        expect(stamp).not.toHaveBeenCalled();
    });

    it('autopilot: asks once at the NPC turn seam and auto-stamps; remount dedupes; new round re-asks', async () => {
        synced.aiConfig = AUTO;
        const fetchFn = stubFetch(ATTACK);
        const stamp = vi.fn();
        const view = render(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} round={7} />);
        await waitFor(() => expect(stamp).toHaveBeenCalledWith('Goblin 1', 'Rakan'));
        expect(fetchFn).toHaveBeenCalledTimes(1);

        // SSE re-mount mid-turn (same creature + round): dedup guard short-circuits
        // synchronously in the effect, so no timer grace is needed to prove absence
        view.unmount();
        const remounted = render(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} round={7} />);
        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(stamp).toHaveBeenCalledTimes(1);

        // next round's same-creature turn re-asks naturally
        remounted.rerender(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} round={8} />);
        await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(stamp).toHaveBeenCalledTimes(2));
    });

    it('autopilot stays in its lane: move is advisory-only, needs_human waits for the referee — neither stamps', async () => {
        synced.aiConfig = AUTO;
        const fetchFn = stubFetch({ ok: true, mode: 'autopilot', intent: { intent: 'move', creatureName: 'Orc 2', feet: 30, direction: 'toward Rakan' } });
        const stamp = vi.fn();
        const view = render(<AiDirectorPanel campaignName={CN} activeCreature={OTHER_NPC} isLocalhost onStampTarget={stamp} round={9} />);
        await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
        // advisory fragments only — the exact detail sentence is apply-lane copy,
        // pinned in applyDirectorIntent.test.js
        await waitFor(() => expect(screen.getByText(/30 ft/)).toBeInTheDocument());
        expect(screen.getByText(/toward Rakan/)).toBeInTheDocument();
        expect(stamp).not.toHaveBeenCalled();

        // needs_human under autopilot: surfaces the prompt and waits indefinitely
        // for a person — no auto-apply, no stamp (its dismiss-only card gate is
        // pinned by the needs_human card test below)
        stubFetch({ ok: false, code: 'AI_NEEDS_HUMAN', intent: { intent: 'needs_human', creatureName: 'Orc 2', text: 'AI director: no living targets' } });
        view.rerender(<AiDirectorPanel campaignName={CN} activeCreature={OTHER_NPC} isLocalhost onStampTarget={stamp} round={10} />);
        await waitFor(() => expect(screen.getByText('AI director: no living targets')).toBeInTheDocument());
        expect(stamp).not.toHaveBeenCalled();
    });

    // Backlog 2026-11-01 — needs_human card is dismiss-only: applyDirectorIntent
    // early-returns for it (nothing applies, no audit row), so rendering Confirm
    // was a dead-end affordance. Gate mirrors the referee (069a7099a) and
    // world-console lanes. (Sibling-intent buttons are pinned by the suggest tests.)
    it('needs_human card renders its content with NO Confirm; dismiss writes nothing', async () => {
        synced.aiConfig = CONFIGURED;
        stubFetch({ ok: false, code: 'AI_NEEDS_HUMAN', intent: { intent: 'needs_human', creatureName: 'Goblin 1', text: 'QA stub: GM decides', explanation: 'unclear intent' } });
        const stamp = vi.fn();
        render(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} />);

        fireEvent.click(askButton('Goblin 1'));
        await waitFor(() => expect(screen.getByText('QA stub: GM decides')).toBeInTheDocument());
        expect(screen.getByText('needs_human')).toBeInTheDocument(); // label stays visible
        expect(screen.getByText('unclear intent')).toBeInTheDocument(); // explanation stays visible
        expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull(); // the gate

        fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
        await waitFor(() => expect(screen.queryByText('QA stub: GM decides')).toBeNull());
        expect(stamp).not.toHaveBeenCalled(); // zero game-state writes
        expect(addEntry).not.toHaveBeenCalled(); // no ai_director_applied audit row
        expect(askButton('Goblin 1')).toBeInTheDocument();
    });
});

// fixpass#96 follow-on family — the PRIORITY face. The census-confirmed
// permanent dead-end: a REJECTED director fetch (server down, hiccup) skipped
// the askingRef.current = false / setAsking(false) release in ask — askingRef
// latched TRUE, so every future ask (any creature, any round — the autopilot
// seam included) early-returned for the whole mount lifetime. askNpcDirector
// now degrades the rejection to the ok:false shape the server path produces
// (transport contract: src/services/ai/aiClient.director-rejection.test.js);
// these two lanes pin the consumer face end-to-end: freeze released AND the
// dead-end gone (a second ask — manual or at the next round's seam — recovers).
describe('AiDirectorPanel — network rejection (fixpass#96 follow-on family)', () => {
    // The director POST rejects on the FIRST call, then answers honestly —
    // the retry/seam legs prove the panel is not permanently dead. Strict on
    // transport bytes, like stubFetch above.
    function stubDirectorRejectThen(retryBody) {
        let directorCalls = 0;
        const fetchFn = vi.fn(async (url, opts) => {
            if (url !== DIRECTOR_URL || opts?.method !== 'POST' || opts?.headers?.['Content-Type'] !== 'application/json')
                throw new Error(`unexpected director transport: ${url} ${JSON.stringify(opts)}`);
            directorCalls += 1;
            if (directorCalls === 1) return Promise.reject(new TypeError('Failed to fetch'));
            return { ok: true, status: 200, json: async () => retryBody };
        });
        vi.stubGlobal('fetch', fetchFn);
        return fetchFn;
    }

    it('a rejected ask surfaces the notice, releases "AI deciding…", and the re-ask recovers', async () => {
        synced.aiConfig = CONFIGURED;
        const fetchFn = stubDirectorRejectThen(ATTACK);
        const stamp = vi.fn();
        render(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} />);

        fireEvent.click(askButton('Goblin 1'));

        // Pre-fix: askingRef latched true — the button froze on "AI deciding…"
        // (disabled) and no notice ever surfaced.
        await waitFor(() => expect(screen.getByText(/Failed to fetch/)).toBeInTheDocument());
        await waitFor(() => expect(askButton('Goblin 1')).toBeEnabled()); // label back from "AI deciding…"
        expect(stamp).not.toHaveBeenCalled();

        // The panel is NOT dead: a second ask re-fires and recovers.
        fireEvent.click(askButton('Goblin 1'));
        await waitFor(() => expect(screen.getByText(/Scimitar → Rakan/)).toBeInTheDocument());
        expect(fetchFn).toHaveBeenCalledTimes(2);
        expect(stamp).not.toHaveBeenCalled(); // suggest mode never auto-stamps
    });

    it('the askingRef dead-end is gone: after a rejected seam ask, the next round re-asks and auto-stamps', async () => {
        synced.aiConfig = AUTO;
        const fetchFn = stubDirectorRejectThen(ATTACK);
        const stamp = vi.fn();
        const view = render(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} round={21} />);

        // The seam's auto-ask rejected: the notice surfaces and — the dead-end
        // fix — askingRef released, so the ask button comes back.
        await waitFor(() => expect(screen.getByText(/Failed to fetch/)).toBeInTheDocument());
        await waitFor(() => expect(askButton('Goblin 1')).toBeEnabled());

        // Pre-fix: askingRef stayed latched true, so this next round's seam
        // ask early-returned — no second fetch, no stamp, for the mount's
        // whole lifetime. Round keys 21/22 stay disjoint from every test above.
        view.rerender(<AiDirectorPanel campaignName={CN} activeCreature={NPC} isLocalhost onStampTarget={stamp} round={22} />);
        await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(stamp).toHaveBeenCalledWith('Goblin 1', 'Rakan'));
    });
});
