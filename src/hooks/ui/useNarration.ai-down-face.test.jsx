// Regression pin: bug-narration-ai-down-indicator-lost-on-reload-for-explicit-
// choosers (filed 2027-01-02, cycle 23). The AI-availability probe used to be
// gated to users who had NEVER chosen a mode (`userChosenRef` early-return),
// so an explicit stored-'ai' chooser who RELOADED into an AI-off campaign saw
// a plain "Narration: AI" chip — the honest "AI unreachable, template lines
// will speak" down-face was lost because `aiReady` stayed null and the mount
// path fired ZERO /ai/status calls. The fix: the ONE-SHOT probe now runs for
// EVERY user (its verdict is the control's face truth for ANY mode); only the
// MODE PROMOTION branch stays chooser-gated. Mock harness mirrors
// useNarration.test.js (the hook's main suite) — same service mocks, same
// real /ai/status shapes from server/routes/campaigns-ai.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { render, screen } from '@testing-library/react';

vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));
vi.mock('../../services/ai/aiClient.js', () => ({
    askAiNarrate: vi.fn(),
    getAiStatus: vi.fn(),
}));
// The campaign aiConfig read (the derived narration budget's source): same
// hoisted-runtime pattern as useNarration.test.js / AiRefineButton.test.
const runtime = vi.hoisted(() => ({ aiConfig: null }));
vi.mock('../runtime/useRuntimeState.js', () => ({
    useRuntimeValue: () => runtime.aiConfig,
}));
vi.mock('../../services/ui/ttsEngine.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        synthesizeSpeech: vi.fn(),
        playWav: vi.fn(),
        stopCurrentSpeech: vi.fn(),
        primeAudioContext: vi.fn(),
    };
});

import { askAiNarrate, getAiStatus } from '../../services/ai/aiClient.js';
import { resetMasterMute } from '../../services/ui/soundMaster.js';
import { synthesizeSpeech, playWav } from '../../services/ui/ttsEngine.js';
import useNarration from './useNarration.js';
import { NarrationProvider } from '../../components/narration/NarrationProvider.jsx';
import NarrationControl from '../../components/narration/NarrationControl.jsx';

const CAMPAIGN = 'test-campaign';
// REAL /ai/status shapes: unconfigured carries NO reachable object at all;
// configured-and-up carries the nested probe object (never a bare boolean).
const AI_OFF = { configured: false, mode: 'off', endpoint: null, model: null };
const AI_UP = { configured: true, mode: 'suggest', endpoint: 'http://localhost:8000/v1', model: 'x', reachable: { reachable: true, models: ['x'], dialect: 'openai' } };

describe('useNarration — AI-down face truth for explicit choosers (reload regression)', () => {
    let errorSpy;
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        resetMasterMute();
        runtime.aiConfig = null;
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        askAiNarrate.mockResolvedValue({ ok: true, text: 'AI line.' });
        synthesizeSpeech.mockResolvedValue({ ok: false, code: 'TTS_ERROR', error: 'engine down' });
        playWav.mockResolvedValue(false);
    });
    afterEach(() => {
        errorSpy.mockRestore();
        vi.unstubAllGlobals();
    });

    it('an explicit stored ai chooser RE-PROBES on mount — AI unavailable ⇒ aiReady false (the down-face truth survives reload)', async () => {
        localStorage.setItem('narration-mode', 'ai');
        getAiStatus.mockResolvedValue(AI_OFF);
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        expect(result.current.mode).toBe('ai'); // the explicit choice stands
        await vi.waitFor(() => expect(result.current.aiReady).toBe(false));
        expect(getAiStatus).toHaveBeenCalledWith(CAMPAIGN); // the probe that used to be skipped
        expect(localStorage.getItem('narration-mode')).toBe('ai'); // the probe never rewrites the choice
    });

    it('an explicit stored ai chooser with AI available ⇒ aiReady true (no down face)', async () => {
        localStorage.setItem('narration-mode', 'ai');
        getAiStatus.mockResolvedValue(AI_UP);
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        await vi.waitFor(() => expect(result.current.aiReady).toBe(true));
        expect(result.current.mode).toBe('ai');
    });

    it('the promotion branch stays chooser-gated: a stored os chooser is NEVER promoted even with AI available', async () => {
        localStorage.setItem('narration-mode', 'os');
        getAiStatus.mockResolvedValue(AI_UP);
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        await vi.waitFor(() => expect(result.current.aiReady).toBe(true)); // face truth still set
        expect(result.current.mode).toBe('os'); // ...but no promotion over an explicit choice
        expect(localStorage.getItem('narration-mode')).toBe('os');
    });

    it('a never-chooser is still promoted when AI is available — session-level, never persisted', async () => {
        getAiStatus.mockResolvedValue(AI_UP);
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        await vi.waitFor(() => expect(result.current.mode).toBe('ai'));
        expect(result.current.aiReady).toBe(true);
        expect(localStorage.getItem('narration-mode')).toBeNull();
    });

    it('the RENDERED chip keeps the narration-ai-down face after a reload into an AI-off campaign (the user-visible bug)', async () => {
        localStorage.setItem('narration-mode', 'ai');
        getAiStatus.mockResolvedValue(AI_OFF);
        render(
            <NarrationProvider campaignName={CAMPAIGN}>
                <NarrationControl />
            </NarrationProvider>
        );
        // The mode button is the one carrying aria-pressed (the gear carries
        // aria-expanded) — the NarrationControl.test.jsx discriminator.
        const chip = screen.getAllByRole('button').find((b) => b.hasAttribute('aria-pressed'));
        await vi.waitFor(() => expect(chip.className).toContain('narration-ai-down'));
        expect(chip.title).toContain('AI unreachable, template lines will speak');
        expect(chip.textContent).toBe('Narration: AI');
    });
});