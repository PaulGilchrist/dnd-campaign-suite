// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Origin face of the LEVEL UP celebration's wizard handoff. The door used to
// be localhost-only because the edit-wizard save lane (PUT /<Name>.json) was
// refuseUnlessGm — a player tab got celebration copy saying "The GM will open
// the wizard" (bug-visitor-edit-wizard-unguarded-character-file-put). Owner
// ruling 2026-12-07 withdrew that gate: a player levels THEIR OWN character
// up, so the PUT lane answers every origin and the banner shows the SAME door
// and copy everywhere. This file pins that ORIGIN NEUTRALITY at the component
// seam — reintroducing a hostname read that treats a visitor differently is
// the regression it catches.
//
// Coverage split (do not re-pin elsewhere):
//  - the capability law behind the door (canEditCharacter() true on every
//    origin) — src/services/ui/characterPermissions.test.js;
//  - banner content pipeline, click-to-open handoff mechanics and audio —
//    LevelUpCelebration.test.jsx, which renders at jsdom's default localhost
//    origin, so the loopback face of the door is pinned there;
//  - the roster-floor clamp — LevelUpCelebration.actual-level-clamp.test.jsx.
// ONE visitor face is sufficient: the component reads no hostname, so any
// origin-conditional gate that differentiates a LAN visitor fails here.
import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import LevelUpCelebration from './LevelUpCelebration.jsx';
import { clearRuntimeState, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

// Silence the cue and change-data POST lanes: the banner is only a vehicle
// for the origin-facing copy here.
vi.mock('../../services/ui/audioCues.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, playCue: vi.fn() };
});

const CAMPAIGN = 'test-campaign';
const ORIGINAL_LOCATION = window.location;
// A LAN visitor — the exact origin class the 2026-12-07 ruling opened the
// door to.
const VISITOR_HOSTNAME = '192.168.0.44';

const alice = () => ({ name: 'Alice', level: 1, xp: 250, xpMode: 'experience', rules: '5e' });

function setHostname(hostname) {
    Object.defineProperty(window, 'location', {
        value: { ...ORIGINAL_LOCATION, hostname },
        writable: true,
        configurable: true,
    });
}

// Render as the visitor origin and drive the exact XP-crossing call every
// award performs, so the banner is up before assertions run.
function celebrateAsVisitor() {
    setHostname(VISITOR_HOSTNAME);
    render(
        <LevelUpCelebration
            campaignName={CAMPAIGN}
            characters={[alice()]}
            armed
            onOpenWizard={vi.fn()}
        />,
    );
    act(() => { setRuntimeValue('Alice', 'xp', 350, CAMPAIGN); });
}

beforeEach(() => {
    clearRuntimeState('Alice');
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: async () => ({}) }));
});

afterEach(() => {
    Object.defineProperty(window, 'location', {
        value: ORIGINAL_LOCATION,
        writable: true,
        configurable: true,
    });
});

describe('LevelUpCelebration wizard door — origin-neutral', () => {
    it('a visitor origin (LAN IP) gets the same player-addressed banner: open wizard door, prompt copy, no GM-wait text', () => {
        celebrateAsVisitor();

        const banner = screen.getByRole('status');
        expect(banner).toHaveTextContent('Open the wizard to choose your new features.');
        expect(screen.getByRole('button', { name: 'Open wizard' })).toBeInTheDocument();
        // The retired visitor copy named the GM as the only one who could
        // advance the sheet; nobody is told to wait for the GM any more.
        expect(banner).not.toHaveTextContent('The GM will open the wizard');
    });
});